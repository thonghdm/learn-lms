import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import { AUTH_SESSION_TTL_MS } from '../src/auth/constants';

export async function signSessionToken(
  db: PrismaClient,
  jwt: JwtService,
  payload: { sub: string; [key: string]: unknown },
): Promise<string> {
  const session = await db.authSession.create({
    data: {
      userId: payload.sub,
      expiresAt: new Date(Date.now() + AUTH_SESSION_TTL_MS),
    },
    select: { id: true },
  });
  return jwt.sign({ ...payload, jti: session.id });
}
