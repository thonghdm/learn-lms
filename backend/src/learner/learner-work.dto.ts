import { Type } from 'class-transformer';
import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class SubmitAssessmentDto {
  @IsObject()
  answers: Record<string, number[]>;

  @IsOptional()
  @IsUUID()
  sessionId?: string;
}

export class LearnerAssessmentsQueryDto {
  @IsOptional()
  @IsIn(['ALL', 'NOT_STARTED', 'SCHEDULED', 'PASSED', 'FAILED', 'OVERDUE'])
  status?: 'ALL' | 'NOT_STARTED' | 'SCHEDULED' | 'PASSED' | 'FAILED' | 'OVERDUE';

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

export class LearnerHomeworkQueryDto {
  @IsOptional()
  @IsIn(['ALL', 'NOT_STARTED', 'SUBMITTED', 'RETURNED', 'APPROVED', 'FAILED', 'SCHEDULED', 'OVERDUE'])
  status?:
    | 'ALL'
    | 'NOT_STARTED'
    | 'SUBMITTED'
    | 'RETURNED'
    | 'APPROVED'
    | 'FAILED'
    | 'SCHEDULED'
    | 'OVERDUE';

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
