import { PartialType } from '@nestjs/swagger';
import { CertificateApprovalStatus, CertificateSource } from '@prisma/client';
import {
  IsArray,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PageQueryDto } from '../programs/program.dto';
import { displayUrl, supplied } from '../settings/settings.dto';
export class CertificateTemplateDto {
  @IsObject() nameI18n: Record<string, string>;
  @IsOptional() @IsString() @Matches(displayUrl) backgroundUrl?: string | null;
  @ValidateIf(supplied) @IsObject() configJson?: Record<string, unknown>;
}
export class UpdateCertificateTemplateDto extends PartialType(
  CertificateTemplateDto,
  { skipNullProperties: false },
) {}
export class SurveyTemplateDto {
  @IsObject() nameI18n: Record<string, string>;
  @ValidateIf(supplied) @IsArray() questionsJson?: unknown[];
}
export class UpdateSurveyTemplateDto extends PartialType(SurveyTemplateDto, {
  skipNullProperties: false,
}) {}
export class ReviewCertificateDto {
  @IsOptional() @IsString() @MaxLength(10000) reviewNote?: string | null;
}
export class ApprovalsQueryDto extends PageQueryDto {
  @IsOptional() @IsIn(['ALL', ...Object.values(CertificateSource)])
  source?: CertificateSource | 'ALL';
  @IsOptional() @IsString() orgUnitId?: string;
  @IsOptional()
  @IsIn(['', 'ALL', ...Object.values(CertificateApprovalStatus)])
  status?: CertificateApprovalStatus | '' | 'ALL';
}
