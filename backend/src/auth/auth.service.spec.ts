import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AuditService, extractClientIp } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { AuthService } from './auth.service';
import { jwtConstants } from './constants';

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

  it('rejects passwords exceeding 72 UTF-8 bytes on register', async () => {
    const multiByte75 = 'á'.repeat(38);
    await expect(
      service.register({
        username: 'unicodeuser',
        email: 'unicode@example.test',
        password: multiByte75,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('trims identity fields and maps duplicate error to ConflictException', async () => {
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
