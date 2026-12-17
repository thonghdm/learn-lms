import {
  AssignmentPolicy,
  AssignmentTargetType,
  EnrollmentRequestStatus,
} from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  ValidateIf,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';
export class AssignmentsQueryDto extends PageQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['course', 'program'])
  type?: 'course' | 'program';
}
export class AssignmentOptionsQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['course', 'program'])
  type?: 'course' | 'program';
}
export class RequestsQueryDto extends PageQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['ALL', ...Object.values(EnrollmentRequestStatus)])
  status?: 'ALL' | EnrollmentRequestStatus;
}
export class CreateAssignmentDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  courseId?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  courseIds?: string[];
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  programId?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  programIds?: string[];
  @IsEnum(AssignmentTargetType) targetType: AssignmentTargetType;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  orgUnitIds?: string[];
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  roleIds?: string[];
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  userIds?: string[];
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(AssignmentPolicy)
  policy?: AssignmentPolicy;
  @ValidateIf((_object, value) => value !== undefined)
  @IsDateString({ strict: true })
  dueAt?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(10000)
  note?: string;
}
export class ReviewRequestDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(10000)
  reviewNote?: string;
}

export class SyncAssignmentDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  after?: string;
}

export class UpdateAssignmentMetadataDto {
  @IsInt()
  @Min(1)
  expectedRevision: number;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsDateString({ strict: true })
  dueAt?: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(10000)
  note?: string | null;
}
