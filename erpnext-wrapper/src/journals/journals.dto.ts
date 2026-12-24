import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class JournalLineDto {
  @ApiProperty({ example: 'Salary - NFT' })
  @IsString()
  account!: string;

  @ApiProperty({ example: 40000 })
  @IsNumber()
  @Min(0)
  debit!: number;

  @ApiProperty({ example: 0 })
  @IsNumber()
  @Min(0)
  credit!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;
}

export class JournalDto {
  @ApiPropertyOptional({ description: 'The entry in the books, once known' })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty({ example: 'JV-0001' })
  @IsString()
  code!: string;

  @ApiProperty({ example: '2026-12-24' })
  @Matches(DATE)
  postingDate!: string;

  @ApiProperty({ enum: ['JOURNAL', 'CONTRA', 'DEPRECIATION', 'OPENING', 'GST_PAYMENT'] })
  @IsIn(['JOURNAL', 'CONTRA', 'DEPRECIATION', 'OPENING', 'GST_PAYMENT'])
  kind!: 'JOURNAL' | 'CONTRA' | 'DEPRECIATION' | 'OPENING' | 'GST_PAYMENT';

  @ApiProperty({ example: 'December salary' })
  @IsString()
  narration!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  referenceNo?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DATE)
  referenceDate?: string | null;

  @ApiProperty({ enum: ['SUBMITTED', 'CANCELLED'] })
  @IsIn(['SUBMITTED', 'CANCELLED'])
  status!: 'SUBMITTED' | 'CANCELLED';

  @ApiPropertyOptional({ description: 'The entry this one reverses' })
  @IsOptional()
  @IsString()
  reversalOf?: string | null;

  @ApiProperty({ type: [JournalLineDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines!: JournalLineDto[];
}
