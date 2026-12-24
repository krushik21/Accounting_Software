import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class NewAccountDto {
  @ApiProperty({ example: 'HDFC Business Loan' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'Secured Loans - NFT', description: 'The group it goes under' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  parent!: string;

  @ApiPropertyOptional({ default: false, description: 'true adds a group' })
  @IsOptional()
  @IsBoolean()
  isGroup?: boolean;
}

export class AccountRefDto {
  @ApiProperty({ example: 'Secured Loans - NFT' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  account!: string;
}

export class DisableAccountDto extends AccountRefDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  disabled!: boolean;
}
