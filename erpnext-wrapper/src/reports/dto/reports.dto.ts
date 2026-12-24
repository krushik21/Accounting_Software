import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, Matches } from 'class-validator';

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

export class MonthQuery {
  @ApiProperty({ example: '2026-12' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'month must be like 2026-12' })
  month!: string;
}
