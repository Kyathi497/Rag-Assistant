import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface IngestRequest {
  documentId: string;
  version: number;
  storagePath: string;
  mimeType: string;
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
}
