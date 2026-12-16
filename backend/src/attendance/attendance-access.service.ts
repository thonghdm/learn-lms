import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission, RbacService } from '../rbac/rbac.service';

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
  constructor(private readonly rbac: RbacService) {}
  async operator(
    db: Prisma.TransactionClient,
    id: string,
    actorId: string,
    courseId?: string,
    action: 'view' | 'update' = 'view',
    lock = false,
  ) {
    if (!courseId) return this.proctor(db, id, actorId, lock);
    const session = await this.session(db, id, lock);
    if (
      session.courseId !== courseId ||
      session.course.deliveryMode !== 'OFFLINE'
    )
      throw new NotFoundException('Session not found');
    await this.member(db, actorId);
    if (!hasPermission(await this.rbac.user(actorId, db), 'course', action))
      throw new ForbiddenException('Course permission required');
    return session;
  }
  async session(db: Prisma.TransactionClient, id: string, lock = false) {
    if (lock)
      await db.$queryRaw`SELECT id FROM "OfflineSession" WHERE id = ${id} FOR UPDATE`;
    const session = await db.offlineSession.findFirst({
      where: { id, course: { organizationId: academic } },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            deliveryMode: true,
            status: true,
            organization: { select: { timezone: true } },
          },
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
    if (session.course.deliveryMode !== 'OFFLINE')
      throw new NotFoundException('Session not found');
    if (session.proctorUserId !== actorId)
      throw new ForbiddenException('Session is assigned to another proctor');
    await this.member(db, actorId);
    return session;
  }
  async activeAcademicTarget(
    db: Prisma.TransactionClient,
    userId: string,
    message = 'Target user must be an active academic member',
  ) {
    const user = await db.user.findFirst({
      where: {
        id: userId,
        active: true,
        memberships: { some: { organizationId: academic, active: true } },
      },
      select: { id: true },
    });
    if (!user) throw new BadRequestException(message);
    return user;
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
    options?: { requirePublished?: boolean },
  ) {
    await this.member(db, userId);
    const enrollment = await db.enrollment.findFirst({
      where: {
        userId,
        courseId,
        status: 'ACTIVE',
        course: { organizationId: academic },
      },
      include: {
        course: {
          select: {
            status: true,
            deliveryMode: true,
          },
        },
      },
    });
    if (!enrollment) throw new ForbiddenException('Active enrollment required');
    if (enrollment.course.deliveryMode !== 'OFFLINE')
      throw new BadRequestException('Offline course required');
    if (options?.requirePublished && enrollment.course.status !== 'PUBLISHED')
      throw new ForbiddenException('Course is not published');
    return enrollment;
  }
}
