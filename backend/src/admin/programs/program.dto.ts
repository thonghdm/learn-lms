import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  ValidateIf,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { CourseEnrollmentMode, CourseStatus } from '@prisma/client';
export class PageQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(200)
  search?: string;
  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 10;
}
export class ProgramsQueryDto extends PageQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['ALL', ...Object.values(CourseStatus)])
  status?: 'ALL' | CourseStatus;
}
export class ProgramPinDto {
  @IsBoolean()
  pinned: boolean;
}
export class ProgramReorderDto {
  @IsArray()
  @ArrayMaxSize(10000)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  orderedIds: string[];
}
export class ProgramCourseDto {
  @IsString() @IsNotEmpty() courseId: string;
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  order?: number;
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  isRequired?: boolean;
}
export class CreateProgramDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(50)
  @Matches(/^$|^[A-Za-z0-9._-]+$/)
  code?: string;
  @IsString() @IsNotEmpty() @MaxLength(200) title: string;
  @IsOptional() @IsString() description?: string | null;
  @IsOptional()
  @IsString()
  @Matches(/^$|^(https?:\/\/.+|\/(?:images|media)\/.+)$/i)
  coverUrl?: string | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CourseStatus)
  status?: CourseStatus;
  @ValidateIf((_object, value) => value !== undefined)
  @IsEnum(CourseEnrollmentMode)
  enrollmentMode?: CourseEnrollmentMode;
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  staged?: boolean;
  @ValidateIf((_object, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(500)
  electiveCreditsRequired?: number;
  @IsOptional() @IsString() certificateTemplateId?: string | null;
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ProgramCourseDto)
  courses?: ProgramCourseDto[];
}
export class UpdateProgramDto extends PartialType(CreateProgramDto, {
  skipNullProperties: false,
}) {}
