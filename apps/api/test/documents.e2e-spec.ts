// Phase 2 checkpoint, end to end against the real app and database.
// Needs Postgres running and the seed applied (npx prisma db seed).
// Files go to a temporary folder, not the real storage/.
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AiClient } from './../src/ai/ai-client.service';
import { PrismaService } from './../src/prisma/prisma.service';

const fixture = (name: string) => join(__dirname, 'fixtures', name);
const FIXTURES = ['leave-policy.pdf', 'it-handbook.docx', 'faq.txt'];
const PASSWORD = process.env.SEED_PASSWORD ?? 'Password123!';

describe('Documents (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let storageDir: string;
  let internalToken: string;
  // Stands in for the AI service, which is not running during tests.
  const ingest = jest.fn<Promise<void>, [unknown]>();
  let admin: ReturnType<typeof request.agent>;
  let editor: ReturnType<typeof request.agent>; // HR
  let viewer: ReturnType<typeof request.agent>; // Engineering

  beforeEach(() => ingest.mockReset().mockResolvedValue(undefined));

  const hashes = FIXTURES.map((f) =>
    createHash('sha256')
      .update(readFileSync(fixture(f)))
      .digest('hex'),
  );
  // Remove leftovers from an earlier failed run so uploads are not duplicates.
  const cleanUp = () =>
    prisma.document.deleteMany({ where: { contentHash: { in: hashes } } });

  async function login(email: string) {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return agent;
  }

  beforeAll(async () => {
    storageDir = mkdtempSync(join(tmpdir(), 'rag-storage-'));
    process.env.STORAGE_DIR = storageDir;
    // Import after STORAGE_DIR is set so ConfigModule sees the temp folder.
    const { AppModule } = await import('./../src/app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AiClient)
      .useValue({ ingest })
      .compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    internalToken = app.get(ConfigService).getOrThrow('INTERNAL_TOKEN');
    await cleanUp();

    admin = await login('admin@example.com');
    editor = await login('editor@example.com');
    viewer = await login('viewer@example.com');
  });

  afterAll(async () => {
    await cleanUp();
    await app.close();
    rmSync(storageDir, { recursive: true, force: true });
  });

  let pdfId: string;

  it('uploads PDF, DOCX and TXT and saves the files to storage', async () => {
    const created: Record<string, { id: string; mimeType: string }> = {};
    for (const name of FIXTURES) {
      const res = await editor
        .post('/documents')
        .attach('file', fixture(name))
        .expect(201);
      expect(res.body).toMatchObject({
        status: 'PROCESSING',
        visibility: 'DEPARTMENT',
        version: 1,
        duplicate: false,
        fileName: name,
      });
      expect(res.body).not.toHaveProperty('storagePath');
      created[name] = res.body;
    }
    expect(created['leave-policy.pdf'].mimeType).toBe('application/pdf');
    expect(created['it-handbook.docx'].mimeType).toContain('wordprocessingml');
    expect(created['faq.txt'].mimeType).toBe('text/plain');

    pdfId = created['leave-policy.pdf'].id;
    const row = await prisma.document.findUniqueOrThrow({
      where: { id: pdfId },
    });
    expect(row.storagePath).toBe(`${pdfId}/v1-leave-policy.pdf`);
    expect(existsSync(join(storageDir, row.storagePath))).toBe(true);
  });

  it('rejects an .exe renamed to .pdf', async () => {
    await editor
      .post('/documents')
      .attach('file', fixture('renamed-program.pdf'))
      .expect(415);
  });

  it('returns the existing document for a duplicate upload', async () => {
    const res = await editor
      .post('/documents')
      .attach('file', fixture('leave-policy.pdf'))
      .expect(200);
    expect(res.body).toMatchObject({ id: pdfId, duplicate: true });
  });

  it('does not let a VIEWER upload', async () => {
    await viewer
      .post('/documents')
      .attach('file', fixture('faq.txt'))
      .expect(403);
  });

  it('hides an HR DEPARTMENT document from an Engineering VIEWER (404)', async () => {
    const list = await viewer.get('/documents').expect(200);
    const ids = list.body.items.map((d: { id: string }) => d.id);
    expect(ids).not.toContain(pdfId);
    await viewer.get(`/documents/${pdfId}`).expect(404);
    await viewer.get(`/documents/${pdfId}/file`).expect(404);
  });

  it('shows it to ADMIN, with chunk count and the original file', async () => {
    const res = await admin.get(`/documents/${pdfId}`).expect(200);
    expect(res.body).toMatchObject({ id: pdfId, chunkCount: 0 });

    const file = await admin
      .get(`/documents/${pdfId}/file`)
      .buffer(true)
      .parse((r, cb) => {
        const parts: Buffer[] = [];
        r.on('data', (c: Buffer) => parts.push(c));
        r.on('end', () => cb(null, Buffer.concat(parts)));
      })
      .expect(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toContain('leave-policy.pdf');
    expect(
      Buffer.compare(file.body, readFileSync(fixture('leave-policy.pdf'))),
    ).toBe(0);
  });

  it('lists with title search, status filter and paging', async () => {
    const res = await admin
      .get('/documents')
      .query({ q: 'LEAVE', status: 'PROCESSING', pageSize: 1 })
      .expect(200);
    expect(res.body).toMatchObject({ page: 1, pageSize: 1 });
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].id).toBe(pdfId);
  });

  it('lets the HR EDITOR rename it and make it PUBLIC; then the VIEWER sees it', async () => {
    const res = await editor
      .patch(`/documents/${pdfId}`)
      .send({ title: 'Leave Policy 2026', visibility: 'PUBLIC' })
      .expect(200);
    expect(res.body).toMatchObject({
      title: 'Leave Policy 2026',
      visibility: 'PUBLIC',
    });
    await viewer.get(`/documents/${pdfId}`).expect(200);
    await viewer.patch(`/documents/${pdfId}`).send({ title: 'x' }).expect(403);
  });

  it('grants a RESTRICTED document to one user only', async () => {
    const viewerUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'viewer@example.com' },
    });
    await editor
      .patch(`/documents/${pdfId}`)
      .send({ visibility: 'RESTRICTED', userIds: [viewerUser.id] })
      .expect(200);
    await viewer.get(`/documents/${pdfId}`).expect(200);

    await editor.patch(`/documents/${pdfId}`).send({ userIds: [] }).expect(200);
    await viewer.get(`/documents/${pdfId}`).expect(404);
  });

  it('sends the file to the AI service on upload', async () => {
    expect(ingest).not.toHaveBeenCalled(); // reset before this test
    const row = await prisma.document.findUniqueOrThrow({
      where: { id: pdfId },
    });
    await prisma.document.update({
      where: { id: pdfId },
      data: { status: 'FAILED', error: 'x' },
    });
    await editor.post(`/documents/${pdfId}/reindex`).expect(202);
    expect(ingest).toHaveBeenCalledWith({
      documentId: pdfId,
      version: 1,
      storagePath: row.storagePath,
      mimeType: 'application/pdf',
    });
  });

  it('marks the document FAILED when the AI service is down, and reindex retries', async () => {
    ingest.mockRejectedValueOnce(new Error('The AI service is not reachable'));
    const res = await editor
      .post('/documents/' + pdfId + '/reindex')
      .expect(202);
    expect(res.body).toMatchObject({
      status: 'FAILED',
      error: 'The AI service is not reachable',
    });
    const retry = await editor.post(`/documents/${pdfId}/reindex`).expect(202);
    expect(retry.body.status).toBe('PROCESSING');
    // Already processing: a second retry is refused.
    await editor.post(`/documents/${pdfId}/reindex`).expect(409);
    await viewer.post(`/documents/${pdfId}/reindex`).expect(403);
  });

  describe('internal status callback', () => {
    const url = () => `/internal/documents/${pdfId}/status`;
    const call = (body: object, token: string | undefined = internalToken) => {
      const req = request(app.getHttpServer()).patch(url());
      return (token ? req.set('x-internal-token', token) : req).send(body);
    };

    it('rejects a missing or wrong token, even for a logged-in user', async () => {
      await call({ version: 1, status: 'READY' }, '').expect(401);
      await call({ version: 1, status: 'READY' }, 'nope').expect(401);
      await admin
        .patch(url())
        .send({ version: 1, status: 'READY' })
        .expect(401);
    });

    it('records READY with indexedVersion, then FAILED with the reason', async () => {
      await call({ version: 1, status: 'READY' }).expect(204);
      const ready = await admin.get(`/documents/${pdfId}`).expect(200);
      expect(ready.body).toMatchObject({
        status: 'READY',
        indexedVersion: 1,
        error: null,
      });

      await call({ version: 1, status: 'FAILED', error: 'bad pdf' }).expect(
        204,
      );
      const failed = await admin.get(`/documents/${pdfId}`).expect(200);
      expect(failed.body).toMatchObject({ status: 'FAILED', error: 'bad pdf' });
      // A failed re-run must not take the live version out of search.
      expect(failed.body.indexedVersion).toBe(1);
    });

    it('ignores reports about another version and validates the body', async () => {
      await call({ version: 7, status: 'READY' }).expect(204);
      const doc = await admin.get(`/documents/${pdfId}`).expect(200);
      expect(doc.body.status).toBe('FAILED');
      await call({ version: 1, status: 'UPLOADED' }).expect(400);
      await request(app.getHttpServer())
        .patch('/internal/documents/' + randomUUID() + '/status')
        .set('x-internal-token', internalToken)
        .send({ version: 1, status: 'READY' })
        .expect(404);
    });
  });

  it('deletes the row and the file', async () => {
    const row = await prisma.document.findUniqueOrThrow({
      where: { id: pdfId },
    });
    await editor.delete(`/documents/${pdfId}`).expect(204);
    await admin.get(`/documents/${pdfId}`).expect(404);
    expect(existsSync(join(storageDir, row.storagePath))).toBe(false);
  });
});
