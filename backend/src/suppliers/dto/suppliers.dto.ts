import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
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
  ValidateNested,
} from 'class-validator';
import { ADDRESS_TYPES, AddressInput, type AddressType } from '../../common/party/party-address.dto.js';
import { ContactInput } from '../../common/party/party-contact.dto.js';
import { GST_CATEGORIES, type GstCategory } from '../../common/party/party-rules.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export const SUPPLIER_TYPES = ['COMPANY', 'INDIVIDUAL', 'PARTNERSHIP', 'PROPRIETORSHIP'] as const;
export type SupplierTypeParam = (typeof SUPPLIER_TYPES)[number];

export const MSME_TYPES = ['NONE', 'MICRO', 'SMALL', 'MEDIUM'] as const;
export type MsmeTypeParam = (typeof MSME_TYPES)[number];

const DATE_ONLY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UDYAM = /^UDYAM-[A-Z]{2}-[0-9]{2}-[0-9]{7}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export class TdsLedgerDto {
  @ApiProperty({ example: 'TDS Payable - SKT', description: 'ERPNext ledger for TDS deducted' })
  @Transform(trim)
  @IsString()
  @Length(2, 140)
  tdsPayableLedger!: string;
}

export class CreateSupplierDto {
  @ApiProperty({ example: 'Ramesh Textile Mills Pvt Ltd' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,140}$/, { message: 'name must be 2–140 characters without < > " \\' })
  name!: string;

  @ApiProperty({ enum: SUPPLIER_TYPES, example: 'COMPANY' })
  @IsIn(SUPPLIER_TYPES)
  supplierType!: SupplierTypeParam;

  @ApiProperty({ description: 'Supplier group (SUPPLIER_GROUP list entry)' })
  @IsUUID('4')
  supplierGroupId!: string;

  @ApiProperty({ enum: GST_CATEGORIES, example: 'REGISTERED_REGULAR' })
  @IsIn(GST_CATEGORIES)
  gstCategory!: GstCategory;

  @ApiPropertyOptional({ type: String, nullable: true, example: '24AAACR5055K1ZD' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[0-9A-Z]{15}$/, { message: 'gstin must be 15 letters or digits' })
  gstin?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'AAACR5055K', description: 'Auto-taken from GSTIN if GSTIN is set' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/, { message: 'pan must be 10 characters like ABCDE1234F' })
  pan?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Payment terms template (empty = company default)' })
  @IsOptional()
  @IsUUID('4')
  paymentTermsId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'TDS section (TDS_CATEGORY list entry); requires PAN' })
  @IsOptional()
  @IsUUID('4')
  tdsCategoryId?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  reverseCharge?: boolean;

  @ApiPropertyOptional({ enum: MSME_TYPES, default: 'NONE' })
  @IsOptional()
  @IsIn(MSME_TYPES)
  msmeType?: MsmeTypeParam;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'UDYAM-GJ-22-0012345' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(UDYAM, { message: 'udyamNo must match UDYAM-XX-00-0000000' })
  udyamNo?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1234567A', description: 's.197 lower-deduction certificate number (needs a TDS section; all four certificate fields go together)' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[0-9A-Z\-/]{3,30}$/, { message: 'tdsLowerCertNo must be 3–30 letters, digits, - or /' })
  tdsLowerCertNo?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 0.5, description: 'Rate on the certificate, percent (0–100)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  tdsLowerRate?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-04-01' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'tdsLowerValidFrom must be a date like 2026-04-01' })
  tdsLowerValidFrom?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2027-03-31' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'tdsLowerValidTo must be a date like 2027-03-31' })
  tdsLowerValidTo?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  notes?: string | null;

  @ApiProperty({ type: [AddressInput], description: 'At least one main BILLING address' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => AddressInput)
  addresses!: AddressInput[];

  @ApiPropertyOptional({ type: [ContactInput] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ContactInput)
  contacts?: ContactInput[];
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ example: 'Ramesh Textile Mills Pvt Ltd' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,140}$/, { message: 'name must be 2–140 characters without < > " \\' })
  name?: string;

  @ApiPropertyOptional({ enum: SUPPLIER_TYPES, description: 'Locked once used' })
  @IsOptional()
  @IsIn(SUPPLIER_TYPES)
  supplierType?: SupplierTypeParam;

  @ApiPropertyOptional() @IsOptional() @IsUUID('4') supplierGroupId?: string;

  @ApiPropertyOptional({ enum: GST_CATEGORIES, description: 'Locked once used' })
  @IsOptional()
  @IsIn(GST_CATEGORIES)
  gstCategory?: GstCategory;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Locked once used' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[0-9A-Z]{15}$/, { message: 'gstin must be 15 letters or digits' })
  gstin?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'Locked once used' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/, { message: 'pan must be 10 characters like ABCDE1234F' })
  pan?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsUUID('4') paymentTermsId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsUUID('4') tdsCategoryId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() reverseCharge?: boolean;
  @ApiPropertyOptional({ enum: MSME_TYPES }) @IsOptional() @IsIn(MSME_TYPES) msmeType?: MsmeTypeParam;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(UDYAM, { message: 'udyamNo must match UDYAM-XX-00-0000000' })
  udyamNo?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1234567A', description: 's.197 lower-deduction certificate number (needs a TDS section; all four certificate fields go together)' })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[0-9A-Z\-/]{3,30}$/, { message: 'tdsLowerCertNo must be 3–30 letters, digits, - or /' })
  tdsLowerCertNo?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 0.5, description: 'Rate on the certificate, percent (0–100)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  tdsLowerRate?: number | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-04-01' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'tdsLowerValidFrom must be a date like 2026-04-01' })
  tdsLowerValidFrom?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '2027-03-31' })
  @IsOptional()
  @Matches(DATE_ONLY, { message: 'tdsLowerValidTo must be a date like 2027-03-31' })
  tdsLowerValidTo?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trim) @IsString() @MaxLength(2000) notes?: string | null;
}

