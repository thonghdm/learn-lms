import { AssignmentOperationItemStatus } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';

export class CreateDeadlineReconcileOperationDto {
  @IsInt()
  @Min(1)
  expectedRevision: number;

  @ValidateIf((_object, value) => value !== null)
  @IsDateString({ strict: true })
  @Matches(/([zZ]|[+-]\d{2}:\d{2})$/, {
    message: 'dueAt must include an explicit timezone offset',
  })
  dueAt: string | null;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(10000)
  note?: string | null;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  idempotencyKey?: string;
}

export class ConfirmDeleteAssignmentOperationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  previewId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  previewHash: string;

  @IsInt()
  @Min(1)
  expectedRevision: number;

  @IsIn(['DELETE_RULE_KEEP_ENROLLMENTS', 'DELETE_RULE_REVOKE_ELIGIBLE'])
  actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS' | 'DELETE_RULE_REVOKE_ELIGIBLE';

  @IsOptional()
  @IsBoolean()
  offlineSeatConsent?: boolean;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  idempotencyKey: string;

  @IsOptional()
  @ValidateIf((_object, value) => value !== null && value !== undefined)
  proposedPayload?: Record<string, unknown>;
}

export class ConfirmEditAssignmentOperationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  previewId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  previewHash: string;

  @IsInt()
  @Min(1)
  expectedRevision: number;

  @IsOptional()
  @IsIn(['RETAIN_ENROLLMENTS', 'REVOKE_ELIGIBLE'])
  removalMode?: 'RETAIN_ENROLLMENTS' | 'REVOKE_ELIGIBLE';

  @IsOptional()
  @IsBoolean()
  offlineSeatConsent?: boolean;

  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  idempotencyKey: string;

  @IsObject()
  proposedPayload: Record<string, unknown>;
}

export class RetryAssignmentOperationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  remainingPreviewHash?: string;

  @IsOptional()
  @IsBoolean()
  renewedOfflineSeatConsent?: boolean;
}

export class OperationItemsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(AssignmentOperationItemStatus)
  status?: AssignmentOperationItemStatus;
}
