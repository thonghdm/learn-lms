import { PartialType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../admin/programs/program.dto';

export class CreateOfflineSessionDto {
  @IsOptional() @IsString() @MaxLength(5000) note?: string | null;
  @IsString() @IsNotEmpty() @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(1000) location?: string | null;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
  @IsOptional() @IsInt() @Min(1) capacity?: number | null;
  @IsUUID() proctorUserId: string;
  @ValidateIf((_o, value) => value !== undefined)
  @IsBoolean()
  requireLearnerSignature?: boolean;
  @ValidateIf((_o, value) => value !== undefined)
  @IsBoolean()
  requireCheckOut?: boolean;
}
export class UpdateOfflineSessionDto extends PartialType(
  CreateOfflineSessionDto,
  { skipNullProperties: false },
) {}
export class ReorderOfflineSessionsDto {
  @IsArray()
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  orderedIds: string[];
}
export class SessionRosterDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsUUID(undefined, { each: true })
  userIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsUUID(undefined, { each: true })
  orgUnitIds?: string[];
}
export class AttendanceTokenDto {
  @IsString() @IsNotEmpty() @MaxLength(1000) token: string;
}
export class AttendanceRosterQuery extends PageQueryDto {
  @IsOptional()
  @IsIn(['ALL', 'PRESENT', 'ABSENT', 'CHECKED_OUT'])
  filter?: string;
}
export class ManualAttendanceDto {
  @IsIn(['CHECKED_IN', 'CHECKED_OUT', 'ABSENT']) status:
    'CHECKED_IN' | 'CHECKED_OUT' | 'ABSENT';
  @IsString() @Matches(/\S/) @MaxLength(10000) note: string;
}
export class CancelAttendanceDto {
  @IsString() @Matches(/\S/) @MaxLength(10000) note: string;
}
