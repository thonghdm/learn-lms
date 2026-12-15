import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CourseStatus } from '@prisma/client';
import { IsBoolean, IsEnum, ValidateIf } from 'class-validator';

export class UpdateCourseStatusDto {
  @ApiProperty({ enum: CourseStatus, description: 'New course lifecycle status' })
  @IsEnum(CourseStatus)
  status: CourseStatus;

  @ApiPropertyOptional({ description: 'Catalog visibility for published courses' })
  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  isPublic?: boolean;
}
