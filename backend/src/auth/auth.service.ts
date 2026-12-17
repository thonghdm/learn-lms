import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { AuditScope, AuditSource, AuditStatus, Prisma } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationRealtimeService } from '../learner/notification-realtime.service';
import * as bcrypt from 'bcrypt';
import { AUTH_SESSION_TTL_MS } from './constants';

export function assertPasswordByteLimit(password: string): void {
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new BadRequestException({
      code: 'PASSWORD_TOO_LONG',
      message: 'Password must not exceed 72 bytes',
    });
  }
}

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private auditService: AuditService,
    @Optional() private realtime?: NotificationRealtimeService,
  ) {}

  async validateUser(
    username: string,
    password: string,
    ipAddress?: string | null,
  ): Promise<any> {
    const normalizedUsername = username.trim();
    const user = normalizedUsername
      ? await this.prisma.user.findUnique({
          where: { username: normalizedUsername },
        })
      : null;

    if (user?.active && (await bcrypt.compare(password, user.password))) {
      const { password: _password, ...result } = user;
      return result;
    }

    void this.auditService.record({
      actorId: user?.id ?? null,
      actorEmail: user?.email ?? (normalizedUsername || null),
      action: 'AUTH.LOGIN',
      resourceType: 'User',
      resourceId: user?.id ?? null,
      resourceName: normalizedUsername || null,
      source: AuditSource.ANONYMOUS,
      httpMethod: 'POST',
      path: '/auth/login',
      ipAddress: ipAddress ?? null,
      status: AuditStatus.FAILED,
      auditScope: AuditScope.PLATFORM,
      organizationId: null,
      errorMessage:
        user && !user.active ? 'Account unavailable' : 'Invalid credentials',
    });
    return null;
  }

  async login(user: any, ipAddress?: string | null) {
    const session = await this.prisma.authSession.create({
      data: {
        userId: user.id,
        expiresAt: new Date(Date.now() + AUTH_SESSION_TTL_MS),
      },
      select: { id: true },
    });

    const payload = {
      username: user.username,
      sub: user.id,
      email: user.email,
      role: user.role,
      jti: session.id,
    };

    const accessToken = this.jwtService.sign(payload);
    void this.recordPersonalityFirstLogin(user.id).catch(() => undefined);
    void this.auditService.record({
      actorId: user.id,
      actorEmail: user.email ?? user.username ?? null,
      action: 'AUTH.LOGIN',
      resourceType: 'User',
      resourceId: user.id,
      resourceName: user.username,
      source: AuditSource.HTTP,
      httpMethod: 'POST',
      path: '/auth/login',
      ipAddress: ipAddress ?? null,
      status: AuditStatus.SUCCESS,
      auditScope: AuditScope.PLATFORM,
      organizationId: null,
    });
    return {
      access_token: accessToken,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
      },
    };
  }

  async logout(
    user: {
      id: string;
      email?: string | null;
      username?: string | null;
      sessionId?: string;
    },
    ipAddress?: string | null,
  ) {
    if (user.sessionId) {
      await this.prisma.authSession.updateMany({
        where: {
          id: user.sessionId,
          userId: user.id,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      this.realtime?.invalidateSession(user.sessionId);
    }
    void this.auditService.record({
      actorId: user.id,
      actorEmail: user.email ?? user.username ?? null,
      action: 'AUTH.LOGOUT',
      resourceType: 'AuthSession',
      resourceId: user.sessionId ?? null,
      resourceName: user.username ?? null,
      source: AuditSource.HTTP,
      httpMethod: 'POST',
      path: '/auth/logout',
      ipAddress: ipAddress ?? null,
      status: AuditStatus.SUCCESS,
      auditScope: AuditScope.PLATFORM,
      organizationId: null,
    });
    return { success: true };
  }

  private async recordPersonalityFirstLogin(userId: string) {
    await this.prisma.$executeRaw`
      INSERT INTO "PersonalityPreference" ("userId", "firstLoginAt")
      SELECT u.id, NOW() FROM "User" u
      JOIN "PersonalitySettings" s ON s.id = 'default-academic'
      WHERE u.id = ${userId} AND u.active AND u."createdAt" >= s."rolloutAt"
        AND EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = u.id
          AND m."organizationId" = 'default-academic' AND m.active)
      ON CONFLICT ("userId") DO UPDATE SET "firstLoginAt" = EXCLUDED."firstLoginAt"
      WHERE "PersonalityPreference"."firstLoginAt" IS NULL
    `;
  }

  async register(
    userData: {
      username: string;
      email: string;
      password: string;
      firstName?: string;
      lastName?: string;
    },
    ipAddress?: string | null,
  ) {
    const username = userData.username.trim();
    const email = userData.email.trim().toLowerCase();

    if (process.env.PUBLIC_REGISTRATION_ENABLED !== 'true') {
      void this.auditService.record({
        actorEmail: email || null,
        action: 'AUTH.REGISTER',
        resourceType: 'User',
        resourceName: username || null,
        source: AuditSource.ANONYMOUS,
        httpMethod: 'POST',
        path: '/auth/register',
        ipAddress: ipAddress ?? null,
        status: AuditStatus.FAILED,
        auditScope: AuditScope.PLATFORM,
        organizationId: null,
        errorMessage: 'Public self-registration is disabled',
      });
      throw new ForbiddenException({
        code: 'PUBLIC_REGISTRATION_DISABLED',
        message:
          'Public self-registration is disabled. Please contact your HR or training administrator.',
      });
    }

    const firstName = userData.firstName?.trim() || undefined;
    const lastName = userData.lastName?.trim() || undefined;

    assertPasswordByteLimit(userData.password);

    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [{ email }, { username }],
      },
    });

    if (existingUser) {
      void this.auditService.record({
        actorEmail: email,
        action: 'AUTH.REGISTER',
        resourceType: 'User',
        resourceName: username,
        source: AuditSource.ANONYMOUS,
        httpMethod: 'POST',
        path: '/auth/register',
        ipAddress: ipAddress ?? null,
        status: AuditStatus.FAILED,
        auditScope: AuditScope.PLATFORM,
        organizationId: null,
        errorMessage: 'Username or email already exists',
      });
      throw new ConflictException('Username or email already exists');
    }

    const hashedPassword = await bcrypt.hash(userData.password, 10);

    const [defaultRole, hq] = await Promise.all([
      this.prisma.role.findFirst({
        where: { isDefault: true, isSystemAdmin: false },
        select: { id: true },
      }),
      this.prisma.orgUnit.findUnique({
        where: { code: 'HQ' },
        select: { id: true },
      }),
    ]);

    try {
      const newUser = await this.prisma.user.create({
        data: {
          username,
          email,
          password: hashedPassword,
          firstName,
          lastName,
          orgUnitId: hq?.id,
          ...(defaultRole
            ? { userRoles: { create: { roleId: defaultRole.id } } }
            : {}),
          memberships: {
            create: { organizationId: 'default-academic', role: 'learner' },
          },
        },
      });

      void this.auditService.record({
        actorId: newUser.id,
        actorEmail: newUser.email,
        action: 'AUTH.REGISTER',
        resourceType: 'User',
        resourceId: newUser.id,
        resourceName: newUser.username,
        source: AuditSource.HTTP,
        httpMethod: 'POST',
        path: '/auth/register',
        ipAddress: ipAddress ?? null,
        status: AuditStatus.SUCCESS,
        auditScope: AuditScope.PLATFORM,
        organizationId: null,
      });

      const { password, ...result } = newUser;
      return result;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        void this.auditService.record({
          actorEmail: email,
          action: 'AUTH.REGISTER',
          resourceType: 'User',
          resourceName: username,
          source: AuditSource.ANONYMOUS,
          httpMethod: 'POST',
          path: '/auth/register',
          ipAddress: ipAddress ?? null,
          status: AuditStatus.FAILED,
          auditScope: AuditScope.PLATFORM,
          organizationId: null,
          errorMessage: 'Username or email already exists',
        });
        throw new ConflictException('Username or email already exists');
      }
      throw error;
    }
  }
}
