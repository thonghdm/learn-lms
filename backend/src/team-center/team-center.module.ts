import { Module } from '@nestjs/common';
import { TeamCenterController } from './team-center.controller';
import { TeamManagerGuard } from './team-manager.guard';
import { TeamScopeService } from './team-scope.service';

@Module({
  controllers: [TeamCenterController],
  providers: [TeamScopeService, TeamManagerGuard],
  exports: [TeamScopeService],
})
export class TeamCenterModule {}
