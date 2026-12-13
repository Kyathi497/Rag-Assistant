import { Injectable, NotFoundException } from '@nestjs/common';
import { MessageRole } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user';
import type { ChatCitationView } from '../chat/chat.service';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { ListConversationsDto } from './dto/list-conversations.dto';

/**
 * A user's own chat history. Every query is scoped to the caller, and another
 * user's conversation answers 404 exactly like a missing one.
 */
@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly search: SearchService,
  ) {}

  async list(user: AuthUser, dto: ListConversationsDto) {
    const where = { userId: user.id };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.conversation.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (dto.page - 1) * dto.pageSize,
        take: dto.pageSize,
        select: { id: true, title: true, createdAt: true, updatedAt: true },
      }),
      this.prisma.conversation.count({ where }),
    ]);
    return { items, total, page: dto.page, pageSize: dto.pageSize };
  }

  async get(user: AuthUser, id: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, userId: user.id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');

    // Access may have changed since the answer was given. Citations carry
    // document text, so hide those the user can no longer see.
    const visible = new Set(
      (await this.search.searchableDocuments(user)).map((d) => d.id),
    );
    return {
      ...conversation,
      messages: conversation.messages.map((m) => ({
        ...m,
        citations:
          m.role === MessageRole.ASSISTANT
            ? ((m.citations as ChatCitationView[] | null) ?? []).filter((c) =>
                visible.has(c.documentId),
              )
            : null,
      })),
    };
  }

  async rename(user: AuthUser, id: string, title: string) {
    // updateMany so the owner check and the write are one statement.
    const { count } = await this.prisma.conversation.updateMany({
      where: { id, userId: user.id },
      data: { title },
    });
    if (count === 0) throw new NotFoundException('Conversation not found');
    return this.prisma.conversation.findUniqueOrThrow({
      where: { id },
      select: { id: true, title: true, createdAt: true, updatedAt: true },
    });
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    // Messages go with it (onDelete: Cascade).
    const { count } = await this.prisma.conversation.deleteMany({
      where: { id, userId: user.id },
    });
    if (count === 0) throw new NotFoundException('Conversation not found');
  }
}
