import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';

export const academic = 'default-academic';
export function publicSession<
  T extends {
    qrSecret: string;
    proctorSignatureKey: string | null;
    proctorSignatureDriver: string | null;
  },
>(session: T) {
  const { qrSecret, proctorSignatureKey, proctorSignatureDriver, ...safe } =
    session;
  return { ...safe, proctorSigned: Boolean(proctorSignatureKey) };
}
@Injectable()
export class AttendanceAccessService {
  async session(db: Prisma.TransactionClient, id: string, lock = false) {
    if (lock)
      await db.$queryRaw`SELECT id FROM "OfflineSession" WHERE id = ${id} FOR UPDATE`;
    const session = await db.offlineSession.findFirst({
      where: { id, course: { organizationId: academic } },
      include: {
        course: {
          select: { id: true, title: true, deliveryMode: true, status: true },
        },
        proctor: {
          select: { id: true, username: true, firstName: true, lastName: true },
        },
      },
    });
    if (!session) throw new NotFoundException('Session not found');
    return session;
  }
  async proctor(
    db: Prisma.TransactionClient,
    id: string,
    actorId: string,
    lock = false,
  ) {
    const session = await this.session(db, id, lock);
    if (session.proctorUserId !== actorId)
      throw new ForbiddenException('Session is assigned to another proctor');
    await this.member(db, actorId);
    return session;
  }
  async member(db: Prisma.TransactionClient, userId: string) {
    const user = await db.user.findFirst({
      where: {
        id: userId,
        active: true,
        memberships: { some: { organizationId: academic, active: true } },
      },
    });
    if (!user)
      throw new ForbiddenException('Active academic membership required');
    return user;
  }
  async learner(
    db: Prisma.TransactionClient,
    userId: string,
    courseId: string,
  ) {
    await this.member(db, userId);
    const enrollment = await db.enrollment.findFirst({
      where: {
        userId,
        courseId,
        status: 'ACTIVE',
        course: { organizationId: academic },
      },
    });
    if (!enrollment) throw new ForbiddenException('Active enrollment required');
    return enrollment;
  }
}
