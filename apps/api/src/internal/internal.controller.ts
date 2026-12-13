import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { DocumentsService } from '../documents/documents.service';
import { UpdateStatusDto } from './dto/update-status.dto';
import { InternalTokenGuard } from './internal-token.guard';

/** Routes for the AI service only. No user login; the shared token is checked instead. */
@Public()
@UseGuards(InternalTokenGuard)
@Controller('internal')
export class InternalController {
  constructor(private readonly documents: DocumentsService) {}

  @Patch('documents/:id/status')
  @HttpCode(204)
  async updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStatusDto,
  ): Promise<void> {
    await this.documents.applyIngestStatus(id, dto);
  }
}
