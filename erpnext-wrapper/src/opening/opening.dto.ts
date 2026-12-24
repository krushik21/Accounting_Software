import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNumber, IsOptional, IsString } from 'class-validator';

export class OpeningBalanceDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty({ example: 'OB-0001' })
  @IsString()
  code!: string;

  @ApiProperty({ example: '2026-04-01' })
  @IsString()
  asOnDate!: string;

  @ApiPropertyOptional({ description: 'The value of opening stock (no quantities)' })
  @IsOptional()
  @IsBoolean()
  stock?: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'Bank ledger; empty = cash' })
  @IsOptional()
  @IsString()
  bankLedger?: string | null;

  @ApiProperty({ example: 150000, description: 'Negative = overdrawn' })
  @IsNumber()
  amount!: number;

  @ApiProperty({ enum: ['SUBMITTED', 'CANCELLED'] })
  @IsIn(['SUBMITTED', 'CANCELLED'])
  status!: 'SUBMITTED' | 'CANCELLED';
}
