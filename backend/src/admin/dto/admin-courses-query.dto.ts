import { CourseStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export const ADMIN_COURSE_SORTS = [
  'updated_desc',
  'created_desc',
  'title_asc',
  'title_desc',
] as const;

export type AdminCourseSort = (typeof ADMIN_COURSE_SORTS)[number];

export class AdminCoursesQueryDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsIn(['ALL', CourseStatus.DRAFT, CourseStatus.PUBLISHED, CourseStatus.ARCHIVED])
  status?: 'ALL' | CourseStatus;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  instructorId?: string;

  @IsOptional()
  @IsIn(ADMIN_COURSE_SORTS)
  sort?: AdminCourseSort;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;

  @IsOptional()
  @IsIn(['true', 'false'])
  paginated?: 'true' | 'false';
}
