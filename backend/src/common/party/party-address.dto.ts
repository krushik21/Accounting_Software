import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, Matches } from 'class-validator';

/**
 * SHARED party address shape (customers and suppliers, agreed 2026-12-15). One main billing address
 * plus any number of extra billing/shipping addresses (owner, 09:17 UTC).
 */
export const ADDRESS_TYPES = ['BILLING', 'SHIPPING'] as const;
export type AddressType = (typeof ADDRESS_TYPES)[number];

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimUpper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class AddressInput {
  @ApiProperty({ enum: ADDRESS_TYPES, example: 'BILLING' })
  @IsIn(ADDRESS_TYPES)
  addressType!: AddressType;

  @ApiPropertyOptional({
    example: 'Head office',
    description: 'Short name of the address; defaults to the party name',
  })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{1,100}$/, { message: 'addressTitle must be 1–100 characters' })
  addressTitle?: string;

  @ApiProperty({ example: '12, Ring Road Textile Market' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,140}$/, { message: 'line1 must be 2–140 characters' })
  line1!: string;

  @ApiPropertyOptional({ example: 'Near Sahara Darwaja' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{0,140}$/, { message: 'line2 must be at most 140 characters' })
  line2?: string;

  @ApiProperty({ example: 'Surat' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,60}$/, { message: 'city must be 2–60 characters' })
  city!: string;

  @ApiProperty({ example: '24', description: '2-digit GST state code (24 = Gujarat)' })
  @Transform(trim)
  @Matches(/^[0-9]{2}$/, { message: 'stateCode must be the 2-digit GST state code' })
  stateCode!: string;

  @ApiProperty({ example: '395002' })
  @Transform(trim)
  @Matches(/^[1-9][0-9]{5}$/, { message: 'pincode must be 6 digits' })
  pincode!: string;

  @ApiPropertyOptional({ example: 'India', default: 'India' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{2,60}$/, { message: 'country must be 2–60 characters' })
  country?: string;

  @ApiPropertyOptional({
    example: '24AAACR5055K1ZD',
    description: 'GSTIN registered at this address (registered parties)',
  })
  @IsOptional()
  @Transform(trimUpper)
  @Matches(/^[0-9A-Z]{15}$/, { message: 'gstin must be 15 letters or digits' })
  gstin?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Main address of its type (the main BILLING address is used on bills)',
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}