export class UpdateSupplierAddressDto {
  @ApiPropertyOptional({ enum: ADDRESS_TYPES }) @IsOptional() @IsIn(ADDRESS_TYPES) addressType?: AddressType;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[^<>"\\]{1,100}$/) addressTitle?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[^<>"\\]{2,140}$/) line1?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trim) @IsString() @MaxLength(140) line2?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[^<>"\\]{2,60}$/) city?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[0-9]{2}$/) stateCode?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[1-9][0-9]{5}$/) pincode?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[^<>"\\]{2,60}$/) country?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trimUpper) @Matches(/^[0-9A-Z]{15}$/) gstin?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPrimary?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class UpdateSupplierContactDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[^<>"\\]{1,60}$/) firstName?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trim) @IsString() @MaxLength(60) lastName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trimLower) @IsEmail() @MaxLength(140) email?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trim) @Matches(/^(\+91[- ]?)?[6-9][0-9]{9}$/) mobile?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trim) @Matches(/^[0-9 +()-]{6,20}$/) phone?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPrimary?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CreateSupplierBankAccountDto {
  @ApiProperty({ example: 'HDFC Bank' }) @Transform(trim) @IsString() @Length(2, 100) bankName!: string;
  @ApiProperty({ example: 'Ramesh Textile Mills' }) @Transform(trim) @IsString() @Length(2, 100) accountHolderName!: string;
  @ApiProperty({ example: '50200098765432' }) @Transform(trim) @Matches(/^[0-9]{9,18}$/, { message: 'accountNumber must be 9–18 digits' }) accountNumber!: string;
  @ApiProperty({ example: 'HDFC0001234' }) @Transform(trimUpper) @Matches(IFSC) ifsc!: string;
  @ApiPropertyOptional({ example: 'Ring Road, Surat' }) @IsOptional() @Transform(trim) @IsString() @MaxLength(100) branch?: string;
  @ApiPropertyOptional({ default: false }) @IsOptional() @IsBoolean() isDefault?: boolean;
}

export class UpdateSupplierBankAccountDto {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 100) bankName?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @Length(2, 100) accountHolderName?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @Matches(/^[0-9]{9,18}$/, { message: 'accountNumber must be 9–18 digits' }) accountNumber?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trimUpper) @Matches(IFSC) ifsc?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @Transform(trim) @IsString() @MaxLength(100) branch?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class ListSuppliersQuery {
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(100) search?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') supplierGroupId?: string;
  @ApiPropertyOptional({ enum: GST_CATEGORIES }) @IsOptional() @IsIn(GST_CATEGORIES) gstCategory?: GstCategory;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') tdsCategoryId?: string;
  @ApiPropertyOptional({ enum: MSME_TYPES }) @IsOptional() @IsIn(MSME_TYPES) msmeType?: MsmeTypeParam;
  @ApiPropertyOptional({ enum: ['true', 'false'] }) @IsOptional() @IsIn(['true', 'false']) active?: 'true' | 'false';
  @ApiPropertyOptional({ enum: ['PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_REQUIRED', 'FAILED'] })
  @IsOptional()
  @IsIn(['PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_REQUIRED', 'FAILED'])
  syncStatus?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @ApiPropertyOptional({ default: 50, maximum: 200 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}
