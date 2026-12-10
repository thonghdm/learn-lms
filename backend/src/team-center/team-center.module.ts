import { ProgressModule } from '../progress/progress.module';
import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { TeamAttendanceController } from './team-attendance.controller';
import { TeamAttendanceService } from './team-attendance.service';
import { CertificatesModule } from '../admin/certificates/certificates.module';
import { AdminOverviewModule } from '../admin/overview/admin-overview.module';
import { TeamCenterController } from './team-center.controller';
import { TeamManagerGuard } from './team-manager.guard';
import { TeamScopeService } from './team-scope.service';

@Module({
  imports: [
    AdminOverviewModule,
    CertificatesModule,
    AttendanceModule,
    ProgressModule,
  ],
  controllers: [TeamCenterController, TeamAttendanceController],
  providers: [TeamScopeService, TeamManagerGuard, TeamAttendanceService],
  exports: [TeamScopeService],
})
export class TeamCenterModule {}
