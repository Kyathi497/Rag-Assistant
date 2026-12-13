import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  StreamableFile,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { DocStatus, Prisma, Role, Visibility } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import type { AuthUser } from '../auth/auth-user';
import { AiClient } from '../ai/ai-client.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  STORAGE_SERVICE,
  type StorageService,
} from '../storage/storage.service';
import { accessWhere, canManage } from './access';
import { CreateDocumentDto } from './dto/create-document.dto';
import { ListDocumentsDto } from './dto/list-documents.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import {
  decodeOriginalName,
  detectAllowedType,
  safeFileName,
} from './file-check';

/** Fields returned to clients. storagePath stays internal. */
const documentSelect = {
  id: true,
  title: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  contentHash: true,
  status: true,
  error: true,
  version: true,
  indexedVersion: true,
  visibility: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
  uploadedById: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DocumentSelect;

export type DocumentView = Prisma.DocumentGetPayload<{
  select: typeof documentSelect;
}>;

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    private readonly ai: AiClient,
  ) {}

  // ---------- upload ----------

  async create(
    file: Express.Multer.File | undefined,
    dto: CreateDocumentDto,
    user: AuthUser,
  ): Promise<{ document: DocumentView; duplicate: boolean }> {
    if (!file || !file.buffer) {
      throw new BadRequestException('Send the file in a field named "file"');
    }
    const fileName = decodeOriginalName(file.originalname);
    const type = await detectAllowedType(file.buffer, fileName);
    if (!type) {
      throw new UnsupportedMediaTypeException(
        'Only PDF, DOCX and TXT files are allowed',
      );
    }

    const contentHash = createHash('sha256').update(file.buffer).digest('hex');

    // Same bytes already uploaded? Return that document — but only if this user
    // can see it, so the answer never reveals a document they may not read.
    const existing = await this.prisma.document.findFirst({
      where: { AND: [accessWhere(user), { contentHash }] },
      select: documentSelect,
      orderBy: { createdAt: 'asc' },
    });
    if (existing) return { document: existing, duplicate: true };

    const visibility = dto.visibility ?? Visibility.DEPARTMENT;
    const departmentId = dto.departmentId ?? user.departmentId ?? null;
    this.checkPlacement(user, visibility, departmentId);
    const userIds = await this.checkUserIds(dto.userIds);

    const id = randomUUID();
    const storagePath = await this.storage.save(
      `${id}/v1-${safeFileName(fileName)}`,
      file.buffer,
    );

    try {
      const document = await this.prisma.document.create({
        data: {
          id,
          title: dto.title?.trim() || titleFromFileName(fileName),
          fileName,
          mimeType: type.mime,
          sizeBytes: file.size,
          storagePath,
          contentHash,
          visibility,
          departmentId,
          uploadedById: user.id,
          access: { create: userIds.map((userId) => ({ userId })) },
        },
        select: documentSelect,
      });
      const started = await this.startIngestion({
        id,
        version: 1,
        storagePath,
        mimeType: type.mime,
      });
      return { document: { ...document, ...started }, duplicate: false };
    } catch (e) {
      // Don't leave an orphan file behind when the row was not created.
      await this.storage.remove(storagePath).catch(() => undefined);
      throw mapDbError(e);
    }
  }

  // ---------- read ----------

  async findAll(user: AuthUser, query: ListDocumentsDto) {
    const where: Prisma.DocumentWhereInput = {
      AND: [
        accessWhere(user),
        query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {},
        query.status ? { status: query.status } : {},
      ],
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.document.count({ where }),
      this.prisma.document.findMany({
        where,
        select: documentSelect,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  async findOne(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findFirst({
      where: { AND: [{ id }, accessWhere(user)] },
      select: {
        ...documentSelect,
        _count: { select: { chunks: true } },
        access: { select: { userId: true } },
      },
    });
    if (!doc) throw new NotFoundException('Document not found');

    const { _count, access, ...rest } = doc;
    return {
      ...rest,
      chunkCount: _count.chunks,
      // Only people who can manage the document see who was granted access.
      ...(canManage(user, doc) ? { userIds: access.map((a) => a.userId) } : {}),
    };
  }

  async getFile(user: AuthUser, id: string): Promise<StreamableFile> {
    const doc = await this.findVisible(user, id);
    let data: Buffer;
    try {
      data = await this.storage.read(doc.storagePath);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
        this.logger.error(`File missing on disk for document ${id}`);
        throw new NotFoundException('File not found');
      }
      throw e;
    }
    return new StreamableFile(data, {
      type: doc.mimeType,
      length: data.length,
      disposition: contentDisposition(doc.fileName),
    });
  }

  // ---------- change ----------

  async update(user: AuthUser, id: string, dto: UpdateDocumentDto) {
    const doc = await this.findVisible(user, id);
    if (!canManage(user, doc)) {
      throw new ForbiddenException('You cannot change this document');
    }

    const visibility = dto.visibility ?? doc.visibility;
    const departmentId =
      dto.departmentId !== undefined ? dto.departmentId : doc.departmentId;
    if (dto.departmentId !== undefined || dto.visibility !== undefined) {
      this.checkPlacement(user, visibility, departmentId);
    }
    const userIds =
      dto.userIds !== undefined ? await this.checkUserIds(dto.userIds) : null;

    try {
      const [document] = await this.prisma.$transaction([
        this.prisma.document.update({
          where: { id },
          data: {
            title: dto.title?.trim(),
            visibility: dto.visibility,
            departmentId: dto.departmentId,
            ...(userIds
              ? {
                  access: {
                    deleteMany: {},
                    create: userIds.map((userId) => ({ userId })),
                  },
                }
              : {}),
          },
          select: documentSelect,
        }),
      ]);
      return document;
    } catch (e) {
      throw mapDbError(e);
    }
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const doc = await this.findVisible(user, id);
    if (!canManage(user, doc)) {
      throw new ForbiddenException('You cannot delete this document');
    }
    // Chunks and access grants are deleted by the database (onDelete: Cascade).
    const { count } = await this.prisma.document.deleteMany({ where: { id } });
    if (count === 0) throw new NotFoundException('Document not found');

    await this.storage.remove(doc.storagePath).catch((e: unknown) => {
      this.logger.warn(
        `Could not remove file ${doc.storagePath}: ${String(e)}`,
      );
    });
  }

  // ---------- ingestion ----------

  /** Starts over for a document whose processing failed (or got stuck). */
  async reindex(user: AuthUser, id: string): Promise<DocumentView> {
    const doc = await this.findVisible(user, id);
    if (!canManage(user, doc)) {
      throw new ForbiddenException('You cannot change this document');
    }
    const current = await this.prisma.document.findUniqueOrThrow({
      where: { id },
      select: { status: true, version: true },
    });
    if (current.status === DocStatus.PROCESSING) {
      throw new ConflictException('This document is already being processed');
    }
    const started = await this.startIngestion({
      id,
      version: current.version,
      storagePath: doc.storagePath,
      mimeType: doc.mimeType,
    });
    return this.prisma.document
      .findUniqueOrThrow({
        where: { id },
        select: documentSelect,
      })
      .then((d) => ({ ...d, ...started }));
  }

  /**
   * Hands the file to the AI service and records the outcome: PROCESSING when
   * it accepted the job, FAILED (with the reason) when it did not. Never throws,
   * so an upload still succeeds while the AI service is down and can be retried.
   */
  private async startIngestion(doc: {
    id: string;
    version: number;
    storagePath: string;
    mimeType: string;
  }): Promise<{ status: DocStatus; error: string | null }> {
    let state: { status: DocStatus; error: string | null };
    try {
      await this.ai.ingest({
        documentId: doc.id,
        version: doc.version,
        storagePath: doc.storagePath,
        mimeType: doc.mimeType,
      });
      state = { status: DocStatus.PROCESSING, error: null };
    } catch (e) {
      state = { status: DocStatus.FAILED, error: (e as Error).message };
    }
    // Only move forward from UPLOADED/FAILED: the AI service may already have
    // reported back (READY) before this write runs.
    await this.prisma.document.updateMany({
      where: {
        id: doc.id,
        version: doc.version,
        status: { in: [DocStatus.UPLOADED, DocStatus.FAILED] },
      },
      data: state,
    });
    return state;
  }

  /** Applies a progress report from the AI service. Reports for old versions are ignored. */
  async applyIngestStatus(
    id: string,
    report: { version: number; status: DocStatus; error?: string },
  ): Promise<void> {
    const data: Prisma.DocumentUpdateManyMutationInput =
      report.status === DocStatus.READY
        ? {
            status: DocStatus.READY,
            error: null,
            indexedVersion: report.version,
          }
        : report.status === DocStatus.FAILED
          ? {
              status: DocStatus.FAILED,
              error: report.error ?? 'Processing failed',
            }
          : { status: DocStatus.PROCESSING, error: null };

    const { count } = await this.prisma.document.updateMany({
      // version must match: a late report about v1 must not overwrite v2.
      where: { id, version: report.version },
      data,
    });
    if (count === 0) {
      const exists = await this.prisma.document.count({ where: { id } });
      if (!exists) throw new NotFoundException('Document not found');
      this.logger.warn(`Ignored stale status for ${id} v${report.version}`);
    }
  }

  // ---------- helpers ----------

  /** The document if the user may see it; otherwise 404 (never 403). */
  private async findVisible(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findFirst({
      where: { AND: [{ id }, accessWhere(user)] },
      select: {
        id: true,
        fileName: true,
        mimeType: true,
        storagePath: true,
        visibility: true,
        departmentId: true,
        uploadedById: true,
      },
    });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  /** Visibility/department rules shared by upload and update. */
  private checkPlacement(
    user: AuthUser,
    visibility: Visibility,
    departmentId: string | null,
  ) {
    if (
      user.role === Role.EDITOR &&
      departmentId &&
      departmentId !== user.departmentId
    ) {
      throw new ForbiddenException(
        'Editors can only put documents in their own department',
      );
    }
    if (visibility === Visibility.DEPARTMENT && !departmentId) {
      throw new BadRequestException(
        'A DEPARTMENT document needs a departmentId',
      );
    }
  }

  /** De-duplicates the list and checks every id is a real user. */
  private async checkUserIds(ids: string[] | undefined): Promise<string[]> {
    const unique = [...new Set(ids ?? [])];
    if (unique.length === 0) return [];
    const found = await this.prisma.user.count({
      where: { id: { in: unique } },
    });
    if (found !== unique.length) {
      throw new BadRequestException('One or more userIds do not exist');
    }
    return unique;
  }
}

function titleFromFileName(fileName: string): string {
  const base = fileName.slice(0, fileName.length - extname(fileName).length);
  return (base.trim() || fileName).slice(0, 200);
}

function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function mapDbError(e: unknown): unknown {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2003') {
      return new BadRequestException('departmentId does not exist');
    }
    if (e.code === 'P2025') {
      return new NotFoundException('Document not found');
    }
  }
  return e;
}
