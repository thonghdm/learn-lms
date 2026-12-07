import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { WatermarkOpacity, WatermarkStyle } from '@prisma/client';
export const supplied = (_: unknown, value: unknown) => value !== undefined;
export const displayUrl =
  /^$|^(https?:\/\/[^\s<>]+|\/(?:images|media)\/[^\s<>]+)$/i;
export class SiteSettingsDto {
  @ValidateIf(supplied)
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  siteName?: string;
  @IsOptional() @IsString() @MaxLength(100) companySubdomain?: string | null;
  @ValidateIf(supplied) @IsBoolean() showLogo?: boolean;
  @IsOptional() @IsString() @Matches(displayUrl) logoUrl?: string | null;
  @IsOptional() @IsString() @Matches(displayUrl) defaultCourseCoverUrl?:
    string | null;
  @IsOptional() @IsString() @Matches(displayUrl) defaultProgramCoverUrl?:
    string | null;
  @ValidateIf(supplied) @IsBoolean() mbtiEnabled?: boolean;
  @ValidateIf(supplied)
  @IsInt()
  @Min(60)
  @Max(7200)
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
  @IsOptional() @IsString() @Matches(displayUrl) watermarkImageUrl?:
    string | null;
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
