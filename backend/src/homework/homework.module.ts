import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaFilesModule } from '../admin/media/media-files.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RbacService } from '../rbac/rbac.service';
import { PermissionsGuard } from '../rbac/permissions.guard';
import { NotificationsModule } from '../organizations/notifications.module';
import { ProgressModule } from '../progress/progress.module';
import {
  AdminHomeworkController,
  HomeworkReviewController,
} from './admin-homework.controller';
import { HomeworkAccessService } from './homework-access.service';
import { HomeworkFilePurgeWorker } from './homework-file-purge.worker';
import { LearnerHomeworkController } from './learner-homework.controller';
import { HomeworkService } from './homework.service';

@Module({
  imports: [
    AuthModule,
    PrismaModule,
    MediaFilesModule,
    NotificationsModule,
    ProgressModule,
  ],
  controllers: [
    AdminHomeworkController,
    HomeworkReviewController,
    LearnerHomeworkController,
  ],
  providers: [
    HomeworkService,
    HomeworkAccessService,
    HomeworkFilePurgeWorker,
    RbacService,
    PermissionsGuard,
  ],
})
export class HomeworkModule {}
