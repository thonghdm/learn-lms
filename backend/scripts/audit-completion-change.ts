/**
 * READ-ONLY audit script for completion rule change (#2):
 *   OLD: 100% lessons + 100% required homework APPROVED
 *   NEW: OLD + 100% required assessments PASSED
 *
 * Strictly performs SELECT queries only (zero writes/updates/deletes).
 * Uses the shared `computeCourseProgress` utility so there is only one formula.
 *
 * Usage:
 *   pnpm --filter lets-learn exec ts-node scripts/audit-completion-change.ts --confirm-readonly
 *
 * Optional flags:
 *   --with-names        Include username, email, and course title in CSV (omitted by default)
 *   --batch-size=<n>    Cursor batch size for scanning enrollments (default: 200, max: 1000)
 *   --out=<file>        Output CSV path (default: ./audit-completion-change-YYYYMMDD.csv)
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { computeCourseProgress } from '../src/learner/learning-progress.util';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';
const DEFAULT_BATCH_SIZE = 200;
const MAX_BATCH_SIZE = 1000;

interface CliOptions {
  confirmReadonly: boolean;
  withNames: boolean;
  batchSize: number;
  outPath: string;
}

interface CourseCatalogInfo {
  id: string;
  title: string;
  certificationEnabled: boolean;
  lessonIds: string[];
  requiredHomeworkIds: string[];
  requiredAssessments: Array<{ id: string; title: string }>;
}

interface StagedProgramCourse {
  courseId: string;
  order: number;
  isRequired: boolean;
}

interface StagedProgramInfo {
  id: string;
  courses: StagedProgramCourse[];
}

function parseArgs(argv: string[]): CliOptions {
  const args = argv.slice(2);
  const confirmReadonly = args.includes('--confirm-readonly');
  const withNames = args.includes('--with-names');

  let batchSize = DEFAULT_BATCH_SIZE;
  const batchArg = args.find((arg) => arg.startsWith('--batch-size='));
  if (batchArg) {
    const parsed = Number(batchArg.slice('--batch-size='.length));
    if (Number.isInteger(parsed) && parsed >= 1) {
      batchSize = Math.min(parsed, MAX_BATCH_SIZE);
    }
  }

  const now = new Date();
  const ymd = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  let outPath = path.resolve(
    process.cwd(),
    `audit-completion-change-${ymd}.csv`,
  );
  const outArg = args.find((arg) => arg.startsWith('--out='));
  if (outArg) {
    const value = outArg.slice('--out='.length).trim();
    if (value) outPath = path.resolve(process.cwd(), value);
  }

  return { confirmReadonly, withNames, batchSize, outPath };
}

function csvCell(value: unknown): string {
  const str = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula prefixes and escape quotes per RFC 4180
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatDatabaseTarget(rawUrl: string | undefined): string {
  if (!rawUrl) return '(unset)';
  try {
    const parsed = new URL(rawUrl);
    const schema = parsed.searchParams.get('schema');
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}${schema ? `?schema=${schema}` : ''}`;
  } catch {
    return '(invalid URL)';
  }
}

async function evaluateUserCourseCompletionOld(
  prisma: PrismaClient,
  userId: string,
  courseInfo: CourseCatalogInfo,
): Promise<boolean> {
  const [enrollment, completedLessons, approvedHomework] = await Promise.all([
    prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: courseInfo.id } },
      select: { status: true, progress: true },
    }),
    prisma.videoProgress.findMany({
      where: { userId, courseId: courseInfo.id, completed: true },
      select: { lessonId: true },
    }),
    courseInfo.requiredHomeworkIds.length > 0
      ? prisma.homeworkSubmission.findMany({
          where: {
            userId,
            assignmentId: { in: courseInfo.requiredHomeworkIds },
            currentStatus: 'APPROVED',
          },
          select: { assignmentId: true },
        })
      : Promise.resolve([]),
  ]);

  if (!enrollment || enrollment.status !== 'active') return false;

  const oldStats = computeCourseProgress({
    lessonIds: courseInfo.lessonIds,
    completedLessonIds: new Set(completedLessons.map((v) => v.lessonId)),
    enrollmentProgress: enrollment.progress,
    requiredHomeworkTotal: courseInfo.requiredHomeworkIds.length,
    requiredHomeworkApproved: new Set(
      approvedHomework.map((h) => h.assignmentId),
    ).size,
    requiredAssessmentsTotal: 0,
    requiredAssessmentsPassed: 0,
  });
  return oldStats.completed;
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv);

  if (!options.confirmReadonly) {
    console.error(
      'Refusing to run without --confirm-readonly flag.\n' +
        'Usage: pnpm --filter lets-learn exec ts-node scripts/audit-completion-change.ts --confirm-readonly [--with-names] [--batch-size=200] [--out=file.csv]',
    );
    process.exit(1);
  }

  const backendRoot = path.resolve(__dirname, '..');
  if (!process.env.DATABASE_URL) {
    dotenv.config({ path: path.join(backendRoot, '.env') });
  }
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not configured.');
    process.exit(1);
  }

  const prisma = new PrismaClient();
  await prisma.$connect();

  const csvStream = fs.createWriteStream(options.outPath, { encoding: 'utf8' });
  const headers = [
    'enrollmentId',
    'userId',
    ...(options.withNames ? ['username', 'email'] : []),
    'courseId',
    ...(options.withNames ? ['courseTitle'] : []),
    'oldStatus',
    'newStatus',
    'missingAssessmentCount',
    'missingAssessmentTitles',
    'hasCertificate',
    'certificationEnabled',
    'unlockedNextProgramCourse',
  ];
  csvStream.write(`${headers.map(csvCell).join(',')}\n`);

  try {
    // 1) Load academic course catalog metadata + staged learning programs (read-only)
    const [courses, stagedPrograms] = await Promise.all([
      prisma.course.findMany({
        where: { organizationId: ACADEMIC_ORGANIZATION_ID },
        select: {
          id: true,
          title: true,
          certificationEnabled: true,
          lessons: {
            select: { id: true },
            orderBy: { order: 'asc' },
          },
          homeworkAssignments: {
            where: {
              status: 'PUBLISHED',
              requiredForCompletion: true,
            },
            select: { id: true },
          },
          assessmentLinks: {
            where: {
              requiredForCompletion: true,
              assessment: { status: 'PUBLISHED' },
            },
            select: {
              assessmentId: true,
              assessment: { select: { title: true } },
            },
          },
        },
      }),
      prisma.learningProgram.findMany({
        where: { staged: true },
        select: {
          id: true,
          courses: {
            orderBy: { order: 'asc' },
            select: {
              courseId: true,
              order: true,
              isRequired: true,
            },
          },
        },
      }),
    ]);

    const courseMap = new Map<string, CourseCatalogInfo>();
    for (const c of courses) {
      const uniqueAssessments = new Map<string, string>();
      for (const link of c.assessmentLinks) {
        if (!uniqueAssessments.has(link.assessmentId)) {
          uniqueAssessments.set(link.assessmentId, link.assessment.title);
        }
      }
      courseMap.set(c.id, {
        id: c.id,
        title: c.title,
        certificationEnabled: c.certificationEnabled,
        lessonIds: c.lessons.map((l) => l.id),
        requiredHomeworkIds: c.homeworkAssignments.map((hw) => hw.id),
        requiredAssessments: [...uniqueAssessments.entries()].map(
          ([id, title]) => ({ id, title }),
        ),
      });
    }

    // Index staged programs by required courseId that has at least one later course
    const stagedProgramsByRequiredCourse = new Map<
      string,
      StagedProgramInfo[]
    >();
    for (const program of stagedPrograms) {
      for (let idx = 0; idx < program.courses.length - 1; idx++) {
        const entry = program.courses[idx];
        if (!entry.isRequired) continue;
        const list = stagedProgramsByRequiredCourse.get(entry.courseId) ?? [];
        list.push(program);
        stagedProgramsByRequiredCourse.set(entry.courseId, list);
      }
    }

    // Counters for summary report
    let totalScannedEnrollments = 0;
    let totalChangedEnrollments = 0;
    const changedUsers = new Set<string>();
    const usersUnlockedNextInProgram = new Set<string>();
    const usersEnrolledInLaterStagedCourse = new Set<string>();
    let enrollmentsMissingExactlyOne = 0;
    const usersMissingExactlyOne = new Set<string>();
    let enrollmentsWithCertificate = 0;
    const usersWithCertificate = new Set<string>();
    const scannedCertDisabledCourseIds = new Set<string>();
    const changedCertDisabledCourseIds = new Set<string>();

    // Cache per-(userId:courseId) OLD completion for staged program prerequisite checks
    const oldCompletionCache = new Map<string, boolean>();

    // 2) Cursor-paginated scan of active academic enrollments
    let cursorId: string | undefined = undefined;
    while (true) {
      const batch = await prisma.enrollment.findMany({
        where: {
          status: 'active',
          course: { organizationId: ACADEMIC_ORGANIZATION_ID },
        },
        orderBy: { id: 'asc' },
        take: options.batchSize,
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
        select: {
          id: true,
          userId: true,
          courseId: true,
          progress: true,
          ...(options.withNames
            ? {
                user: { select: { username: true, email: true } },
              }
            : {}),
        },
      });

      if (batch.length === 0) break;
      cursorId = batch[batch.length - 1].id;
      totalScannedEnrollments += batch.length;

      const batchUserIds = [...new Set(batch.map((e) => e.userId))];
      const batchCourseIds = [...new Set(batch.map((e) => e.courseId))];
      const batchRequiredHwIds = [
        ...new Set(
          batchCourseIds.flatMap(
            (cid) => courseMap.get(cid)?.requiredHomeworkIds ?? [],
          ),
        ),
      ];
      const batchRequiredAssessmentIds = [
        ...new Set(
          batchCourseIds.flatMap(
            (cid) =>
              courseMap.get(cid)?.requiredAssessments.map((a) => a.id) ?? [],
          ),
        ),
      ];

      const [videoProgressRows, approvedHwRows, passedAttemptRows, certRows] =
        await Promise.all([
          prisma.videoProgress.findMany({
            where: {
              userId: { in: batchUserIds },
              courseId: { in: batchCourseIds },
              completed: true,
            },
            select: { userId: true, courseId: true, lessonId: true },
          }),
          batchRequiredHwIds.length > 0
            ? prisma.homeworkSubmission.findMany({
                where: {
                  userId: { in: batchUserIds },
                  assignmentId: { in: batchRequiredHwIds },
                  currentStatus: 'APPROVED',
                },
                select: { userId: true, assignmentId: true },
              })
            : Promise.resolve([]),
          batchRequiredAssessmentIds.length > 0
            ? prisma.assessmentAttempt.findMany({
                where: {
                  userId: { in: batchUserIds },
                  assessmentId: { in: batchRequiredAssessmentIds },
                  passed: true,
                },
                select: { userId: true, assessmentId: true },
              })
            : Promise.resolve([]),
          prisma.certificate.findMany({
            where: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              userId: { in: batchUserIds },
              courseId: { in: batchCourseIds },
            },
            select: { userId: true, courseId: true },
          }),
        ]);

      const completedLessonsByUserCourse = new Map<string, Set<string>>();
      for (const row of videoProgressRows) {
        const key = `${row.userId}:${row.courseId}`;
        const set = completedLessonsByUserCourse.get(key) ?? new Set<string>();
        set.add(row.lessonId);
        completedLessonsByUserCourse.set(key, set);
      }

      const approvedHwByUser = new Map<string, Set<string>>();
      for (const row of approvedHwRows) {
        const set = approvedHwByUser.get(row.userId) ?? new Set<string>();
        set.add(row.assignmentId);
        approvedHwByUser.set(row.userId, set);
      }

      const passedAssessmentsByUser = new Map<string, Set<string>>();
      for (const row of passedAttemptRows) {
        const set =
          passedAssessmentsByUser.get(row.userId) ?? new Set<string>();
        set.add(row.assessmentId);
        passedAssessmentsByUser.set(row.userId, set);
      }

      const certSet = new Set(
        certRows.map((row) => `${row.userId}:${row.courseId}`),
      );

      for (const enrollment of batch) {
        const courseInfo = courseMap.get(enrollment.courseId);
        if (!courseInfo) continue;

        if (!courseInfo.certificationEnabled) {
          scannedCertDisabledCourseIds.add(courseInfo.id);
        }

        const key = `${enrollment.userId}:${enrollment.courseId}`;
        const completedLessonIds =
          completedLessonsByUserCourse.get(key) ?? new Set<string>();
        const userApprovedHw =
          approvedHwByUser.get(enrollment.userId) ?? new Set<string>();
        const requiredHomeworkApproved = courseInfo.requiredHomeworkIds.filter(
          (id) => userApprovedHw.has(id),
        ).length;

        const userPassedAssessments =
          passedAssessmentsByUser.get(enrollment.userId) ?? new Set<string>();
        const missingAssessments = courseInfo.requiredAssessments.filter(
          (a) => !userPassedAssessments.has(a.id),
        );
        const requiredAssessmentsPassed =
          courseInfo.requiredAssessments.length - missingAssessments.length;

        const oldResult = computeCourseProgress({
          lessonIds: courseInfo.lessonIds,
          completedLessonIds,
          enrollmentProgress: enrollment.progress,
          requiredHomeworkTotal: courseInfo.requiredHomeworkIds.length,
          requiredHomeworkApproved,
          requiredAssessmentsTotal: 0,
          requiredAssessmentsPassed: 0,
        });
        oldCompletionCache.set(key, oldResult.completed);

        const newResult = computeCourseProgress({
          lessonIds: courseInfo.lessonIds,
          completedLessonIds,
          enrollmentProgress: enrollment.progress,
          requiredHomeworkTotal: courseInfo.requiredHomeworkIds.length,
          requiredHomeworkApproved,
          requiredAssessmentsTotal: courseInfo.requiredAssessments.length,
          requiredAssessmentsPassed,
        });

        if (
          oldResult.status !== 'COMPLETED' ||
          newResult.status !== 'IN_PROGRESS'
        ) {
          continue;
        }

        totalChangedEnrollments++;
        changedUsers.add(enrollment.userId);

        if (missingAssessments.length === 1) {
          enrollmentsMissingExactlyOne++;
          usersMissingExactlyOne.add(enrollment.userId);
        }

        const hasCertificate = certSet.has(key);
        if (hasCertificate) {
          enrollmentsWithCertificate++;
          usersWithCertificate.add(enrollment.userId);
        }

        if (!courseInfo.certificationEnabled) {
          changedCertDisabledCourseIds.add(courseInfo.id);
        }

        // Check group (b): did OLD=COMPLETED unlock a subsequent course in a staged program?
        let unlockedNextProgramCourse = false;
        const candidatePrograms =
          stagedProgramsByRequiredCourse.get(courseInfo.id) ?? [];
        for (const program of candidatePrograms) {
          const courseIdx = program.courses.findIndex(
            (pc) => pc.courseId === courseInfo.id && pc.isRequired,
          );
          if (courseIdx === -1 || courseIdx >= program.courses.length - 1) {
            continue;
          }

          // All earlier required courses in this staged program must also have been COMPLETED under OLD rule
          let earlierRequiredAllDone = true;
          for (let i = 0; i < courseIdx; i++) {
            const prev = program.courses[i];
            if (!prev.isRequired) continue;
            const prevKey = `${enrollment.userId}:${prev.courseId}`;
            let prevDone = oldCompletionCache.get(prevKey);
            if (prevDone === undefined) {
              const prevInfo = courseMap.get(prev.courseId);
              prevDone = prevInfo
                ? await evaluateUserCourseCompletionOld(
                    prisma,
                    enrollment.userId,
                    prevInfo,
                  )
                : false;
              oldCompletionCache.set(prevKey, prevDone);
            }
            if (!prevDone) {
              earlierRequiredAllDone = false;
              break;
            }
          }

          if (earlierRequiredAllDone) {
            unlockedNextProgramCourse = true;
            usersUnlockedNextInProgram.add(enrollment.userId);

            // Also check if user already enrolled in a subsequent course of this staged program
            const laterCourseIds = program.courses
              .slice(courseIdx + 1)
              .map((pc) => pc.courseId);
            if (laterCourseIds.length > 0) {
              const laterEnrollment = await prisma.enrollment.findFirst({
                where: {
                  userId: enrollment.userId,
                  courseId: { in: laterCourseIds },
                  status: 'active',
                },
                select: { id: true },
              });
              if (laterEnrollment) {
                usersEnrolledInLaterStagedCourse.add(enrollment.userId);
              }
            }
            break;
          }
        }

        const userObj =
          options.withNames && 'user' in enrollment
            ? (enrollment as { user?: { username: string; email: string } })
                .user
            : undefined;

        const rowValues = [
          enrollment.id,
          enrollment.userId,
          ...(options.withNames
            ? [userObj?.username ?? '', userObj?.email ?? '']
            : []),
          enrollment.courseId,
          ...(options.withNames ? [courseInfo.title] : []),
          oldResult.status,
          newResult.status,
          missingAssessments.length,
          missingAssessments.map((a) => a.title).join(' | '),
          hasCertificate ? 'true' : 'false',
          courseInfo.certificationEnabled ? 'true' : 'false',
          unlockedNextProgramCourse ? 'true' : 'false',
        ];
        csvStream.write(`${rowValues.map(csvCell).join(',')}\n`);
      }
    }

    await new Promise<void>((resolve, reject) => {
      csvStream.end(() => resolve());
      csvStream.on('error', reject);
    });

    const totalCoursesWithCertDisabled = courses.filter(
      (c) => !c.certificationEnabled,
    ).length;

    console.log('=== READ-ONLY COMPLETION AUDIT SUMMARY (#2) ===');
    console.log(
      `Database target: ${formatDatabaseTarget(process.env.DATABASE_URL)}`,
    );
    console.log(
      `Batch size: ${options.batchSize} | Include PII names: ${options.withNames}`,
    );
    console.log(
      `Total active academic enrollments scanned: ${totalScannedEnrollments}`,
    );
    console.log('');
    console.log(
      `a) Enrollments changed (OLD=COMPLETED -> NEW=IN_PROGRESS): ${totalChangedEnrollments} (unique users: ${changedUsers.size})`,
    );
    console.log(
      `b) Users who unlocked next course in a staged Program via OLD=COMPLETED: ${usersUnlockedNextInProgram.size} (already enrolled in a later staged course: ${usersEnrolledInLaterStagedCourse.size})`,
    );
    console.log(
      `c) Missing exactly 1 condition (only 1 required assessment): ${usersMissingExactlyOne.size} users (${enrollmentsMissingExactlyOne} enrollments)`,
    );
    console.log(
      `d) Already have a Certificate (untouched by this rule change): ${usersWithCertificate.size} users (${enrollmentsWithCertificate} enrollments)`,
    );
    console.log(
      `e) Courses with certificationEnabled=false (still counted for completion): ${totalCoursesWithCertDisabled} total academic courses (${scannedCertDisabledCourseIds.size} with active enrollments, ${changedCertDisabledCourseIds.size} among affected enrollments)`,
    );
    console.log('');
    console.log(`CSV report written to: ${options.outPath}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('Audit script failed:', err);
  process.exit(1);
});
