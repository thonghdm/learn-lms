import {
  EnrollmentCancellationReason,
  EnrollmentStatus,
} from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';

export class AdminEnrollmentsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  courseId?: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsEnum(EnrollmentStatus)
  status?: EnrollmentStatus;

  @IsOptional()
  @IsEnum(EnrollmentCancellationReason)
  cancellationReason?: EnrollmentCancellationReason;
}

export class AdminCancelEnrollmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;

  @IsDateString({ strict: true })
  expectedUpdatedAt: string;

  @IsOptional()
  @IsBoolean()
  offlineSeatConsent?: boolean;
}

export class AdminReactivateEnrollmentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason: string;

  @IsDateString({ strict: true })
  expectedUpdatedAt: string;
}
