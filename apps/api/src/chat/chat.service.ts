import {
  BadGatewayException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { MessageRole, Prisma } from '@prisma/client';
import { AiClient, type ChatTurn } from '../ai/ai-client.service';
import type { AuthUser } from '../auth/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { ChatDto } from './dto/chat.dto';

export interface ChatCitationView {
  number: number;
  documentId: string;
  documentTitle: string;
  fileName: string;
  version: number;
  page: number | null;
  heading: string | null;
  snippet: string;
}

export interface ChatResponse {
  conversationId: string;
  messageId: string;
  answer: string;
  citations: ChatCitationView[];
}

export const NO_DOCUMENTS_ANSWER =
  'There are no documents available to answer from yet.';

/** How many earlier messages the model sees as context. */
export const HISTORY_MESSAGES = 6;
const TITLE_MAX = 60;

export function titleFrom(question: string): string {
  const oneLine = question.replace(/\s+/g, ' ').trim();
  return oneLine.length > TITLE_MAX
    ? `${oneLine.slice(0, TITLE_MAX - 1)}…`
    : oneLine;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly search: SearchService,
    private readonly ai: AiClient,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Answers from the documents this user may see (last indexed version of
   * each) and saves the exchange. With a conversationId the earlier messages
   * are given to the model as context; the conversation must be the user's own.
   * Nothing is saved when the answer fails.
   */
  async ask(user: AuthUser, dto: ChatDto): Promise<ChatResponse> {
    const history = dto.conversationId
      ? await this.loadHistory(user, dto.conversationId)
      : [];

    const { answer, citations } = await this.answer(user, dto, history);

    const saved = await this.prisma.$transaction(async (tx) => {
      const conversationId =
        dto.conversationId ??
        (
          await tx.conversation.create({
            data: { userId: user.id, title: titleFrom(dto.question) },
            select: { id: true },
          })
        ).id;
      await tx.message.create({
        data: {
          conversationId,
          role: MessageRole.USER,
          content: dto.question,
        },
      });
      const reply = await tx.message.create({
        data: {
          conversationId,
          role: MessageRole.ASSISTANT,
          content: answer,
          citations: citations as unknown as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      // Bumps updatedAt so the conversation moves to the top of the list.
      await tx.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });
      return { conversationId, messageId: reply.id };
    });

    return { ...saved, answer, citations };
  }

  private async loadHistory(
    user: AuthUser,
    conversationId: string,
  ): Promise<ChatTurn[]> {
    // Someone else's conversation looks the same as a missing one.
    const conversation = await this.prisma.conversation.findFirst({
      where: { id: conversationId, userId: user.id },
      select: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: HISTORY_MESSAGES,
          select: { role: true, content: true },
        },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    return conversation.messages.reverse().map((m) => ({
      role: m.role === MessageRole.USER ? 'user' : 'assistant',
      content: m.content,
    }));
  }

  private async answer(
    user: AuthUser,
    dto: ChatDto,
    history: ChatTurn[],
  ): Promise<{ answer: string; citations: ChatCitationView[] }> {
    const documents = await this.search.searchableDocuments(user);
    if (documents.length === 0) {
      return { answer: NO_DOCUMENTS_ANSWER, citations: [] };
    }
    const byId = new Map(documents.map((d) => [d.id, d]));

    let result;
    try {
      result = await this.ai.chat(
        dto.question,
        documents.map((d) => ({
          documentId: d.id,
          version: d.indexedVersion,
          title: d.title,
        })),
        dto.topK,
        history,
      );
    } catch (e) {
      this.logger.warn(`Chat failed: ${(e as Error).message}`);
      throw new BadGatewayException('Chat is not available right now');
    }

    return {
      answer: result.answer,
      citations: result.citations.flatMap((c) => {
        const doc = byId.get(c.documentId);
        // Defence in depth: never cite anything outside the list we sent.
        if (!doc || doc.indexedVersion !== c.version) return [];
        return [
          {
            number: c.number,
            documentId: doc.id,
            documentTitle: doc.title,
            fileName: doc.fileName,
            version: c.version,
            page: c.page,
            heading: c.heading,
            snippet: c.snippet,
          },
        ];
      }),
    };
  }
}
