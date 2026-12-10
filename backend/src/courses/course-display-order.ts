import type { Prisma } from '@prisma/client';

export const courseDisplayOrder = [
  { learnerDisplayOrder: 'asc' },
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.CourseOrderByWithRelationInput[];
