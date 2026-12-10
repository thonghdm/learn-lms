import {
  CourseStatus,
  CourseDeliveryMode,
  CourseEnrollmentMode,
  CourseCreationMethod,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  ValidateIf,
  IsString,
  Max,
  Min,
} from 'class-validator';

export const ADMIN_COURSE_SORTS = [
  'display_order',
  'updated_desc',
  'created_desc',
  'title_asc',
  'title_desc',
] as const;

export type AdminCourseSort = (typeof ADMIN_COURSE_SORTS)[number];

export class AdminCoursesQueryDto {
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' && (!value.trim() || value === 'ALL')
      ? undefined
      : typeof value === 'string'
        ? value.trim()
        : value,
  )
  @IsString()
  tagId?: string;
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' && (!value.trim() || value === 'ALL')
      ? undefined
      : typeof value === 'string'
        ? value.trim()
        : value,
  )
  @IsString()
  primaryLanguage?: string;
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === 'ALL' ? undefined : value,
  )
  @IsEnum(CourseDeliveryMode)
  deliveryMode?: CourseDeliveryMode;
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === 'ALL' ? undefined : value,
  )
  @IsEnum(CourseEnrollmentMode)
  enrollmentMode?: CourseEnrollmentMode;
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === 'ALL' ? undefined : value,
  )
  @IsEnum(CourseCreationMethod)
  creationMethod?: CourseCreationMethod;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  search?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn([
    'ALL',
    CourseStatus.DRAFT,
    CourseStatus.PUBLISHED,
    CourseStatus.ARCHIVED,
  ])
  status?: 'ALL' | CourseStatus;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  instructorId?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(ADMIN_COURSE_SORTS)
  sort?: AdminCourseSort;

  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['true', 'false'])
  paginated?: 'true' | 'false';
}
