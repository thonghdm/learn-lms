import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEmail,
  IsEnum,
  IsIn,
  IsISO8601,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateBy,
} from 'class-validator';
import { WatermarkOpacity, WatermarkStyle } from '@prisma/client';
export const supplied = (_: unknown, value: unknown) => value !== undefined;
export const displayUrl =
  /^$|^(https?:\/\/[^\s<>]+|\/(?:images|media)\/[^\s<>]+)$/i;
export class SiteSettingsDto {
  @ValidateIf(supplied) @IsBoolean() showLegacyOrganizationsNav?: boolean;
  @ValidateIf(supplied)
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  siteName?: string;
  @IsOptional() @IsString() @MaxLength(100) companySubdomain?: string | null;
  @ValidateIf(supplied) @IsBoolean() showLogo?: boolean;
  @IsOptional() @IsString() @Matches(displayUrl) @MaxLength(2048) logoUrl?:
    string | null;
  @IsOptional() @IsString() @Matches(displayUrl) @MaxLength(2048) defaultCourseCoverUrl?:
    string | null;
  @IsOptional() @IsString() @Matches(displayUrl) @MaxLength(2048) defaultProgramCoverUrl?:
    string | null;
  @ValidateIf(supplied) @IsBoolean() mbtiEnabled?: boolean;
  @ValidateIf(supplied) @IsIn(['PROGRAMS', 'COURSES']) myCoursesDefaultTab?:
    'PROGRAMS' | 'COURSES';
  @ValidateIf(supplied)
  @IsInt()
  @Min(0)
  @Max(7200)
  @ValidateBy({
    name: 'idleTimeoutRange',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'number' && (value === 0 || value >= 60),
      defaultMessage: () =>
        'videoIdleTimeoutSeconds must be 0 or between 60 and 7200',
    },
  })
  videoIdleTimeoutSeconds?: number;
  @ValidateIf(supplied) @IsBoolean() watermarkEnabled?: boolean;
  @ValidateIf(supplied) @IsEnum(WatermarkStyle) watermarkStyle?: WatermarkStyle;
  @ValidateIf(supplied)
  @IsEnum(WatermarkOpacity)
  watermarkOpacity?: WatermarkOpacity;
  @ValidateIf(supplied)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(4)
  @IsIn(['employeeCode', 'fullName', 'viewDate', 'image'], { each: true })
  watermarkFields?: string[];
  @IsOptional() @IsString() @MaxLength(40) watermarkCustomText?: string | null;
  @IsOptional() @IsString() @Matches(displayUrl) @MaxLength(2048) watermarkImageUrl?:
    string | null;
  @IsDefined() @IsISO8601({ strict: true }) expectedUpdatedAt!: string;
}
export class ResetSiteSettingsDto {
  @IsDefined() @IsISO8601({ strict: true }) expectedUpdatedAt!: string;
}
export class CertificateSettingsDto {
  @IsBoolean() autoIssueCertificates: boolean;
}
export class NotificationSettingsDto {
  @ValidateIf(supplied) @IsBoolean() courseExpiring?: boolean;
  @ValidateIf(supplied) @IsBoolean() certificateExpiring?: boolean;
  @ValidateIf(supplied) @IsBoolean() announcementPublished?: boolean;
  @ValidateIf(supplied) @IsBoolean() homeworkRejected?: boolean;
  @ValidateIf(supplied) @IsBoolean() enrollmentPending?: boolean;
  @ValidateIf(supplied) @IsBoolean() enrollmentApproved?: boolean;
  @ValidateIf(supplied) @IsBoolean() enrollmentRejected?: boolean;
  @ValidateIf(supplied)
  @IsInt()
  @Min(1)
  @Max(365)
  courseReminderDaysBefore?: number;
  @ValidateIf(supplied)
  @IsInt()
  @Min(1)
  @Max(365)
  certReminderDaysBefore?: number;
  @ValidateIf(supplied) @IsBoolean() bccContactEmailEnabled?: boolean;
  @ValidateIf(supplied)
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique((v) => (typeof v === 'string' ? v.toLowerCase() : v))
  @IsEmail({}, { each: true })
  notificationEmails?: string[];
}
