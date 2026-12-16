import { Transform, Type } from 'class-transformer';
import {
  IsBooleanString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';
export class OverviewQueryDto {
  @IsOptional() @Type(() => Number) @IsIn([7, 14, 30, 90]) days = 7;
  @IsOptional() @IsBooleanString() refresh?: string;
}
export class ReportQueryDto extends PageQueryDto {
  @IsOptional() @IsIn(['course', 'chapter']) mode: 'course' | 'chapter' =
    'course';
  @IsOptional() @IsString() @MaxLength(128) orgUnitId?: string;
  @IsOptional() @IsString() @MaxLength(128) courseId?: string;
  @IsOptional() @IsString() @MaxLength(128) assessmentId?: string;
  @IsOptional()
  @IsIn(['', 'ALL', 'PUBLIC', 'ASSIGNED_ONLY', 'APPROVAL_REQUIRED'])
  enrollmentType?: string;
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsIn([
    '',
    'ALL',
    'NOT_STARTED',
    'IN_PROGRESS',
    'COMPLETED',
    'PASS',
    'PASSED',
    'FAIL',
    'FAILED',
  ])
  status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(2147483647) minViews =
    2;
}
