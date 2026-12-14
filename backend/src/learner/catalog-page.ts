import { Prisma } from '@prisma/client';
import { buildPaginationMeta, parsePagination } from '../common/pagination';
import type { CatalogQuery } from './learner-catalog.service';

type CatalogKey = { id: string; kind: 'course' | 'program' };
type CatalogCounts = Record<
  'all' | 'program' | 'course' | 'enrolled' | 'available',
  number
>;

export async function selectCatalogPage(
  db: Prisma.TransactionClient,
  userId: string | null,
  query: CatalogQuery,
) {
  const type =
    query.type === 'program' || query.type === 'course' ? query.type : 'all';
  const enrollment =
    userId &&
    (query.enrollment === 'enrolled' || query.enrollment === 'available')
      ? query.enrollment
      : 'all';
  const search = (query.q ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 120)
    .toLowerCase();
  const { page, pageSize } = parsePagination(query);
  const needLessonCount = query.sort === 'lessons';
  const needEnrollmentCount = query.sort === 'popular';
  const lessonCountExpr = needLessonCount
    ? Prisma.sql`(SELECT count(*) FROM "Lesson" l WHERE l."courseId" = c."id")`
    : Prisma.sql`0::bigint`;
  const enrollmentCountExpr = needEnrollmentCount
    ? Prisma.sql`(SELECT count(*) FROM "Enrollment" e WHERE e."courseId" = c."id" AND e."status" = 'ACTIVE')`
    : Prisma.sql`0::bigint`;
  const kindOrder = type === 'all' ? Prisma.sql`kind DESC,` : Prisma.empty;
  const sortOrder =
    query.sort === 'alphabetical'
      ? Prisma.sql`lower(title), title,`
      : query.sort === 'lessons'
        ? Prisma.sql`lesson_count DESC, lower(title), title,`
        : query.sort === 'popular'
          ? Prisma.sql`${kindOrder} enrollment_count DESC, lower(title), title,`
          : kindOrder;

  const [result] = await db.$queryRaw<
    Array<{ keys: CatalogKey[]; counts: CatalogCounts; total: number }>
  >`
    WITH published_courses AS (
      SELECT c."id", c."title", c."description", c."code",
        c."enrollmentMode", c."learnerDisplayOrder", c."createdAt",
        ${lessonCountExpr} AS lesson_count,
        ${enrollmentCountExpr} AS enrollment_count,
        EXISTS (SELECT 1 FROM "Enrollment" e
          WHERE e."courseId" = c."id" AND e."userId" = ${userId}::text AND e."status" = 'ACTIVE') AS enrolled
      FROM "Course" c
      WHERE c."organizationId" = 'default-academic' AND c."status" = 'PUBLISHED' AND c."isPublic"
    ),
    entries AS (
      SELECT id, 'course' AS kind, title, description, code, enrolled,
        "enrollmentMode" AS mode, false AS pinned, lesson_count, enrollment_count,
        "learnerDisplayOrder" AS display_order, "createdAt" AS added_at
      FROM published_courses
      UNION ALL
      SELECT p."id", 'program', p."title", p."description", p."code",
        coalesce(metrics.enrolled, false), p."enrollmentMode", p."pinned",
        coalesce(metrics.lesson_count, 0), coalesce(metrics.enrollment_count, 0),
        p."learnerOrder", p."updatedAt"
      FROM "LearningProgram" p
      CROSS JOIN LATERAL (
        SELECT bool_or(c.enrolled) AS enrolled, sum(c.lesson_count) AS lesson_count,
          max(c.enrollment_count) AS enrollment_count
        FROM "LearningProgramCourse" link
        JOIN published_courses c ON c.id = link."courseId"
        WHERE link."programId" = p."id"
      ) metrics
      WHERE p."status" = 'PUBLISHED'
    ),
    matching AS (
      SELECT * FROM entries
      WHERE (mode <> 'ASSIGNED_ONLY' OR enrolled)
      AND (
        ${search} = '' OR strpos(lower(title), ${search}) > 0
        OR strpos(lower(code), ${search}) > 0
        OR strpos(lower(trim(regexp_replace(regexp_replace(description, '<[^>]+>', ' ', 'g'), '[[:space:]]+', ' ', 'g'))), ${search}) > 0
        OR (kind = 'course' AND EXISTS (
          SELECT 1 FROM "CourseTag" ct JOIN "Tag" t ON t."id" = ct."tagId"
          CROSS JOIN LATERAL jsonb_each(
            CASE WHEN jsonb_typeof(t."nameI18n") = 'object' THEN t."nameI18n" ELSE '{}'::jsonb END
          ) AS tag(locale, label)
          WHERE ct."courseId" = entries.id AND jsonb_typeof(tag.label) = 'string'
          AND strpos(lower(tag.label #>> '{}'), ${search}) > 0
        ))
      )
    ),
    filtered AS (
      SELECT * FROM matching WHERE (${type} = 'all' OR kind = ${type})
        AND (${enrollment} = 'all' OR enrolled = (${enrollment} = 'enrolled'))
    ),
    tally AS (SELECT count(*)::int AS total FROM filtered)
    SELECT tally.total,
      (SELECT jsonb_build_object(
        'all', count(*),
        'program', count(*) FILTER (WHERE kind = 'program'),
        'course', count(*) FILTER (WHERE kind = 'course'),
        'enrolled', count(*) FILTER (WHERE enrolled),
        'available', count(*) FILTER (WHERE NOT enrolled)
      ) FROM matching) AS counts,
      coalesce((SELECT jsonb_agg(page_items) FROM (
        SELECT id, kind FROM filtered
        ORDER BY pinned DESC, ${sortOrder} display_order,
          CASE WHEN kind = 'program' THEN added_at END DESC,
          CASE WHEN kind = 'course' THEN added_at END ASC, id
        LIMIT ${pageSize}
        OFFSET (least(${page}, greatest(1, ceil(tally.total::numeric / ${pageSize}))) - 1) * ${pageSize}
      ) page_items), '[]'::jsonb) AS keys
    FROM tally
  `;
  return {
    ...result,
    pagination: buildPaginationMeta(result.total, page, pageSize),
  };
}
