import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AuditService, extractClientIp } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { AuthSessionCleanupService } from './auth-session-cleanup.service';
import { AuthService } from './auth.service';
import { jwtConstants } from './constants';
import {
  INTERNAL_API_KEY_HEADER,
  InternalApiKeyGuard,
  resolveInternalApiKey,
} from './internal-api-key.guard';
import { JwtStrategy } from './jwt.strategy';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    role: { findFirst: jest.Mock };
    orgUnit: { findUnique: jest.Mock };
    authSession: { create: jest.Mock; updateMany: jest.Mock };
    $executeRaw: jest.Mock;
  };
  let auditService: { record: jest.Mock };
  let jwtService: { sign: jest.Mock };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      role: { findFirst: jest.fn().mockResolvedValue(null) },
      orgUnit: { findUnique: jest.fn().mockResolvedValue(null) },
      authSession: {
        create: jest.fn().mockResolvedValue({ id: 'sess-1' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    auditService = { record: jest.fn().mockResolvedValue(undefined) };
    jwtService = { sign: jest.fn().mockReturnValue('signed-token') };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
        { provide: AuditService, useValue: auditService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('strips password hash and trims username in validateUser', async () => {
    const hash = await bcrypt.hash('secret123', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      username: 'alice',
      email: 'alice@example.test',
      password: hash,
      role: 'student',
      active: true,
    });

    const user = await service.validateUser('  alice  ', 'secret123', '127.0.0.1');
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { username: 'alice' },
    });
    expect(user).toBeDefined();
    expect(user.password).toBeUndefined();
    expect(user.username).toBe('alice');
  });

  it('rejects inactive user and records failed login audit without password', async () => {
    const hash = await bcrypt.hash('secret123', 4);
    prisma.user.findUnique.mockResolvedValue({
      id: 'u2',
      username: 'inactive',
      email: 'inactive@example.test',
      password: hash,
      role: 'student',
      active: false,
    });

    const user = await service.validateUser('inactive', 'secret123', '10.0.0.1');
    expect(user).toBeNull();
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH.LOGIN',
        status: 'FAILED',
        errorMessage: 'Account unavailable',
      }),
    );
  });

  it('rejects public self-registration by default (BIZ-01)', async () => {
    const prev = process.env.PUBLIC_REGISTRATION_ENABLED;
    delete process.env.PUBLIC_REGISTRATION_ENABLED;
    try {
      await expect(
        service.register({
          username: 'outsider',
          email: 'outsider@example.test',
          password: 'password123',
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) {
        delete process.env.PUBLIC_REGISTRATION_ENABLED;
      } else {
        process.env.PUBLIC_REGISTRATION_ENABLED = prev;
      }
    }
  });

  it('rejects passwords exceeding 72 UTF-8 bytes on register', async () => {
    const prev = process.env.PUBLIC_REGISTRATION_ENABLED;
    process.env.PUBLIC_REGISTRATION_ENABLED = 'true';
    try {
      const multiByte75 = 'á'.repeat(38);
      await expect(
        service.register({
          username: 'unicodeuser',
          email: 'unicode@example.test',
          password: multiByte75,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    } finally {
      if (prev === undefined) {
        delete process.env.PUBLIC_REGISTRATION_ENABLED;
      } else {
        process.env.PUBLIC_REGISTRATION_ENABLED = prev;
      }
    }
  });

  it('trims identity fields and maps duplicate error to ConflictException', async () => {
    const prev = process.env.PUBLIC_REGISTRATION_ENABLED;
    process.env.PUBLIC_REGISTRATION_ENABLED = 'true';
    try {
      prisma.user.findFirst.mockResolvedValue({ id: 'existing' });
      await expect(
        service.register({
          username: '  alice  ',
          email: '  ALICE@Example.Test ',
          password: 'password123',
        }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: {
          OR: [{ email: 'alice@example.test' }, { username: 'alice' }],
        },
      });
    } finally {
      if (prev === undefined) {
        delete process.env.PUBLIC_REGISTRATION_ENABLED;
      } else {
        process.env.PUBLIC_REGISTRATION_ENABLED = prev;
      }
    }
  });
});

describe('AuthRateLimitGuard & extractClientIp', () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  it('ignores x-forwarded-for unless TRUST_PROXY=true', () => {
    delete process.env.TRUST_PROXY;
    expect(
      extractClientIp({
        headers: { 'x-forwarded-for': '1.2.3.4' },
        ip: '127.0.0.1',
      }),
    ).toBe('127.0.0.1');

    process.env.TRUST_PROXY = 'true';
    expect(
      extractClientIp({
        headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
        ip: '127.0.0.1',
      }),
    ).toBe('1.2.3.4');
  });

  it('throws 429 with Retry-After after exceeding limit', () => {
    process.env.AUTH_RATE_LIMIT_ENABLED = 'true';
    process.env.AUTH_LOGIN_RATE_LIMIT_MAX = '2';
    process.env.AUTH_RATE_LIMIT_WINDOW_MS = '60000';
    delete process.env.TRUST_PROXY;

    const reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue('login');
    const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditService;
    const guard = new AuthRateLimitGuard(reflector, audit);

    const setHeader = jest.fn();
    const ctx = {
      getType: () => 'http',
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { 'x-forwarded-for': '9.9.9.9' },
          ip: '127.0.0.1',
          body: { username: 'bob' },
        }),
        getResponse: () => ({ setHeader }),
      }),
    } as any;

    expect(guard.canActivate(ctx)).toBe(true);
    expect(() => guard.canActivate(ctx)).toThrow(HttpException);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
  });
});

