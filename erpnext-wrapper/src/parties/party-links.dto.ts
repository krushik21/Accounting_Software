import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

/** SHARED (customers and suppliers): full state of one party address as the Main Backend sends it. */
export class PartyAddressDto {
  @ApiProperty({ description: "Main Backend's address id" }) @IsUUID() ref!: string;
  @ApiPropertyOptional({ description: 'ERPNext Address name from the last successful sync' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  erpName?: string | null;
  @ApiProperty({ enum: ['BILLING', 'SHIPPING'] }) @IsIn(['BILLING', 'SHIPPING']) addressType!:
    'BILLING' | 'SHIPPING';
  @ApiProperty({ example: 'Head office' }) @Matches(/^[^<>"\\]{1,140}$/) title!: string;
  @ApiProperty({ example: '12, Ring Road' }) @Matches(/^[^<>"\\]{2,140}$/) line1!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) line2?: string | null;
  @ApiProperty({ example: 'Surat' }) @Matches(/^[^<>"\\]{2,60}$/) city!: string;
  @ApiProperty({ example: '24' }) @Matches(/^[0-9]{2}$/) stateCode!: string;
  @ApiProperty({ example: '395002' }) @Matches(/^[0-9]{6}$/) pincode!: string;
  @ApiProperty({ example: 'India' }) @Matches(/^[^<>"\\]{2,60}$/) country!: string;
  @ApiPropertyOptional({ example: '24AAACR5055K1ZD' })
  @IsOptional()
  @Matches(/^[0-9A-Z]{15}$/)
  gstin?: string | null;
  @ApiProperty() @IsBoolean() isPrimary!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}

/** SHARED: full state of one party contact. */
export class PartyContactDto {
  @ApiProperty({ description: "Main Backend's contact id" }) @IsUUID() ref!: string;
  @ApiPropertyOptional({ description: 'ERPNext Contact name from the last successful sync' })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  erpName?: string | null;
  @ApiProperty({ example: 'Ramesh' }) @Matches(/^[^<>"\\]{1,60}$/) firstName!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) lastName?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(140) email?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) mobile?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) phone?: string | null;
  @ApiProperty() @IsBoolean() isPrimary!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
