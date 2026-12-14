import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

/** Minimum length for admin passwords set through the API or the setup command. */
export const MIN_PASSWORD_LENGTH = 8; // owner decision 2026-12-14 (was 12)

export class CreateAdminUserDto {
  @ApiProperty({ example: 'accounts@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Asha Patel' })
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ description: `Initial password, at least ${MIN_PASSWORD_LENGTH} characters` })
  @IsString()
  @MinLength(MIN_PASSWORD_LENGTH)
  @MaxLength(200)
  password!: string;
}

export class UpdateAdminUserDto {
  @ApiProperty({
    description: 'false disables the admin and ends all their sessions; true re-enables',
  })
  @IsBoolean()
  isActive!: boolean;
}
