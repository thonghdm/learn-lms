import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export interface SurveyAnswerInputDto {
  questionId: string;
  value: string | number | string[];
}

export class UpsertCourseReviewDto {
  @Transform(({ value }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;

  @IsOptional()
  @IsBoolean()
  anonymous?: boolean;
}

export class AdminCourseReviewsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;
}

export class UpsertCourseSurveyDto {
  @IsString()
  @IsNotEmpty()
  surveyTemplateId: string;

  @IsString()
  @IsNotEmpty()
  surveyTemplateRevision: string;

  @IsOptional()
  @IsBoolean()
  anonymous?: boolean;

  @IsArray()
  @ArrayMaxSize(100)
  answers: SurveyAnswerInputDto[];
}

export class AdminCourseSurveyQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number;
}
