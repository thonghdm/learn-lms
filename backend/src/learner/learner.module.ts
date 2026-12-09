import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ProgressModule } from '../progress/progress.module';
import { LearnerDashboardController } from './learner-dashboard.controller';
import { LearnerDashboardService } from './learner-dashboard.service';
import { LearnerCatalogService } from './learner-catalog.service';
import { LearnerCertificatesService } from './learner-certificates.service';
import { LearnerWorkService } from './learner-work.service';
import { CourseReviewService } from './course-review.service';
import { CourseSurveyService } from './course-survey.service';

@Module({
  imports: [PrismaModule, ProgressModule],
  controllers: [LearnerDashboardController],
  providers: [
    LearnerDashboardService,
    LearnerCatalogService,
    LearnerCertificatesService,
    LearnerWorkService,
    CourseReviewService,
    CourseSurveyService,
  ],
  exports: [CourseReviewService, CourseSurveyService],
})
export class LearnerModule {}