describe('jwtConstants production validation', () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  it('rejects placeholder and shared secrets in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'change-me-in-production';
    expect(() => jwtConstants.secret).toThrow();

    const strong = 'a'.repeat(40);
    process.env.JWT_SECRET = strong;
    process.env.NEXTAUTH_SECRET = strong;
    expect(() => jwtConstants.secret).toThrow();

    process.env.NEXTAUTH_SECRET = 'b'.repeat(40);
    expect(jwtConstants.secret).toBe(strong);
  });
});

describe('InternalApiKeyGuard & resolveInternalApiKey', () => {
  const prevEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  it('validates production INTERNAL_API_KEY requirements and independence', () => {
    process.env.NODE_ENV = 'production';
    process.env.INTERNAL_API_KEY = '';
    expect(() => resolveInternalApiKey()).toThrow();

    process.env.INTERNAL_API_KEY = 'change-me-in-production';
    expect(() => resolveInternalApiKey()).toThrow();

    const strong = 'k'.repeat(64);
    process.env.INTERNAL_API_KEY = strong;
    process.env.JWT_SECRET = strong;
    expect(() => resolveInternalApiKey()).toThrow();

    process.env.JWT_SECRET = 'j'.repeat(64);
    process.env.NEXTAUTH_SECRET = 'n'.repeat(64);
    expect(resolveInternalApiKey()).toBe(strong);
  });

  it('rejects missing or invalid key with 403, allows valid key and /health', () => {
    process.env.NODE_ENV = 'test';
    process.env.INTERNAL_API_KEY = 'f'.repeat(64);
    const guard = new InternalApiKeyGuard();

    const makeCtx = (path: string, key?: string) => {
      const req: Record<string, any> = {
        method: 'GET',
        path,
        headers: key ? { [INTERNAL_API_KEY_HEADER]: key } : {},
      };
      return {
        req,
        ctx: {
          getType: () => 'http',
          switchToHttp: () => ({ getRequest: () => req }),
        } as any,
      };
    };

    expect(guard.canActivate(makeCtx('/health').ctx)).toBe(true);
    expect(() => guard.canActivate(makeCtx('/courses').ctx)).toThrow(ForbiddenException);
    expect(() => guard.canActivate(makeCtx('/courses', 'wrong').ctx)).toThrow(ForbiddenException);

    const valid = makeCtx('/courses', 'f'.repeat(64));
    expect(guard.canActivate(valid.ctx)).toBe(true);
    expect(valid.req.isTrustedInternalProxy).toBe(true);
  });
});

describe('AUTH-03 AuthSession lifecycle unit tests', () => {
  it('AuthService.login creates AuthSession and signs jti, logout revokes only current session', async () => {
    const prisma = {
      authSession: {
        create: jest.fn().mockResolvedValue({ id: 'session-123' }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    const jwtService = { sign: jest.fn().mockReturnValue('jwt-token') };
    const auditService = { record: jest.fn().mockResolvedValue(undefined) };
    const authService = new AuthService(
      prisma as any,
      jwtService as any,
      auditService as any,
    );

    const loginResult = await authService.login(
      {
        id: 'u1',
        username: 'alice',
        email: 'alice@example.test',
        role: 'student',
      },
      '127.0.0.1',
    );
    expect(loginResult.access_token).toBe('jwt-token');
    expect(prisma.authSession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'u1' }),
      }),
    );
    expect(jwtService.sign).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'u1', jti: 'session-123' }),
    );

    const logoutResult = await authService.logout(
      {
        id: 'u1',
        username: 'alice',
        email: 'alice@example.test',
        sessionId: 'session-123',
      },
      '127.0.0.1',
    );
    expect(logoutResult).toEqual({ success: true });
    expect(prisma.authSession.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'session-123',
        userId: 'u1',
        revokedAt: null,
      },
      data: { revokedAt: expect.any(Date) },
    });
  });

  it('JwtStrategy.validate rejects missing jti, revoked/expired sessions, and accepts active session', async () => {
    const prisma = {
      authSession: {
        findFirst: jest.fn(),
      },
    };
    const strategy = new JwtStrategy(prisma as any);

    await expect(strategy.validate({ sub: 'u1' })).rejects.toThrow(
      UnauthorizedException,
    );
    expect(prisma.authSession.findFirst).not.toHaveBeenCalled();

    prisma.authSession.findFirst.mockResolvedValueOnce(null);
    await expect(
      strategy.validate({ sub: 'u1', jti: 'revoked-or-expired' }),
    ).rejects.toThrow(UnauthorizedException);

    prisma.authSession.findFirst.mockResolvedValueOnce({
      id: 'sess-active',
      user: {
        id: 'u1',
        username: 'alice',
        email: 'alice@example.test',
        role: 'student',
        firstName: 'Alice',
        lastName: 'Nguyen',
        employeeCode: null,
        active: true,
        userRoles: [],
      },
    });
    const validated = await strategy.validate({
      sub: 'u1',
      jti: 'sess-active',
    });
    expect(validated).toMatchObject({
      id: 'u1',
      username: 'alice',
      sessionId: 'sess-active',
    });
  });

  it('AuthSessionCleanupService deletes expired and old revoked sessions', async () => {
    const prisma = {
      authSession: {
        deleteMany: jest.fn().mockResolvedValue({ count: 3 }),
      },
    };
    const cleanup = new AuthSessionCleanupService(prisma as any);
    const now = new Date('2026-12-14T12:00:00.000Z');
    const deleted = await cleanup.cleanupExpiredSessions(now);
    expect(deleted).toBe(3);
    expect(prisma.authSession.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { expiresAt: { lte: now } },
          {
            revokedAt: {
              lte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000),
            },
          },
        ],
      },
    });
  });
});
