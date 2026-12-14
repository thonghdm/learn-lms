import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';

export const INTERNAL_API_KEY_HEADER = 'x-internal-api-key';
export const DEV_INTERNAL_API_KEY =
  'development-only-internal-api-key-change-before-deploying';

const INSECURE_INTERNAL_KEYS = new Set([
  DEV_INTERNAL_API_KEY,
  'change-me-in-production',
  'replace-with-your-own-random-secret',
  'your-secret-here-replace-in-production',
  'development-only-change-before-deploying',
]);

export function resolveInternalApiKey(): string | null {
  const key = process.env.INTERNAL_API_KEY?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (
      !key ||
      Buffer.byteLength(key, 'utf8') < 32 ||
      INSECURE_INTERNAL_KEYS.has(key)
    ) {
      throw new Error(
        'INTERNAL_API_KEY must be a unique random secret of at least 32 bytes in production',
      );
    }
    const jwtSecret = process.env.JWT_SECRET?.trim();
    const nextAuthSecret = process.env.NEXTAUTH_SECRET?.trim();
    if ((jwtSecret && key === jwtSecret) || (nextAuthSecret && key === nextAuthSecret)) {
      throw new Error(
        'INTERNAL_API_KEY must be independent from JWT_SECRET and NEXTAUTH_SECRET in production',
      );
    }
    return key;
  }
  if (process.env.NODE_ENV === 'test') {
    return key || null;
  }
  return key || DEV_INTERNAL_API_KEY;
}

export function timingSafeKeyEquals(expected: string, provided: string): boolean {
  const expectedDigest = createHash('sha256').update(expected).digest();
  const providedDigest = createHash('sha256').update(provided).digest();
  return timingSafeEqual(expectedDigest, providedDigest);
}

@Injectable()
export class InternalApiKeyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const method = String(req.method || '').toUpperCase();
    const path = String(req.path || '');
    if (method === 'GET' && path === '/health') {
      return true;
    }

    const expected = resolveInternalApiKey();
    if (expected === null) {
      return true;
    }

    const raw = req.headers?.[INTERNAL_API_KEY_HEADER];
    const provided = typeof raw === 'string' ? raw.trim() : '';
    if (!provided || !timingSafeKeyEquals(expected, provided)) {
      throw new ForbiddenException('Invalid internal API key');
    }

    req.isTrustedInternalProxy = true;
    return true;
  }
}
