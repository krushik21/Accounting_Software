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
import {
  CUSTOMER_TDS_SECTIONS,
  TCS_SECTIONS,
  type CustomerTdsSection,
  type TcsSection,
} from '../../common/tax/tax-rules.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export const CUSTOMER_TYPES = ['COMPANY', 'INDIVIDUAL', 'PARTNERSHIP', 'PROPRIETORSHIP'] as const;
export type CustomerTypeParam = (typeof CUSTOMER_TYPES)[number];

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const BANK_ACCOUNT = /^[0-9]{9,18}$/;

export class CreateCustomerDto {
  @ApiProperty({ example: 'Meera Garments Pvt Ltd' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,140}$/, { message: 'name must be 2–140 characters without < > " \\' })
  name!: string;

  @ApiProperty({ enum: CUSTOMER_TYPES, example: 'COMPANY' })
  @IsIn(CUSTOMER_TYPES)
  customerType!: CustomerTypeParam;

  @ApiPropertyOptional({ description: 'Customer group (CUSTOMER_GROUP list entry; defaults to company setting)' })
  @IsOptional()
  @IsUUID('4')
  customerGroupId?: string;

  @ApiPropertyOptional({ description: 'Territory (TERRITORY list entry; defaults to company setting)' })
  @IsOptional()
  @IsUUID('4')
  territoryId?: string;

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

  @ApiPropertyOptional({ type: Number, nullable: true, example: 500000, description: 'Optional credit limit in INR' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  creditLimit?: number | null;

  @ApiPropertyOptional({ default: false, description: 'We collect TCS from this customer (s.206C). Goods sales TCS s.206C(1H) ended 1 Apr 2025; use only for items like scrap. The app records the setting and warns on invoices; it does not compute TCS yet' })
  @IsOptional()
  @IsBoolean()
  tcsApplicable?: boolean;

  @ApiPropertyOptional({ enum: TCS_SECTIONS, nullable: true, description: 'Required when tcsApplicable' })
  @IsOptional()
  @IsIn(TCS_SECTIONS)
  tcsSection?: TcsSection | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1, description: 'TCS rate in percent (0–20); required when tcsApplicable' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  tcsRate?: number | null;

  @ApiPropertyOptional({ default: false, description: 'This customer deducts TDS (e.g. 194Q, 194C) from what they pay us' })
  @IsOptional()
  @IsBoolean()
  deductsTds?: boolean;

  @ApiPropertyOptional({ enum: CUSTOMER_TDS_SECTIONS, nullable: true, description: 'Required when deductsTds' })
  @IsOptional()
  @IsIn(CUSTOMER_TDS_SECTIONS)
  deductsTdsSection?: CustomerTdsSection | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @ApiProperty({ type: [AddressInput] })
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

export class UpdateCustomerDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,140}$/)
  name?: string;

  @ApiPropertyOptional({ enum: CUSTOMER_TYPES })
  @IsOptional()
  @IsIn(CUSTOMER_TYPES)
  customerType?: CustomerTypeParam;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  customerGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  territoryId?: string;

  @ApiPropertyOptional({ enum: GST_CATEGORIES })
  @IsOptional()
  @IsIn(GST_CATEGORIES)
  gstCategory?: GstCategory;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[0-9A-Z]{15}$/)
  gstin?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/)
  pan?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID('4')
  paymentTermsId?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  creditLimit?: number | null;

  @ApiPropertyOptional({ default: false, description: 'We collect TCS from this customer (s.206C). Goods sales TCS s.206C(1H) ended 1 Apr 2025; use only for items like scrap. The app records the setting and warns on invoices; it does not compute TCS yet' })
  @IsOptional()
  @IsBoolean()
  tcsApplicable?: boolean;

  @ApiPropertyOptional({ enum: TCS_SECTIONS, nullable: true, description: 'Required when tcsApplicable' })
  @IsOptional()
  @IsIn(TCS_SECTIONS)
  tcsSection?: TcsSection | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1, description: 'TCS rate in percent (0–20); required when tcsApplicable' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(20)
  tcsRate?: number | null;

  @ApiPropertyOptional({ default: false, description: 'This customer deducts TDS (e.g. 194Q, 194C) from what they pay us' })
  @IsOptional()
  @IsBoolean()
  deductsTds?: boolean;

  @ApiPropertyOptional({ enum: CUSTOMER_TDS_SECTIONS, nullable: true, description: 'Required when deductsTds' })
  @IsOptional()
  @IsIn(CUSTOMER_TDS_SECTIONS)
  deductsTdsSection?: CustomerTdsSection | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class UpdateCustomerAddressDto {
  @ApiPropertyOptional({ enum: ADDRESS_TYPES })
  @IsOptional()
  @IsIn(ADDRESS_TYPES)
  addressType?: AddressType;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 140)
  addressTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  line1?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  line2?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @Matches(/^[0-9]{2}$/, { message: 'stateCode must be the 2-digit GST state code' })
  stateCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @Matches(/^[1-9][0-9]{5}$/, { message: 'pincode must be 6 digits' })
  pincode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 80)
  country?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[0-9A-Z]{15}$/)
  gstin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCustomerContactDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 80)
  firstName?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  lastName?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsEmail({}, { message: 'email is not a valid email address' })
  @MaxLength(140)
  email?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @Matches(/^(\+91[- ]?)?[6-9][0-9]{9}$/, { message: 'mobile must be a 10-digit mobile number' })
  mobile?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[0-9+\- ()]{6,20}$/, { message: 'phone must be 6–20 digits (spaces, +, - allowed)' })
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCustomerBankAccountDto {
  @ApiProperty({ example: 'HDFC Bank' })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  bankName!: string;

  @ApiProperty({ example: 'Meera Garments Pvt Ltd' })
  @Transform(trim)
  @IsString()
  @Length(2, 140)
  accountHolderName!: string;

  @ApiProperty({ example: '50200012345678' })
  @Transform(trim)
  @Matches(BANK_ACCOUNT, { message: 'accountNumber must be 9–18 digits' })
  accountNumber!: string;

  @ApiProperty({ example: 'HDFC0001234' })
  @Transform(trimUpper)
  @Matches(IFSC, { message: 'ifsc must be 11 characters like HDFC0001234' })
  ifsc!: string;

  @ApiPropertyOptional({ type: String, nullable: true, example: 'Ring Road Surat' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(140)
  branch?: string | null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateCustomerBankAccountDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  bankName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(2, 140)
  accountHolderName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @Matches(BANK_ACCOUNT, { message: 'accountNumber must be 9–18 digits' })
  accountNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimUpper)
  @Matches(IFSC)
  ifsc?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(140)
  branch?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListCustomersQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  customerGroupId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  territoryId?: string;

  @ApiPropertyOptional({ enum: GST_CATEGORIES })
  @IsOptional()
  @IsIn(GST_CATEGORIES)
  gstCategory?: GstCategory;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  active?: 'true' | 'false';

  @ApiPropertyOptional({ enum: ['PENDING', 'IN_PROGRESS', 'SUCCESS', 'FAILED', 'RETRY_REQUIRED'] })
  @IsOptional()
  @IsIn(['PENDING', 'IN_PROGRESS', 'SUCCESS', 'FAILED', 'RETRY_REQUIRED'])
  syncStatus?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}
