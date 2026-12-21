import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

/** Which ERPNext draft to remove. Only drafts (docstatus 0) can be removed; posted ones are cancelled. */
export class DiscardDraftDto {
  @ApiProperty({ example: 'ACC-SINV-2026-00001' })
  @IsString()
  @MinLength(1)
  erpName!: string;
}
