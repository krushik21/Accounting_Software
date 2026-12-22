import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** A site name as ERPNext uses it: letters, digits, dots, hyphens and underscores (for example acme.example.com). */
export const SITE_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;

/** The company's own ERPNext site, as pasted by the admin. The key and secret are never stored here. */
export class ErpConnectionDto {
  @ApiProperty({ example: 'https://erp.example.com', description: 'Address of the ERPNext server' })
  @IsString()
  @Length(1, 300)
  baseUrl!: string;

  @ApiProperty({ example: 'acme.localhost', description: 'ERPNext site name' })
  @IsString()
  @Length(1, 140)
  siteName!: string;

  @ApiProperty({ description: 'ERPNext API key (ERPNext: user settings → API Access → Generate Keys)' })
  @IsString()
  @Length(1, 200)
  apiKey!: string;

  @ApiProperty({ description: 'ERPNext API secret, shown once by ERPNext' })
  @IsString()
  @Length(1, 200)
  apiSecret!: string;
}

/** REQ-COM-006: the only fields that can change after setup. */
export class CompanyContactDto {
  @ApiProperty({ example: 'Plot 12, Ring Road' }) @IsString() @Length(1, 140) addressLine1!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) addressLine2?: string;
  @ApiProperty({ example: 'Surat' }) @IsString() @Length(1, 80) city!: string;
  @ApiProperty({ example: '395003' })
  @Matches(/^[1-9][0-9]{5}$/, { message: 'pincode must be 6 digits' })
  pincode!: string;
  @ApiPropertyOptional({ example: '+91 98250 00000' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  phone?: string;
  @ApiPropertyOptional({ example: 'accounts@example.com' }) @IsOptional() @IsEmail() email?: string;
}

/** REQ-COM-001..005. */
export class CreateCompanyDto extends CompanyContactDto {
  @ApiProperty({ example: 'Shree Krishna Textiles' }) @IsString() @Length(1, 140) name!: string;

  @ApiProperty({
    example: 'SKT',
    description: '2–10 capital letters/digits; added to ledger names',
  })
  @Transform(upper)
  @Matches(/^[A-Z0-9]{2,10}$/, { message: 'abbreviation must be 2–10 capital letters or digits' })
  abbreviation!: string;

  @ApiProperty({ example: 'Shree Krishna Textiles Private Limited' })
  @IsString()
  @Length(1, 140)
  legalName!: string;

  @ApiProperty({ example: '24AAPFU0939F1Z1' })
  @Transform(upper)
  @IsString()
  @Length(15, 15)
  gstin!: string;

  @ApiProperty({ example: '24', description: 'GST state code (first 2 digits of the GSTIN)' })
  @Matches(/^[0-9]{2}$/, { message: 'stateCode must be 2 digits' })
  stateCode!: string;

  @ApiProperty({
    example: '2026-04-01',
    description: 'Books start fresh from this date (no opening balances)',
  })
  @IsISO8601({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'booksStartDate must be YYYY-MM-DD' })
  booksStartDate!: string;

  @ApiPropertyOptional({
    example: 'skt.example.com',
    description:
      'The ERPNext site this company will use. Needed when no connection is given: the company is saved first and its ERPNext address and key are added on the next screen (REQ-COM-013).',
  })
  @ValidateIf((o: CreateCompanyDto) => !o.connection)
  @Transform(trimmed)
  @IsString({ message: 'Enter the ERPNext site name' })
  @Length(1, 140, { message: 'The site name must be 1 to 140 characters' })
  @Matches(SITE_NAME, {
    message:
      'The site name can only have letters, digits, dots, hyphens and underscores (for example acme.example.com)',
  })
  erpSiteName?: string;

  @ApiPropertyOptional({
    type: ErpConnectionDto,
    description:
      "Optional: give the company's own ERPNext address and key now when they are already at hand. Leave it out to save the company first and connect it afterwards (every company has a separate site, REQ-COM-008).",
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ErpConnectionDto)
  connection?: ErpConnectionDto;
}

/** REQ-COM-014: the name is typed again so a company is never deleted by a slip. */
export class DeleteCompanyDto {
  @ApiProperty({
    example: 'Shree Krishna Textiles',
    description: 'The name of the company being deleted, typed exactly as shown',
  })
  @Transform(trimmed)
  @IsString({ message: 'Type the company name to confirm' })
  @Length(1, 140, { message: 'Type the company name to confirm' })
  confirmName!: string;
}
