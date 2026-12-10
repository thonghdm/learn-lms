import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TeamScopeService } from './team-scope.service';

@Controller('team-center')
@UseGuards(JwtAuthGuard)
export class TeamCenterController {
  constructor(private readonly scope: TeamScopeService) {}

  @Get('scope')
  getScope(@Req() req: { user: { id: string } }) {
    return this.scope.getScopeSummary(req.user.id);
  }
}
