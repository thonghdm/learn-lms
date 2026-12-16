import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSION_KEY } from './permissions.decorator';
import { RbacAction, RbacModuleKey } from './rbac.constants';
import { hasPermission, isAdmin, RbacService } from './rbac.service';
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbac: RbacService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const permission = this.reflector.getAllAndOverride<{
      module: RbacModuleKey;
      action: RbacAction;
    }>(PERMISSION_KEY, [context.getHandler(), context.getClass()]);
    const id = context.switchToHttp().getRequest().user?.id;
    if (!id) throw new ForbiddenException('Authentication required');
    const academic = this.reflector.get<boolean>(
      'academicAccess',
      context.getClass(),
    );
    if (academic) {
      await this.rbac.requireAcademicMembership(id);
    }
    const user = await this.rbac.user(id);
    if (!user.active) throw new ForbiddenException('Account suspended');
    if (academic && permission) {
      context.switchToHttp().getRequest().capabilities = {
        create: hasPermission(user, permission.module, 'create'),
        update: hasPermission(user, permission.module, 'update'),
        delete: hasPermission(user, permission.module, 'delete'),
      };
    }
    if (
      permission?.module.startsWith('personality_') &&
      !(await this.rbac.hasActiveAcademicMembership(id))
    )
      throw new ForbiddenException('Academic membership required');
    if (isAdmin(user)) return true;
    if (
      !permission ||
      !hasPermission(user, permission.module, permission.action)
    )
      throw new ForbiddenException('Permission denied');
    return true;
  }
}
