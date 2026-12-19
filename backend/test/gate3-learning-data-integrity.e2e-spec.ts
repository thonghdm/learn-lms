import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  type IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('Gate 3 Learning Data Integrity (PG16)', () => {
  jest.setTimeout(60_000);

  let iso: IsolatedPostgresTestDb;
  let db: PrismaService;
  let app: INestApplication;
  let uploadDir: string;
  let adminToken: string;
  let learnerToken: string;
  let otherLearnerToken: string;
  let adminId: string;
  let learnerId: string;
  let otherLearnerId: string;
  let orgUnitId: string;

  async function seedActor(
    username: string,
    email: string,
    roleName: string,
    isSystemAdmin: boolean,
    permissions: Record<string, Record<string, boolean>>,
    unitId: string,
  ) {
    const user = await db.user.create({
      data: {
        email,
        username,
        firstName: username,
        lastName: 'Tester',
        employeeCode: `EMP-${username.toUpperCase()}`,
        password: 'hash',
        role: isSystemAdmin ? 'admin' : 'learner',
        canAccessConsole: isSystemAdmin,
        orgUnitId: unitId,
        active: true,
      },
    });
    const role = await db.role.create({
      data: {
        code: `ROLE_${username.toUpperCase()}_${Date.now()}`,
        nameI18n: { en: roleName },
        level: isSystemAdmin ? 1 : 2,
        isSystemAdmin,
        permissions: permissions,
      },
    });
    await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
    await db.membership.create({
      data: {
        organizationId: 'default-academic',
        userId: user.id,
        role: isSystemAdmin ? 'admin' : 'learner',
        active: true,
      },
    });
    const session = await db.authSession.create({
      data: {
        userId: user.id,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const token = jwt.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      jti: session.id,
    });
    return { user, token };
  }

  let jwt: JwtService;

  beforeAll(async () => {
    uploadDir = mkdtempSync(join(tmpdir(), 'gate3-uploads-'));
    process.env.MEDIA_LOCAL_DIR = uploadDir;
    process.env.MEDIA_STORAGE_DRIVER = 'local';
    process.env.JWT_SECRET = 'gate3-test-secret';
    process.env.INTERNAL_API_KEY =
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-gate3';

    iso = createIsolatedPostgresTestDb('gate3');
    db = iso.db;

    const mod = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = mod.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = app.get(JwtService);

    await db.tenantConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    await db.organization.upsert({
      where: { id: 'default-academic' },
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
      update: {
        modules: JSON.stringify(['certifications']),
      },
    });
    await db.siteSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', autoIssueCertificates: true },
      update: { autoIssueCertificates: true },
    });

    const unit = await db.orgUnit.create({
      data: {
        code: 'G3-UNIT',
        nameI18n: { en: 'Gate 3 Unit' },
        active: true,
      },
    });
    orgUnitId = unit.id;

    const admin = await seedActor(
      'g3admin',
      'g3admin@test.local',
      'System Admin',
      true,
      {
        quiz: { view: true, create: true, update: true, delete: true },
        course: { view: true, create: true, update: true, delete: true },
        course_homework: {
          view: true,
          create: true,
          update: true,
          delete: true,
          review: true,
        },
        certificate: { view: true, create: true, update: true, delete: true },
      },
      orgUnitId,
    );
    adminId = admin.user.id;
    adminToken = admin.token;

    const learner = await seedActor(
      'g3learner',
      'g3learner@test.local',
      'Learner',
      false,
      {},
      orgUnitId,
    );
    learnerId = learner.user.id;
    learnerToken = learner.token;

    const other = await seedActor(
      'g3other',
      'g3other@test.local',
      'Learner',
      false,
      {},
      orgUnitId,
    );
    otherLearnerId = other.user.id;
    otherLearnerToken = other.token;
  });

    const internalKey = () =>
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-gate3';
    const http = (
      method: 'get' | 'post' | 'patch' | 'put' | 'delete',
      path: string,
      token: string,
    ) =>
      request(app.getHttpServer())
        [method](path)
        
        .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${token}`);
  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
    if (uploadDir) {
      rmSync(uploadDir, { recursive: true, force: true });
    }
  });

  it('M11 G3-01..G3-07: snapshots isolate timed/untimed sessions, shared questions, exact decimal scoring, and BIZ-06/BIZ-08 reviews', async () => {
    const q1 = await db.question.create({
      data: {
        type: 'SINGLE_CHOICE',
        prompt: 'Original Q1',
        optionsJson: ['A', 'B'],
        correctIndicesJson: [0],
        explanation: 'Orig exp',
        language: 'en',
        createdById: adminId,
      },
    });
    const q2 = await db.question.create({
      data: {
        type: 'SINGLE_CHOICE',
        prompt: 'Original Q2',
        optionsJson: ['C', 'D'],
        correctIndicesJson: [1],
        explanation: 'Orig exp 2',
        language: 'en',
        createdById: adminId,
      },
    });

    const createdRes = await request(app.getHttpServer())
      .post('/admin/assessments')
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'M11 Exam',
        status: 'DRAFT',
        graded: true,
        passScore: 10,
        answerRevealRule: 'AFTER_PERFECT',
        timeLimitEnabled: true,
        timeLimitMinutes: 15,
        allowRetake: true,
      })
      .expect(201);
    const assessmentId = createdRes.body.id as string;

    await request(app.getHttpServer())
      .put(`/admin/assessments/${assessmentId}/questions`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          { questionId: q1.id, points: 3.3333, order: 0 },
          { questionId: q2.id, points: 6.6667, order: 1 },
        ],
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/admin/assessments/${assessmentId}`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PUBLISHED' })
      .expect(200);

    const timedStart = await request(app.getHttpServer())
      .post(`/learner/assessments/${assessmentId}/start`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(201);
    expect(timedStart.body.session.mode).toBe('TIMED');
    expect(timedStart.body.questions).toHaveLength(2);
    const v1q1Id = timedStart.body.questions[0].id as string;
    const v1q2Id = timedStart.body.questions[1].id as string;
    const timedSessionId = timedStart.body.session.id as string;

    const untimedRes = await request(app.getHttpServer())
      .post('/admin/assessments')
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'M11 Untimed Exam',
        status: 'DRAFT',
        graded: true,
        passScore: 5,
        answerRevealRule: 'ALWAYS',
        timeLimitEnabled: false,
        allowRetake: true,
      })
      .expect(201);
    const untimedId = untimedRes.body.id as string;
    await request(app.getHttpServer())
      .put(`/admin/assessments/${untimedId}/questions`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [{ questionId: q1.id, points: 5, order: 0 }],
      })
      .expect(200);
    await request(app.getHttpServer())
      .patch(`/admin/assessments/${untimedId}`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'PUBLISHED' })
      .expect(200);

    const untimedStart = await request(app.getHttpServer())
      .post(`/learner/assessments/${untimedId}/start`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(201);
    expect(untimedStart.body.session.mode).toBe('UNTIMED');
    expect(untimedStart.body.session.expiresAt).toBeNull();
    const untimedSessionId = untimedStart.body.session.id as string;
    const untimedV1QId = untimedStart.body.questions[0].id as string;

    await request(app.getHttpServer())
      .patch(`/admin/questions/${q1.id}`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({
        prompt: 'Edited Q1 v2',
        correctIndices: [1],
        explanation: 'New exp',
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/admin/assessments/${assessmentId}`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ passScore: 10, timeLimitEnabled: false, timeLimitMinutes: null })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/learner/assessments/${assessmentId}/submit`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${otherLearnerToken}`)
      .send({ sessionId: timedSessionId, answers: { [v1q1Id]: [0], [v1q2Id]: [1] } })
      .expect(403);

    const timedSubmit = await request(app.getHttpServer())
      .post(`/learner/assessments/${assessmentId}/submit`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .send({ sessionId: timedSessionId, answers: { [v1q1Id]: [0], [v1q2Id]: [1] } })
      .expect(201);
    expect(timedSubmit.body.passed).toBe(true);
    expect(timedSubmit.body.score).toBe(10);
    expect(timedSubmit.body.revealAnswers).toBe(true);

    const timedReplay = await request(app.getHttpServer())
      .post(`/learner/assessments/${assessmentId}/submit`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .send({ sessionId: timedSessionId, answers: { [v1q1Id]: [0], [v1q2Id]: [1] } })
      .expect(201);
    expect(timedReplay.body.attemptId).toBe(timedSubmit.body.attemptId);

    const untimedSubmit = await request(app.getHttpServer())
      .post(`/learner/assessments/${untimedId}/submit`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .send({ sessionId: untimedSessionId, answers: { [untimedV1QId]: [0] } })
      .expect(201);
    expect(untimedSubmit.body.passed).toBe(true);
    expect(untimedSubmit.body.score).toBe(5);

    const nextTimedStart = await request(app.getHttpServer())
      .post(`/learner/assessments/${assessmentId}/start`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(201);
    expect(nextTimedStart.body.questions[0].prompt).toBe('Edited Q1 v2');
    expect(nextTimedStart.body.session.mode).toBe('UNTIMED');

    await request(app.getHttpServer())
      .patch(`/admin/assessments/${untimedId}`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ answerRevealRule: 'NEVER' })
      .expect(200);

    const tightenedReview = await request(app.getHttpServer())
      .get(
        `/learner/assessments/${untimedId}/attempts/${untimedSubmit.body.attemptId}`,
      )
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(tightenedReview.body.passed).toBe(true);
    expect(tightenedReview.body.score).toBe(5);
    expect(tightenedReview.body.revealAnswers).toBe(false);
    expect(tightenedReview.body.results[0].correctIndices).toBeUndefined();

    const legacyAttempt = await db.assessmentAttempt.create({
      data: {
        assessmentId,
        versionId: null,
        userId: learnerId,
        answersJson: {},
        score: 8,
        maxScore: 10,
        passed: false,
      },
    });
    const legacyReview = await request(app.getHttpServer())
      .get(`/learner/assessments/${assessmentId}/attempts/${legacyAttempt.id}`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(legacyReview.body.legacyDetailsUnavailable).toBe(true);
    expect(legacyReview.body.revealAnswers).toBe(false);
    expect(legacyReview.body.results).toEqual([]);
  });

  it('M13 G3-09..G3-12: certificate snapshots freeze content & assets, protect against deletion/SSRF, and preserve legacy dynamic certs', async () => {
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
      0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
      0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);
    writeFileSync(join(uploadDir, 'cert-bg.png'), pngBytes);

    const tpl = await db.certificateTemplate.create({
      data: {
        nameI18n: { en: 'M13 Template' },
        isDefault: false,
        status: 'ACTIVE',
        backgroundUrl: '/uploads/cert-bg.png',
        configJson: { elements: [] },
      },
    });

    const course = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminId,
        title: 'M13 Original Course',
        description: 'Desc',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: true,
        certificateTemplateId: tpl.id,
      },
    });
    const lesson = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'L1',
        order: 1,
        content: 'Content',
        minReadMinutes: 1,
      },
    });
    const enrollment = await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });

    await db.siteSettings.update({
      where: { id: 'default' },
      data: { autoIssueCertificates: false },
    });
    await db.videoProgress.create({
      data: {
        userId: learnerId,
        courseId: course.id,
        lessonId: lesson.id,
        watchTime: 60,
        completed: true,
      },
    });
    const pendingCert = await db.certificate.create({
      data: {
        id: `academic-${enrollment.id}`,
        organizationId: 'default-academic',
        userId: learnerId,
        courseId: course.id,
        courseTitle: course.title,
        approvalStatus: 'PENDING',
        issuedAt: null,
      },
    });

    await request(app.getHttpServer())
      .post(`/admin/certificates/approvals/${pendingCert.id}/approve`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNote: 'Approved in Gate 3' })
      .expect(201);

    await db.user.update({
      where: { id: learnerId },
      data: { firstName: 'Renamed', lastName: 'User' },
    });
    await db.course.update({
      where: { id: course.id },
      data: { title: 'Renamed Course', status: 'ARCHIVED', isPublic: false },
    });
    await db.certificateTemplate.update({
      where: { id: tpl.id },
      data: { backgroundUrl: 'https://127.0.0.1/blocked.png' },
    });

    const certRes = await request(app.getHttpServer())
      .get(`/enrollments/${course.id}/certificate`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(certRes.body.isDynamicLegacyRender).toBe(false);
    expect(certRes.body.snapshot.learnerDisplayName).toBe('g3learner Tester');
    expect(certRes.body.snapshot.courseTitle).toBe('M13 Original Course');
    const bgUrl = certRes.body.snapshot.backgroundUrl as string;
    expect(bgUrl).toContain(`/learner/certificates/${pendingCert.id}/snapshot-assets/`);

    await request(app.getHttpServer())
      .get(bgUrl)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${otherLearnerToken}`)
      .expect(403);

    const assetOk = await request(app.getHttpServer())
      .get(bgUrl)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(assetOk.headers['cache-control']).toBe('private, no-store');
    expect(assetOk.headers['x-content-type-options']).toBe('nosniff');
    expect(assetOk.headers['content-type']).toMatch(/^image\/png\b/i);
    expect(Buffer.isBuffer(assetOk.body)).toBe(true);

    const snapshotLink = await db.certificateSnapshotAsset.findFirst({
      where: { snapshot: { certificateId: pendingCert.id } },
      include: { frozenAsset: true },
    });
    expect(snapshotLink).not.toBeNull();
    expect(
      createHash('sha256').update(assetOk.body).digest('hex'),
    ).toBe(snapshotLink!.frozenAsset.assetHash);
    await expect(
      db.frozenAsset.delete({ where: { id: snapshotLink!.frozenAssetId } }),
    ).rejects.toThrow();

    unlinkSync(join(uploadDir, snapshotLink!.frozenAsset.storageKey));
    await request(app.getHttpServer())
      .get(bgUrl)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(500);

    const legacyCourse = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminId,
        title: 'Legacy Cert Course',
        description: 'Desc',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: true,
      },
    });
    await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: learnerId,
        courseId: legacyCourse.id,
        courseTitle: legacyCourse.title,
        approvalStatus: 'APPROVED',
        issuedAt: new Date('2026-01-01T00:00:00.000Z'),
        legacy: true,
      },
    });
    const legacyCertRes = await request(app.getHttpServer())
      .get(`/enrollments/${legacyCourse.id}/certificate`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(legacyCertRes.body.isDynamicLegacyRender).toBe(true);
    expect(legacyCertRes.body.snapshot).toBeNull();
  });

  it('M10 & M12: homework submit idempotency, reopen/extend-deadline, and manual question import idempotency', async () => {
    const course = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminId,
        title: 'M10 Course',
        description: 'Desc',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        homeworkEnabled: true,
      },
    });
    await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });
    const assignment = await db.homeworkAssignment.create({
      data: {
        courseId: course.id,
        title: 'HW 1',
        prompt: 'Upload PDF',
        status: 'PUBLISHED',
        allowResubmitBeforeReview: true,
        maxAttempts: 2,
      },
    });

    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const idemKey = 'hw-key-1';

    const first = await request(app.getHttpServer())
      .post(`/courses/${course.id}/homework/assignments/${assignment.id}/submissions`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .set('Idempotency-Key', idemKey)
      .field('learnerNote', 'Attempt one')
      .attach('file', pdfBytes, { filename: 'hw.pdf', contentType: 'application/pdf' })
      .expect(201);

    const replay = await request(app.getHttpServer())
      .post(`/courses/${course.id}/homework/assignments/${assignment.id}/submissions`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .set('Idempotency-Key', idemKey)
      .field('learnerNote', 'Attempt one')
      .attach('file', pdfBytes, { filename: 'hw.pdf', contentType: 'application/pdf' })
      .expect(201);
    expect(replay.body.submissionId).toBe(first.body.submissionId);
    expect(replay.body.currentAttemptNumber).toBe(1);
    expect(replay.body.revision).toBe(1);

    await request(app.getHttpServer())
      .post(`/courses/${course.id}/homework/assignments/${assignment.id}/submissions`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${learnerToken}`)
      .set('Idempotency-Key', idemKey)
      .field('learnerNote', 'Different note')
      .attach('file', pdfBytes, { filename: 'hw.pdf', contentType: 'application/pdf' })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/admin/courses/${course.id}/homework/submissions/${first.body.submissionId}/review`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED', revision: 1, reviewNote: 'Good' })
      .expect(201);

    const future1 = new Date(Date.now() + 86_400_000).toISOString();
    const reopened = await request(app.getHttpServer())
      .post(`/admin/courses/${course.id}/homework/submissions/${first.body.submissionId}/reopen`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 2, resubmitDueAt: future1, reason: 'Need update' })
      .expect(201);
    expect(reopened.body.currentStatus).toBe('RETURNED');
    expect(reopened.body.revision).toBe(3);

    await request(app.getHttpServer())
      .post(`/admin/courses/${course.id}/homework/submissions/${first.body.submissionId}/extend-deadline`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 2, resubmitDueAt: future1, reason: 'Stale rev' })
      .expect(409);

    const future2 = new Date(Date.now() + 2 * 86_400_000).toISOString();
    const extended = await request(app.getHttpServer())
      .post(`/admin/courses/${course.id}/homework/submissions/${first.body.submissionId}/extend-deadline`)
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .send({ revision: 3, resubmitDueAt: future2, reason: 'Extended' })
      .expect(201);
    expect(extended.body.revision).toBe(4);

    const csv = 'type,prompt,optionA,optionB,correctAnswers,language\nSINGLE_CHOICE,Idempotent Q?,Yes,No,1,en';
    const importKey = 'import-key-1';
    const imp1 = await request(app.getHttpServer())
      .post('/admin/questions/import/commit')
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', importKey)
      .send({ csv, skipDuplicates: false })
      .expect(201);
    expect(imp1.body.imported).toBe(1);

    const impReplay = await request(app.getHttpServer())
      .post('/admin/questions/import/commit')
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', importKey)
      .send({ csv, skipDuplicates: false })
      .expect(201);
    expect(impReplay.body.imported).toBe(1);
    expect(
      await db.question.count({ where: { prompt: 'Idempotent Q?' } }),
    ).toBe(1);

    await request(app.getHttpServer())
      .post('/admin/questions/import/commit')
      .set('x-internal-api-key', internalKey()).set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', importKey)
      .send({ csv: csv + '!', skipDuplicates: false })
      .expect(409);
  });

  it('characterizes assessment assignment targeting for userIds, roleIds, ancestor orgUnitIds, empty targets, and malformed JSON', async () => {
    const parentUnit = await db.orgUnit.create({
      data: {
        code: 'G3-PARENT',
        nameI18n: { en: 'Parent Unit' },
        active: true,
      },
    });
    const childUnit = await db.orgUnit.create({
      data: {
        code: 'G3-CHILD',
        nameI18n: { en: 'Child Unit' },
        parentId: parentUnit.id,
        active: true,
      },
    });
    const siblingUnit = await db.orgUnit.create({
      data: {
        code: 'G3-SIBLING',
        nameI18n: { en: 'Sibling Unit' },
        active: true,
      },
    });
    const targetLearner = await seedActor(
      'g3-target-learner',
      'g3-target@test.local',
      'TargetRole',
      false,
      {},
      childUnit.id,
    );
    const outsiderLearner = await seedActor(
      'g3-outsider-learner',
      'g3-outsider@test.local',
      'OutsiderRole',
      false,
      {},
      siblingUnit.id,
    );
    const targetRole = await db.userRole.findFirstOrThrow({
      where: { userId: targetLearner.user.id },
      select: { roleId: true },
    });

    const createPrivateAssessment = (title: string) =>
      db.assessment.create({
        data: {
          createdById: adminId,
          title,
          status: 'PUBLISHED',
          visibility: 'ASSIGNED_ONLY',
          graded: true,
          passScore: 1,
        },
      });

    const aUser = await createPrivateAssessment('Target User Assessment');
    const aRole = await createPrivateAssessment('Target Role Assessment');
    const aAncestor = await createPrivateAssessment('Target Ancestor Assessment');
    const aEmpty = await createPrivateAssessment('Target Empty Assessment');
    const aMalformed = await createPrivateAssessment('Target Malformed Assessment');

    await db.assessmentAssignment.create({
      data: {
        assessmentId: aUser.id,
        targetType: 'INDIVIDUAL',
        userIds: [targetLearner.user.id, 123, null] as Prisma.InputJsonValue,
        roleIds: [],
        orgUnitIds: [],
      },
    });
    await db.assessmentAssignment.create({
      data: {
        assessmentId: aRole.id,
        targetType: 'GROUP',
        userIds: [],
        roleIds: [targetRole.roleId, ''] as Prisma.InputJsonValue,
        orgUnitIds: [],
      },
    });
    await db.assessmentAssignment.create({
      data: {
        assessmentId: aAncestor.id,
        targetType: 'GROUP',
        userIds: [],
        roleIds: [],
        orgUnitIds: [parentUnit.id],
      },
    });
    await db.assessmentAssignment.create({
      data: {
        assessmentId: aEmpty.id,
        targetType: 'GROUP',
        userIds: [],
        roleIds: [],
        orgUnitIds: [],
      },
    });
    await db.assessmentAssignment.create({
      data: {
        assessmentId: aMalformed.id,
        targetType: 'GROUP',
        userIds: 'not-an-array' as Prisma.InputJsonValue,
        roleIds: { bad: true } as Prisma.InputJsonValue,
        orgUnitIds: 42 as Prisma.InputJsonValue,
      },
    });

    const targetList = await request(app.getHttpServer())
      .get('/learner/assessments')
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${targetLearner.token}`)
      .expect(200);
    const targetIds = (targetList.body.items as Array<{ id: string }>).map(
      (item) => item.id,
    );
    expect(targetIds).toEqual(
      expect.arrayContaining([aUser.id, aRole.id, aAncestor.id]),
    );
    expect(targetIds).not.toContain(aEmpty.id);
    expect(targetIds).not.toContain(aMalformed.id);

    const outsiderList = await request(app.getHttpServer())
      .get('/learner/assessments')
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${outsiderLearner.token}`)
      .expect(200);
    const outsiderIds = (outsiderList.body.items as Array<{ id: string }>).map(
      (item) => item.id,
    );
    for (const id of [aUser.id, aRole.id, aAncestor.id, aEmpty.id, aMalformed.id]) {
      expect(outsiderIds).not.toContain(id);
    }

    await request(app.getHttpServer())
      .get(`/learner/assessments/${aAncestor.id}`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${targetLearner.token}`)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/learner/assessments/${aAncestor.id}`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${outsiderLearner.token}`)
      .expect(403);
  });

  it('M13 characterization: preserves snapshot JSON, element key order, trimming, duplicates, malformed layouts, and missing asset failure', async () => {
    const bgPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
      0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
      0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
      0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);
    const elPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x02, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0xf4, 0x22, 0x7f, 0x8a, 0x00, 0x00, 0x00,
      0x0c, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x60, 0x60, 0x60, 0x00,
      0x00, 0x00, 0x09, 0x00, 0x01, 0x0b, 0xaa, 0x00, 0x00, 0x00, 0x00, 0x49,
      0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
    ]);
    writeFileSync(join(uploadDir, 'char-bg.png'), bgPng);
    writeFileSync(join(uploadDir, 'char-el.png'), elPng);

    const tpl = await db.certificateTemplate.create({
      data: {
        nameI18n: { en: 'Char Template' },
        isDefault: false,
        status: 'ACTIVE',
        backgroundUrl: '  /uploads/char-bg.png  ',
        configJson: {
          meta: { width: 1200, nested: { keep: true } },
          elements: [
            null,
            42,
            {
              id: 'e1',
              type: 'image',
              src: ' /uploads/char-bg.png ',
              imageUrl: '/uploads/char-el.png',
              url: '  ',
              customUrl: '/uploads/ignored.png',
            },
            {
              id: 'e2',
              type: 'image',
              url: '/uploads/char-el.png',
              src: 123,
            },
            {
              id: 'e3',
              type: 'text',
              text: 'Congratulations',
              src: '',
            },
          ],
        } as Prisma.InputJsonValue,
      },
    });

    const course = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminId,
        title: 'Char Snapshot Course',
        description: 'Desc',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: true,
        certificateTemplateId: tpl.id,
      },
    });
    const lesson = await db.lesson.create({
      data: {
        courseId: course.id,
        title: 'L1',
        order: 1,
        content: 'Content',
        minReadMinutes: 1,
      },
    });
    const enrollment = await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });
    await db.videoProgress.create({
      data: {
        userId: learnerId,
        courseId: course.id,
        lessonId: lesson.id,
        watchTime: 60,
        completed: true,
      },
    });
    const cert = await db.certificate.create({
      data: {
        id: `academic-${enrollment.id}`,
        organizationId: 'default-academic',
        userId: learnerId,
        courseId: course.id,
        courseTitle: course.title,
        approvalStatus: 'PENDING',
        issuedAt: null,
      },
    });

    await request(app.getHttpServer())
      .post(`/admin/certificates/approvals/${cert.id}/approve`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNote: 'Char approved' })
      .expect(201);

    const persisted = await db.certificateSnapshot.findUnique({
      where: { certificateId: cert.id },
      include: { assets: { include: { frozenAsset: true } } },
    });
    expect(persisted).not.toBeNull();
    const snapshotJson = persisted!.snapshotJson as Record<string, unknown>;
    const frozenHashes = snapshotJson.frozenAssetHashes as Array<{
      assetHash: string;
      role: string;
    }>;
    expect(frozenHashes).toHaveLength(2);
    expect(frozenHashes[0].role).toBe('BACKGROUND');
    expect(frozenHashes[1].role).toBe('ELEMENT_IMAGE');
    const bgPath = `/learner/certificates/${cert.id}/snapshot-assets/${frozenHashes[0].assetHash}`;
    const elPath = `/learner/certificates/${cert.id}/snapshot-assets/${frozenHashes[1].assetHash}`;
    expect(snapshotJson.backgroundUrl).toBe(bgPath);
    expect(snapshotJson.layoutConfig).toEqual({
      meta: { width: 1200, nested: { keep: true } },
      elements: [
        null,
        42,
        {
          id: 'e1',
          type: 'image',
          src: bgPath,
          imageUrl: elPath,
          url: '  ',
          customUrl: '/uploads/ignored.png',
        },
        {
          id: 'e2',
          type: 'image',
          url: elPath,
          src: 123,
        },
        {
          id: 'e3',
          type: 'text',
          text: 'Congratulations',
          src: '',
        },
      ],
    });
    expect(persisted!.assets).toHaveLength(2);

    await db.certificateTemplate.update({
      where: { id: tpl.id },
      data: {
        backgroundUrl: '/uploads/does-not-exist.png',
        configJson: {
          elements: [{ id: 'changed', src: '/uploads/other.png' }],
        },
      },
    });

    const afterEditRes = await request(app.getHttpServer())
      .get(`/enrollments/${course.id}/certificate`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${learnerToken}`)
      .expect(200);
    expect(afterEditRes.body.snapshot.backgroundUrl).toBe(bgPath);
    expect(afterEditRes.body.snapshot.layoutConfig).toEqual(
      snapshotJson.layoutConfig,
    );
    expect(afterEditRes.body.snapshot.frozenAssetHashes).toEqual(frozenHashes);

    const malformedTpl = await db.certificateTemplate.create({
      data: {
        nameI18n: { en: 'Malformed Template' },
        isDefault: false,
        status: 'ACTIVE',
        backgroundUrl: null,
        configJson: ['malformed'] as Prisma.InputJsonValue,
      },
    });
    const malformedCourse = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminId,
        title: 'Malformed Layout Course',
        description: 'Desc',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: true,
        certificateTemplateId: malformedTpl.id,
      },
    });
    const malformedLesson = await db.lesson.create({
      data: {
        courseId: malformedCourse.id,
        title: 'L1',
        order: 1,
        content: 'Content',
        minReadMinutes: 1,
      },
    });
    const malformedEnrollment = await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: malformedCourse.id,
        status: 'ACTIVE',
      },
    });
    await db.videoProgress.create({
      data: {
        userId: learnerId,
        courseId: malformedCourse.id,
        lessonId: malformedLesson.id,
        watchTime: 60,
        completed: true,
      },
    });
    const malformedCert = await db.certificate.create({
      data: {
        id: `academic-${malformedEnrollment.id}`,
        organizationId: 'default-academic',
        userId: learnerId,
        courseId: malformedCourse.id,
        courseTitle: malformedCourse.title,
        approvalStatus: 'PENDING',
        issuedAt: null,
      },
    });
    await request(app.getHttpServer())
      .post(`/admin/certificates/approvals/${malformedCert.id}/approve`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNote: 'Malformed layout approved' })
      .expect(201);
    const malformedSnap = await db.certificateSnapshot.findUnique({
      where: { certificateId: malformedCert.id },
    });
    expect(malformedSnap).not.toBeNull();
    const malformedJson = malformedSnap!.snapshotJson as Record<
      string,
      unknown
    >;
    expect(malformedJson.backgroundUrl).toBeNull();
    expect(malformedJson.layoutConfig).toEqual(['malformed']);
    expect(malformedJson.frozenAssetHashes).toEqual([]);

    const missingTpl = await db.certificateTemplate.create({
      data: {
        nameI18n: { en: 'Missing Asset Template' },
        isDefault: false,
        status: 'ACTIVE',
        backgroundUrl: '/uploads/missing-asset.png',
        configJson: { elements: [] },
      },
    });
    const missingCourse = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminId,
        title: 'Missing Asset Course',
        description: 'Desc',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: true,
        certificateTemplateId: missingTpl.id,
      },
    });
    const missingLesson = await db.lesson.create({
      data: {
        courseId: missingCourse.id,
        title: 'L1',
        order: 1,
        content: 'Content',
        minReadMinutes: 1,
      },
    });
    const missingEnrollment = await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: missingCourse.id,
        status: 'ACTIVE',
      },
    });
    await db.videoProgress.create({
      data: {
        userId: learnerId,
        courseId: missingCourse.id,
        lessonId: missingLesson.id,
        watchTime: 60,
        completed: true,
      },
    });
    const missingCert = await db.certificate.create({
      data: {
        id: `academic-${missingEnrollment.id}`,
        organizationId: 'default-academic',
        userId: learnerId,
        courseId: missingCourse.id,
        courseTitle: missingCourse.title,
        approvalStatus: 'PENDING',
        issuedAt: null,
      },
    });
    await request(app.getHttpServer())
      .post(`/admin/certificates/approvals/${missingCert.id}/approve`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reviewNote: 'Should fail on missing asset' })
      .expect(500);
    const missingSnap = await db.certificateSnapshot.findUnique({
      where: { certificateId: missingCert.id },
    });
    expect(missingSnap).toBeNull();
  });
});
