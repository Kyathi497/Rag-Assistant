import { DocStatus } from '@prisma/client';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

/** Body of PATCH /internal/documents/:id/status, sent by the AI service. */
export class UpdateStatusDto {
  /** The document version this report is about. */
  @IsInt()
  @Min(1)
  version!: number;

  @IsEnum([DocStatus.PROCESSING, DocStatus.READY, DocStatus.FAILED])
  status!: DocStatus;

  /** Why it failed. Only used with FAILED. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  error?: string;
}
