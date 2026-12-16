import {
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  IsNotEmpty,
  Max,
  Min,
} from 'class-validator';

export class UpdateVideoProgressDto {
  @IsString()
  @IsNotEmpty()
  lessonId: string;

  @IsString()
  @IsNotEmpty()
  courseId: string;

  @IsNumber()
  @Min(0)
  @Max(86_400)
  @IsOptional()
  watchTime?: number;

  @IsBoolean()
  @IsOptional()
  completed?: boolean;

  /** Video length reported by the player; used to evaluate `videoCompletionPercent`. */
  @IsNumber()
  @Min(0)
  @Max(86_400)
  @IsOptional()
  videoDurationSeconds?: number;
}
