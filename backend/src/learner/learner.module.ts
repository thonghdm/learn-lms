import { Module } from '@nestjs/common';
import { LearnerAttendanceService } from './learner-attendance.service';
import { AttendanceModule } from '../attendance/attendance.module';
import { LearnerAttendanceController } from './learner-attendance.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { ProgressModule } from '../progress/progress.module';
import { LearnerDashboardController } from './learner-dashboard.controller';
import { LearnerDashboardService } from './learner-dashboard.service';
import { LearnerCatalogService } from './learner-catalog.service';
import { LearnerCertificatesService } from './learner-certificates.service';
import { LearnerWorkService } from './learner-work.service';
import { CourseReviewService } from './course-review.service';
import { CourseSurveyService } from './course-survey.service';
import { RbacService } from '../rbac/rbac.service';

@Module({
  imports: [PrismaModule, ProgressModule, AttendanceModule],
  controllers: [LearnerDashboardController, LearnerAttendanceController],
  providers: [
    LearnerAttendanceService,
    LearnerDashboardService,
    LearnerCatalogService,
    LearnerCertificatesService,
    LearnerWorkService,
    CourseReviewService,
    CourseSurveyService,
    RbacService,
  ],
  exports: [CourseReviewService, CourseSurveyService],
})
export class LearnerModule {}
