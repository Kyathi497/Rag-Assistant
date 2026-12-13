import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Body of POST /chat. */
export class ChatDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  question!: string;

  /** Continue this conversation. Leave out to start a new one. */
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  /** How many document chunks to give the model as context. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  topK: number = 5;
}
