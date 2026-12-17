import { PartialType } from '@nestjs/swagger';
import { QuestionType } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { languages } from '../courses/ai-wizard.dto';
import { PageQueryDto } from '../programs/program.dto';

export class QuestionsQueryDto extends PageQueryDto {
  @IsOptional() @IsIn(['', 'ALL', ...Object.values(QuestionType)]) type?:
    QuestionType | '' | 'ALL';
  @IsOptional() @IsIn(['', 'ALL', ...languages]) language?: string;
  @IsOptional() @IsString() tagId?: string;
}
export class CreateQuestionDto {
  @IsEnum(QuestionType) type: QuestionType;
  @IsString() @Matches(/\S/) @MaxLength(10000) prompt: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(10000, { each: true })
  options: string[];
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  correctIndices: number[];
  @IsOptional() @IsString() @MaxLength(10000) explanation?: string | null;
  @IsIn(languages) language = 'vi';
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  tagIds?: string[];
}
export class UpdateQuestionDto extends PartialType(CreateQuestionDto, {
  skipNullProperties: false,
}) {
  // PartialType inherits initializers from its base; omitted PATCH fields must stay absent.
  constructor() {
    super();
    delete this.language;
  }
}
export class ImportQuestionsDto {
  @IsString() @MaxLength(10485760) csv: string;
  @IsOptional() @IsBoolean() skipDuplicates?: boolean;
  @IsOptional() @IsString() @MaxLength(128) idempotencyKey?: string;
}
export class GenerateQuestionsDto {
  @IsString() @Matches(/\S/) @MaxLength(300) topic: string;
  @IsInt() @Min(1) @Max(15) count: number;
  @IsOptional() @IsEnum(QuestionType) type?: QuestionType;
  @IsIn(languages) language: string;
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  tagIds?: string[];
}
