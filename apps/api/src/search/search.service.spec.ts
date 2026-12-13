import { BadGatewayException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import { SearchService } from './search.service';

const user: AuthUser = {
  id: 'u1',
  email: 'a@b.c',
  name: 'A',
  role: Role.VIEWER,
  departmentId: 'dep1',
};

const hit = (documentId: string, version: number) => ({
  chunkId: `c-${documentId}`,
  documentId,
  version,
  chunkIndex: 0,
  content: 'text',
  page: 2,
  heading: 'Leave',
  score: 0.03,
});

function setup(docs: unknown[], hits: unknown[] | Error) {
  const findMany = jest.fn().mockResolvedValue(docs);
  const search =
    hits instanceof Error
      ? jest.fn().mockRejectedValue(hits)
      : jest.fn().mockResolvedValue(hits);
  const service = new SearchService(
    { document: { findMany } } as never,
    { search } as never,
  );
  return { service, findMany, search };
}

const doc = (id: string, indexedVersion: number | null) => ({
  id,
  title: `Title ${id}`,
  fileName: `${id}.pdf`,
  indexedVersion,
});

describe('SearchService', () => {
  it('searches only the indexed version of each visible document', async () => {
    const { service, findMany, search } = setup(
      [doc('d1', 2), doc('d2', 1)],
      [hit('d1', 2)],
    );
    await service.search(user, { query: 'leave', topK: 5 });

    const where = findMany.mock.calls[0][0].where;
    expect(where.AND).toHaveLength(2);
    expect(where.AND[1]).toEqual({ indexedVersion: { not: null } });
    expect(search).toHaveBeenCalledWith(
      'leave',
      [
        { documentId: 'd1', version: 2 },
        { documentId: 'd2', version: 1 },
      ],
      5,
    );
  });

  it('adds the document title to each result', async () => {
    const { service } = setup([doc('d1', 1)], [hit('d1', 1)]);
    const [first] = await service.search(user, { query: 'x', topK: 5 });
    expect(first).toMatchObject({
      documentTitle: 'Title d1',
      fileName: 'd1.pdf',
      page: 2,
      heading: 'Leave',
    });
  });

  it('does not call the AI service when the user can see nothing', async () => {
    const { service, search } = setup([], []);
    expect(await service.search(user, { query: 'x', topK: 5 })).toEqual([]);
    expect(search).not.toHaveBeenCalled();
  });

  it('drops hits outside the list that was sent', async () => {
    const { service } = setup(
      [doc('d1', 2)],
      [hit('secret', 1), hit('d1', 1), hit('d1', 2)],
    );
    const results = await service.search(user, { query: 'x', topK: 5 });
    expect(results.map((r) => `${r.documentId}@${r.version}`)).toEqual([
      'd1@2',
    ]);
  });

  it('answers 502 when the AI service fails', async () => {
    const { service } = setup([doc('d1', 1)], new Error('down'));
    await expect(
      service.search(user, { query: 'x', topK: 5 }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
