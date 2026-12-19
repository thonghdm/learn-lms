import {
  computeCourseProgress,
  computeProgramProgress,
} from '../src/learner/learning-progress.util';
import { CourseCompletionService } from '../src/progress/course-completion.service';
import { LearnerWorkService } from '../src/learner/learner-work.service';
import { AdminOverviewService } from '../src/admin/overview/admin-overview.service';
import { MediaFilesService } from '../src/admin/media/media-files.service';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import {
  INTERNAL_API_KEY_HEADER,
  resolveInternalApiKey,
} from '../src/auth/internal-api-key.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

describe('FL-06 lesson (e2e)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let testDb: IsolatedPostgresTestDb | undefined;
  let jwt: JwtService;
  let passwordHash: string;
  let prevInternalApiKey: string | undefined;

  const client = () => {
    const server = request(app.getHttpServer());
    const key = resolveInternalApiKey();
    const withKey = (req: request.Test) =>
      key ? req.set(INTERNAL_API_KEY_HEADER, key) : req;
    return {
      get: (path: string) => withKey(server.get(path)),
      post: (path: string) => withKey(server.post(path)),
      put: (path: string) => withKey(server.put(path)),
      delete: (path: string) => withKey(server.delete(path)),
    };
  };

  beforeAll(async () => {
    prevInternalApiKey = process.env.INTERNAL_API_KEY;
    process.env.INTERNAL_API_KEY =
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-lesson-fl06';
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    testDb = createIsolatedPostgresTestDb('fl06_dashboard');
    db = testDb.db;

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MediaFilesService)
      .useValue({
        signedUrl: async () => ({ url: 'https://media.example.test/signed' }),
      })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    passwordHash = await bcrypt.hash('password123', 4);
    jwt = new JwtService({ secret: jwtConstants.secret });

    const org = await db.organization.findUnique({
      where: { id: 'default-academic' },
      select: { modules: true },
    });
    const modules = org ? (JSON.parse(org.modules) as string[]) : [];
    if (!modules.includes('certifications')) {
      await db.organization.update({
        where: { id: 'default-academic' },
        data: { modules: JSON.stringify([...modules, 'certifications']) },
      });
    }
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
    if (prevInternalApiKey === undefined) delete process.env.INTERNAL_API_KEY;
    else process.env.INTERNAL_API_KEY = prevInternalApiKey;
  });

  async function createLearner(suffix: string, orgUnitId?: string | null) {
    const user = await db.user.create({
      data: {
        username: `fl06-${suffix}`,
        email: `fl06-${suffix}@example.test`,
        password: passwordHash,
        role: 'student',
        firstName: 'First',
        lastName: suffix,
        orgUnitId: orgUnitId ?? null,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'learner',
            active: true,
          },
        },
      },
    });
    const token = await signSessionToken(db, jwt, { sub: user.id });
    return { user, token };
  }
  async function fixture(suffix: string, video = false) {
    const { user, token } = await createLearner(suffix);
    const course = await db.course.create({
      data: {
        organizationId: 'default-academic',
        title: suffix,
        price: 0,
        authorId: user.id,
        status: 'PUBLISHED',
        isPublic: false,
        certificationEnabled: true,
        enrollments: { create: { userId: user.id, status: 'ACTIVE' } },
        lessons: {
          create: {
            title: suffix,
            order: 1,
            content: 'private-body',
            ...(video && {
              videoUrl: 'https://youtu.be/abcdefghijk',
              videoDurationSeconds: 100,
              videoCompletionPercent: 90,
            }),
          },
        },
      },
      include: { lessons: true },
    });
    const courseId = course.id,
      lessonId = course.lessons[0].id;
    const auth = { Authorization: 'Bearer ' + token };
    const api = client();
    const save = (data: object) =>
      api
        .put('/progress/video')
        .set(auth)
        .send({ courseId, lessonId, ...data });
    return { userId: user.id, api, auth, courseId, lessonId, save };
  }

  it('saves time but requires a positive video threshold', async () => {
    const { lessonId, save } = await fixture('unknown', true);
    await db.lesson.update({
      where: { id: lessonId },
      data: { videoDurationSeconds: null, minReadMinutes: 0 },
    });
    await save({ watchTime: 12 }).expect(200);
    await save({ completed: true, videoDurationSeconds: 0 }).expect(400);
    await save({})
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ watchTime: 12, completed: false });
      });
    await save({ completed: true, videoDurationSeconds: 13 }).expect(200);
  });

  it('keeps historical progress without completing an empty course or program', async () => {
    const { userId, courseId, lessonId, api, auth } = await fixture('empty');
    await db.lesson.delete({ where: { id: lessonId } });
    const overview = app.get(AdminOverviewService);
    const before = await overview.summary(userId, 7, true);
    const enrollment = await db.enrollment.update({
      where: { userId_courseId: { userId, courseId } },
      data: { progress: 100 },
    });
    const after = await overview.summary(userId, 7, true);
    expect(after.trainingKpis.completedEnrollments).toBe(
      before.trainingKpis.completedEnrollments,
    );
    const stats = computeCourseProgress({
      lessonIds: [],
      completedLessonIds: new Set(),
      enrollmentProgress: enrollment.progress,
    });
    expect(stats).toMatchObject({
      progress: 100,
      completed: false,
      status: 'IN_PROGRESS',
    });
    expect(
      computeProgramProgress([{ ...stats, isRequired: true }], 0),
    ).toMatchObject({ completed: false, progress: 0 });
    const completion = app.get(CourseCompletionService);
    expect(
      await completion.evaluateCourseCompletion(db, userId, courseId),
    ).toMatchObject({ eligible: false, reason: 'LESSONS_INCOMPLETE' });
    await db.$transaction((tx) =>
      completion.reconcileEnrollment(tx, enrollment.id),
    );
    expect(await db.certificate.count({ where: { userId, courseId } })).toBe(0);
    await api
      .put('/enrollments/progress')
      .set(auth)
      .send({ courseId })
      .expect(200);
    expect(
      await db.enrollment.findUnique({ where: { id: enrollment.id } }),
    ).toEqual(enrollment);
  });

  it('reconciles the final lesson and a concurrent passing assessment once', async () => {
    const { userId, courseId, lessonId, save } = await fixture('race-final');
    const question = await db.question.create({
      data: {
        type: 'SINGLE_CHOICE',
        prompt: 'Final',
        optionsJson: ['A', 'B'],
        correctIndicesJson: [1],
        createdById: userId,
      },
    });
    const assessment = await db.assessment.create({
      data: {
        title: 'Final',
        status: 'PUBLISHED',
        visibility: 'ASSIGNED_ONLY',
        graded: true,
        passScore: 1,
        createdById: userId,
        questions: { create: { questionId: question.id, order: 1, points: 1 } },
        courseLinks: {
          create: {
            courseId,
            placement: 'POST_COURSE',
            requiredForCompletion: true,
            order: 1,
          },
        },
      },
    });
    const work = app.get(LearnerWorkService);
    const started = await work.startAssessment(userId, assessment.id);
    const { results, waiting } = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Enrollment" WHERE "courseId" = ${courseId} FOR UPDATE`;
      const results = Promise.allSettled([
        save({ completed: true }).expect(200),
        work.submitAssessment(userId, assessment.id, {
          sessionId: started.session!.id,
          answers: { [question.id]: [1] },
        }),
      ]);
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        const [locks] = await tx.$queryRaw<{ n: number }[]>`
          SELECT COUNT(DISTINCT pid)::int AS n FROM pg_locks
          WHERE relation = '"Enrollment"'::regclass AND mode = 'RowShareLock'
            AND pid <> pg_backend_pid() AND cardinality(pg_blocking_pids(pid)) > 0
        `;
        if (locks.n === 2) return { results, waiting: true };
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return { results, waiting: false };
    });
    for (const result of await results)
      if (result.status === 'rejected') throw result.reason;
    expect(waiting).toBe(true);
    expect(
      await db.videoProgress.count({
        where: { userId, lessonId, completed: true },
      }),
    ).toBe(1);
    expect(
      await db.assessmentAttempt.count({
        where: { userId, assessmentId: assessment.id, passed: true },
      }),
    ).toBe(1);
    expect(
      await db.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
      }),
    ).toMatchObject({ progress: 100, status: 'ACTIVE' });
    expect(await db.certificate.count({ where: { userId, courseId } })).toBe(1);
  });

  it('checks internal access, redaction, input and authoritative duration', async () => {
    const { api, auth, courseId, lessonId, save, userId } = await fixture(
      'video',
      true,
    );
    const url = '/lessons/' + lessonId;
    await api.get(url).expect(404);
    await api
      .get(url)
      .set(auth)
      .expect(200)
      .expect((r) => {
        expect(r.body.content).toBe('private-body');
      });
    await save({ courseId: 'wrong', watchTime: 1 }).expect(404);
    for (const watchTime of [-1, 86401, 'bad'])
      await save({ watchTime }).expect(400);
    await save({
      completed: true,
      watchTime: 15,
      videoDurationSeconds: 1,
    }).expect(400);
    expect(await db.videoProgress.count({ where: { userId } })).toBe(0);
    await Promise.all(
      [12, 18, 5].map((watchTime) => save({ watchTime }).expect(200)),
    );
    expect(
      await db.videoProgress.findMany({ where: { userId } }),
    ).toMatchObject([{ watchTime: 18, completed: false }]);
    await db.membership.updateMany({
      where: { userId },
      data: { active: false },
    });
    await api.get(url).set(auth).expect(404);
    await save({ watchTime: 20 }).expect(404);
    await db.course.update({
      where: { id: courseId },
      data: { isPublic: true },
    });
    await api
      .get('/courses/' + courseId)
      .expect(200)
      .expect((r) => {
        expect(r.text).not.toContain('private-body');
        expect(r.text).not.toContain('abcdefghijk');
      });
  });

  it('keeps completion and certificate on duplicate and stale saves', async () => {
    const { save, userId, api, auth, courseId } = await fixture('text');
    await Promise.all([1, 2].map(() => save({ completed: true }).expect(200)));
    await save({ completed: false, watchTime: 0 }).expect(200);
    expect(
      await db.videoProgress.findFirst({ where: { userId } }),
    ).toMatchObject({ completed: true });
    expect(await db.certificate.count({ where: { userId } })).toBe(1);
    await api
      .delete('/enrollments/' + courseId)
      .set(auth)
      .expect(409);
  });

  it('protects locked chapter content, homework and local media', async () => {
    const { api, auth, courseId, lessonId, save, userId } = await fixture('gate');
    const asset = await db.mediaAsset.create({
      data: {
        storageKey: 'test-key',
        originalName: 'doc.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 2,
      },
    });
    await db.course.update({
      where: { id: courseId },
      data: { homeworkEnabled: true },
    });
    const second = await db.lesson.create({
      data: {
        courseId,
        title: 'next',
        order: 2,
        primaryMediaId: asset.id,
        content: 'locked-content',
      },
    });
    await db.homeworkAssignment.createMany({
      data: [
        {
          courseId,
          lessonId,
          status: 'PUBLISHED',
          title: 'gate',
          prompt: 'open',
          requiredForCompletion: true,
        },
        {
          courseId,
          lessonId: second.id,
          status: 'PUBLISHED',
          title: 'next',
          prompt: 'locked-prompt',
        },
      ],
    });
    await api
      .get('/courses/' + courseId)
      .set(auth)
      .expect(200)
      .expect((r) => {
        expect(r.text).not.toContain('locked-content');
        expect(r.text).not.toContain(asset.id);
      });
    await api
      .get('/lessons/' + second.id)
      .set(auth)
      .expect(403);
    await save({ lessonId: second.id, completed: true }).expect(403);
    const assignment = await db.homeworkAssignment.findFirstOrThrow({
      where: { lessonId: second.id },
    });
    const file = await db.homeworkAssignmentAttachment.create({
      data: {
        assignmentId: assignment.id,
        displayName: 'private-file',
        originalName: 'private.pdf',
        mimeType: 'application/pdf',
        size: 42,
        storageDriver: 'b2',
        storageKey: 'private-key',
      },
    });
    await api
      .get(
        '/courses/' + courseId + '/homework/attachments/' + file.id + '/file',
      )
      .set(auth)
      .expect(404);
    await api
      .get('/courses/' + courseId + '/homework')
      .set(auth)
      .expect(200)
      .expect((r) => {
        expect(r.text).toContain('open');
        expect(r.text).not.toContain('locked-prompt');
        expect(r.text).not.toContain('private-file');
      });
    const gate = await db.homeworkAssignment.findFirstOrThrow({ where: { lessonId } });
    const checkCenter = async (canSubmit: boolean) => {
      const result = await api.get('/learner/homework').set(auth).expect(200);
      expect(result.body.items).toContainEqual(expect.objectContaining({
        assignmentId: assignment.id, canSubmit,
      }));
    };
    await checkCenter(false);
    const work = await db.homeworkSubmission.create({
      data: { assignmentId: gate.id, userId, currentStatus: 'SUBMITTED', currentAttemptNumber: 1 },
    });
    await checkCenter(true);
    await api.get('/lessons/' + second.id).set(auth).expect(200);
    await db.homeworkSubmission.update({ where: { id: work.id }, data: { currentStatus: 'RETURNED' } });
    await checkCenter(false);
    await api.get('/lessons/' + second.id).set(auth).expect(403);
    await db.course.update({
      where: { id: courseId },
      data: { imageUrl: '/media/assets/' + asset.id },
    });
    await api.get('/media/assets/' + asset.id).expect(404);
    await api
      .get('/media/assets/' + asset.id)
      .set(auth)
      .expect(404)
      .expect((r) => {
        expect(r.body.message).toBe('Media asset not found');
      });
  });

  it('checks authorization before signing a protected asset and preserves public covers', async () => {
    const { api, auth, courseId, lessonId, userId } = await fixture('media');
    const asset = await db.mediaAsset.create({
      data: {
        storageDriver: 'b2',
        storageKey: 'test-key-b2',
        originalName: 'image.png',
        mimeType: 'image/png',
        sizeBytes: 2,
      },
    });
    const url = '/media/assets/' + asset.id;
    await db.lesson.update({
      where: { id: lessonId },
      data: { attachmentMediaIds: [asset.id] },
    });
    await api.get(url).expect(404);
    await api
      .get(url)
      .set(auth)
      .expect(302)
      .expect('location', 'https://media.example.test/signed');
    await db.membership.updateMany({
      where: { userId },
      data: { active: false },
    });
    await api.get(url).set(auth).expect(404);
    await db.course.update({
      where: { id: courseId },
      data: { imageUrl: url, isPublic: true },
    });
    await api.get(url).expect(302);
  });

  it('blocks certificate when lesson percentage alone reaches 100', async () => {
    const { api, auth, courseId, save, userId } = await fixture('pending');
    await db.course.update({
      where: { id: courseId },
      data: { homeworkEnabled: true },
    });
    await db.homeworkAssignment.create({
      data: {
        courseId,
        status: 'PUBLISHED',
        title: 'required',
        prompt: 'work',
        requiredForCompletion: true,
      },
    });
    await save({ completed: true }).expect(200);
    await api
      .get('/progress/video/' + courseId)
      .set(auth)
      .expect(200)
      .expect((r) =>
        expect(r.body).toMatchObject({
          overallProgress: 100,
          hasCertificate: false,
        }),
      );
    expect(await db.certificate.count({ where: { userId } })).toBe(0);
  });

  it('keeps cancelled history and refuses stale progress or an unpublished entitlement', async () => {
    const { api, auth, save, courseId, userId } = await fixture('cancel');
    await db.course.update({
      where: { id: courseId },
      data: { status: 'DRAFT' },
    });
    await save({ completed: true }).expect(404);
    await db.course.update({
      where: { id: courseId },
      data: { status: 'PUBLISHED', isPublic: true },
    });
    await save({ watchTime: 6 }).expect(200);
    await api
      .delete('/enrollments/' + courseId)
      .set(auth)
      .expect(200);
    await save({ completed: true }).expect(404);
    expect(
      await db.videoProgress.findMany({ where: { userId } }),
    ).toMatchObject([{ completed: false, watchTime: 6 }]);
    expect(await db.certificate.count({ where: { userId } })).toBe(0);
  });

  it('checks reading time and ignores the video duration of text lessons', async () => {
    const { save, lessonId, userId } = await fixture('reading');
    await db.lesson.update({
      where: { id: lessonId },
      data: { minReadMinutes: 1 },
    });
    await save({
      completed: true,
      watchTime: 86400,
      videoDurationSeconds: 1,
    }).expect(400);
    await save({ watchTime: 10 }).expect(200);
    const past = new Date(Date.now() - 65000);
    await db.videoProgress.updateMany({
      where: { userId },
      data: { createdAt: past, updatedAt: past },
    });
    await save({
      completed: true,
      watchTime: 60,
      videoDurationSeconds: 86400,
    }).expect(200);
  });

  it('rechecks membership when revocation commits while progress is waiting', async () => {
    const { save, userId } = await fixture('revoking');
    let response: Promise<number> | undefined;
    await db.$transaction(async (tx) => {
      await tx.membership.updateMany({
        where: { userId },
        data: { active: false },
      });
      response = save({ completed: true }).then((r) => r.status);
      for (let i = 0; i < 100; i++) {
        const waiting = await tx.$queryRaw<
          Array<{ pid: number }>
        >`SELECT pid FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))`;
        if (waiting.length) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error('Progress did not wait for the membership change');
    });
    expect(await response).toBe(404);
    expect(await db.videoProgress.count({ where: { userId } })).toBe(0);
    expect(await db.certificate.count({ where: { userId } })).toBe(0);
  });

  it('serializes cancellation with final completion', async () => {
    const { save, userId, api, auth, courseId } = await fixture('race');
    const [cancel, finish] = await Promise.all([
      api.delete('/enrollments/' + courseId).set(auth),
      save({ completed: true }),
    ]);
    expect([
      [200, 404],
      [409, 200],
    ]).toContainEqual([cancel.status, finish.status]);
    const count = finish.status === 200 ? 1 : 0;
    expect(await db.videoProgress.count({ where: { userId } })).toBe(count);
    expect(await db.certificate.count({ where: { userId } })).toBe(count);
  });
});
