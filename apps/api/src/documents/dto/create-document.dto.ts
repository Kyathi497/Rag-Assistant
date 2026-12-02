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
} from 'class-validator';

/** Empty multipart fields arrive as "" — treat them as "not sent". */
export const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' ? undefined : value;

/**
 * userIds can arrive as a JSON array ('["id1","id2"]'), a comma-separated
 * string ('id1,id2'), repeated multipart fields, or a real array (JSON body).
 */
export const toIdList = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return value;
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const s = value.trim();
    if (s.startsWith('[')) {
      try {
        return JSON.parse(s);
      } catch {
        return value; // IsArray will reject it
      }
    }
    return s
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }
  return value;
};

/** Text fields sent with the file in POST /documents (multipart/form-data). */
export class CreateDocumentDto {
  /** Defaults to the file name without its extension. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  /** Defaults to DEPARTMENT. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsEnum(Visibility)
  visibility?: Visibility;

  /** Defaults to the uploader's department. */
  @Transform(emptyToUndefined)
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  /** Users given access on top of the visibility rule. */
  @Transform(toIdList)
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  userIds?: string[];
}
