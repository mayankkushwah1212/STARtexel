import {
  IsEmail,
  IsString,
  IsOptional,
  IsIn,
  IsEnum,
  IsUrl,
  MinLength,
  MaxLength,
  Matches,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role, StartupStage } from '@prisma/client';

export class RegisterDto {
  @ApiProperty({ example: 'founder@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ minLength: 8, maxLength: 72 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;

  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  firstName: string;

  @ApiProperty()
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  lastName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  phoneNumber?: string;

  @ApiPropertyOptional({ enum: [Role.STARTUP] })
  @IsOptional()
  @IsIn([Role.STARTUP], {
    message: 'Public registration only allows STARTUP accounts.',
  })
  role?: Role;

  @ApiProperty({ example: 'EcoTech Innovations' })
  @IsString()
  @Matches(/\S/)
  @MaxLength(255)
  startupName: string;

  @ApiProperty({ example: 'STARTUP-2026-001' })
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  registrationNumber: string;

  @ApiProperty({ example: 'Clean Technology' })
  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  industry: string;

  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  @Matches(/\S/)
  description: string;

  @ApiPropertyOptional({ enum: StartupStage })
  @IsOptional()
  @IsEnum(StartupStage)
  stage?: StartupStage;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
  })
  @MaxLength(500)
  website?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  headquarters?: string;
}
