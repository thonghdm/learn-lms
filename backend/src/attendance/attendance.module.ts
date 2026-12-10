import { Module } from '@nestjs/common';
import { MediaFilesModule } from '../admin/media/media-files.module';
import { AttendanceSignaturesService } from './attendance-signatures.service';
import { AttendanceAccessService } from './attendance-access.service';
import { OfflineSessionsService } from './offline-sessions.service';

@Module({
  imports: [MediaFilesModule],
  providers: [
    AttendanceAccessService,
    OfflineSessionsService,
    AttendanceSignaturesService,
  ],
  exports: [
    AttendanceAccessService,
    OfflineSessionsService,
    AttendanceSignaturesService,
  ],
})
export class AttendanceModule {}
