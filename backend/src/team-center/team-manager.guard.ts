import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { TeamScopeService } from './team-scope.service';

@Injectable()
export class TeamManagerGuard implements CanActivate {
  constructor(private readonly scope: TeamScopeService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const userId: string | undefined = req.user?.id;
    if (!userId) throw new ForbiddenException('Authentication required');
    const [managedOrgUnitIds, managedRootUnits] = await Promise.all([
      this.scope.getManagedOrgUnitIds(userId),
      this.scope.getManagedRootUnits(userId),
    ]);
    if (!managedOrgUnitIds.length)
      throw new ForbiddenException(
        'User does not manage any active organization unit',
      );
    req.managedOrgUnitIds = managedOrgUnitIds;
    req.managedRootUnits = managedRootUnits;
    return true;
  }
}
