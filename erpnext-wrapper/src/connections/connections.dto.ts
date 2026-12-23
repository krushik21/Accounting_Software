import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length, MaxLength } from 'class-validator';

/** A company's ERPNext site, as pasted by the admin. */
export class ConnectionDto {
  @ApiProperty({ example: 'https://erp.example.com', description: 'Address of the ERPNext server' })
  @IsString()
  @Length(1, 300)
  baseUrl!: string;

  @ApiProperty({ example: 'acme.localhost', description: 'ERPNext site name' })
  @IsString()
  @Length(1, 140)
  siteName!: string;

  @ApiProperty({ description: 'ERPNext API key (user settings → API Access)' })
  @IsString()
  @Length(1, 200)
  apiKey!: string;

  @ApiProperty({ description: 'ERPNext API secret; shown once by ERPNext' })
  @IsString()
  @MaxLength(200)
  @Length(1, 200)
  apiSecret!: string;
}

/** The company's planned site, to be created by the site helper. */
export class SiteDto {
  @ApiProperty({ example: 'acme.localhost', description: 'ERPNext site name' })
  @IsString()
  @Length(1, 100)
  siteName!: string;
}
