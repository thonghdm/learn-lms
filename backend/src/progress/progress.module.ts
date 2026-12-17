import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RbacService } from '../rbac/rbac.service';
import ProgressService from './progress.service';
import ProgressController from './progress.controller';
import { CourseCompletionService } from './course-completion.service';
import { CertificateSnapshotService } from './certificate-snapshot.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProgressController],
  providers: [
    ProgressService,
    CourseCompletionService,
    CertificateSnapshotService,
    RbacService,
  ],
  exports: [
    ProgressService,
    CourseCompletionService,
    CertificateSnapshotService,
  ],
})
export class ProgressModule {}
