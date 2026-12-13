import { BadGatewayException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import { NotFoundException } from '@nestjs/common';
import {
  ChatService,
  HISTORY_MESSAGES,
  NO_DOCUMENTS_ANSWER,
  titleFrom,
} from './chat.service';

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

function setup(
  docs: unknown[],
  reply: object | Error | undefined,
  conversation: unknown = null,
) {
  const searchableDocuments = jest.fn().mockResolvedValue(docs);
  const chat =
    reply instanceof Error
      ? jest.fn().mockRejectedValue(reply)
      : jest.fn().mockResolvedValue(reply);
  const tx = {
    conversation: {
      create: jest.fn().mockResolvedValue({ id: 'new-conv' }),
      update: jest.fn().mockResolvedValue({}),
    },
    message: {
      create: jest
        .fn()
        .mockResolvedValueOnce({ id: 'm-user' })
        .mockResolvedValueOnce({ id: 'm-bot' }),
    },
  };
  const findFirst = jest.fn().mockResolvedValue(conversation);
  const prisma = {
    conversation: { findFirst },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const service = new ChatService(
    { searchableDocuments } as never,
    { chat } as never,
    prisma as never,
  );
  return { service, chat, tx, findFirst, prisma };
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
      [],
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
    expect(out).toMatchObject({ answer: NO_DOCUMENTS_ANSWER, citations: [] });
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

  it('starts a conversation titled from the question and saves both messages', async () => {
    const { service, tx } = setup([doc('d1', 2)], {
      answer: '25 days [1]',
      citations: [cite('d1', 2)],
    });
    const out = await service.ask(user, { question: 'How many?', topK: 5 });
    expect(tx.conversation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { userId: 'u1', title: 'How many?' },
      }),
    );
    const [first, second] = tx.message.create.mock.calls.map(
      (c) => (c[0] as { data: Record<string, unknown> }).data,
    );
    expect(first).toMatchObject({ role: 'USER', content: 'How many?' });
    expect(second).toMatchObject({ role: 'ASSISTANT', content: '25 days [1]' });
    expect(second.citations).toHaveLength(1);
    expect(out).toMatchObject({
      conversationId: 'new-conv',
      messageId: 'm-bot',
    });
  });

  it("continues the caller's conversation and sends earlier messages as context", async () => {
    const { service, chat, tx, findFirst } = setup(
      [doc('d1', 1)],
      { answer: 'ok', citations: [] },
      {
        // newest first, as the query returns them
        messages: [
          { role: 'ASSISTANT', content: '25 days' },
          { role: 'USER', content: 'How many days?' },
        ],
      },
    );
    const out = await service.ask(user, {
      question: 'And contractors?',
      topK: 5,
      conversationId: 'c1',
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', userId: 'u1' } }),
    );
    expect(findFirst.mock.calls[0][0].select.messages.take).toBe(
      HISTORY_MESSAGES,
    );
    expect(chat.mock.calls[0][3]).toEqual([
      { role: 'user', content: 'How many days?' },
      { role: 'assistant', content: '25 days' },
    ]);
    expect(tx.conversation.create).not.toHaveBeenCalled();
    expect(out.conversationId).toBe('c1');
  });

  it("answers 404 for a conversation that is not the caller's", async () => {
    const { service, chat } = setup([doc('d1', 1)], undefined, null);
    await expect(
      service.ask(user, { question: 'x', topK: 5, conversationId: 'other' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(chat).not.toHaveBeenCalled();
  });

  it('saves nothing when the AI service fails', async () => {
    const { service, prisma } = setup([doc('d1', 1)], new Error('down'));
    await expect(
      service.ask(user, { question: 'x', topK: 5 }),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('shortens long titles to one line', () => {
    const title = titleFrom(`line one\n${'word '.repeat(40)}`);
    expect(title).not.toContain('\n');
    expect(title.length).toBeLessThanOrEqual(60);
    expect(title.endsWith('…')).toBe(true);
  });
});
