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

class BusinessRulesDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() poRequiredForPurchaseInvoice?: boolean | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() soRequiredForSalesInvoice?: boolean | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() supplierBillNoUnique?: boolean | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() gstRoundOffPerComponent?: boolean | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() perpetualInventoryOff?: boolean;
}

class PrintBankDetailsDto {
  @ApiProperty() @IsString() @MaxLength(100) bankName!: string;
  @ApiProperty() @IsString() @MaxLength(100) accountName!: string;
  @ApiProperty() @IsString() @MaxLength(30) accountNumber!: string;
  @ApiProperty() @IsString() @MaxLength(20) ifsc!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) branch?: string | null;
}

class PrintDetailsDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) msmeUdyamNo?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) lutNo?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) logoFile?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() signatureEnabled?: boolean;
  @ApiPropertyOptional({ type: PrintBankDetailsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PrintBankDetailsDto)
  bankDetails?: PrintBankDetailsDto | null;
}

/** Company settings (REQ-MST-003, 005, 006, 007, 008). Cash always uses the company cash ledger. */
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
  @ApiPropertyOptional({ type: BusinessRulesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => BusinessRulesDto)
  businessRules?: BusinessRulesDto;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(5000) termsAndConditions?: string | null;
  @ApiPropertyOptional({ type: PrintDetailsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PrintDetailsDto)
  printDetails?: PrintDetailsDto;
}

/** Upload a PNG/JPG print asset (logo or signature) into ERPNext's File store (REQ-MST-008). */
export class UploadPrintFileDto {
  @ApiProperty({ example: 'company-logo.png' })
  @IsString()
  @Length(1, 140)
  fileName!: string;
  @ApiProperty({ enum: ['image/png', 'image/jpeg'] })
  @IsIn(['image/png', 'image/jpeg'])
  mimeType!: 'image/png' | 'image/jpeg';
  @ApiProperty({ description: 'Base64-encoded image bytes' })
  @IsString()
  @Length(1, 3_000_000)
  contentBase64!: string;
}
