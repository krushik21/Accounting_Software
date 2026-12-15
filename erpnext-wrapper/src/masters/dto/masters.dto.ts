import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Full state of one company bank account (REQ-MST-002). The call is an idempotent upsert. */
export class BankAccountDto {
  @ApiProperty({ example: 'HDFC Bank' }) @IsString() @Length(2, 100) bankName!: string;
  @ApiProperty({ example: 'HDFC Current A/c' })
  @Matches(/^[^<>"\\]{2,80}$/)
  accountName!: string;
  @ApiProperty({ example: '50200012345678' }) @Matches(/^[0-9]{6,20}$/) accountNumber!: string;
  @ApiProperty({ example: 'HDFC0001234' }) @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/) ifsc!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) branch?: string | null;
  @ApiProperty() @IsBoolean() isDefault!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}

/** Full state of one payment terms template (REQ-MST-004): 100% due creditDays after the invoice date. */
export class PaymentTermsDto {
  @ApiProperty({ example: 'Net 30 Days' }) @Matches(/^[^<>"\\]{2,60}$/) name!: string;
  @ApiProperty({ example: 30 }) @IsInt() @Min(0) @Max(365) creditDays!: number;
  @ApiProperty() @IsBoolean() isDefault!: boolean;
  @ApiProperty() @IsBoolean() isActive!: boolean;
}
