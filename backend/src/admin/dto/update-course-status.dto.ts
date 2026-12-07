import { ApiProperty } from '@nestjs/swagger';
import { CourseStatus } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateCourseStatusDto {
  @ApiProperty({ enum: CourseStatus, description: 'New course lifecycle status' })
  @IsEnum(CourseStatus)
  status: CourseStatus;
}
