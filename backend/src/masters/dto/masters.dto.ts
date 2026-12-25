import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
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

/** REQ-MST-002. */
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

/**
 * Owner rule 2026-12-15: every field can change until the account is used by a payment or entry;
 * after that bank name, account name and account number are locked (IFSC and branch stay editable).
 */
export class UpdateBankAccountDto {
  @ApiPropertyOptional({ example: 'HDFC Bank', description: 'Only while the account is unused' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  bankName?: string;
  @ApiPropertyOptional({
    example: 'HDFC Current A/c',
    description: 'Only while the account is unused',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,80}$/, { message: 'accountName must be 2–80 characters without < > " \\' })
  accountName?: string;
  @ApiPropertyOptional({
    example: '50200012345678',
    description: 'Only while the account is unused',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[0-9]{6,20}$/, { message: 'accountNumber must be 6–20 digits' })
  accountNumber?: string;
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
  @ApiPropertyOptional({ example: 2, description: 'Cash discount for paying early, percent. With discountDays' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(20)
  discountPercent?: number | null;
  @ApiPropertyOptional({ example: 10, description: 'Pay within this many days of the invoice to get the discount' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  discountDays?: number | null;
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
  @ApiPropertyOptional({ example: 2, nullable: true, description: 'null removes the cash discount' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(20)
  discountPercent?: number | null;
  @ApiPropertyOptional({ example: 10, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(365)
  discountDays?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
  @ApiPropertyOptional({ description: 'false disables it (not allowed for the default one)' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** REQ-MST-005 lists sent to accounting in this part. WAREHOUSE stays in our app (ADR-017); TDS_CATEGORY comes with MST-009. */
export const LIST_TYPES = [
  'CUSTOMER_GROUP',
  'SUPPLIER_GROUP',
  'ITEM_GROUP',
  'TERRITORY',
  'UOM',
  'WAREHOUSE',
] as const;
export type ListTypeParam = (typeof LIST_TYPES)[number];

export class CreateListEntryDto {
  @ApiProperty({ example: 'Wholesale' })
  @Transform(trim)
  @Matches(/^[^<>"\\/]{1,80}$/, { message: 'name must be 1–80 characters without < > " \\ /' })
  name!: string;
  @ApiPropertyOptional({
    description: 'Units only: quantities must be whole numbers (e.g. Roll, Piece)',
  })
  @IsOptional()
  @IsBoolean()
  wholeNumberOnly?: boolean;
}

export class UpdateListEntryDto {
  @ApiPropertyOptional({ description: 'Only for an entry that failed to reach accounting' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\/]{1,80}$/, { message: 'name must be 1–80 characters without < > " \\ /' })
  name?: string;
  @ApiPropertyOptional({ description: 'Units only' })
  @IsOptional()
  @IsBoolean()
  wholeNumberOnly?: boolean;
  @ApiPropertyOptional({
    description: 'false disables it (not allowed while it is a sales default)',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** REQ-MST-003, 005..008: payment modes, sales defaults, business rules, T&C, and print details. Omitted fields keep their value. */
export class UpdateSettingsDto {
  @ApiPropertyOptional({ description: 'Bank account behind "Bank Transfer" (NEFT/RTGS/IMPS)' })
  @IsOptional()
  @IsUUID('4')
  bankTransferAccountId?: string;
  @ApiPropertyOptional({ description: 'Bank account behind "Cheque"' })
  @IsOptional()
  @IsUUID('4')
  chequeAccountId?: string;
  @ApiPropertyOptional({ description: 'Bank account behind "UPI"' })
  @IsOptional()
  @IsUUID('4')
  upiAccountId?: string;
  @ApiPropertyOptional({ description: 'Customer group used when a customer has none' })
  @IsOptional()
  @IsUUID('4')
  defaultCustomerGroupId?: string;
  @ApiPropertyOptional({ description: 'Territory used when a customer has none' })
  @IsOptional()
  @IsUUID('4')
  defaultTerritoryId?: string;
  @ApiPropertyOptional({ description: 'REQ-MST-006 / Q-021: require PO before Purchase Invoice', example: false })
  @IsOptional()
  @IsBoolean()
  poRequiredForPurchaseInvoice?: boolean;
  @ApiPropertyOptional({ description: 'REQ-MST-006 / Q-022: require SO before Sales Invoice', example: false })
  @IsOptional()
  @IsBoolean()
  soRequiredForSalesInvoice?: boolean;
  @ApiPropertyOptional({ description: 'REQ-MST-006 / Q-023: supplier bill number unique per supplier', example: true })
  @IsOptional()
  @IsBoolean()
  supplierBillNoUnique?: boolean;
  @ApiPropertyOptional({ description: 'REQ-MST-006: round off GST per tax component (recommended false)', example: false })
  @IsOptional()
  @IsBoolean()
  gstRoundOffPerComponent?: boolean;
  @ApiPropertyOptional({ description: 'Q-024: may stock go below zero (deliveries and purchase returns beyond the balance)? Default no', example: false })
  @IsOptional()
  @IsBoolean()
  negativeStockAllowed?: boolean;
  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-11-30', description: 'Books are locked up to and including this date: nothing dated on or before it can be added or cancelled (null clears)' })
  @IsOptional()
  @IsDateString()
  booksLockedUntil?: string | null;
  @ApiPropertyOptional({ description: 'How far (in percent) a supplier bill line may exceed the received or ordered quantity; 0 = not at all', example: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  billQtyTolerancePercent?: number;
  @ApiPropertyOptional({ description: 'How far (in percent) a purchase receipt may exceed the ordered quantity; 0 = not at all', example: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  receiptQtyTolerancePercent?: number;
  @ApiPropertyOptional({ description: 'How far (in percent) a delivery note may exceed the ordered quantity; 0 = not at all', example: 0 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  deliveryQtyTolerancePercent?: number;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'REQ-MST-007: standard terms and conditions printed on invoices (null clears)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(5000)
  termsAndConditions?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: 'UDYAM-GJ-22-0012345', description: 'REQ-MST-008: MSME Udyam registration number (null clears)' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/, {
    message: 'msmeUdyamNo must match UDYAM-XX-00-0000000',
  })
  msmeUdyamNo?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: 'AD240326001234A', description: 'REQ-MST-008: GST LUT number (null clears)' })
  @IsOptional()
  @Transform(trimUpper)
  @IsString()
  @MaxLength(40)
  lutNo?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'REQ-MST-008: bank account printed on GST invoices (null clears)' })
  @IsOptional()
  @IsUUID('4')
  printBankAccountId?: string | null;
}
