import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  AnswerRevealRule,
  AssessmentPlacement,
  AssessmentVisibility,
  AssignmentTargetType,
  CourseStatus,
} from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { languages } from '../courses/ai-wizard.dto';
import { PageQueryDto } from '../programs/program.dto';

const supplied = (_: unknown, value: unknown) => value !== undefined;
export class AssessmentsQueryDto extends PageQueryDto {
  @IsOptional() @IsIn(['', 'ALL', ...Object.values(CourseStatus)]) status?:
    CourseStatus | '' | 'ALL';
  @IsOptional()
  @IsIn(['', 'ALL', ...Object.values(AssessmentVisibility)])
  visibility?: AssessmentVisibility | '' | 'ALL';
  @IsOptional() @IsIn(['', 'ALL', ...languages]) language?: string;
}
export class CreateAssessmentDto {
  @IsString() @Matches(/\S/) @MaxLength(300) title: string;
  @IsOptional() @IsString() @MaxLength(200000) description?: string | null;
  @ValidateIf(supplied) @IsIn(languages) language?: string;
  @ValidateIf(supplied) @IsEnum(CourseStatus) status?: CourseStatus;
  @IsOptional() @IsDateString() availableFrom?: string | null;
  @ValidateIf(supplied)
  @IsEnum(AssessmentVisibility)
  visibility?: AssessmentVisibility;
  @ValidateIf(supplied) @IsBoolean() timeLimitEnabled?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(10080) timeLimitMinutes?: number | null;
  @ValidateIf(supplied) @IsBoolean() graded?: boolean;
  @ValidateIf(supplied) @IsNumber() @Min(0) @Max(1000000) passScore?: number;
  @ValidateIf(supplied)
  @IsEnum(AnswerRevealRule)
  answerRevealRule?: AnswerRevealRule;
  @ValidateIf(supplied) @IsBoolean() allowRetake?: boolean;
}
export class UpdateAssessmentDto extends PartialType(CreateAssessmentDto, {
  skipNullProperties: false,
}) {}
class AssessmentQuestionItem {
  @IsString() @IsNotEmpty() questionId: string;
  @IsNumber() @Min(0) @Max(1000000) points: number;
  @IsInt() @Min(0) @Max(2147483647) order: number;
}
export class AssessmentQuestionsDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique((item) => item?.questionId)
  @IsDefined({ each: true })
  @ValidateNested({ each: true })
  @Type(() => AssessmentQuestionItem)
  items: AssessmentQuestionItem[];
}
export class CourseLinkDto {
  @IsString() @IsNotEmpty() courseId: string;
  @IsEnum(AssessmentPlacement) placement: AssessmentPlacement;
  @IsOptional() @IsString() @IsNotEmpty() chapterId?: string | null;
  @IsOptional() @IsUUID() sessionId?: string | null;
}
export class AssessmentAssignmentDto {
  @IsEnum(AssignmentTargetType) targetType: AssignmentTargetType;
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  orgUnitIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  roleIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  userIds?: string[];
  @IsOptional() @IsDateString() dueAt?: string | null;
  @IsOptional() @IsString() @MaxLength(10000) note?: string | null;
}

export class GrantAssessmentAttemptsDto {
  @IsString() @IsNotEmpty() userId: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(20) additionalAttempts: number;
  @IsString() @IsNotEmpty() @MaxLength(500) reason: string;
}
