import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CatalogQueryDto {
  @IsOptional()
  @IsIn(['all', 'program', 'course'])
  type?: 'all' | 'program' | 'course';

  @IsOptional()
  @IsIn(['all', 'enrolled', 'available'])
  enrollment?: 'all' | 'enrolled' | 'available';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsIn(['display_order', 'popular', 'lessons', 'alphabetical'])
  sort?: 'display_order' | 'popular' | 'lessons' | 'alphabetical';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}

export class MyCoursesQueryDto {
  @IsOptional()
  @IsIn(['course', 'program'])
  kind?: 'course' | 'program';

  @IsOptional()
  @IsIn(['ALL', 'IN_PROGRESS', 'COMPLETED', 'NOT_STARTED'])
  status?: 'ALL' | 'IN_PROGRESS' | 'COMPLETED' | 'NOT_STARTED';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}

export class NotificationsQueryDto {
  @IsOptional()
  @IsIn(['ALL', 'UNREAD'])
  status?: 'ALL' | 'UNREAD';

  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}
