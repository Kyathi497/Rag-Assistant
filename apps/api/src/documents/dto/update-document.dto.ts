import { Visibility } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { toIdList } from './create-document.dto';

/** PATCH /documents/:id — send only the fields you want to change. */
export class UpdateDocumentDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsEnum(Visibility)
  visibility?: Visibility;

  /** null removes the department (not allowed while visibility is DEPARTMENT). */
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsUUID()
  departmentId?: string | null;

  /** Replaces the whole list of granted users. [] removes every grant. */
  @Transform(toIdList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  userIds?: string[];
}
