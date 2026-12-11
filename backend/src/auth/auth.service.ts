import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwtService: JwtService) {}

  async validateUser(username: string, password: string): Promise<any> {
    const user = await this.prisma.user.findUnique({
      where: { username },
    });

    if (user?.active && (await bcrypt.compare(password, user.password))) {
      const { ...result } = user;
      return result;
    }
    return null;
  }

  async login(user: any) {
    const payload = {
      username: user.username,
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = this.jwtService.sign(payload);
    void this.recordPersonalityFirstLogin(user.id).catch(() => undefined);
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

  async register(userData: {
    username: string;
    email: string;
    password: string;
    firstName?: string;
    lastName?: string;
  }) {
    // Check if user already exists
    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [{ email: userData.email.toLowerCase() }, { username: userData.username }],
      },
    });

    if (existingUser) {
      throw new ConflictException('Username or email already exists');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(userData.password, 10);

    const [defaultRole, hq] = await Promise.all([
      this.prisma.role.findFirst({ where: { isDefault: true }, select: { id: true } }),
      this.prisma.orgUnit.findUnique({ where: { code: 'HQ' }, select: { id: true } }),
    ]);

    try {
      const newUser = await this.prisma.user.create({
        data: {
          username: userData.username,
          email: userData.email.toLowerCase(),
          password: hashedPassword,
          firstName: userData.firstName,
          lastName: userData.lastName,
          orgUnitId: hq?.id,
          ...(defaultRole
            ? { userRoles: { create: { roleId: defaultRole.id } } }
            : {}),
          memberships: { create: { organizationId: 'default-academic', role: 'learner' } },
        },
      });

      const { password, ...result } = newUser;
      return result;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Username or email already exists');
      throw error;
    }
  }
}
