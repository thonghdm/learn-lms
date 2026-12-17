import { PartialType } from '@nestjs/swagger';
import { HomeworkAssignmentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class HomeworkDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  homeworkEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  homeworkTitle?: string;

  @IsOptional()
  @IsString()
  homeworkPrompt?: string | null;

  @IsOptional()
  @IsDateString()
  homeworkAvailableFrom?: string | null;

  @IsOptional()
  @IsDateString()
  homeworkDueAt?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  homeworkRequiredForCompletion?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  homeworkAllowResubmitBeforeReview?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(3650)
  homeworkResubmitDays?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  homeworkGraderIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class CreateHomeworkAssignmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @MaxLength(50000)
  prompt: string;

  @IsOptional()
  @IsString()
  lessonId?: string | null;

  @IsOptional()
  @IsUUID()
  sessionId?: string | null;

  @IsOptional()
  @IsDateString()
  availableFrom?: string | null;

  @IsOptional()
  @IsDateString()
  dueAt?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  requiredForCompletion?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  allowResubmitBeforeReview?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(3650)
  resubmitDays?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  graderIds?: string[];

  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1)
  maxAttempts?: number | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(HomeworkAssignmentStatus)
  status?: HomeworkAssignmentStatus;
}

export class UpdateHomeworkAssignmentDto extends PartialType(
  CreateHomeworkAssignmentDto,
  { skipNullProperties: false },
) {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class SubmitHomeworkDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  learnerNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;
}

export class CreateHomeworkAttachmentDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  displayName?: string;
}

export class HomeworkSubmissionsQueryDto {
  @IsOptional()
  @IsString()
  assignmentId?: string;

  @IsOptional()
  @IsIn(['ALL', 'SUBMITTED', 'RETURNED', 'APPROVED', 'FAILED', 'NOT_SUBMITTED'])
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsString()
  orgUnitId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

class HomeworkRevisionDto {
  @IsInt()
  @Min(0)
  revision: number;
}

export class GrantHomeworkAttemptsDto extends HomeworkRevisionDto {
  @IsInt()
  @Min(1)
  @Max(500)
  additionalAttempts: number;

  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  reason: string;
}

export class ReviewHomeworkDto extends HomeworkRevisionDto {
  @IsIn(['APPROVED', 'RETURNED', 'FAILED'])
  status: 'APPROVED' | 'RETURNED' | 'FAILED';

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  reviewNote?: string;
}

export class ReopenHomeworkDto extends HomeworkRevisionDto {
  @IsDateString()
  resubmitDueAt: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  reason: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  additionalAttempts?: number;
}

export class ExtendHomeworkDeadlineDto extends HomeworkRevisionDto {
  @IsDateString()
  resubmitDueAt: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  reason: string;
}

export class DeleteHomeworkSubmissionDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  reason: string;
}

export class DeleteHomeworkAttachmentDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  reason: string;
}
