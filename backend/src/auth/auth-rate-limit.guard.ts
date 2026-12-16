import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditScope, AuditSource, AuditStatus } from '@prisma/client';
import { AuditService, extractClientIp } from '../audit/audit.service';

export type AuthRateLimitKind = 'login' | 'register';

const AUTH_RATE_LIMIT_KEY = 'authRateLimitKind';
const MAX_BUCKETS = 10_000;

export const AuthRateLimit = (kind: AuthRateLimitKind) =>
  SetMetadata(AUTH_RATE_LIMIT_KEY, kind);

interface Bucket {
  count: number;
  resetAt: number;
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private static readonly sharedBuckets = new Map<string, Bucket>();
  private readonly buckets = AuthRateLimitGuard.sharedBuckets;

  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
  ) {}

  reset(): void {
    AuthRateLimitGuard.sharedBuckets.clear();
  }

  private isEnabled(): boolean {
    return process.env.AUTH_RATE_LIMIT_ENABLED !== 'false';
  }

  private getWindowMs(): number {
    const parsed = Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 900_000;
  }

  private getMax(kind: AuthRateLimitKind): number {
    const envValue =
      kind === 'login'
        ? process.env.AUTH_LOGIN_RATE_LIMIT_MAX
        : process.env.AUTH_REGISTER_RATE_LIMIT_MAX;
    const parsed = Number(envValue);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
    return kind === 'login' ? 20 : 10;
  }

  private consume(key: string, max: number, windowMs: number, now: number): number | null {
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      if (this.buckets.size >= MAX_BUCKETS) {
        this.prune(now);
      }
      this.buckets.set(key, { count: 1, resetAt: now + windowMs });
      return null;
    }
    if (existing.count >= max) {
      return Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    }
    existing.count += 1;
    return null;
  }

  private prune(now: number): void {
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.resetAt <= now) {
        this.buckets.delete(key);
      }
    }
    if (this.buckets.size >= MAX_BUCKETS) {
      const oldest = this.buckets.keys().next().value;
      if (oldest !== undefined) {
        this.buckets.delete(oldest);
      }
    }
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.isEnabled() || context.getType() !== 'http') {
      return true;
    }

    const kind = this.reflector.getAllAndOverride<AuthRateLimitKind>(
      AUTH_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!kind) {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const ip = extractClientIp(req) ?? 'unknown';
    const windowMs = this.getWindowMs();
    const now = Date.now();
    const ipMax = this.getMax(kind);

    let retryAfter = this.consume(`${kind}:ip:${ip}`, ipMax, windowMs, now);
    const rawUsername =
      kind === 'login' && typeof req.body?.username === 'string'
        ? req.body.username.trim().toLowerCase()
        : '';

    if (retryAfter === null && kind === 'login' && rawUsername) {
      const userMax = Math.max(1, Math.floor(ipMax / 2));
      retryAfter = this.consume(
        `${kind}:ip_user:${ip}:${rawUsername}`,
        userMax,
        windowMs,
        now,
      );
    }

    if (retryAfter !== null) {
      res?.setHeader?.('Retry-After', String(retryAfter));
      void this.auditService.record({
        action: kind === 'login' ? 'AUTH.LOGIN' : 'AUTH.REGISTER',
        resourceType: 'User',
        resourceName: rawUsername || null,
        source: AuditSource.ANONYMOUS,
        httpMethod: 'POST',
        path: kind === 'login' ? '/auth/login' : '/auth/register',
        ipAddress: ip === 'unknown' ? null : ip,
        status: AuditStatus.FAILED,
        auditScope: AuditScope.PLATFORM,
        organizationId: null,
        errorMessage: 'Rate limited',
      });
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
