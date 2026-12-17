import { AssignmentPolicy, AssignmentTargetType } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';

export class EditAssignmentPreviewDto {
  @IsInt()
  @Min(1)
  expectedRevision: number;

  @IsOptional()
  @IsEnum(AssignmentTargetType)
  targetType?: AssignmentTargetType;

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

  @IsOptional()
  @IsEnum(AssignmentPolicy)
  policy?: AssignmentPolicy;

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

export class DeleteAssignmentPreviewDto {
  @IsInt()
  @Min(1)
  expectedRevision: number;
}

export class ValidateAssignmentPreviewDto {
  @IsString()
  @IsNotEmpty()
  previewHash: string;

  @IsInt()
  @Min(1)
  expectedRevision: number;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  proposedPayload?: Record<string, unknown>;
}

export class PreviewItemsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  outcome?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  protectionCategory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  afterUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  afterCourseId?: string;
}
