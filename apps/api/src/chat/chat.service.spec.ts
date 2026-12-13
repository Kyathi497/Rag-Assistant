import { BadGatewayException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import { ChatService, NO_DOCUMENTS_ANSWER } from './chat.service';

const user: AuthUser = {
  id: 'u1',
  email: 'a@b.c',
  name: 'A',
  role: Role.VIEWER,
  departmentId: 'dep1',
};

const doc = (id: string, indexedVersion: number) => ({
  id,
  title: `Title ${id}`,
  fileName: `${id}.pdf`,
  indexedVersion,
});

const cite = (documentId: string, version: number, number = 1) => ({
  number,
  chunkId: `c-${documentId}`,
  documentId,
  version,
  title: 'ignored',
  page: 4,
  heading: 'Leave',
  snippet: 'text',
});

function setup(docs: unknown[], reply: object | Error | undefined) {
  const searchableDocuments = jest.fn().mockResolvedValue(docs);
  const chat =
    reply instanceof Error
      ? jest.fn().mockRejectedValue(reply)
      : jest.fn().mockResolvedValue(reply);
  const service = new ChatService(
    { searchableDocuments } as never,
    {
      chat,
    } as never,
  );
  return { service, chat };
}

describe('ChatService', () => {
  it('sends the visible documents, with titles, to the AI service', async () => {
    const { service, chat } = setup([doc('d1', 2)], {
      answer: '25 days [1]',
      citations: [cite('d1', 2)],
    });
    const out = await service.ask(user, { question: 'How many?', topK: 5 });
    expect(chat).toHaveBeenCalledWith(
      'How many?',
      [{ documentId: 'd1', version: 2, title: 'Title d1' }],
      5,
    );
    expect(out.answer).toBe('25 days [1]');
    expect(out.citations[0]).toMatchObject({
      documentTitle: 'Title d1',
      fileName: 'd1.pdf',
      page: 4,
      heading: 'Leave',
    });
  });

  it('does not call the AI service when the user can see no documents', async () => {
    const { service, chat } = setup([], undefined);
    const out = await service.ask(user, { question: 'x', topK: 5 });
    expect(out).toEqual({ answer: NO_DOCUMENTS_ANSWER, citations: [] });
    expect(chat).not.toHaveBeenCalled();
  });

  it('drops citations outside the list that was sent', async () => {
    const { service } = setup([doc('d1', 2)], {
      answer: 'a [1][2][3]',
      citations: [cite('d1', 2, 1), cite('secret', 1, 2), cite('d1', 1, 3)],
    });
    const out = await service.ask(user, { question: 'x', topK: 5 });
    expect(out.citations.map((c) => c.number)).toEqual([1]);
  });

  it('answers 502 when the AI service fails', async () => {
    const { service } = setup([doc('d1', 1)], new Error('down'));
    await expect(
      service.ask(user, { question: 'x', topK: 5 }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
