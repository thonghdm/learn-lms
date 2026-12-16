import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { AuditScope, AuditSource, AuditStatus } from '@prisma/client';
import { Observable, catchError, tap, throwError } from 'rxjs';
import {
  ACADEMIC_ORGANIZATION_ID,
  AuditService,
  extractClientIp,
} from './audit.service';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function resolveAdminAuditScope(path: string): {
  auditScope: AuditScope;
  organizationId: string | null;
} {
  if (
    /^\/admin\/(?:settings|notification-settings|media\/storage)(?:\/|$)/.test(
      path,
    )
  ) {
    return { auditScope: AuditScope.PLATFORM, organizationId: null };
  }
  return {
    auditScope: AuditScope.ACADEMIC,
    organizationId: ACADEMIC_ORGANIZATION_ID,
  };
}

function deriveActionAndResource(
  method: string,
  path: string,
): {
  action: string;
  resourceType: string;
} {
  const segments = path
    .split('/')
    .filter(Boolean)
    .filter((seg) => seg !== 'admin');

  const rawEntity = segments[0] || 'system';
  const subAction = segments[2];
  if (rawEntity === 'settings' && segments[1] === 'reset-defaults') {
    return {
      action: 'SITESETTINGS.RESET_DEFAULTS',
      resourceType: 'SiteSettings',
    };
  }
  if (rawEntity === 'personality') {
    const entity = segments[1];
    const resource = entity === 'questions' ? 'PersonalityQuestion'
      : entity === 'assessments' ? 'PersonalityVersion' : 'PersonalitySettings';
    const operation = segments[3] ?? (method === 'POST' ? 'create' : 'update');
    return { action: `${resource.toUpperCase()}.${operation.toUpperCase()}`, resourceType: resource };
  }

  const entityMap: Record<string, string> = {
    courses: 'Course',
    lessons: 'Lesson',
    users: 'User',
    'org-units': 'OrgUnit',
    roles: 'Role',
    tags: 'Tag',
    media: 'Media',
    assessments: 'Assessment',
    questions: 'Question',
    settings: 'SiteSettings',
    'notification-settings': 'NotificationSettings',
    certificates: 'Certificate',
    announcements: 'Announcement',
  };

  const resourceType = entityMap[rawEntity] || rawEntity;
  const upperEntity = resourceType.toUpperCase();

  if (subAction) {
    return {
      action: `${upperEntity}.${subAction.toUpperCase().replace(/[^A-Z0-9_]/g, '_')}`,
      resourceType,
    };
  }

  const verbMap: Record<string, string> = {
    POST: 'CREATE',
    PATCH: 'UPDATE',
    PUT: 'UPDATE',
    DELETE: 'DELETE',
  };

  return {
    action: `${upperEntity}.${verbMap[method] || method}`,
    resourceType,
  };
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest();
    const method = String(req.method || '').toUpperCase();
    const path = String(req.path || '');

    if (!WRITE_METHODS.has(method) || !path.startsWith('/admin/')) {
      return next.handle();
    }

    const { action, resourceType } = deriveActionAndResource(method, path);
    const scopeClassification = resolveAdminAuditScope(path);
    const hasDomainAudit =
      (method === 'POST' &&
        /^\/admin\/course-assignments(?:\/[^/]+\/sync)?\/?$/.test(path)) ||
      /^\/admin\/courses\/[^/]+\/homework(?:\/|$)/.test(path);
    const ipAddress = extractClientIp(req);
    const actor = req.user as
      { id?: string; email?: string; username?: string } | undefined;
    const reqResourceId =
      typeof req.params?.id === 'string' ? req.params.id : null;
    const reqResourceName =
      typeof req.body?.title === 'string'
        ? req.body.title
        : typeof req.body?.username === 'string'
          ? req.body.username
          : typeof req.body?.name === 'string'
            ? req.body.name
            : null;

    return next.handle().pipe(
      tap((responseBody) => {
        if (hasDomainAudit) return;
        const res = responseBody as
          | { id?: string; title?: string; username?: string; name?: string }
          | undefined;
        void this.auditService.record({
          actorId: actor?.id,
          actorEmail: actor?.email || actor?.username || null,
          action,
          resourceType,
          resourceId: res?.id || reqResourceId,
          resourceName:
            res?.title || res?.username || res?.name || reqResourceName,
          source: actor ? AuditSource.HTTP : AuditSource.ANONYMOUS,
          httpMethod: method,
          path,
          ipAddress,
          status: AuditStatus.SUCCESS,
          auditScope: scopeClassification.auditScope,
          organizationId: scopeClassification.organizationId,
        });
      }),
      catchError((error) => {
        const message =
          error instanceof Error
            ? error.message
            : typeof error === 'string'
              ? error
              : 'Request failed';
        void this.auditService.record({
          actorId: actor?.id,
          actorEmail: actor?.email || actor?.username || null,
          action,
          resourceType,
          resourceId: reqResourceId,
          resourceName: reqResourceName,
          source: actor ? AuditSource.HTTP : AuditSource.ANONYMOUS,
          httpMethod: method,
          path,
          ipAddress,
          status: AuditStatus.FAILED,
          auditScope: scopeClassification.auditScope,
          organizationId: scopeClassification.organizationId,
          errorMessage: message,
        });
        return throwError(() => error);
      }),
    );
  }
}
