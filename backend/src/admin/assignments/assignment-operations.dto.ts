import { AssignmentOperationItemStatus } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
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

export class OperationItemsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsEnum(AssignmentOperationItemStatus)
  status?: AssignmentOperationItemStatus;
}
