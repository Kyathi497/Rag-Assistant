import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user';
import { AiClient } from '../ai/ai-client.service';
import { accessWhere } from '../documents/access';
import { PrismaService } from '../prisma/prisma.service';
import { SearchDto } from './dto/search.dto';

export interface SearchableDocument {
  id: string;
  title: string;
  fileName: string;
  indexedVersion: number;
}

export interface SearchResult {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  version: number;
  page: number | null;
  heading: string | null;
  content: string;
  score: number;
}

@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiClient,
  ) {}

  /**
   * The documents this user may search, each at its last indexed version.
   * Chat uses the same list, so the access rule lives in one place.
   */
  searchableDocuments(user: AuthUser): Promise<SearchableDocument[]> {
    return this.prisma.document.findMany({
      where: { AND: [accessWhere(user), { indexedVersion: { not: null } }] },
      select: { id: true, title: true, fileName: true, indexedVersion: true },
    }) as Promise<SearchableDocument[]>;
  }

  /**
   * Searches only what this user may see, and only each document's last
   * indexed version. A new upload that is still processing does not hide the
   * old version: indexedVersion keeps pointing at it until the new one is READY.
   */
  async search(user: AuthUser, dto: SearchDto): Promise<SearchResult[]> {
    const documents = await this.searchableDocuments(user);
    if (documents.length === 0) return [];

    const byId = new Map(documents.map((d) => [d.id, d]));
    let hits;
    try {
      hits = await this.ai.search(
        dto.query,
        documents.map((d) => ({
          documentId: d.id,
          version: d.indexedVersion as number,
        })),
        dto.topK,
      );
    } catch (e) {
      this.logger.warn(`Search failed: ${(e as Error).message}`);
      throw new BadGatewayException('Search is not available right now');
    }

    return hits.flatMap((h) => {
      const doc = byId.get(h.documentId);
      // Defence in depth: drop anything outside the list we sent.
      if (!doc || doc.indexedVersion !== h.version) return [];
      return [
        {
          chunkId: h.chunkId,
          documentId: doc.id,
          documentTitle: doc.title,
          fileName: doc.fileName,
          version: h.version,
          page: h.page,
          heading: h.heading,
          content: h.content,
          score: h.score,
        },
      ];
    });
  }
}
