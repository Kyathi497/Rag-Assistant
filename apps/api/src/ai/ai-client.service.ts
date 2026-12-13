import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface IngestRequest {
  documentId: string;
  version: number;
  storagePath: string;
  mimeType: string;
}

export interface SearchScope {
  documentId: string;
  version: number;
}

export interface SearchHit {
  chunkId: string;
  documentId: string;
  version: number;
  chunkIndex: number;
  content: string;
  page: number | null;
  heading: string | null;
  score: number;
}

export interface ChatCitation {
  number: number;
  chunkId: string;
  documentId: string;
  version: number;
  title: string;
  page: number | null;
  heading: string | null;
  snippet: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatAnswer {
  answer: string;
  citations: ChatCitation[];
}

/** Calls the Python AI service. Every call carries the shared INTERNAL_TOKEN. */
@Injectable()
export class AiClient {
  private readonly logger = new Logger(AiClient.name);
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(config: ConfigService) {
    this.baseUrl = config
      .getOrThrow<string>('AI_SERVICE_URL')
      .replace(/\/+$/, '');
    this.token = config.getOrThrow<string>('INTERNAL_TOKEN');
  }

  /**
   * Asks the AI service to parse, chunk and embed a file. It answers right away
   * (202) and does the work in the background. Throws when it cannot be reached
   * or refuses, so the caller can mark the document FAILED.
   */
  async ingest(req: IngestRequest): Promise<void> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/ingest`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': this.token,
        },
        body: JSON.stringify({
          document_id: req.documentId,
          version: req.version,
          storage_path: req.storagePath,
          mime_type: req.mimeType,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      this.logger.warn(`AI service unreachable: ${String(e)}`);
      throw new Error('The AI service is not reachable');
    }
    if (!res.ok) {
      this.logger.warn(`AI service answered ${res.status} to /ingest`);
      throw new Error(`The AI service refused the file (HTTP ${res.status})`);
    }
  }

  /**
   * Hybrid search over the given document versions only. The caller decides
   * which versions the user may see; the AI service never widens that list.
   */
  async search(
    query: string,
    scopes: SearchScope[],
    topK: number,
  ): Promise<SearchHit[]> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/search`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': this.token,
        },
        body: JSON.stringify({
          query,
          top_k: topK,
          scopes: scopes.map((s) => ({
            document_id: s.documentId,
            version: s.version,
          })),
        }),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (e) {
      this.logger.warn(`AI service unreachable: ${String(e)}`);
      throw new Error('The AI service is not reachable');
    }
    if (!res.ok) {
      this.logger.warn(`AI service answered ${res.status} to /search`);
      throw new Error(`The AI service could not search (HTTP ${res.status})`);
    }
    const body = (await res.json()) as {
      hits: {
        chunk_id: string;
        document_id: string;
        version: number;
        chunk_index: number;
        content: string;
        page: number | null;
        heading: string | null;
        score: number;
      }[];
    };
    return body.hits.map((h) => ({
      chunkId: h.chunk_id,
      documentId: h.document_id,
      version: h.version,
      chunkIndex: h.chunk_index,
      content: h.content,
      page: h.page,
      heading: h.heading,
      score: h.score,
    }));
  }

  /**
   * Asks the AI service to answer a question from the given document versions.
   * It searches them, sends the best chunks to the chat model (Grok) and
   * returns the answer with the sources it cited.
   */
  async chat(
    question: string,
    scopes: (SearchScope & { title: string })[],
    topK: number,
    history: ChatTurn[] = [],
  ): Promise<ChatAnswer> {
    let res: Response;
    try {
      res = await fetch(`${this.baseUrl}/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-token': this.token,
        },
        body: JSON.stringify({
          question,
          top_k: topK,
          history,
          scopes: scopes.map((s) => ({
            document_id: s.documentId,
            version: s.version,
            title: s.title,
          })),
        }),
        signal: AbortSignal.timeout(90_000),
      });
    } catch (e) {
      this.logger.warn(`AI service unreachable: ${String(e)}`);
      throw new Error('The AI service is not reachable');
    }
    if (!res.ok) {
      this.logger.warn(`AI service answered ${res.status} to /chat`);
      throw new Error(`The AI service could not answer (HTTP ${res.status})`);
    }
    const body = (await res.json()) as {
      answer: string;
      citations: {
        number: number;
        chunk_id: string;
        document_id: string;
        version: number;
        title: string;
        page: number | null;
        heading: string | null;
        snippet: string;
      }[];
    };
    return {
      answer: body.answer,
      citations: body.citations.map((c) => ({
        number: c.number,
        chunkId: c.chunk_id,
        documentId: c.document_id,
        version: c.version,
        title: c.title,
        page: c.page,
        heading: c.heading,
        snippet: c.snippet,
      })),
    };
  }
}
