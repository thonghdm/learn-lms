import { execFileSync } from 'child_process';
import { randomBytes } from 'crypto';
import { mkdtemp, readdir, rm } from 'fs/promises';

async function listFilesRecursive(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
}
import { resolve, join } from 'path';
import { tmpdir } from 'os';
import { AuditService } from '../src/audit/audit.service';
import { ConflictException, INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { signSessionToken } from './test-auth-token';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import supertest from 'supertest';
import { CourseCompletionService } from '../src/progress/course-completion.service';
import { AppModule } from '../src/app.module';
import { MediaFilesService } from '../src/admin/media/media-files.service';
import { jwtConstants } from '../src/auth/constants';
import { HomeworkFilePurgeWorker } from '../src/homework/homework-file-purge.worker';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  buildSchemaDatabaseUrl,
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
  resolveBaseDatabaseUrl,
} from './postgres-test-db';

const TEST_INTERNAL_API_KEY =
  process.env.INTERNAL_API_KEY?.trim() ||
  'homework-e2e-internal-key-0123456789abcdef';

function request(server: any) {
  const client = supertest(server);
  return {
    get: (url: string) =>
      client.get(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    post: (url: string) =>
      client.post(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    put: (url: string) =>
      client.put(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    patch: (url: string) =>
      client.patch(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    delete: (url: string) =>
      client.delete(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
  };
}

describe('course homework migration (e2e)', () => {
  let db: PrismaService | undefined;
  let schemaName: string;

  beforeAll(async () => {
    schemaName = `e2e_homework_migration_${randomBytes(6).toString('hex')}`;
    const baseDatabaseUrl = resolveBaseDatabaseUrl();
    const bootstrapDb = new PrismaService({
      datasources: { db: { url: baseDatabaseUrl } },
    });
    await bootstrapDb.$executeRawUnsafe(`CREATE SCHEMA "${schemaName}"`);
    await bootstrapDb.$disconnect();

    const databaseUrl = buildSchemaDatabaseUrl(baseDatabaseUrl, schemaName);
    db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
    await db.$connect();

    await db.$executeRawUnsafe(
      'CREATE TABLE "User" ("id" TEXT NOT NULL PRIMARY KEY)',
    );
    await db.$executeRawUnsafe(
      'CREATE TABLE "Lesson" ("id" TEXT NOT NULL PRIMARY KEY)',
    );
    await db.$executeRawUnsafe(`
      CREATE TABLE "Course" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "title" TEXT NOT NULL,
        "homeworkEnabled" BOOLEAN NOT NULL,
        "homeworkPrompt" TEXT,
        "homeworkDueAt" TIMESTAMP(3),
        "homeworkRequiredForCompletion" BOOLEAN NOT NULL,
        "homeworkAllowResubmitBeforeReview" BOOLEAN NOT NULL,
        "homeworkResubmitDays" INTEGER NOT NULL,
        "homeworkGraderIds" JSONB NOT NULL
      )
    `);
    await db.$executeRawUnsafe(`
      INSERT INTO "Course" (
        "id", "title", "homeworkEnabled", "homeworkPrompt", "homeworkDueAt",
        "homeworkRequiredForCompletion", "homeworkAllowResubmitBeforeReview",
        "homeworkResubmitDays", "homeworkGraderIds"
      ) VALUES
        ('enabled-course', 'Enabled course', true, 'Legacy prompt', '2026-01-02T03:04:05.000Z',
         true, false, 4, '["grader-1"]'::jsonb),
        ('disabled-course', 'Disabled course', false, null, null,
         false, true, 7, '[]'::jsonb)
    `);

    const prismaCli = require.resolve('prisma/build/index.js');
    const migrationFile = resolve(
      __dirname,
      '../prisma/migrations/20261210120000_course_homework/migration.sql',
    );
    execFileSync(
      process.execPath,
      [
        prismaCli,
        'db',
        'execute',
        '--file',
        migrationFile,
        '--url',
        databaseUrl,
      ],
      { cwd: resolve(__dirname, '..'), env: process.env, stdio: 'pipe' },
    );
  }, 30000);

  afterAll(async () => {
    if (db) {
      try {
        await db.$executeRawUnsafe(
          `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`,
        );
      } finally {
        await db.$disconnect();
      }
    }
  });

  it('backfills one legacy-default assignment and preserves course homework fields', async () => {
    const assignments = await db!.$queryRaw<
      Array<{
        courseId: string;
        title: string;
        prompt: string;
        status: string;
        requiredForCompletion: boolean;
        allowResubmitBeforeReview: boolean;
        resubmitDays: number;
        graderIds: unknown;
        maxAttempts: number | null;
      }>
    >`
      SELECT
        "courseId", "title", "prompt", "status"::text,
        "requiredForCompletion", "allowResubmitBeforeReview",
        "resubmitDays", "graderIds", "maxAttempts"
      FROM "HomeworkAssignment"
      WHERE "assignmentKey" = 'legacy-default'
      ORDER BY "courseId"
    `;

    expect(assignments).toHaveLength(2);
    expect(assignments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          courseId: 'enabled-course',
          title: 'Enabled course',
          prompt: 'Legacy prompt',
          status: 'PUBLISHED',
          requiredForCompletion: true,
          allowResubmitBeforeReview: false,
          resubmitDays: 4,
          graderIds: ['grader-1'],
          maxAttempts: null,
        }),
        expect.objectContaining({
          courseId: 'disabled-course',
          title: 'Disabled course',
          prompt: '',
          status: 'DRAFT',
          requiredForCompletion: false,
          allowResubmitBeforeReview: true,
          resubmitDays: 7,
          graderIds: [],
          maxAttempts: null,
        }),
      ]),
    );

    const preservedCourses = await db!.$queryRaw<
      Array<{
        id: string;
        homeworkPrompt: string | null;
        homeworkEnabled: boolean;
        homeworkGraderIds: unknown;
      }>
    >`
      SELECT "id", "homeworkPrompt", "homeworkEnabled", "homeworkGraderIds"
      FROM "Course"
      ORDER BY "id"
    `;
    expect(preservedCourses).toEqual([
      {
        id: 'disabled-course',
        homeworkPrompt: null,
        homeworkEnabled: false,
        homeworkGraderIds: [],
      },
      {
        id: 'enabled-course',
        homeworkPrompt: 'Legacy prompt',
        homeworkEnabled: true,
        homeworkGraderIds: ['grader-1'],
      },
    ]);
  });
});

describe('admin course homework assignments (e2e)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let testDb: IsolatedPostgresTestDb | undefined;
  let adminToken: string;
  let uploadRoot: string;
  const previousStorageDriver = process.env.MEDIA_STORAGE_DRIVER;
  const previousMediaLocalDir = process.env.MEDIA_LOCAL_DIR;
  const previousPurgeWorkerEnabled =
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED;

  beforeAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    process.env.INTERNAL_API_KEY = TEST_INTERNAL_API_KEY;
    process.env.MEDIA_STORAGE_DRIVER = 'local';
    uploadRoot = await mkdtemp(join(tmpdir(), 'homework-e2e-'));
    process.env.MEDIA_LOCAL_DIR = uploadRoot;
    testDb = createIsolatedPostgresTestDb('homework_admin');
    db = testDb.db;

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    const admin = await db.user.create({
      data: {
        username: 'homework-admin',
        email: 'homework-admin@example.test',
        password: await bcrypt.hash('password123', 4),
        role: 'admin',
        memberships: {
          create: { organizationId: 'default-academic', role: 'admin' },
        },
      },
    });
    await db.userRole.create({
      data: {
        user: { connect: { id: admin.id } },
        role: { create: { code: 'hw-system', level: 1, nameI18n: {}, permissions: {}, isSystemAdmin: true } },
      },
    });
    adminToken = await signSessionToken(
      db,
      new JwtService({ secret: jwtConstants.secret }),
      { sub: admin.id },
    );
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
    await rm(uploadRoot, { recursive: true, force: true });
    if (previousStorageDriver === undefined)
      delete process.env.MEDIA_STORAGE_DRIVER;
    else process.env.MEDIA_STORAGE_DRIVER = previousStorageDriver;
    if (previousMediaLocalDir === undefined) delete process.env.MEDIA_LOCAL_DIR;
    else process.env.MEDIA_LOCAL_DIR = previousMediaLocalDir;
    if (previousPurgeWorkerEnabled === undefined)
      delete process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED;
    else
      process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED =
        previousPurgeWorkerEnabled;
  });

  it('creates a default assignment and keeps legacy settings compatible', async () => {
    const author = await db.user.create({
      data: {
        username: 'homework-author',
        email: 'homework-author@example.test',
        password: 'unused',
        role: 'instructor',
        memberships: {
          create: { organizationId: 'default-academic', role: 'instructor' },
        },
      },
    });
    const course = await request(app.getHttpServer())
      .post('/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Homework course',
        description: 'Course description',
        price: 0,
        instructorId: author.id,
        status: 'DRAFT',
      })
      .expect(201);
    const defaultAssignment = await db.homeworkAssignment.findUnique({
      where: {
        courseId_assignmentKey: {
          courseId: course.body.id,
          assignmentKey: 'legacy-default',
        },
      },
    });
    expect(defaultAssignment).toMatchObject({
      title: 'Homework course',
      status: 'DRAFT',
    });

    await request(app.getHttpServer())
      .patch(`/admin/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        homeworkEnabled: true,
        homeworkPrompt: 'Legacy assignment prompt',
        homeworkRequiredForCompletion: true,
      })
      .expect(200);

    const assignments = await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/assignments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(assignments.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          assignmentKey: 'legacy-default',
          status: 'PUBLISHED',
          prompt: 'Legacy assignment prompt',
          requiredForCompletion: true,
        }),
      ]),
    );
    expect(assignments.body.items).toHaveLength(1);

    const lesson = await db.lesson.create({
      data: { courseId: course.body.id, title: 'Chapter one', order: 1 },
    });
    const createdAssignment = await request(app.getHttpServer())
      .post(`/admin/courses/${course.body.id}/homework/assignments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Chapter assignment',
        prompt: 'Submit the chapter worksheet.',
        lessonId: lesson.id,
        requiredForCompletion: true,
        maxAttempts: 2,
      })
      .expect(201);
    expect(createdAssignment.body).toMatchObject({
      lessonId: lesson.id,
      status: 'DRAFT',
      maxAttempts: 2,
    });

    const otherCourse = await request(app.getHttpServer())
      .post('/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Other homework course',
        description: 'Another course for chapter validation.',
        price: 0,
        instructorId: author.id,
      })
      .expect(201);
    const otherLesson = await db.lesson.create({
      data: {
        courseId: otherCourse.body.id,
        title: 'Other chapter',
        order: 1,
      },
    });
    await request(app.getHttpServer())
      .post(`/admin/courses/${course.body.id}/homework/assignments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Invalid cross-course assignment',
        prompt: 'This chapter belongs elsewhere.',
        lessonId: otherLesson.id,
      })
      .expect(400);

    await db.homeworkSubmission.create({
      data: { assignmentId: createdAssignment.body.id, userId: author.id },
    });
    const assignmentDeadline = new Date(
      Date.now() + 30 * 24 * 60 * 60 * 1000,
    ).toISOString();
    await request(app.getHttpServer())
      .patch(
        `/admin/courses/${course.body.id}/homework/assignments/${createdAssignment.body.id}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ prompt: 'Changed after submission.' })
      .expect(409);
    await request(app.getHttpServer())
      .patch(
        `/admin/courses/${course.body.id}/homework/assignments/${createdAssignment.body.id}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ dueAt: assignmentDeadline })
      .expect(400);
    await request(app.getHttpServer())
      .patch(
        `/admin/courses/${course.body.id}/homework/assignments/${createdAssignment.body.id}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        dueAt: assignmentDeadline,
        reason: 'Align the assignment with the revised course schedule.',
      })
      .expect(200);
    await request(app.getHttpServer())
      .patch(
        `/admin/courses/${course.body.id}/homework/assignments/${createdAssignment.body.id}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        dueAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
        reason: 'An earlier deadline should not replace the current one.',
      })
      .expect(400);

    const legacy = assignments.body.items.find(
      (item: { assignmentKey: string | null }) =>
        item.assignmentKey === 'legacy-default',
    );
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/assignments/${legacy.id}/archive`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);

    const auditRows = await db.auditLog.findMany({
      where: {
        resourceType: 'HomeworkAssignment',
        resourceId: { in: [legacy.id, createdAssignment.body.id] },
      },
      select: { action: true },
    });
    expect(auditRows.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'HOMEWORK.LEGACY_SETTINGS_UPDATED',
        'HOMEWORK.ASSIGNMENT_CREATED',
      ]),
    );
  });

  it('lets an enrolled learner submit and read only their private homework files', async () => {
    const author = await db.user.create({
      data: {
        username: 'homework-learner-author',
        email: 'homework-learner-author@example.test',
        password: 'unused',
        role: 'instructor',
        memberships: {
          create: { organizationId: 'default-academic', role: 'instructor' },
        },
      },
    });
    const learner = await db.user.create({
      data: {
        username: 'homework-learner',
        email: 'homework-learner@example.test',
        password: 'unused',
        firstName: '=1+1',
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
      },
    });
    const stranger = await db.user.create({
      data: {
        username: 'homework-stranger',
        email: 'homework-stranger@example.test',
        password: 'unused',
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
      },
    });
    const manager = await db.user.create({
      data: {
        username: 'homework-manager',
        email: 'homework-manager@example.test',
        password: 'unused',
        role: 'manager',
        memberships: {
          create: { organizationId: 'default-academic', role: 'manager' },
        },
      },
    });
    const unenrolled = await db.user.create({
      data: {
        username: 'homework-unenrolled',
        email: 'homework-unenrolled@example.test',
        password: 'unused',
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
      },
    });
    const managerUnit = await db.orgUnit.create({
      data: {
        code: 'HOMEWORK-MANAGER-UNIT',
        nameI18n: { en: 'Manager unit' },
        managerUserId: manager.id,
      },
    });
    const childUnit = await db.orgUnit.create({
      data: {
        code: 'HOMEWORK-CHILD-UNIT',
        nameI18n: { en: 'Child unit' },
        parentId: managerUnit.id,
      },
    });
    const siblingUnit = await db.orgUnit.create({
      data: {
        code: 'HOMEWORK-SIBLING-UNIT',
        nameI18n: { en: 'Sibling unit' },
      },
    });
    await db.user.update({
      where: { id: manager.id },
      data: { orgUnitId: managerUnit.id },
    });
    await db.user.update({
      where: { id: learner.id },
      data: { orgUnitId: childUnit.id },
    });
    await db.user.update({
      where: { id: stranger.id },
      data: { orgUnitId: siblingUnit.id },
    });
    const course = await request(app.getHttpServer())
      .post('/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Private homework course',
        status: 'DRAFT',
        description: 'Learner submission test.',
        price: 0,
        instructorId: author.id,
      })
      .expect(201);
    await db.course.update({
      where: { id: course.body.id },
      data: { status: 'PUBLISHED', isPublic: true },
    });
    await request(app.getHttpServer())
      .patch(`/admin/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ homeworkEnabled: true })
      .expect(200);
    const assignment = await request(app.getHttpServer())
      .post(`/admin/courses/${course.body.id}/homework/assignments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Private worksheet',
        prompt: 'Submit a PDF worksheet.',
        status: 'PUBLISHED',
        graderIds: [stranger.id, manager.id],
      })
      .expect(201);
    const limitedAssignment = await request(app.getHttpServer())
      .post(`/admin/courses/${course.body.id}/homework/assignments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Single-attempt worksheet',
        prompt: 'Submit once.',
        status: 'PUBLISHED',
        requiredForCompletion: false,
        maxAttempts: 1,
      })
      .expect(201);
    const concurrentAssignment = await request(app.getHttpServer())
      .post(`/admin/courses/${course.body.id}/homework/assignments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Concurrent worksheet',
        prompt: 'Only one initial submission should win.',
        status: 'PUBLISHED',
        requiredForCompletion: false,
      })
      .expect(201);
    await db.enrollment.create({
      data: { courseId: course.body.id, userId: learner.id },
    });
    await db.enrollment.create({
      data: { courseId: course.body.id, userId: stranger.id },
    });
    expect(
      await db.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: 'default-academic',
            userId: learner.id,
          },
        },
      }),
    ).toMatchObject({ active: true });
    expect(
      await db.enrollment.findUnique({
        where: {
          userId_courseId: { userId: learner.id, courseId: course.body.id },
        },
      }),
    ).toMatchObject({ status: 'ACTIVE' });
    expect(
      await db.course.findUnique({ where: { id: course.body.id } }),
    ).toMatchObject({ organizationId: 'default-academic' });
    const jwt = new JwtService({ secret: jwtConstants.secret });
    const learnerToken = await signSessionToken(db, jwt, { sub: learner.id });
    const strangerToken = await signSessionToken(db, jwt, { sub: stranger.id });
    const managerToken = await signSessionToken(db, jwt, { sub: manager.id });
    const unenrolledToken = await signSessionToken(db, jwt, { sub: unenrolled.id });

    await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${unenrolledToken}`)
      .expect(404);

    const attachment = await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/assignments/${assignment.body.id}/attachments`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from('%PDF-1.7\nassignment attachment'), {
        filename: 'instructions.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    expect(attachment.body).not.toHaveProperty('storageKey');

    const removableAttachment = await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/assignments/${assignment.body.id}/attachments`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from('%PDF-1.7\ntemporary reference'), {
        filename: 'temporary.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    await request(app.getHttpServer())
      .delete(
        `/admin/courses/${course.body.id}/homework/assignments/${assignment.body.id}/attachments/${removableAttachment.body.id}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Remove the outdated reference before submissions.' })
      .expect(200);
    await request(app.getHttpServer())
      .get(
        `/courses/${course.body.id}/homework/attachments/${removableAttachment.body.id}/file`,
      )
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(404);
    await app.get(HomeworkFilePurgeWorker).processPending();
    expect(
      await db.homeworkAssignmentAttachment.findUnique({
        where: { id: removableAttachment.body.id },
      }),
    ).toBeNull();

    const submissionRequest = request(app.getHttpServer())
      .post(
        `/courses/${course.body.id}/homework/assignments/${assignment.body.id}/submissions`,
      )
      .set('Authorization', `Bearer ${learnerToken}`)
      .field('learnerNote', 'Completed worksheet.')
      .attach('file', Buffer.from('%PDF-1.7\nlearner submission'), {
        filename: 'submission.pdf',
        contentType: 'application/pdf',
      });

    const submitted = await submissionRequest;
    expect(submitted.status).toBe(201);
    expect(submitted.body).toMatchObject({
      assignmentId: assignment.body.id,
      currentStatus: 'SUBMITTED',
      currentAttemptNumber: 1,
      revision: 1,
    });

    const assignments = await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(assignments.body.homeworkEnabled).toBe(true);
    const learnerAssignment = assignments.body.items.find(
      (item: { id: string }) => item.id === assignment.body.id,
    );
    expect(learnerAssignment.submission.attempts[0]).not.toHaveProperty(
      'storageKey',
    );
    expect(learnerAssignment.attachments[0]).not.toHaveProperty('storageKey');
    const attemptId = learnerAssignment.submission.attempts[0].id;
    await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework/attempts/${attemptId}/file`)
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework/attempts/${attemptId}/file`)
      .set('Authorization', `Bearer ${strangerToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(
        `/courses/${course.body.id}/homework/attachments/${attachment.body.id}/file`,
      )
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(
        `/admin/courses/${course.body.id}/homework/assignments/${assignment.body.id}/attachments/${attachment.body.id}/file`,
      )
      .set('Authorization', `Bearer ${strangerToken}`)
      .expect(200);

    const base = '/admin/courses/' + course.body.id + '/homework/submissions';
    const target = base + '/' + submitted.body.submissionId;
    for (const path of [base, base + '/export', base + '/download-bulk', target + '/file']) {
      await request(app.getHttpServer()).get(path)
        .set('Authorization', 'Bearer ' + strangerToken).expect(403);
    }
    await request(app.getHttpServer()).post(target + '/review')
      .set('Authorization', 'Bearer ' + strangerToken)
      .send({ status: 'FAILED', revision: 1 }).expect(403);
    await request(app.getHttpServer()).post(target + '/review')
      .set('Authorization', 'Bearer ' + managerToken)
      .send({ status: 'FAILED', revision: 0 }).expect(409);
    const report = await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/submissions`)
      .query({ assignmentId: assignment.body.id, status: 'SUBMITTED' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(report.body.items).toHaveLength(1);
    expect(report.body.items[0]).toMatchObject({
      assignment: { id: assignment.body.id },
      learner: { id: learner.id },
      status: 'SUBMITTED',
      submission: { currentAttempt: { status: 'SUBMITTED' } },
    });
    expect(report.body.counts).toMatchObject({
      SUBMITTED: 1,
      RETURNED: 0,
      NOT_SUBMITTED: 1,
      total: 2,
    });
    const managerReport = await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/submissions`)
      .query({ assignmentId: assignment.body.id })
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);
    expect(managerReport.body.counts.total).toBe(1);
    expect(
      managerReport.body.items.map(
        (item: { learner: { id: string } }) => item.learner.id,
      ),
    ).toEqual([learner.id]);
    await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/submissions`)
      .query({ assignmentId: assignment.body.id, orgUnitId: siblingUnit.id })
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/grader-options`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    await request(app.getHttpServer()).get(target + '/file')
      .query({ attemptId: 'obsolete' }).set('Authorization', 'Bearer ' + managerToken).expect(404);
    expect(await db.notification.count({
      where: { userId: stranger.id, kind: 'homework-submission' },
    })).toBe(0);
    expect(await db.notification.count({
      where: { userId: manager.id, kind: 'homework-submission' },
    })).toBe(1);
    const reviewed = await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/review`,
      )
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        revision: 1,
        status: 'RETURNED',
        reviewNote: 'Please correct the calculation.',
      })
      .expect(201);
    expect(reviewed.body).toMatchObject({
      currentStatus: 'RETURNED',
      currentAttempt: { status: 'RETURNED', resubmitDueAt: null },
    });
    await request(app.getHttpServer())
      .get(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/file`,
      )
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(
        `/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/file`,
      )
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    const csv = await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/submissions/export`)
      .query({ assignmentId: assignment.body.id, status: 'RETURNED' })
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);
    expect(csv.text.startsWith('\ufeff')).toBe(true);
    expect(csv.text).toContain('"Employee code"');
    expect(csv.text).toContain('"\'=1+1"');
    const bulk = await request(app.getHttpServer())
      .get(
        `/admin/courses/${course.body.id}/homework/submissions/download-bulk`,
      )
      .query({ assignmentId: assignment.body.id, status: 'RETURNED' })
      .set('Authorization', `Bearer ${managerToken}`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(bulk.headers['content-type']).toContain('application/zip');
    expect(Buffer.isBuffer(bulk.body)).toBe(true);
    expect(bulk.body.subarray(0, 4)).toEqual(Buffer.from('504b0304', 'hex'));
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/review`,
      )
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ revision: 1, status: 'APPROVED' })
      .expect(409);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/assignments/${assignment.body.id}/attachments`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from('%PDF-1.7\nlate attachment'), {
        filename: 'late.pdf',
        contentType: 'application/pdf',
      })
      .expect(409);
    await request(app.getHttpServer())
      .delete(
        `/admin/courses/${course.body.id}/homework/assignments/${assignment.body.id}/attachments/${attachment.body.id}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'References are immutable after a learner submission.' })
      .expect(409);

    await request(app.getHttpServer())
      .get(
        `/admin/courses/${course.body.id}/homework/submissions/download-bulk`,
      )
      .query({
        assignmentId: limitedAssignment.body.id,
        status: 'NOT_SUBMITTED',
      })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
    expect(
      await db.notification.count({
        where: {
          kind: {
            in: [
              'homework-assignment',
              'homework-submission',
              'homework-review',
            ],
          },
        },
      }),
    ).toBeGreaterThanOrEqual(2);
    const homeworkAudit = await db.auditLog.findMany({
      where: {
        resourceId: {
          in: [submitted.body.submissionId, attemptId, attachment.body.id],
        },
        action: {
          in: [
            'HOMEWORK.SUBMISSION_SUBMITTED',
            'HOMEWORK.SUBMISSION_REVIEWED',
            'HOMEWORK.FILE_ACCESSED',
          ],
        },
      },
      select: { action: true, metadataJson: true },
    });
    expect(homeworkAudit.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'HOMEWORK.SUBMISSION_SUBMITTED',
        'HOMEWORK.SUBMISSION_REVIEWED',
        'HOMEWORK.FILE_ACCESSED',
      ]),
    );
    expect(JSON.stringify(homeworkAudit)).not.toContain('storageKey');
    expect(JSON.stringify(homeworkAudit)).not.toContain(
      'Please correct the calculation.',
    );
    await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/submissions`)
      .query({ assignmentId: limitedAssignment.body.id })
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(404);
    const submitPdf = (assignmentId: string, name: string) =>
      request(app.getHttpServer())
        .post(
          `/courses/${course.body.id}/homework/assignments/${assignmentId}/submissions`,
        )
        .set('Authorization', `Bearer ${learnerToken}`)
        .attach('file', Buffer.from(`%PDF-1.7\n${name}`), {
          filename: `${name}.pdf`,
          contentType: 'application/pdf',
        });
    const laterDeadline = (days: number) =>
      new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/extend-deadline`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 2, resubmitDueAt: laterDeadline(2) })
      .expect(400);
    const extended = await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/extend-deadline`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 2,
        resubmitDueAt: laterDeadline(5),
        reason: 'Provide additional time for the requested corrections.',
      })
      .expect(201);
    expect(extended.body.resubmitDueAt).toBeTruthy();
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/extend-deadline`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 3,
        resubmitDueAt: extended.body.resubmitDueAt,
        reason: 'A deadline must move later.',
      })
      .expect(400);
    const approvedRetry = await submitPdf(
      assignment.body.id,
      'approved-retry',
    ).expect(201);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/review`,
      )
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ revision: approvedRetry.body.revision, status: 'APPROVED' })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/reopen`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 5, resubmitDueAt: laterDeadline(10) })
      .expect(400);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/reopen`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 5, reason: 'Reopen with a required deadline.' })
      .expect(400);
    const reopenedApproved = await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/reopen`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 5,
        resubmitDueAt: laterDeadline(10),
        reason: 'Allow a second review after approval.',
      })
      .expect(201);
    expect(reopenedApproved.body.currentStatus).toBe('RETURNED');
    expect(reopenedApproved.body.additionalAttemptsGranted).toBe(0);
    const failedRetry = await submitPdf(assignment.body.id, 'failed-retry').expect(201);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/review`,
      )
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ revision: failedRetry.body.revision, status: 'FAILED' })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/reopen`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 8,
        resubmitDueAt: laterDeadline(15),
        reason: 'Permit one final attempt after failure.',
      })
      .expect(201);
    await request(app.getHttpServer())
      .delete(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}`,
      )
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ reason: 'Not authorized for file deletion.' })
      .expect(403);
    await request(app.getHttpServer())
      .delete(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(400);
    const purge = await request(app.getHttpServer())
      .delete(
        `/admin/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Remove the submitted work at the learner’s request.' })
      .expect(200);
    expect(purge.body.queuedCount).toBe(3);
    await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework/attempts/${attemptId}/file`)
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(404);
    await submitPdf(assignment.body.id, 'submission-while-purging').expect(409);
    const hiddenReport = await request(app.getHttpServer())
      .get(`/admin/courses/${course.body.id}/homework/submissions`)
      .query({ assignmentId: assignment.body.id, status: 'NOT_SUBMITTED' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(hiddenReport.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          learner: expect.objectContaining({ id: learner.id }),
          submission: null,
        }),
      ]),
    );
    const media = app.get(MediaFilesService);
    const removeSpy = jest
      .spyOn(media, 'remove')
      .mockRejectedValueOnce(new Error('simulated storage outage'));
    const purgeWorker = app.get(HomeworkFilePurgeWorker);
    await purgeWorker.processPending();
    removeSpy.mockRestore();
    expect(
      await db.homeworkSubmission.findUnique({
        where: { id: submitted.body.submissionId },
      }),
    ).not.toBeNull();
    const deletionJobs = await db.homeworkFileDeletion.findMany({
      where: { ownerId: submitted.body.submissionId },
    });
    expect(deletionJobs.map((job) => job.status).sort()).toEqual([
      'COMPLETED',
      'COMPLETED',
      'FAILED',
    ]);
    await db.homeworkFileDeletion.updateMany({
      where: { ownerId: submitted.body.submissionId, status: 'FAILED' },
      data: { nextAttemptAt: new Date(0) },
    });
    await purgeWorker.processPending();
    expect(
      await db.homeworkSubmission.findUnique({
        where: { id: submitted.body.submissionId },
      }),
    ).toBeNull();
    expect(
      await db.homeworkSubmissionAttempt.count({
        where: { submissionId: submitted.body.submissionId },
      }),
    ).toBe(0);
    expect(
      await db.auditLog.count({
        where: {
          action: 'HOMEWORK.SUBMISSION_PURGE_QUEUED',
          resourceId: submitted.body.submissionId,
        },
      }),
    ).toBe(1);
    expect(approvedRetry.body.currentAttemptNumber).toBe(2);
    const beforeLimitedAttempt = await listFilesRecursive(uploadRoot);
    const limitedInitial = await submitPdf(
      limitedAssignment.body.id,
      'first-attempt',
    ).expect(201);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${limitedInitial.body.submissionId}/review`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 1, status: 'FAILED' })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${limitedInitial.body.submissionId}/reopen`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 2,
        resubmitDueAt: laterDeadline(10),
        reason: 'The configured attempt limit requires a grant.',
      })
      .expect(400);
    const reopenedLimited = await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/submissions/${limitedInitial.body.submissionId}/reopen`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 2,
        resubmitDueAt: laterDeadline(10),
        additionalAttempts: 1,
        reason: 'Grant one additional attempt after review.',
      })
      .expect(201);
    expect(reopenedLimited.body.additionalAttemptsGranted).toBe(1);
    await submitPdf(limitedAssignment.body.id, 'granted-attempt').expect(201);
    await submitPdf(limitedAssignment.body.id, 'beyond-grant').expect(409);
    expect(await listFilesRecursive(uploadRoot)).toHaveLength(
      beforeLimitedAttempt.length + 2,
    );

    const limitedPath = base + '/' + limitedInitial.body.submissionId;
    const returned = await request(app.getHttpServer()).post(limitedPath + '/review')
      .set('Authorization', 'Bearer ' + adminToken)
      .send({ revision: reopenedLimited.body.revision + 1, status: 'RETURNED', reviewNote: 'Revise page two' })
      .expect(201);
    await submitPdf(limitedAssignment.body.id, 'no-auto-grant').expect(409);
    const checkEligibility = async (canSubmit: boolean) => {
      const response = await request(app.getHttpServer()).get('/learner/homework')
        .set('Authorization', 'Bearer ' + learnerToken).expect(200);
      expect(response.body.items).toContainEqual(expect.objectContaining({
        assignmentId: limitedAssignment.body.id, canSubmit,
      }));
    };
    await checkEligibility(false);
    const grant = (token: string, reason: string) => request(app.getHttpServer())
      .post(limitedPath + '/grant-attempts').set('Authorization', 'Bearer ' + token)
      .send({ revision: returned.body.revision, additionalAttempts: 1, reason });
    await grant(adminToken, '   ').expect(400);
    await grant(strangerToken, 'No scope').expect(403);
    const grants = await Promise.all([grant(adminToken, 'Revise'), grant(adminToken, 'Revise')]);
    expect(grants.map(r => r.status).sort()).toEqual([201, 409]);
    await grant(adminToken, 'Revise').expect(409);
    const afterGrant = await db.homeworkSubmission.findUniqueOrThrow({
      where: { id: limitedInitial.body.submissionId },
      include: { attempts: { orderBy: { attemptNumber: 'asc' } } },
    });
    expect(afterGrant).toMatchObject({ currentStatus: 'RETURNED', additionalAttemptsGranted: 2 });
    expect(afterGrant.attempts).toHaveLength(2);
    expect(afterGrant.attempts[1].reviewNote).toBe('Revise page two');
    expect(afterGrant.attempts[1].resubmitDueAt?.toISOString() ?? null)
      .toBe(returned.body.currentAttempt.resubmitDueAt);
    expect(await db.auditLog.count({ where: {
      resourceId: afterGrant.id, action: 'HOMEWORK.ATTEMPTS_GRANTED',
    } })).toBe(1);
    await checkEligibility(true);
    await submitPdf(limitedAssignment.body.id, 'after-grant').expect(201);

    const beforeRollback = await listFilesRecursive(uploadRoot);
    const upload = media.upload.bind(media);
    const uploadSpy = jest.spyOn(media, 'upload').mockImplementationOnce(async file => {
      const stored = await upload(file);
      await db.homeworkAssignment.update({ where: { id: concurrentAssignment.body.id },
        data: { availableFrom: new Date(Date.now() + 60000) } });
      return stored;
    });
    await submitPdf(concurrentAssignment.body.id, 'scheduled-during-upload').expect(403);
    uploadSpy.mockRestore();
    expect(await listFilesRecursive(uploadRoot)).toEqual(beforeRollback);
    await db.homeworkAssignment.update({ where: { id: concurrentAssignment.body.id },
      data: { availableFrom: null } });
    await db.homeworkAssignment.update({ where: { id: concurrentAssignment.body.id },
      data: { dueAt: new Date(Date.now() - 1000) } });
    await submitPdf(concurrentAssignment.body.id, 'expired').expect(409);
    await db.homeworkAssignment.update({ where: { id: concurrentAssignment.body.id },
      data: { dueAt: null } });
    const auditFailure = jest.spyOn(app.get(AuditService), 'recordInTransaction')
      .mockRejectedValueOnce(new ConflictException('Audit write failed'));
    await submitPdf(concurrentAssignment.body.id, 'db-rollback').expect(409);
    expect(auditFailure).toHaveBeenCalledTimes(1);
    auditFailure.mockRestore();
    expect(await db.homeworkSubmission.count({
      where: { assignmentId: concurrentAssignment.body.id },
    })).toBe(0);
    expect(await listFilesRecursive(uploadRoot)).toEqual(beforeRollback);

    const temporaryToken = await signSessionToken(db, jwt, { sub: learner.id });
    const revoked = jest.spyOn(media, 'upload').mockImplementationOnce(async file => {
      const stored = await upload(file);
      await db.authSession.update({
        where: { id: jwt.verify(temporaryToken).jti },
        data: { revokedAt: new Date() },
      });
      return stored;
    });
    await submitPdf(concurrentAssignment.body.id, 'revoked')
      .set('Authorization', 'Bearer ' + temporaryToken).expect(403);
    revoked.mockRestore();
    expect(await listFilesRecursive(uploadRoot)).toEqual(beforeRollback);

    const beforeConcurrentSubmissions = await listFilesRecursive(uploadRoot);
    const concurrentResults = await Promise.all([
      submitPdf(concurrentAssignment.body.id, 'concurrent-one'),
      submitPdf(concurrentAssignment.body.id, 'concurrent-two'),
    ]);
    expect(concurrentResults.map(({ status }) => status).sort()).toEqual([
      201, 409,
    ]);
    expect(await listFilesRecursive(uploadRoot)).toHaveLength(
      beforeConcurrentSubmissions.length + 1,
    );
    expect(
      await db.homeworkSubmission.count({
        where: { assignmentId: concurrentAssignment.body.id },
      }),
    ).toBe(1);
    expect(
      await db.homeworkSubmissionAttempt.count({
        where: { submission: { assignmentId: concurrentAssignment.body.id } },
      }),
    ).toBe(1);
    const winner = concurrentResults.find(r => r.status === 201)!.body;
    const decide = (status: string) => request(app.getHttpServer())
      .post(base + '/' + winner.submissionId + '/review')
      .set('Authorization', 'Bearer ' + adminToken)
      .send({ status, revision: winner.revision });
    let decisions!: Promise<supertest.Response[]>;
    await db.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Enrollment" WHERE "courseId" = ${course.body.id} AND "userId" = ${learner.id} FOR UPDATE`;
      decisions = Promise.all([decide('APPROVED'), decide('RETURNED')]);
      for (let i = 0; i < 80; i++) {
        const [row] = await tx.$queryRaw<{ waiting: number }[]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE wait_event_type = 'Lock' AND query LIKE '%FOR UPDATE OF e%'
        `;
        if (row.waiting >= 2) return;
        await new Promise(resolve => setTimeout(resolve, 25));
        await tx.$executeRaw`SELECT pg_stat_clear_snapshot()`;
      }
      throw new Error('Concurrent review requests did not overlap');
    });
    expect((await decisions).map(r => r.status).sort()).toEqual([201, 409]);
    expect(await db.auditLog.count({ where: { resourceId: winner.submissionId,
      action: 'HOMEWORK.SUBMISSION_REVIEWED' } })).toBe(1);
    await request(app.getHttpServer())
      .post(
        `/admin/courses/${course.body.id}/homework/assignments/${concurrentAssignment.body.id}/archive`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    await request(app.getHttpServer())
      .patch(`/admin/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ homeworkEnabled: false })
      .expect(200);
    const publishedResults = await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(publishedResults.body.homeworkEnabled).toBe(true);
    await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework/attachments/${attachment.body.id}/file`)
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/admin/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ homeworkResubmitDays: 2 })
      .expect(200);
    expect(await db.homeworkAssignment.findUnique({
      where: { courseId_assignmentKey: { courseId: course.body.id, assignmentKey: 'legacy-default' } },
      select: { status: true },
    })).toEqual({ status: 'DRAFT' });
    for (const id of [assignment.body.id, limitedAssignment.body.id]) {
      await request(app.getHttpServer())
        .post(`/admin/courses/${course.body.id}/homework/assignments/${id}/archive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(201);
    }
    const pausedResults = await request(app.getHttpServer())
      .get(`/courses/${course.body.id}/homework`)
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(pausedResults.body.homeworkEnabled).toBe(false);
    expect(pausedResults.body.items.length).toBeGreaterThan(0);
    expect(
      pausedResults.body.items.every(
        (item: { submission: unknown }) => item.submission,
      ),
    ).toBe(true);
    await submitPdf(assignment.body.id, 'paused-assignment').expect(409);
    await request(app.getHttpServer())
      .get(
        `/courses/${course.body.id}/homework/submissions/${submitted.body.submissionId}/file`,
      )
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(
        `/courses/${course.body.id}/homework/attachments/${attachment.body.id}/file`,
      )
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(404);
  }, 30000);

  it('does not issue a certificate while required homework is unapproved', async () => {
    const author = await db.user.create({
      data: {
        username: 'homework-gate-author',
        email: 'homework-gate-author@example.test',
        password: 'unused',
        role: 'instructor',
        memberships: {
          create: { organizationId: 'default-academic', role: 'instructor' },
        },
      },
    });
    const learner = await db.user.create({
      data: {
        username: 'homework-gate-learner',
        email: 'homework-gate-learner@example.test',
        password: 'unused',
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
      },
    });
    const organization = await db.organization.findUniqueOrThrow({
      where: { id: 'default-academic' },
      select: { modules: true },
    });
    await db.organization.update({
      where: { id: 'default-academic' },
      data: { modules: JSON.stringify(['certifications']) },
    });
    try {
      const course = await request(app.getHttpServer())
        .post('/admin/courses')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Required homework certificate gate',
          description: 'Certificate eligibility test.',
          certificationEnabled: true,
          price: 0,
          instructorId: author.id,
        })
        .expect(201);
      await db.course.update({
        where: { id: course.body.id },
        data: { status: 'PUBLISHED', isPublic: true },
      });
      await request(app.getHttpServer())
        .patch(`/admin/courses/${course.body.id}/homework`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          homeworkEnabled: true,
          homeworkRequiredForCompletion: false,
        })
        .expect(200);
      const requiredAssignment = await request(app.getHttpServer())
        .post(`/admin/courses/${course.body.id}/homework/assignments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Required final worksheet',
          prompt: 'Submit the completed worksheet.',
          requiredForCompletion: true,
          status: 'PUBLISHED',
        })
        .expect(201);
      const lesson = await db.lesson.create({
        data: {
          courseId: course.body.id,
          title: 'Certificate gate lesson',
          order: 1,
        },
      });
      const enrollment = await db.enrollment.create({
        data: { courseId: course.body.id, userId: learner.id },
      });
      const learnerToken = await signSessionToken(
        db,
        new JwtService({
          secret: jwtConstants.secret,
        }),
        { sub: learner.id },
      );
      await request(app.getHttpServer())
        .put('/progress/video')
        .set('Authorization', `Bearer ${learnerToken}`)
        .send({
          courseId: course.body.id,
          lessonId: lesson.id,
          completed: true,
        })
        .expect(200);
      expect(
        await db.certificate.count({
          where: {
            organizationId: 'default-academic',
            userId: learner.id,
            courseId: course.body.id,
          },
        }),
      ).toBe(0);
      expect(
        await db.enrollment.findUnique({ where: { id: enrollment.id } }),
      ).toMatchObject({ progress: 100 });
      const submission = await request(app.getHttpServer())
        .post(
          `/courses/${course.body.id}/homework/assignments/${requiredAssignment.body.id}/submissions`,
        )
        .set('Authorization', `Bearer ${learnerToken}`)
        .attach('file', Buffer.from('%PDF-1.7\nfinal worksheet'), {
          filename: 'final.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);
      const final = await db.assessment.create({
        data: {
          title: 'Concurrent final',
          status: 'PUBLISHED',
          visibility: 'ASSIGNED_ONLY',
          passScore: 1,
          questions: { create: { points: 1, question: { create: {
            type: 'SINGLE_CHOICE', prompt: 'Choose A', optionsJson: ['A', 'B'], correctIndicesJson: [0],
          } } } },
          courseLinks: { create: { courseId: course.body.id, placement: 'POST_COURSE', requiredForCompletion: true, order: 1 } },
        },
        include: { questions: true },
      });
      const finalStart = await request(app.getHttpServer())
        .post(`/learner/assessments/${final.id}/start`)
        .set('Authorization', `Bearer ${learnerToken}`)
        .expect(201);
      const finalQuestionId = finalStart.body.questions[0].id as string;
      const finalSessionId = finalStart.body.session.id as string;
      const { requests, waiting } = await db.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM "Enrollment" WHERE id = ${enrollment.id} FOR UPDATE`;
        const requests = Promise.allSettled([
          request(app.getHttpServer())
            .post(`/admin/courses/${course.body.id}/homework/submissions/${submission.body.submissionId}/review`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ revision: 1, status: 'APPROVED' }).expect(201),
          request(app.getHttpServer())
            .post(`/learner/assessments/${final.id}/submit`)
            .set('Authorization', `Bearer ${learnerToken}`)
            .send({ sessionId: finalSessionId, answers: { [finalQuestionId]: [0] } }).expect(201),
        ]);
        const deadline = Date.now() + 3000;
        while (Date.now() < deadline) {
          const [locks] = await tx.$queryRaw<{ n: number }[]>`
            SELECT COUNT(DISTINCT pid)::int AS n FROM pg_locks
            WHERE relation = '"Enrollment"'::regclass AND mode = 'RowShareLock'
              AND pid <> pg_backend_pid() AND cardinality(pg_blocking_pids(pid)) > 0
          `;
          if (locks.n === 2) return { requests, waiting: true };
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        return { requests, waiting: false };
      });
      for (const result of await requests)
        if (result.status === 'rejected') throw result.reason;
      expect(waiting).toBe(true);
      expect(await db.assessmentAttempt.count({ where: { assessmentId: final.id, userId: learner.id, passed: true } })).toBe(1);
      expect(await db.homeworkSubmission.findUnique({ where: { id: submission.body.submissionId } })).toMatchObject({ currentStatus: 'APPROVED' });
      const issued = await db.certificate.findMany({
        where: {
          organizationId: 'default-academic',
          userId: learner.id,
          courseId: course.body.id,
        },
      });
      expect(issued).toHaveLength(1);
      expect(issued[0].id).toBe(`academic-${enrollment.id}`);
      const reopened = await request(app.getHttpServer())
        .post(
          `/admin/courses/${course.body.id}/homework/submissions/${submission.body.submissionId}/reopen`,
        )
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ revision: 2,
          resubmitDueAt: new Date(
            Date.now() + 10 * 24 * 60 * 60 * 1000,
          ).toISOString(),
          reason: 'Allow a correction after the certificate was issued.',
        })
        .expect(201);
      expect(reopened.body.currentStatus).toBe('RETURNED');
      expect(
        await db.certificate.count({
          where: {
            organizationId: 'default-academic',
            userId: learner.id,
            courseId: course.body.id,
          },
        }),
      ).toBe(1);
    } finally {
      await db.organization.update({
        where: { id: 'default-academic' },
        data: { modules: organization.modules },
      });
    }
  });

  it('releases homework gates and reconciles concurrent certificate issuance idempotently', async () => {
    const author = await db.user.create({
      data: {
        username: 'homework-reconcile-author',
        email: 'homework-reconcile-author@example.test',
        password: 'unused',
        role: 'instructor',
        memberships: {
          create: { organizationId: 'default-academic', role: 'instructor' },
        },
      },
    });
    const learner = await db.user.create({
      data: {
        username: 'homework-reconcile-learner',
        email: 'homework-reconcile-learner@example.test',
        password: 'unused',
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
      },
    });
    const organization = await db.organization.findUniqueOrThrow({
      where: { id: 'default-academic' },
      select: { modules: true },
    });
    await db.organization.update({
      where: { id: 'default-academic' },
      data: { modules: JSON.stringify(['certifications']) },
    });
    const learnerToken = await signSessionToken(
      db,
      new JwtService({ secret: jwtConstants.secret }),
      { sub: learner.id },
    );
    const createCourse = async (title: string, homeworkEnabled: boolean) => {
      const course = await request(app.getHttpServer())
        .post('/admin/courses')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title,
          description: 'Completion reconciliation test.',
          certificationEnabled: true,
          price: 0,
          instructorId: author.id,
        })
        .expect(201);
      await db.course.update({
        where: { id: course.body.id },
        data: { status: 'PUBLISHED', isPublic: true },
      });
      if (homeworkEnabled)
        await request(app.getHttpServer())
          .patch(`/admin/courses/${course.body.id}/homework`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            homeworkEnabled: true,
            homeworkRequiredForCompletion: false,
          })
          .expect(200);
      return course.body.id as string;
    };
    const completeCourseLesson = async (courseId: string, title: string) => {
      const lesson = await db.lesson.create({
        data: { courseId, title, order: 1 },
      });
      const enrollment = await db.enrollment.create({
        data: { courseId, userId: learner.id },
      });
      await request(app.getHttpServer())
        .put('/progress/video')
        .set('Authorization', `Bearer ${learnerToken}`)
        .send({ courseId, lessonId: lesson.id, completed: true })
        .expect(200);
      return enrollment.id;
    };
    try {
      for (const certificationEnabled of [false, true]) {
        const courseId = await createCourse('Review and final lesson ' + certificationEnabled, true);
        await db.course.update({ where: { id: courseId }, data: { certificationEnabled } });
        const lesson = await db.lesson.create({ data: { courseId, title: 'Final lesson', order: 1 } });
        await db.enrollment.create({ data: { userId: learner.id, courseId } });
        const assignment = await db.homeworkAssignment.create({
          data: { courseId, status: 'PUBLISHED', requiredForCompletion: true, title: 'Final work', prompt: 'Upload' },
        });
        const receipt = await request(app.getHttpServer())
          .post('/courses/' + courseId + '/homework/assignments/' + assignment.id + '/submissions')
          .set('Authorization', 'Bearer ' + learnerToken)
          .attach('file', Buffer.from('%PDF-1.7\nfinal'), { filename: 'final.pdf', contentType: 'application/pdf' })
          .expect(201);
        await Promise.all([
          request(app.getHttpServer()).put('/progress/video')
            .set('Authorization', 'Bearer ' + learnerToken)
            .send({ courseId, lessonId: lesson.id, completed: true }).expect(200),
          request(app.getHttpServer())
            .post('/admin/courses/' + courseId + '/homework/submissions/' + receipt.body.submissionId + '/review')
            .set('Authorization', 'Bearer ' + adminToken)
            .send({ revision: receipt.body.revision, status: 'APPROVED' }).expect(201),
        ]);
        expect(await app.get(CourseCompletionService).evaluateCourseCompletion(db, learner.id, courseId))
          .toMatchObject({ eligible: true });
        expect(await db.certificate.count({ where: { userId: learner.id, courseId } }))
          .toBe(certificationEnabled ? 1 : 0);
      }
      const disabledCourseId = await createCourse(
        'Homework disabled releases gate',
        true,
      );
      const disableGateAssignment = await request(app.getHttpServer())
        .post(`/admin/courses/${disabledCourseId}/homework/assignments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Disable gate assignment',
          prompt: 'Required before switch off.',
          requiredForCompletion: true,
          status: 'PUBLISHED',
        })
        .expect(201);
      const disabledEnrollmentId = await completeCourseLesson(
        disabledCourseId,
        'Disable gate lesson',
      );
      expect(
        await db.certificate.count({
          where: { userId: learner.id, courseId: disabledCourseId },
        }),
      ).toBe(0);
      await request(app.getHttpServer())
        .patch(`/admin/courses/${disabledCourseId}/homework`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ homeworkEnabled: false })
        .expect(200);
      expect(await db.certificate.findUnique({
        where: { id: `academic-${disabledEnrollmentId}` },
      })).toBeNull();
      await request(app.getHttpServer())
        .post(`/admin/courses/${disabledCourseId}/homework/assignments/${disableGateAssignment.body.id}/archive`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(
        await db.certificate.findUnique({
          where: { id: `academic-${disabledEnrollmentId}` },
        }),
      ).toBeNull();

      const archivedCourseId = await createCourse(
        'Archived assignment releases gate',
        true,
      );
      const requiredAssignment = await request(app.getHttpServer())
        .post(`/admin/courses/${archivedCourseId}/homework/assignments`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Archive gate assignment',
          prompt: 'Required before archive.',
          requiredForCompletion: true,
          status: 'PUBLISHED',
        })
        .expect(201);
      const archivedEnrollmentId = await completeCourseLesson(
        archivedCourseId,
        'Archive gate lesson',
      );
      expect(
        await db.certificate.count({
          where: { userId: learner.id, courseId: archivedCourseId },
        }),
      ).toBe(0);
      await request(app.getHttpServer())
        .post(
          `/admin/courses/${archivedCourseId}/homework/assignments/${requiredAssignment.body.id}/archive`,
        )
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(409);
      expect(
        await db.certificate.findUnique({
          where: { id: `academic-${archivedEnrollmentId}` },
        }),
      ).toBeNull();

      const concurrentCourseId = await createCourse(
        'Concurrent certificate reconciliation',
        false,
      );
      const concurrentEnrollmentId = await completeCourseLesson(
        concurrentCourseId,
        'Concurrent completion lesson',
      );
      const concurrentLesson = await db.lesson.findFirstOrThrow({
        where: { courseId: concurrentCourseId },
        select: { id: true },
      });
      const results = await Promise.all([
        request(app.getHttpServer())
          .put('/progress/video')
          .set('Authorization', `Bearer ${learnerToken}`)
          .send({
            courseId: concurrentCourseId,
            lessonId: concurrentLesson.id,
            completed: true,
          }),
        request(app.getHttpServer())
          .put('/progress/video')
          .set('Authorization', `Bearer ${learnerToken}`)
          .send({
            courseId: concurrentCourseId,
            lessonId: concurrentLesson.id,
            completed: true,
          }),
      ]);
      expect(results.map(({ status }) => status)).toEqual([200, 200]);
      expect(
        await db.certificate.count({
          where: { userId: learner.id, courseId: concurrentCourseId },
        }),
      ).toBe(1);
      expect(
        await db.certificate.findUnique({
          where: { id: `academic-${concurrentEnrollmentId}` },
        }),
      ).not.toBeNull();
    } finally {
      await db.organization.update({
        where: { id: 'default-academic' },
        data: { modules: organization.modules },
      });
    }
  });

  it('characterizes 101-row homework CSV export, exact ten headings, unicode/formulas, legacy-default grader scope, and audit metadata', async () => {
    const unit = await db.orgUnit.create({
      data: {
        code: 'UNIT-CSV-101',
        nameI18n: { en: 'CSV 101 Unit' },
        active: true,
      },
    });
    const passwordHash = await bcrypt.hash('password123', 4);
    const legacyGrader = await db.user.create({
      data: {
        username: 'legacy-grader-101',
        email: 'legacy-grader-101@example.test',
        password: passwordHash,
        role: 'learner',
        orgUnitId: unit.id,
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
      },
    });
    await db.orgUnit.update({
      where: { id: unit.id },
      data: { managerUserId: legacyGrader.id },
    });
    const nonGrader = await db.user.create({
      data: {
        username: 'non-grader-101',
        email: 'non-grader-101@example.test',
        password: passwordHash,
        role: 'learner',
        orgUnitId: unit.id,
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner' },
        },
      },
    });
    const jwt = new JwtService({ secret: jwtConstants.secret });
    const legacyGraderToken = await signSessionToken(db, jwt, {
      sub: legacyGrader.id,
    });
    const nonGraderToken = await signSessionToken(db, jwt, {
      sub: nonGrader.id,
    });

    const createdCourse = await request(app.getHttpServer())
      .post('/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'CSV 101 Course',
        description: 'CSV export characterization',
        price: 0,
        status: 'DRAFT',
        instructorId: legacyGrader.id,
        homeworkEnabled: true,
        homeworkPrompt: 'Submit CSV test',
      })
      .expect(201);
    const courseId = createdCourse.body.id as string;
    await db.course.update({
      where: { id: courseId },
      data: {
        status: 'PUBLISHED',
        isPublic: true,
        homeworkGraderIds: [legacyGrader.id],
      },
    });

    const assignment = await db.homeworkAssignment.findFirstOrThrow({
      where: { courseId, assignmentKey: 'legacy-default' },
      select: { id: true },
    });
    await db.homeworkAssignment.update({
      where: { id: assignment.id },
      data: { status: 'PUBLISHED' },
    });

    const learnerUsers: Array<{ id: string; username: string }> = [];
    for (let i = 0; i < 101; i++) {
      const padded = String(i).padStart(3, '0');
      const user = await db.user.create({
        data: {
          username: `csv-learner-${padded}`,
          email: `csv-learner-${padded}@example.test`,
          firstName: i === 0 ? 'Nguyễn' : `First${padded}`,
          lastName: i === 0 ? 'Trần 測試' : `Last${padded}`,
          employeeCode: i === 0 ? '=1+1' : `EMP-${padded}`,
          password: passwordHash,
          role: 'learner',
          orgUnitId: unit.id,
          memberships: {
            create: { organizationId: 'default-academic', role: 'learner' },
          },
        },
      });
      learnerUsers.push({ id: user.id, username: user.username });
    }
    await db.enrollment.createMany({
      data: learnerUsers.map((u) => ({
        userId: u.id,
        courseId,
        status: 'ACTIVE',
      })),
    });

    const submittedAt1 = new Date('2026-06-01T10:00:00.000Z');
    const submittedAt2 = new Date('2026-06-02T11:30:00.000Z');
    const submission = await db.homeworkSubmission.create({
      data: {
        assignmentId: assignment.id,
        userId: learnerUsers[0].id,
        currentStatus: 'SUBMITTED',
        currentAttemptNumber: 2,
        revision: 2,
      },
    });
    await db.homeworkSubmissionAttempt.createMany({
      data: [
        {
          submissionId: submission.id,
          attemptNumber: 1,
          status: 'RETURNED',
          originalName: 'v1.pdf',
          mimeType: 'application/pdf',
          size: 10,
          storageDriver: 'local',
          storageKey: 'test/v1.pdf',
          submittedAt: submittedAt1,
          reviewNote: '=SUM(A1:A2)',
        },
        {
          submissionId: submission.id,
          attemptNumber: 2,
          status: 'SUBMITTED',
          originalName: 'v2.pdf',
          mimeType: 'application/pdf',
          size: 12,
          storageDriver: 'local',
          storageKey: 'test/v2.pdf',
          submittedAt: submittedAt2,
          reviewNote: null,
        },
      ],
    });

    await request(app.getHttpServer())
      .get(`/admin/courses/${courseId}/homework/submissions/export`)
      .set('Authorization', `Bearer ${nonGraderToken}`)
      .expect(403);

    const exportRes = await request(app.getHttpServer())
      .get(`/admin/courses/${courseId}/homework/submissions/export`)
      .set('Authorization', `Bearer ${legacyGraderToken}`)
      .expect(200);

    expect(exportRes.text.startsWith('\ufeff')).toBe(true);
    const lines = exportRes.text.slice(1).split('\r\n');
    expect(lines).toHaveLength(102);
    expect(lines[0]).toBe(
      '"Assignment","Username","Employee code","First name","Last name","Org unit","Status","Attempt","Submitted at","Review note"',
    );
    const exportedUsernames = lines
      .slice(1)
      .map((line) => line.split(',')[1]?.replace(/^"|"$/g, ''));
    expect(new Set(exportedUsernames).size).toBe(101);
    const firstLearnerLine = lines.find((line) =>
      line.includes('"csv-learner-000"'),
    );
    expect(firstLearnerLine).toBe(
      `"CSV 101 Course","csv-learner-000","\'=1+1","Nguyễn","Trần 測試","UNIT-CSV-101","SUBMITTED","2","2026-06-02T11:30:00.000Z",""`,
    );

    const auditLog = await db.auditLog.findFirst({
      where: {
        actorId: legacyGrader.id,
        action: 'HOMEWORK.SUBMISSIONS_EXPORTED',
        resourceId: courseId,
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(auditLog).not.toBeNull();
    expect(auditLog?.metadataJson).toMatchObject({
      assignmentId: null,
      status: null,
      orgUnitId: null,
      rowCount: 101,
    });

    const emptyRes = await request(app.getHttpServer())
      .get(`/admin/courses/${courseId}/homework/submissions/export`)
      .query({ status: 'APPROVED' })
      .set('Authorization', `Bearer ${legacyGraderToken}`)
      .expect(200);
    expect(emptyRes.text).toBe(
      '\ufeff"Assignment","Username","Employee code","First name","Last name","Org unit","Status","Attempt","Submitted at","Review note"',
    );
  });
});
