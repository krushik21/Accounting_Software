import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class NewAccountDto {
  @ApiProperty({ example: 'HDFC Business Loan' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @ApiProperty({ example: 'Secured Loans - NFT', description: 'The group it goes under' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  parent!: string;

  @ApiPropertyOptional({ default: false })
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
