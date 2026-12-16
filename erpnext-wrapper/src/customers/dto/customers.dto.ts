import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { PartyAddressDto, PartyContactDto } from '../../parties/party-links.dto.js';

export class CustomerDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpName?: string | null;

  @ApiProperty()
  @IsString()
  name!: string;

  @ApiProperty({ example: 'Company' })
  @IsString()
  customerType!: string;

  @ApiProperty({ example: 'Wholesale' })
  @IsString()
  customerGroup!: string;

  @ApiProperty({ example: 'Gujarat' })
  @IsString()
  territory!: string;

  @ApiProperty({ example: 'Registered Regular' })
  @IsString()
  gstCategory!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  gstin?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  pan?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  paymentTerms?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 500000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  creditLimit?: number | null;

  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;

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

export class CustomerBankAccountDto {
  @ApiProperty()
  @IsString()
  customerErpName!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  erpBankAccount?: string | null;

  @ApiProperty()
  @IsString()
  bankName!: string;

  @ApiProperty()
  @IsString()
  accountHolderName!: string;

  @ApiProperty()
  @IsString()
  accountNumber!: string;

  @ApiProperty()
  @IsString()
  ifsc!: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  branch?: string | null;

  @ApiProperty()
  @IsBoolean()
  isDefault!: boolean;

  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;
}
