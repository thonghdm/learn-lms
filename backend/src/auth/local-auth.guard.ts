import { ExecutionContext, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { AuditScope, AuditSource, AuditStatus } from '@prisma/client';
import { AuditService, extractClientIp } from '../audit/audit.service';

@Injectable()
export class LocalAuthGuard extends AuthGuard('local') {
  constructor(@Optional() private readonly auditService?: AuditService) {
    super();
  }

  handleRequest<TUser = any>(
    err: any,
    user: TUser,
    _info: any,
    context: ExecutionContext,
  ): TUser {
    const req = context.switchToHttp().getRequest();
    const ipAddress = extractClientIp(req);
    const attemptedUsername =
      typeof req?.body?.username === 'string' ? req.body.username.trim() : null;

    if (err || !user) {
      void this.auditService?.record({
        actorEmail: attemptedUsername,
        action: 'AUTH.LOGIN_FAILED',
        resourceType: 'Auth',
        resourceName: attemptedUsername,
        source: AuditSource.ANONYMOUS,
        httpMethod: 'POST',
        path: '/auth/login',
        ipAddress,
        status: AuditStatus.FAILED,
        auditScope: AuditScope.PLATFORM,
        organizationId: null,
        errorMessage: err instanceof Error ? err.message : 'Invalid username or password',
      });
      throw err || new UnauthorizedException();
    }

    const authenticated = user as { id?: string; email?: string; username?: string };
    void this.auditService?.record({
      actorId: authenticated.id,
      actorEmail: authenticated.email || authenticated.username || attemptedUsername,
      action: 'AUTH.LOGIN',
      resourceType: 'Auth',
      resourceId: authenticated.id,
      resourceName: authenticated.username || attemptedUsername,
      source: AuditSource.HTTP,
      httpMethod: 'POST',
      path: '/auth/login',
      ipAddress,
      status: AuditStatus.SUCCESS,
      auditScope: AuditScope.PLATFORM,
      organizationId: null,
    });

    return user;
  }
}
