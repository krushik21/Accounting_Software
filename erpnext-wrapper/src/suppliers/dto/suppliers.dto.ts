import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PartyAddressDto, PartyContactDto } from '../../parties/party-links.dto.js';

export class TdsAccountDto {
  @ApiProperty({ example: 'TDS Payable - SKT' })
  @IsString()
  @Length(2, 140)
  account!: string;
}

export class SupplierDto {
  @ApiPropertyOptional({ description: 'Previous ERPNext Supplier name if renamed' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  erpName?: string | null;

  @ApiProperty({ example: 'Ramesh Textile Mills Pvt Ltd' })
  @IsString()
  @Length(2, 140)
  name!: string;

  @ApiProperty({ enum: ['Company', 'Individual', 'Partnership', 'Proprietorship'] })
  @IsIn(['Company', 'Individual', 'Partnership', 'Proprietorship'])
  supplierType!: string;

  @ApiProperty({ example: 'Fabric Mills' })
  @IsString()
  @Length(1, 140)
  supplierGroup!: string;

  @ApiProperty({ example: 'Registered Regular' })
  @IsString()
  @Length(2, 60)
  gstCategory!: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(15) gstin?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) pan?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) paymentTerms?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) tdsCategory?: string | null;
  @ApiProperty() @IsBoolean() isActive!: boolean;

  @ApiProperty({ type: [PartyAddressDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PartyAddressDto)
  addresses!: PartyAddressDto[];

  @ApiProperty({ type: [PartyContactDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PartyContactDto)
  contacts!: PartyContactDto[];
}

export class SupplierBankAccountDto {
  @ApiProperty({ example: 'Ramesh Textile Mills Pvt Ltd' })
  @IsString()
  @Length(2, 140)
  supplierErpName!: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) erpBankAccount?: string | null;
  @ApiProperty({ example: 'HDFC Bank' }) @IsString() @Length(2, 100) bankName!: string;
  @ApiProperty({ example: 'Ramesh Textile Mills' }) @IsString() @Length(2, 100) accountHolderName!: string;
  @ApiProperty({ example: '50200098765432' }) @Matches(/^[0-9]{6,18}$/) accountNumber!: string;
  @ApiProperty({ example: 'HDFC0001234' }) @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/) ifsc!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) branch?: string | null;
  @ApiProperty() @IsBoolean() isDefault!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
