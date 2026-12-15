import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trimUpper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const IFSC_MSG = 'ifsc must be 11 characters: 4 letters, a zero, then 6 letters or digits';

/** REQ-MST-002. Bank, account name and number cannot change later (they name the ERPNext records). */
export class CreateBankAccountDto {
  @ApiProperty({ example: 'HDFC Bank' })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  bankName!: string;
  @ApiProperty({ example: 'HDFC Current A/c', description: 'Name of the ledger in accounting' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,80}$/, { message: 'accountName must be 2–80 characters without < > " \\' })
  accountName!: string;
  @ApiProperty({ example: '50200012345678' })
  @Transform(trim)
  @Matches(/^[0-9]{6,20}$/, { message: 'accountNumber must be 6–20 digits' })
  accountNumber!: string;
  @ApiProperty({ example: 'HDFC0001234' })
  @Transform(trimUpper)
  @Matches(IFSC, { message: IFSC_MSG })
  ifsc!: string;
  @ApiPropertyOptional({ example: 'Ring Road, Surat' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  branch?: string;
  @ApiPropertyOptional({
    description: 'Make this the company default bank account',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateBankAccountDto {
  @ApiPropertyOptional({ example: 'HDFC0001234' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(IFSC, { message: IFSC_MSG })
  ifsc?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) branch?: string;
  @ApiPropertyOptional({
    description: 'true makes it the default; to change the default, set it on another account',
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
  @ApiPropertyOptional({
    description: 'false disables the account (not allowed for the default one)',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** REQ-MST-004: one rule per template, 100% due N days after the invoice date. Name cannot change later. */
export class CreatePaymentTermsDto {
  @ApiProperty({ example: 'Net 30 Days' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,60}$/, { message: 'name must be 2–60 characters without < > " \\' })
  name!: string;
  @ApiProperty({ example: 30, minimum: 0, maximum: 365 })
  @IsInt()
  @Min(0)
  @Max(365)
  creditDays!: number;
  @ApiPropertyOptional({ description: 'Default for customers and suppliers', default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdatePaymentTermsDto {
  @ApiPropertyOptional({ example: 45 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  creditDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
  @ApiPropertyOptional({ description: 'false disables it (not allowed for the default one)' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
