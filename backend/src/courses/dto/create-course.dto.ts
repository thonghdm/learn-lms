import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CourseStatus,
  CourseDeliveryMode,
  CourseEnrollmentMode,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  ArrayUnique,
  ArrayMaxSize,
  IsIn,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  ValidateIf,
  IsString,
  Matches,
  MaxLength,
  Min,
  Max,
} from 'class-validator';

export class CreateCourseDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(10000)
  trainingHours?: number | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  requireAttendanceForCompletion?: boolean;
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CourseDeliveryMode)
  deliveryMode?: CourseDeliveryMode;
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CourseEnrollmentMode)
  enrollmentMode?: CourseEnrollmentMode;
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['vi', 'zh-TW', 'en'])
  primaryLanguage?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  certificationEnabled?: boolean;
  @IsOptional() @IsString() certificateTemplateId?: string | null;
  @IsOptional() @IsString() surveyTemplateId?: string | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  tagIds?: string[];

  @ApiPropertyOptional({
    description: 'Optional unique course code',
    example: 'WEB-101',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(50)
  @Matches(/^$|^[A-Za-z0-9._-]+$/, {
    message:
      'Course code may only contain letters, numbers, dots, underscores, and hyphens.',
  })
  code?: string;

  @ApiPropertyOptional({
    description: 'Course cover image URL (https://, /images/... or /media/...)',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/^$|^(https?:\/\/.+|\/(?:images|media)\/.+)$/i, {
    message:
      'Cover image URL must be an http(s) URL or a path under /images/ or /media/.',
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
  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  price?: number;

  @ApiProperty({ description: 'Assigned instructor user ID' })
  @IsNotEmpty()
  @IsString()
  instructorId: string;

  @ApiPropertyOptional({
    description: 'Legacy publish flag mapped to CourseStatus',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  isPublished?: boolean;

  @ApiPropertyOptional({
    enum: CourseStatus,
    description: 'Course publication status',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CourseStatus)
  status?: CourseStatus;

  @ApiPropertyOptional({
    description: 'Catalog visibility for published courses',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  isPublic?: boolean;
}
