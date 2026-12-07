import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CourseStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateCourseDto {
  @ApiPropertyOptional({ description: 'Optional unique course code', example: 'WEB-101' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(50)
  @Matches(/^$|^[A-Za-z0-9._-]+$/, {
    message: 'Course code may only contain letters, numbers, dots, underscores, and hyphens.',
  })
  code?: string;

  @ApiPropertyOptional({ description: 'Course cover image URL (https://, /images/... or /media/...)' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^$|^(https?:\/\/.+|\/(?:images|media)\/.+)$/i, {
    message: 'Cover image URL must be an http(s) URL or a path under /images/ or /media/.',
  })
  imageUrl?: string;

  @ApiProperty({ description: 'Course title' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiProperty({ description: 'Course description' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty()
  @IsString()
  description: string;

  @ApiPropertyOptional({ description: 'Course price', example: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price?: number;

  @ApiProperty({ description: 'Assigned instructor user ID' })
  @IsNotEmpty()
  @IsString()
  instructorId: string;

  @ApiPropertyOptional({ description: 'Legacy publish flag mapped to CourseStatus' })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({ enum: CourseStatus, description: 'Course publication status' })
  @IsOptional()
  @IsEnum(CourseStatus)
  status?: CourseStatus;
}
