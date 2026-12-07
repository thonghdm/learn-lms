import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  ValidateIf,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
export class OrderedIdsDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  orderedIds: string[];
}
export class GlossaryEntryDto {
  @IsString() @IsNotEmpty() @MaxLength(500) term: string;
  @IsString() @MaxLength(10000) definition: string;
}
export class CreateChapterDto {
  @IsString() @IsNotEmpty() @MaxLength(200) title: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  description?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  content?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  videoUrl?: string;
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
export class HomeworkDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  homeworkEnabled?: boolean;
  @IsOptional() @IsString() homeworkPrompt?: string | null;
  @IsOptional() @IsDateString() homeworkDueAt?: string | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  homeworkRequiredForCompletion?: boolean;
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  homeworkAllowResubmitBeforeReview?: boolean;
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(3650)
  homeworkResubmitDays?: number;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  homeworkGraderIds?: string[];
}
