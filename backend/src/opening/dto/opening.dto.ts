import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  NotEquals,
} from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONEY = { maxDecimalPlaces: 2 };
const LIMIT = 999_999_999.99;

class OpeningBillDto {
  @ApiProperty({ example: 'OLD-112', description: 'The bill number in the old books' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  billNo!: string;

  @ApiProperty({ example: '2026-02-10' })
  @Matches(DATE, { message: 'billDate must be YYYY-MM-DD' })
  @IsDateString()
  billDate!: string;

  @ApiPropertyOptional({ example: '2026-03-12', description: 'Empty = the bill date' })
  @IsOptional()
  @Matches(DATE, { message: 'dueDate must be YYYY-MM-DD' })
  @IsDateString()
  dueDate?: string;

  @ApiProperty({ example: 40000, description: 'What is still unpaid' })
  @IsNumber(MONEY)
  @Min(0.01)
  @Max(LIMIT)
  amount!: number;
}

export class OpeningReceivableDto extends OpeningBillDto {
  @ApiProperty()
  @IsUUID()
  customerId!: string;
}

export class OpeningPayableDto extends OpeningBillDto {
  @ApiProperty()
  @IsUUID()
  supplierId!: string;
}

export class OpeningCashBankDto {
  @ApiPropertyOptional({ nullable: true, description: 'Company bank account; empty = cash' })
  @IsOptional()
  @IsUUID()
  bankAccountId?: string | null;

  @ApiProperty({ example: 150000, description: 'Negative for an overdrawn bank account' })
  @IsNumber(MONEY)
  @NotEquals(0)
  @Min(-LIMIT)
  @Max(LIMIT)
  amount!: number;

  @ApiProperty({ example: '2026-04-01' })
  @Matches(DATE, { message: 'asOnDate must be YYYY-MM-DD' })
  @IsDateString()
  asOnDate!: string;
}
