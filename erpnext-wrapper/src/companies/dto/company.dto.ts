import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class CompanyContactDto {
  @ApiProperty() @IsString() @Length(1, 140) addressLine1!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) addressLine2?: string;
  @ApiProperty() @IsString() @Length(1, 80) city!: string;
  @ApiProperty({ example: '395003' }) @Matches(/^[1-9][0-9]{5}$/) pincode!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
}

/** Engine-neutral company setup request from the Main Backend (REQ-COM-001..005). */
export class SetupCompanyDto extends CompanyContactDto {
  @ApiProperty({ example: 'Shree Krishna Textiles' })
  @IsString()
  @Length(1, 140)
  companyName!: string;
  @ApiProperty({ example: 'SKT' }) @Matches(/^[A-Z0-9]{2,10}$/) abbreviation!: string;
  @ApiProperty() @IsString() @Length(1, 140) legalName!: string;
  @ApiProperty({ example: '24AAPFU0939F1ZV' }) @Matches(/^[0-9]{2}[A-Z0-9]{13}$/) gstin!: string;
  @ApiProperty() @Matches(/^[A-Z]{5}[0-9]{4}[A-Z]$/) pan!: string;
  @ApiProperty({ example: '24' }) @Matches(/^[0-9]{2}$/) stateCode!: string;
  @ApiProperty({ example: '2026-04-01' }) @IsISO8601({ strict: true }) booksStartDate!: string;
}
