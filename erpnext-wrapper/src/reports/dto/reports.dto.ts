import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString } from 'class-validator';

export class AccountingReportQuery {
  @ApiProperty({ example: '2026-04-01' })
  @IsDateString()
  fromDate!: string;

  @ApiProperty({ example: '2027-03-31' })
  @IsDateString()
  toDate!: string;

  @ApiPropertyOptional({ example: 'Supplier' })
  @IsOptional()
  @IsString()
  partyType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  party?: string;
}
