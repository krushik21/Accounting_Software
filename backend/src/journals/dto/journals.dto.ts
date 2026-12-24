import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LARGEST = 999_999_999_999.99;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const JOURNAL_KINDS = ['JOURNAL', 'CONTRA', 'DEPRECIATION', 'OPENING', 'GST_PAYMENT'] as const;
export type Kind = (typeof JOURNAL_KINDS)[number];

export class JournalLineDto {
  @ApiProperty({ example: 'Salary - NFT' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  account!: string;

  @ApiPropertyOptional({ example: 40000, description: 'Give debit or credit, not both' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(LARGEST)
  debit?: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(LARGEST)
  credit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class JournalFieldsDto {
  @ApiProperty({ example: '2026-12-24' })
  @Matches(DATE, { message: 'postingDate must be YYYY-MM-DD' })
  @IsDateString()
  postingDate!: string;

  @ApiProperty({ enum: JOURNAL_KINDS })
  @IsIn(JOURNAL_KINDS)
  kind!: Kind;

  @ApiProperty({ example: 'December salary' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  narration!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DATE, { message: 'referenceDate must be YYYY-MM-DD' })
  @IsDateString()
  referenceDate?: string;

  @ApiProperty({
    type: [JournalLineDto],
    description: 'Two or more; an opening entry may give one, the other side is added',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => JournalLineDto)
  lines!: JournalLineDto[];
}

export class CreateJournalDto extends JournalFieldsDto {
  @ApiProperty({ description: 'Made by the caller; sending it again returns the same entry' })
  @IsUUID()
  clientRequestId!: string;
}

export class VersionDto {
  @ApiProperty({ example: 1, description: 'The version you are changing' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}

export class UpdateJournalDto extends JournalFieldsDto {
  @ApiProperty({ example: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version!: number;
}

export class CancelJournalDto extends VersionDto {
  @ApiProperty({ example: 'Entered twice' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;
}

export class ReverseJournalDto {
  @ApiProperty()
  @IsUUID()
  clientRequestId!: string;

  @ApiProperty({ example: '2026-12-24' })
  @Matches(DATE, { message: 'date must be YYYY-MM-DD' })
  @IsDateString()
  date!: string;
}

export class JournalListQuery {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 20, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @ApiPropertyOptional({ description: 'Part of the number or the note' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['DRAFT', 'SUBMITTED', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'SUBMITTED', 'CANCELLED'])
  status?: 'DRAFT' | 'SUBMITTED' | 'CANCELLED';

  @ApiPropertyOptional({ enum: JOURNAL_KINDS })
  @IsOptional()
  @IsIn(JOURNAL_KINDS)
  kind?: Kind;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ description: 'Only entries with a line on this account' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  account?: string;
}
