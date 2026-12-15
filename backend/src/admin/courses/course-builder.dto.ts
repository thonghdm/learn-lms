import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  ValidateIf,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { AssessmentPlacement } from '@prisma/client';

export const MAX_VIDEO_DURATION_SECONDS = 86_400;
export class OrderedIdsDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  orderedIds: string[];
}

export class AssessmentLinksReorderDto {
  @IsEnum(AssessmentPlacement)
  placement: AssessmentPlacement;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  chapterId?: string | null;

  @IsOptional()
  @IsUUID()
  sessionId?: string | null;

  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  orderedLinkIds: string[];
}

export class UpdateAssessmentLinkDto {
  @IsBoolean()
  requiredForCompletion: boolean;
}
export class GlossaryEntryDto {
  @IsString() @IsNotEmpty() @MaxLength(500) term: string;
  @IsString() @MaxLength(10000) definition: string;
}
export class CreateChapterDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  description?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  content?: string;
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  @Matches(/^$|^(https?:\/\/.+|\/media\/.+)$/i, {
    message: 'Video URL must be an http(s) URL or a path under /media/.',
  })
  videoUrl?: string | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  order?: number;
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  minReadMinutes?: number;
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(100)
  videoCompletionPercent?: number;
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsInt()
  @Min(1)
  @Max(MAX_VIDEO_DURATION_SECONDS)
  videoDurationSeconds?: number | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => GlossaryEntryDto)
  glossaryJson?: GlossaryEntryDto[];
  @IsOptional() @IsString() primaryMediaId?: string | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  attachmentMediaIds?: string[];
}
export class UpdateChapterDto extends PartialType(CreateChapterDto, {
  skipNullProperties: false,
}) {}
