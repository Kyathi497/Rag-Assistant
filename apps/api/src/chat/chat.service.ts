import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { AiClient } from '../ai/ai-client.service';
import type { AuthUser } from '../auth/auth-user';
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
  answer: string;
  citations: ChatCitationView[];
}

export const NO_DOCUMENTS_ANSWER =
  'There are no documents available to answer from yet.';

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly search: SearchService,
    private readonly ai: AiClient,
  ) {}

  /**
   * Answers from the documents this user may see (last indexed version of
   * each). Nothing is saved yet; conversation history comes later.
   */
  async ask(user: AuthUser, dto: ChatDto): Promise<ChatResponse> {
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
