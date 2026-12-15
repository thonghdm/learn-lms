import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { CourseEnrollmentMode } from '@prisma/client';
import { GlossaryEntryDto } from './course-builder.dto';
const optional = (_: unknown, v: unknown) => v !== undefined;
export const languages = ['vi', 'zh-TW', 'en'];
export class WizardOutlineDto {
  @IsString() @Matches(/\S/) @MaxLength(300) topic: string;
  @ValidateIf(optional) @IsString() @MaxLength(200000) sourceText?: string;
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  mediaAssetIds?: string[];
  @IsIn(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']) difficulty: string;
  @IsIn(languages) primaryLanguage: string;
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsIn(languages, { each: true })
  additionalLanguages?: string[];
  @ValidateIf(optional) @IsInt() @Min(1) @Max(12) chapterCount?: number;
}
export class OutlineChapterDto {
  @IsString() @Matches(/\S/) @MaxLength(300) title: string;
  @ValidateIf(optional) @IsString() @MaxLength(10000) summary?: string;
  @ValidateIf(optional) @IsInt() @Min(0) @Max(10000) estimatedMinutes?: number;
}
export class WizardContentDto {
  @IsString() @Matches(/\S/) @MaxLength(300) title: string;
  @ValidateIf(optional) @IsString() @MaxLength(200000) description?: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsDefined({ each: true })
  @ValidateNested({ each: true })
  @Type(() => OutlineChapterDto)
  outline: OutlineChapterDto[];
  @ValidateIf(optional) @IsString() @MaxLength(2000) stylePrompt?: string;
  @IsIn(['CONCISE', 'STANDARD', 'DETAILED']) detailLevel: string;
  @IsIn(languages) primaryLanguage: string;
}
export class WizardChapterDto {
  @IsString() @Matches(/\S/) @MaxLength(300) title: string;
  @ValidateIf(optional) @IsString() @MaxLength(200000) description?: string;
  @IsString() @Matches(/\S/) @MaxLength(200000) content: string;
  @ValidateIf(optional) @IsInt() @Min(0) @Max(10000) minReadMinutes?: number;
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(1000)
  @IsDefined({ each: true })
  @ValidateNested({ each: true })
  @Type(() => GlossaryEntryDto)
  glossaryJson?: GlossaryEntryDto[];
}
export class WizardQuizDto {
  @IsString() @Matches(/\S/) @MaxLength(300) title: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsDefined({ each: true })
  @ValidateNested({ each: true })
  @Type(() => WizardChapterDto)
  chapters: WizardChapterDto[];
  @ValidateIf(optional) @IsInt() @Min(3) @Max(15) questionCount?: number;
  @IsIn(languages) primaryLanguage: string;
}
export class WizardQuestionDto {
  @IsString() @Matches(/\S/) @MaxLength(10000) question: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(10000, { each: true })
  options: string[];
  @IsInt() @Min(0) correctIndex: number;
  @ValidateIf(optional) @IsString() @MaxLength(10000) explanation?: string;
}
export class WizardFinalizeDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  title: string;
  @ValidateIf(optional)
  @IsString()
  @MaxLength(50)
  @Matches(/^$|^[A-Za-z0-9._-]+$/)
  code?: string;
  @IsString() @MaxLength(200000) description: string;
  @ValidateIf(optional)
  @IsString()
  @Matches(/^$|^(https?:\/\/.+|\/(?:images|media)\/.+)$/i)
  imageUrl?: string;
  @ValidateIf(optional) @IsNumber() @Min(0) price?: number;
  @ValidateIf(optional) @IsString() @IsNotEmpty() instructorId?: string;
  @ValidateIf(optional) @IsIn(languages) primaryLanguage?: string;
  @ValidateIf(optional)
  @IsEnum(CourseEnrollmentMode)
  enrollmentMode?: CourseEnrollmentMode;
  @ValidateIf(optional) @IsIn(['DRAFT', 'PUBLISHED']) status?:
    'DRAFT' | 'PUBLISHED';
  @ValidateIf(optional) @IsBoolean() isPublic?: boolean;
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  tagIds?: string[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @IsDefined({ each: true })
  @ValidateNested({ each: true })
  @Type(() => WizardChapterDto)
  chapters: WizardChapterDto[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayMaxSize(100)
  @IsDefined({ each: true })
  @ValidateNested({ each: true })
  @Type(() => WizardQuestionDto)
  quizQuestions?: WizardQuestionDto[];
  @ValidateIf(optional)
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  usageLogIds?: string[];
}
