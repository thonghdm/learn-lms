import { createHash } from 'node:crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Db } from '../../rbac/rbac.service';
export const academic = 'default-academic';
export const userSummary = {
  id: true,
  username: true,
  email: true,
  firstName: true,
  lastName: true,
} as const;
export async function academicCourse(db: Db, id: string) {
  const course = await db.course.findFirst({
    where: { id, organizationId: academic },
  });
  if (!course) throw new NotFoundException('Course not found');
  return course;
}
export async function requireCourseSession(db: Db, courseId: string, id: string) {
  const session = await db.offlineSession.findFirst({
    where: {
      id,
      courseId,
      status: { not: 'CANCELLED' },
      course: { deliveryMode: 'OFFLINE', organizationId: academic },
    },
    select: { id: true },
  });
  if (!session) throw new NotFoundException('Session not found');
  return session;
}
export function contentSnapshot(chapter: {
  title: string;
  description?: string | null;
  content?: string | null;
  glossaryJson?: unknown;
}) {
  const normalize = (value: unknown): unknown => {
    if (typeof value === 'string')
      return value.normalize('NFKC').replace(/\s+/gu, ' ').trim();
    if (Array.isArray(value)) return value.map(normalize);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => [k, normalize(v)]),
      );
    return value;
  };
  const text = JSON.stringify(
    normalize([
      chapter.title,
      chapter.description ?? '',
      chapter.content ?? '',
      chapter.glossaryJson ?? [],
    ]),
  );
  return { text, hash: createHash('sha256').update(text).digest('hex') };
}
export function pagination(page = 1, pageSize = 10, total = 0) {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}
export async function validateTags(db: Db, tagIds?: string[]) {
  if (
    tagIds &&
    (await db.tag.count({ where: { id: { in: tagIds } } })) !== tagIds.length
  )
    throw new BadRequestException('Invalid tagIds');
}
export const json = (value: unknown) => value as Prisma.InputJsonValue;
