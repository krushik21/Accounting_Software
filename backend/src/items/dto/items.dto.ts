import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ALL_GST_RATES } from '../item-rules.js';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const TEXT = /^[^<>"\\]{1,140}$/;

// ---------------- variant options (REQ-ITM-003) ----------------

export class AttributeValueDto {
  @ApiProperty({ example: 'Red' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{1,60}$/, { message: 'value must be 1–60 characters without < > " \\' })
  value!: string;
  @ApiProperty({ example: 'RED', description: 'Short form added to variant codes' })
  @Transform(trimUpper)
  @Matches(/^[A-Z0-9]{1,10}$/, { message: 'abbreviation must be 1–10 letters or digits' })
  abbreviation!: string;
}

export class CreateAttributeDto {
  @ApiProperty({ example: 'Colour' })
  @Transform(trim)
  @Matches(/^[^<>"\\/]{1,60}$/, { message: 'name must be 1–60 characters without < > " \\ /' })
  name!: string;
  @ApiPropertyOptional({ type: [AttributeValueDto], description: 'Values of a non-numeric option' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => AttributeValueDto)
  values?: AttributeValueDto[];
  @ApiPropertyOptional({
    description: 'A number range instead of values (e.g. Width)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isNumeric?: boolean;
  @ApiPropertyOptional({ example: 44 }) @IsOptional() @IsNumber() @Min(0) fromRange?: number;
  @ApiPropertyOptional({ example: 60 }) @IsOptional() @IsNumber() @Min(0) toRange?: number;
  @ApiPropertyOptional({ example: 2 }) @IsOptional() @IsNumber() @Min(0.001) increment?: number;
}

export class RenameValueDto {
  @ApiProperty({ example: 'Red' }) @Transform(trim) @IsString() value!: string;
  @ApiProperty({ example: 'Dark Red' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{1,60}$/, { message: 'newValue must be 1–60 characters without < > " \\' })
  newValue!: string;
}

export class UpdateAttributeDto {
  @ApiPropertyOptional({ type: [AttributeValueDto], description: 'Values to add' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => AttributeValueDto)
  addValues?: AttributeValueDto[];
  @ApiPropertyOptional({
    type: [RenameValueDto],
    description: 'Rename a value (only while no variant uses it)',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RenameValueDto)
  renameValues?: RenameValueDto[];
  @ApiPropertyOptional({ description: 'Numeric options: only while no variant uses the option' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  fromRange?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) toRange?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0.001) increment?: number;
  @ApiPropertyOptional({ description: 'false disables the option (no new main items can use it)' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ---------------- HSN / SAC (REQ-ITM-006) ----------------

export const GST_RATES = ALL_GST_RATES;
export const GST_TREATMENTS = ['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST'] as const;

export class RateRowDto {
  @ApiProperty({ example: '2025-09-22', description: 'First bill date this rate applies to' })
  @IsDateString({ strict: true }, { message: 'validFrom must be a date (YYYY-MM-DD)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'validFrom must be a date (YYYY-MM-DD)' })
  validFrom!: string;
  @ApiPropertyOptional({
    example: 0,
    description: 'Lowest net (before-GST) rate per stock unit this row applies to',
    default: 0,
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minNetRate?: number;
  @ApiPropertyOptional({ type: Number, nullable: true,
    example: 2500,
    description: 'Highest net rate per stock unit (both ends included); empty = no limit',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  maxNetRate?: number | null;
  @ApiProperty({ example: 5, enum: GST_RATES })
  @IsIn(GST_RATES, { message: `gstRate must be one of ${GST_RATES.join(', ')}` })
  gstRate!: number;
  @ApiProperty({ example: 'TAXABLE', enum: GST_TREATMENTS })
  @IsIn(GST_TREATMENTS)
  gstTreatment!: (typeof GST_TREATMENTS)[number];
}

export class CreateHsnCodeDto {
  @ApiProperty({
    example: '620520',
    description: '6 or 8 digits; SAC codes (services) start with 99',
  })
  @Transform(trim)
  @Matches(/^([0-9]{6}|[0-9]{8})$/, { message: 'code must be 6 or 8 digits' })
  code!: string;
  @ApiPropertyOptional({
    example: 'Men’s or boys’ shirts of cotton',
    description: 'Default: the description in the shared HSN/SAC list',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,300}$/, {
    message: 'description must be 2–300 characters without < > " \\',
  })
  description?: string;
  @ApiPropertyOptional({ type: [RateRowDto], description: 'First GST rate rows' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RateRowDto)
  rates?: RateRowDto[];
}

export class UpdateHsnCodeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,300}$/, {
    message: 'description must be 2–300 characters without < > " \\',
  })
  description?: string;
  @ApiPropertyOptional({
    description: 'false disables the code (only when no active item uses it)',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ---------------- items (REQ-ITM-001, 002, 004, 005, 007, 008, 009) ----------------

export class ItemUnitDto {
  @ApiProperty({ description: 'A unit (UOM list entry), e.g. Roll' }) @IsUUID('4') uomId!: string;
  @ApiPropertyOptional({ example: 10, description: 'Stock units in one of this unit (fixed)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0.000001)
  conversionFactor?: number;
  @ApiPropertyOptional({
    description:
      'true: the quantity in stock units is entered on each document (rolls of varying length)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isVariable?: boolean;
}

export class CreateItemDto {
  @ApiPropertyOptional({
    example: 'SHIRT-CTN',
    description: 'Optional; auto-generated as ITEM-XXXX when omitted',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim().toUpperCase();
    return trimmed === '' ? undefined : trimmed;
  })
  @Matches(/^[A-Z0-9][A-Z0-9-]{0,39}$/, {
    message:
      'itemCode must be up to 40 capital letters, digits or - (starting with a letter or digit)',
  })
  itemCode?: string;
  @ApiProperty({ example: 'Cotton Shirt' })
  @Transform(trim)
  @Matches(TEXT, { message: 'itemName must be 1–140 characters without < > " \\' })
  itemName!: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;
  @ApiProperty({ enum: ['GOODS', 'SERVICE'], example: 'GOODS' })
  @IsIn(['GOODS', 'SERVICE'])
  itemType!: 'GOODS' | 'SERVICE';
  @ApiProperty({ description: 'Item group (ITEM_GROUP list entry)' })
  @IsUUID('4')
  itemGroupId!: string;
  @ApiPropertyOptional({
    description:
      'Unit stock is counted in (UOM list entry). Required for goods; services default to Nos.',
  })
  @IsOptional()
  @IsUUID('4')
  stockUomId?: string;
  @ApiProperty({ description: 'HSN code (goods) or SAC code (services)' })
  @IsUUID('4')
  hsnCodeId!: string;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() canBuy?: boolean;
  @ApiPropertyOptional({ default: false, description: 'Input tax credit blocked under s.17(5)' })
  @IsOptional()
  @IsBoolean()
  itcBlocked?: boolean;
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() canSell?: boolean;
  @ApiPropertyOptional({
    type: [String],
    description: 'Main item: the options its variants are made from (in code order)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsUUID('4', { each: true })
  attributeIds?: string[];
  @ApiPropertyOptional({ type: [ItemUnitDto], description: 'Extra buying/selling units' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ItemUnitDto)
  units?: ItemUnitDto[];
  @ApiPropertyOptional({ type: Number, nullable: true, example: 450, description: 'Before GST' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  standardSellingRate?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, example: 320, description: 'Before GST' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  standardBuyingRate?: number | null;
  @ApiPropertyOptional({ default: false, description: 'Goods only: record lot/roll numbers' })
  @IsOptional()
  @IsBoolean()
  trackLots?: boolean;
}

export class UpdateItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @Matches(TEXT, { message: 'itemName must be 1–140 characters without < > " \\' })
  itemName?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  description?: string;
  @ApiPropertyOptional({ enum: ['GOODS', 'SERVICE'], description: 'Locked once used' })
  @IsOptional()
  @IsIn(['GOODS', 'SERVICE'])
  itemType?: 'GOODS' | 'SERVICE';
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') itemGroupId?: string;
  @ApiPropertyOptional({ description: 'Locked once used' })
  @IsOptional()
  @IsUUID('4')
  stockUomId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') hsnCodeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canBuy?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() itcBlocked?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() canSell?: boolean;
  @ApiPropertyOptional({
    type: [String],
    description: 'Main item only, until its first variant exists',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @IsUUID('4', { each: true })
  attributeIds?: string[];
  @ApiPropertyOptional({ type: [ItemUnitDto], description: 'Replaces the extra units' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => ItemUnitDto)
  units?: ItemUnitDto[];
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Before GST; null clears it' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  standardSellingRate?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Before GST; null clears it' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  standardBuyingRate?: number | null;
  @ApiPropertyOptional({ description: 'Locked once used' })
  @IsOptional()
  @IsBoolean()
  trackLots?: boolean;
}

export class VariantOptionDto {
  @ApiProperty() @IsUUID('4') attributeId!: string;
  @ApiProperty({ example: ['Red', 'Blue'], type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  values!: string[];
}

export class CreateVariantsDto {
  @ApiProperty({
    type: [VariantOptionDto],
    description:
      'Values chosen for every option of the main item; all combinations are created (existing ones are skipped)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => VariantOptionDto)
  options!: VariantOptionDto[];
  @ApiPropertyOptional({ description: "Default: the main item's selling rate" })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  standardSellingRate?: number;
  @ApiPropertyOptional({ description: "Default: the main item's buying rate" })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  standardBuyingRate?: number;
}

export class ListItemsQuery {
  @ApiPropertyOptional({ description: 'Part of the code or name' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID('4') itemGroupId?: string;
  @ApiPropertyOptional({
    type: [String],
    description: 'Filter by multiple item group IDs (comma-separated or repeated)',
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value.filter(Boolean);
    if (typeof value === 'string') {
      return value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean);
    }
    return value;
  })
  @IsArray()
  @IsUUID('4', { each: true })
  itemGroupIds?: string[];
  @ApiPropertyOptional({ enum: ['GOODS', 'SERVICE'] })
  @IsOptional()
  @IsIn(['GOODS', 'SERVICE'])
  itemType?: string;
  @ApiPropertyOptional({
    enum: ['PLAIN', 'MAIN', 'VARIANT'],
    description: 'PLAIN = no variants, MAIN = main items, VARIANT = variants',
  })
  @IsOptional()
  @IsIn(['PLAIN', 'MAIN', 'VARIANT'])
  kind?: 'PLAIN' | 'MAIN' | 'VARIANT';
  @ApiPropertyOptional({ description: 'Variants of this main item' })
  @IsOptional()
  @IsUUID('4')
  variantOfId?: string;
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  active?: 'true' | 'false';
  @ApiPropertyOptional({ enum: ['PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_REQUIRED', 'FAILED'] })
  @IsOptional()
  @IsIn(['PENDING', 'PROCESSING', 'SUCCESS', 'RETRY_REQUIRED', 'FAILED'])
  syncStatus?: string;
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
  @ApiPropertyOptional({ default: 50, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}

/** REQ-ITM-011: search the shared HSN/SAC list. */
export class HsnCatalogQuery {
  @ApiPropertyOptional({
    example: '6205',
    description: 'Digits: codes starting with them; words: in the description',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
  @ApiPropertyOptional({ enum: ['GOODS', 'SERVICE'], description: 'GOODS = HSN, SERVICE = SAC' })
  @IsOptional()
  @IsIn(['GOODS', 'SERVICE'])
  kind?: 'GOODS' | 'SERVICE';
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
  @ApiPropertyOptional({ default: 50, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}
