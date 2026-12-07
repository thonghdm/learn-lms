import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { PrismaModule } from '../../prisma/prisma.module';
import { PermissionsGuard } from '../../rbac/permissions.guard';
import { RbacService } from '../../rbac/rbac.service';
import { AiModule } from '../../ai/ai.module';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { AssessmentAssignmentsService } from './assessment-assignments.service';
import { AssessmentsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';
import { QuestionImportService } from './question-import.service';

@Module({
  imports: [PrismaModule, AuthModule, AiModule],
  controllers: [AssessmentsController, QuestionsController],
  providers: [
    AssessmentsService,
    AssessmentAssignmentsService,
    QuestionsService,
    QuestionImportService,
    EnrollmentTargetsService,
    RbacService,
    PermissionsGuard,
  ],
})
export class AssessmentsModule {}
