import { Module } from '@nestjs/common';
import { CertificatesModule } from '../admin/certificates/certificates.module';
import { AdminOverviewModule } from '../admin/overview/admin-overview.module';
import { TeamCenterController } from './team-center.controller';
import { TeamManagerGuard } from './team-manager.guard';
import { TeamScopeService } from './team-scope.service';

@Module({
  imports: [AdminOverviewModule, CertificatesModule],
  controllers: [TeamCenterController],
  providers: [TeamScopeService, TeamManagerGuard],
  exports: [TeamScopeService],
})
export class TeamCenterModule {}
