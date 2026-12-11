import { PartialType } from '@nestjs/swagger';
import {
  PersonalityDimension,
  PersonalityInvitationDecision,
} from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PageQueryDto } from '../admin/programs/program.dto';

export class PersonalityTranslationsDto {
  @IsString() @Matches(/\S/) @MaxLength(4000) vi: string;
  @IsString() @Matches(/\S/) @MaxLength(4000) en: string;
  @IsString() @Matches(/\S/) @MaxLength(4000) 'zh-TW': string;
}

export class CreatePersonalityQuestionDto {
  @IsString() @Matches(/^[A-Z0-9_-]{1,32}$/) code: string;
  @IsDefined()
  @ValidateNested()
  @Type(() => PersonalityTranslationsDto)
  prompt: PersonalityTranslationsDto;
  @IsEnum(PersonalityDimension) dimension: PersonalityDimension;
  @IsString() @Matches(/^[EISNTFJP]$/) trait: string;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean() active?: boolean;
}

export class UpdatePersonalityQuestionDto extends PartialType(
  CreatePersonalityQuestionDto,
  {
    skipNullProperties: false,
  },
) {}

export class PersonalityQuestionQueryDto extends PageQueryDto {
  @IsOptional() @IsEnum(PersonalityDimension) dimension?: PersonalityDimension;
  @IsOptional() @Matches(/^[EISNTFJP]$/) trait?: string;
  @IsOptional() @Matches(/^(active|archived)$/) status?: string;
}

export class CreatePersonalityVersionDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => PersonalityTranslationsDto)
  name: PersonalityTranslationsDto;
  @IsDefined()
  @ValidateNested()
  @Type(() => PersonalityTranslationsDto)
  description: PersonalityTranslationsDto;
  @IsInt() @Min(1) @Max(120) minimumMinutes: number;
  @IsInt() @Min(1) @Max(120) maximumMinutes: number;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(28)
  @IsUUID(undefined, { each: true })
  questionIds: string[];
}

export class SavePersonalityAnswerDto {
  @IsInt() @Min(-3) @Max(3) score: number;
  @IsInt() @Min(0) revision: number;
}

export class DuplicatePersonalityQuestionDto {
  @IsString() @Matches(/^[A-Z0-9_-]{1,32}$/) code: string;
}

export class PersonalitySettingsDto {
  @IsBoolean() enabled: boolean;
  @IsBoolean() inviteOnLogin: boolean;
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(200)
  @IsUUID(undefined, { each: true })
  targetOrgUnitIds: string[];
  @IsOptional() @IsUUID() defaultVersionId?: string | null;
  @IsBoolean() allowRetake: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(3650) retakeAfterDays?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(3650) remindAfterDays?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(3650) retentionDays?: number | null;
}

export class PersonalityInvitationDto {
  @IsEnum(PersonalityInvitationDecision)
  decision: PersonalityInvitationDecision;
}

export class PersonalityConsentDto {
  @IsBoolean() shareAggregates: boolean;
}
