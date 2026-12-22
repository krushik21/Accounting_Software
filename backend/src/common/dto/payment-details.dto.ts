import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * How a payment or receipt was made: the part that can still be corrected when accounting
 * refused it (the amount and what it settles stay as they are; to change those, cancel it).
 */
export class FixPaymentDetailsDto {
  @ApiProperty({ enum: ['Cash', 'Bank Transfer', 'Cheque', 'UPI'], example: 'Bank Transfer' })
  @IsIn(['Cash', 'Bank Transfer', 'Cheque', 'UPI'])
  modeOfPayment!: string;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Required unless Cash' })
  @IsOptional()
  @IsUUID('4')
  bankAccountId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'UTR654321' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  referenceNo?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-12-16' })
  @IsOptional()
  @IsDateString()
  referenceDate?: string | null;
}
