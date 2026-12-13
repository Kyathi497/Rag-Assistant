import { NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import { ConversationsService } from './conversations.service';

const user: AuthUser = {
  id: 'u1',
  email: 'a@b.c',
  name: 'A',
  role: Role.VIEWER,
  departmentId: null,
};

const citation = (documentId: string) => ({
  number: 1,
  documentId,
  documentTitle: 't',
  snippet: 'secret text',
});

function setup(visibleDocIds: string[] = []) {
  const conversation = {
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    findFirst: jest.fn(),
    updateMany: jest.fn(),
    deleteMany: jest.fn(),
    findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'c1', title: 'New' }),
  };
  const prisma = {
    conversation,
    $transaction: jest.fn((qs: Promise<unknown>[]) => Promise.all(qs)),
  };
  const search = {
    searchableDocuments: jest
      .fn()
      .mockResolvedValue(visibleDocIds.map((id) => ({ id }))),
  };
  return {
    service: new ConversationsService(prisma as never, search as never),
    conversation,
  };
}

describe('ConversationsService', () => {
  it("lists only the caller's conversations, newest first, paged", async () => {
    const { service, conversation } = setup();
    await service.list(user, { page: 3, pageSize: 10 });
    expect(conversation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'u1' },
        orderBy: { updatedAt: 'desc' },
        skip: 20,
        take: 10,
      }),
    );
    expect(conversation.count).toHaveBeenCalledWith({
      where: { userId: 'u1' },
    });
  });

  it("answers 404 when the conversation is not the caller's", async () => {
    const { service, conversation } = setup();
    conversation.findFirst.mockResolvedValue(null);
    await expect(service.get(user, 'c1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(conversation.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'c1', userId: 'u1' } }),
    );
  });

  it('hides citations to documents the user can no longer see', async () => {
    const { service, conversation } = setup(['d-ok']);
    conversation.findFirst.mockResolvedValue({
      id: 'c1',
      messages: [
        { id: 'm1', role: 'USER', content: 'q', citations: null },
        {
          id: 'm2',
          role: 'ASSISTANT',
          content: 'a',
          citations: [citation('d-ok'), citation('d-revoked')],
        },
      ],
    });
    const out = await service.get(user, 'c1');
    expect(out.messages[0].citations).toBeNull();
    expect(out.messages[1].citations).toEqual([citation('d-ok')]);
  });

  it("renames only the caller's conversation", async () => {
    const { service, conversation } = setup();
    conversation.updateMany.mockResolvedValue({ count: 1 });
    await service.rename(user, 'c1', 'Leave');
    expect(conversation.updateMany).toHaveBeenCalledWith({
      where: { id: 'c1', userId: 'u1' },
      data: { title: 'Leave' },
    });
    conversation.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.rename(user, 'c1', 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("deletes only the caller's conversation", async () => {
    const { service, conversation } = setup();
    conversation.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.remove(user, 'c1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(conversation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'c1', userId: 'u1' },
    });
  });
});
