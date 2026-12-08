import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import ProgressService from './progress.service';
import ProgressController from './progress.controller';
import { CourseCompletionService } from './course-completion.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProgressController],
  providers: [ProgressService, CourseCompletionService],
  exports: [ProgressService, CourseCompletionService],
})
export class ProgressModule {}
