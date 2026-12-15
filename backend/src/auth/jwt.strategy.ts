import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { jwtConstants } from './constants';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtConstants.secret,
    });
  }

  async validate(payload: any) {
    const userId = typeof payload?.sub === 'string' ? payload.sub : '';
    const sessionId =
      typeof payload?.jti === 'string' ? payload.jti.trim() : '';
    if (!userId || !sessionId) {
      throw new UnauthorizedException('Session invalid or expired');
    }

    const session = await this.prisma.authSession.findFirst({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { active: true },
      },
      select: {
        id: true,
        user: {
          select: {
            id: true,
            username: true,
            email: true,
            role: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            active: true,
            userRoles: { select: { role: { select: { isSystemAdmin: true } } } },
          },
        },
      },
    });
    if (!session?.user?.active) {
      throw new UnauthorizedException('Session invalid or expired');
    }
    const { userRoles, ...user } = session.user;
    return {
      ...user,
      isSystemAdmin: userRoles.some((link) => link.role.isSystemAdmin),
      sessionId: session.id,
    };
  }
}
