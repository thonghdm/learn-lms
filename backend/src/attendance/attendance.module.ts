import { Module } from '@nestjs/common';
import { RbacService } from '../rbac/rbac.service';
import { ProgressModule } from '../progress/progress.module';
import { TeamAttendanceService } from '../team-center/team-attendance.service';
import { MediaFilesModule } from '../admin/media/media-files.module';
import { AttendanceSignaturesService } from './attendance-signatures.service';
import { AttendanceAccessService } from './attendance-access.service';
import { OfflineSessionsService } from './offline-sessions.service';

@Module({
  imports: [MediaFilesModule, ProgressModule],
  providers: [
    RbacService,
    TeamAttendanceService,
    AttendanceAccessService,
    OfflineSessionsService,
    AttendanceSignaturesService,
  ],
  exports: [
    TeamAttendanceService,
    AttendanceAccessService,
    OfflineSessionsService,
    AttendanceSignaturesService,
  ],
})
export class AttendanceModule {}
