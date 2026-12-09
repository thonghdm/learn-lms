import { IsNotEmpty, IsNumber, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class EnrollCourseDto {
  @IsString()
  @IsNotEmpty()
  courseId: string;
}

export class UpdateProgressDto {
  @IsString()
  @IsNotEmpty()
  courseId: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  progress: number;
}
