import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsOptional, Matches, MaxLength } from 'class-validator';

/** SHARED party contact shape (customers and suppliers, agreed 2026-12-15). */
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class ContactInput {
  @ApiProperty({ example: 'Ramesh' })
  @Transform(trim)
  @Matches(/^[^<>"\\]{1,60}$/, { message: 'firstName must be 1–60 characters' })
  firstName!: string;

  @ApiPropertyOptional({ example: 'Patel' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[^<>"\\]{0,60}$/, { message: 'lastName must be at most 60 characters' })
  lastName?: string;

  @ApiPropertyOptional({ example: 'accounts@rameshmills.in' })
  @IsOptional()
  @Transform(trimLower)
  @IsEmail({}, { message: 'email is not a valid email address' })
  @MaxLength(140)
  email?: string;

  @ApiPropertyOptional({ example: '9876543210', description: '10-digit Indian mobile number' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^(\+91[- ]?)?[6-9][0-9]{9}$/, { message: 'mobile must be a 10-digit mobile number' })
  mobile?: string;

  @ApiPropertyOptional({ example: '0261-2345678', description: 'Landline or other number' })
  @IsOptional()
  @Transform(trim)
  @Matches(/^[0-9+\- ()]{6,20}$/, { message: 'phone must be 6–20 digits (spaces, +, - allowed)' })
  phone?: string;

  @ApiPropertyOptional({ default: false, description: 'Main contact of the party' })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}
