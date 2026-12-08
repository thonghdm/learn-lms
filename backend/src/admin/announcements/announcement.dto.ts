import { PartialType } from '@nestjs/swagger';
import { AnnouncementStatus, AnnouncementTargetType } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';
import { supplied } from '../settings/settings.dto';
export class AnnouncementDto {
  @IsString() @Matches(/\S/) @MaxLength(300) title: string;
  @IsString() @MaxLength(30000) contentHtml: string;
  @ValidateIf(supplied)
  @IsEnum(AnnouncementTargetType)
  targetType?: AnnouncementTargetType;
  @ValidateIf(supplied)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  targetOrgUnitIds?: string[];
  @ValidateIf(supplied)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  targetRoleIds?: string[];
  @ValidateIf(supplied)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  targetUserIds?: string[];
  @ValidateIf(supplied) @IsBoolean() publishNow?: boolean;
  @IsOptional() @IsDateString() scheduledAt?: string | null;
  @IsOptional() @IsDateString() expiresAt?: string | null;
  @ValidateIf(supplied) @IsBoolean() pinned?: boolean;
  @ValidateIf(supplied) @IsBoolean() sendEmail?: boolean;
}
export class UpdateAnnouncementDto extends PartialType(AnnouncementDto, {
  skipNullProperties: false,
}) {}
export class AnnouncementsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(['', 'ALL', ...Object.values(AnnouncementStatus)])
  status?: AnnouncementStatus | '' | 'ALL';
}

export class TargetOptionsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
