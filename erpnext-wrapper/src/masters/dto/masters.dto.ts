import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Full state of one company bank account (REQ-MST-002). The call is an idempotent upsert. */
export class BankAccountDto {
  @ApiProperty({ example: 'HDFC Bank' }) @IsString() @Length(2, 100) bankName!: string;
  @ApiProperty({ example: 'HDFC Current A/c' })
  @Matches(/^[^<>"\\]{2,80}$/)
  accountName!: string;
  @ApiProperty({ example: '50200012345678' }) @Matches(/^[0-9]{6,20}$/) accountNumber!: string;
  @ApiProperty({ example: 'HDFC0001234' }) @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/) ifsc!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) branch?: string | null;
  @ApiProperty() @IsBoolean() isDefault!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
  @ApiPropertyOptional({
    description: 'Ledger name from the last successful sync (renamed if the account name changed)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  erpLedger?: string | null;
  @ApiPropertyOptional({
    description: 'Bank Account name from the last successful sync (renamed if needed)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  erpBankAccount?: string | null;
}

/** Full state of one payment terms template (REQ-MST-004): 100% due creditDays after the invoice date. */
export class PaymentTermsDto {
  @ApiProperty({ example: 'Net 30 Days' }) @Matches(/^[^<>"\\]{2,60}$/) name!: string;
  @ApiProperty({ example: 30 }) @IsInt() @Min(0) @Max(365) creditDays!: number;
  @ApiProperty() @IsBoolean() isDefault!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}

/** Full state of one list entry (REQ-MST-005). */
export class ListEntryDto {
  @ApiProperty({ enum: ['CUSTOMER_GROUP', 'SUPPLIER_GROUP', 'ITEM_GROUP', 'TERRITORY', 'UOM'] })
  @IsIn(['CUSTOMER_GROUP', 'SUPPLIER_GROUP', 'ITEM_GROUP', 'TERRITORY', 'UOM'])
  listType!: string;
  @ApiProperty({ example: 'Wholesale' }) @Matches(/^[^<>"\\/]{1,80}$/) name!: string;
  @ApiPropertyOptional({ example: 'All Customer Groups' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  parentName?: string | null;
  @ApiProperty() @IsBoolean() wholeNumberOnly!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}

class PaymentModesDto {
  @ApiPropertyOptional({ description: 'Ledger for Bank Transfer' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  bankTransfer?: string | null;
  @ApiPropertyOptional({ description: 'Ledger for Cheque' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  cheque?: string | null;
  @ApiPropertyOptional({ description: 'Ledger for UPI' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  upi?: string | null;
}

class SalesDefaultsDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) customerGroup?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) territory?: string | null;
}

/** Company settings (REQ-MST-003, 005; business rules join in MST-006). Cash always uses the company cash ledger. */
export class SettingsDto {
  @ApiPropertyOptional({ type: PaymentModesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PaymentModesDto)
  paymentModes?: PaymentModesDto;
  @ApiPropertyOptional({ type: SalesDefaultsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => SalesDefaultsDto)
  salesDefaults?: SalesDefaultsDto;
}
