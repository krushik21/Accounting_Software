import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class AttributeValueDto {
  @ApiProperty({ example: 'Red' }) @IsString() @MaxLength(140) value!: string;
  @ApiProperty({ example: 'RED' }) @Matches(/^[A-Z0-9]{1,10}$/) abbreviation!: string;
}

/** Full state of one variant option (REQ-ITM-003) → ERPNext Item Attribute. Idempotent upsert. */
export class ItemAttributeDto {
  @ApiProperty({ example: 'Colour' }) @Matches(/^[^<>"\\/]{1,60}$/) name!: string;
  @ApiProperty() @IsBoolean() isNumeric!: boolean;
  @ApiPropertyOptional({ example: null }) @IsOptional() @IsNumber() fromRange?: number | null;
  @ApiPropertyOptional({ example: null }) @IsOptional() @IsNumber() toRange?: number | null;
  @ApiPropertyOptional({ example: null }) @IsOptional() @IsNumber() increment?: number | null;
  @ApiProperty({ type: [AttributeValueDto] })
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => AttributeValueDto)
  values!: AttributeValueDto[];
  @ApiProperty() @IsBoolean() isActive!: boolean;
}

export const GST_TREATMENTS = ['TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST'] as const;

class TaxRowDto {
  @ApiProperty({ example: '2025-09-22' }) @Matches(/^\d{4}-\d{2}-\d{2}$/) validFrom!: string;
  @ApiProperty({ example: 0 }) @IsNumber() @Min(0) minNetRate!: number;
  @ApiPropertyOptional({ example: 2500 }) @IsOptional() @IsNumber() maxNetRate?: number | null;
  @ApiProperty({ example: 5 }) @IsNumber() @Min(0) gstRate!: number;
  @ApiProperty({ enum: GST_TREATMENTS })
  @IsIn(GST_TREATMENTS)
  gstTreatment!: (typeof GST_TREATMENTS)[number];
}

class VariantAttributeDto {
  @ApiProperty({ example: 'Colour' }) @IsString() @MaxLength(140) attribute!: string;
  @ApiPropertyOptional({ example: 'Red', description: 'Set on variants; null on a main item' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  value?: string | null;
}

/**
 * Full state of one item (REQ-ITM-010, ADR-017): always a non-stock item in ERPNext, with its HSN
 * code and GST rows. Idempotent upsert keyed by itemCode.
 */
export class ItemDto {
  @ApiProperty({ example: 'SHIRT-CTN-RED-M' })
  @Matches(/^[A-Z0-9][A-Z0-9-]{0,139}$/)
  itemCode!: string;
  @ApiProperty({ example: 'Cotton Shirt - Red - M' }) @IsString() @MaxLength(140) itemName!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @ApiProperty({ enum: ['GOODS', 'SERVICE'] }) @IsIn(['GOODS', 'SERVICE']) itemType!: string;
  @ApiProperty({ example: 'Garments' }) @IsString() @MaxLength(140) itemGroup!: string;
  @ApiProperty({ example: 'Piece' }) @IsString() @MaxLength(140) stockUom!: string;
  @ApiProperty({ example: '620520' }) @Matches(/^([0-9]{6}|[0-9]{8})$/) hsnCode!: string;
  @ApiProperty({ example: 'Shirts of cotton' }) @IsString() @MaxLength(300) hsnDescription!: string;
  @ApiProperty() @IsBoolean() canBuy!: boolean;
  @ApiProperty() @IsBoolean() canSell!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
  @ApiProperty() @IsBoolean() hasVariants!: boolean;
  @ApiPropertyOptional({ example: 'SHIRT-CTN' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  variantOf?: string | null;
  @ApiProperty({ type: [VariantAttributeDto] })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => VariantAttributeDto)
  attributes!: VariantAttributeDto[];
  @ApiProperty({ type: [TaxRowDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TaxRowDto)
  taxes!: TaxRowDto[];
}
