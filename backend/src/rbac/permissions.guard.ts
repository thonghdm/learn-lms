import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  PERMISSION_ANY_KEY,
  PERMISSION_KEY,
  PermissionRequirement,
} from './permissions.decorator';
import { RbacAction, RbacModuleKey } from './rbac.constants';
import { hasPermission, isAdmin, RbacService } from './rbac.service';
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rbac: RbacService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const permission = this.reflector.getAllAndOverride<PermissionRequirement>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const anyPermissions = this.reflector.getAllAndOverride<
      PermissionRequirement[]
    >(PERMISSION_ANY_KEY, [context.getHandler(), context.getClass()]);
    const requirements = anyPermissions?.length
      ? anyPermissions
      : permission
        ? [permission]
        : [];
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
    if (academic && requirements.length > 0) {
      context.switchToHttp().getRequest().capabilities = {
        create: requirements.some((r) => hasPermission(user, r.module, 'create')),
        update: requirements.some((r) => hasPermission(user, r.module, 'update')),
        delete: requirements.some((r) => hasPermission(user, r.module, 'delete')),
      };
    }
    if (
      requirements.some((r) => r.module.startsWith('personality_')) &&
      !(await this.rbac.hasActiveAcademicMembership(id))
    )
      throw new ForbiddenException('Academic membership required');
    if (isAdmin(user)) return true;
    if (
      requirements.length === 0 ||
      !requirements.some((r) => hasPermission(user, r.module, r.action))
    )
      throw new ForbiddenException('Permission denied');
    return true;
  }
}
