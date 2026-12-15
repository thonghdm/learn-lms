require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');
const { ValidationPipe } = require('@nestjs/common');
const { Test } = require('@nestjs/testing');
const request = require('supertest');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.');
}

function schemaUrl(schemaName) {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set('schema', schemaName);
  return parsed.toString();
}

function deployMigrations(databaseUrl) {
  const prismaCli = require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] });
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}

const { PrismaService } = require(path.join(BACKEND_ROOT, 'dist/prisma/prisma.service'));
const { AuditService } = require(path.join(BACKEND_ROOT, 'dist/audit/audit.service'));
const { RbacService } = require(path.join(BACKEND_ROOT, 'dist/rbac/rbac.service'));
const { PermissionsGuard } = require(path.join(BACKEND_ROOT, 'dist/rbac/permissions.guard'));
const { JwtAuthGuard } = require(path.join(BACKEND_ROOT, 'dist/auth/jwt-auth.guard'));
const { EnrollmentTargetsService } = require(path.join(BACKEND_ROOT, 'dist/admin/assignments/enrollment-targets.service'));
const { AssessmentAssignmentsService } = require(path.join(BACKEND_ROOT, 'dist/admin/assessments/assessment-assignments.service'));
const { AssessmentsService } = require(path.join(BACKEND_ROOT, 'dist/admin/assessments/assessments.service'));
const { AssessmentsController } = require(path.join(BACKEND_ROOT, 'dist/admin/assessments/assessments.controller'));
const { QuestionsService } = require(path.join(BACKEND_ROOT, 'dist/admin/assessments/questions.service'));
const { QuestionsController } = require(path.join(BACKEND_ROOT, 'dist/admin/assessments/questions.controller'));
const { QuestionImportService } = require(path.join(BACKEND_ROOT, 'dist/admin/assessments/question-import.service'));
const { AiJsonService } = require(path.join(BACKEND_ROOT, 'dist/ai/ai-json.service'));
const { CourseCompletionService } = require(path.join(BACKEND_ROOT, 'dist/progress/course-completion.service'));
const { LearnerWorkService } = require(path.join(BACKEND_ROOT, 'dist/learner/learner-work.service'));
const { ConfigService } = require(path.join(BACKEND_ROOT, 'dist/node_modules/@nestjs/config').replace('\\dist\\node_modules', '\\node_modules'));

function buildOpenPresetAt(now, preset) {
  const target = new Date(now.getTime());
  if (preset === 'tomorrow') {
    target.setDate(target.getDate() + 1);
  } else {
    const day = target.getDay();
    const daysUntilMonday = ((8 - day) % 7) || 7;
    target.setDate(target.getDate() + daysUntilMonday);
  }
  target.setHours(8, 0, 0, 0);
  const pad = (v) => String(v).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}T${pad(target.getHours())}:${pad(target.getMinutes())}`;
}

async function main() {
  const schemaName = `e2e_fl09_${randomBytes(6).toString('hex')}`;
  const databaseUrl = schemaUrl(schemaName);
  deployMigrations(databaseUrl);

  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();

  let app;
  let currentActorId = '';
  const originalFetch = global.fetch;

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });
    const privateOrg = await db.organization.create({
      data: { name: 'Private Org', modules: '[]' },
    });

    const unitActive = await db.orgUnit.create({
      data: { code: 'U-ACT', nameI18n: { vi: 'Active Unit' }, active: true },
    });
    const unitInactive = await db.orgUnit.create({
      data: { code: 'U-INA', nameI18n: { vi: 'Inactive Unit' }, active: false },
    });

    const roleView = await db.role.create({
      data: {
        code: 'QUIZ_VIEW',
        nameI18n: { vi: 'Quiz Viewer' },
        level: 50,
        permissions: { quiz: { view: true } },
      },
    });
    const roleAuthor = await db.role.findFirstOrThrow({
      where: { isSystemAdmin: true },
    });

    const viewer = await db.user.create({
      data: {
        username: 'fl09_viewer',
        email: 'fl09_viewer@test.invalid',
        password: 'h',
        role: 'user',
        canAccessConsole: true,
        orgUnitId: unitActive.id,
      },
    });
    const author = await db.user.create({
      data: {
        username: 'fl09_author',
        email: 'fl09_author@test.invalid',
        password: 'h',
        role: 'user',
        canAccessConsole: true,
        orgUnitId: unitActive.id,
      },
    });
    const learnerActive = await db.user.create({
      data: {
        username: 'fl09_learner',
        email: 'fl09_learner@test.invalid',
        password: 'h',
        role: 'user',
        active: true,
        orgUnitId: unitActive.id,
      },
    });
    const learnerInactive = await db.user.create({
      data: {
        username: 'fl09_inactive',
        email: 'fl09_inactive@test.invalid',
        password: 'h',
        role: 'user',
        active: false,
        orgUnitId: unitActive.id,
      },
    });

    await db.userRole.createMany({
      data: [
        { userId: viewer.id, roleId: roleView.id },
        { userId: author.id, roleId: roleAuthor.id },
      ],
    });
    await db.membership.createMany({
      data: [viewer, author, learnerActive, learnerInactive].map((u) => ({
        userId: u.id,
        organizationId: 'default-academic',
        role: 'learner',
      })),
    });

    const configMock = {
      get: (key) => {
        if (key === 'OPENROUTER_API_KEY') return 'sk-test-secret-key';
        if (key === 'OPENROUTER_MODEL') return 'openrouter/auto';
        return undefined;
      },
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [AssessmentsController, QuestionsController],
      providers: [
        { provide: PrismaService, useValue: db },
        { provide: ConfigService, useValue: configMock },
        AuditService,
        RbacService,
        PermissionsGuard,
        EnrollmentTargetsService,
        AssessmentAssignmentsService,
        AssessmentsService,
        AiJsonService,
        CourseCompletionService,
        LearnerWorkService,
        QuestionsService,
        QuestionImportService,
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx) => {
          const req = ctx.switchToHttp().getRequest();
          req.user = { id: currentActorId, email: 'actor@test.invalid' };
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
    const http = request(app.getHttpServer());

    currentActorId = viewer.id;
    await http.get('/admin/assessments').expect(200);
    await http.get('/admin/questions/ai-status').expect(200);
    await http.post('/admin/assessments').send({ title: 'Blocked' }).expect(403);
    await http.post('/admin/questions').send({
      type: 'SINGLE_CHOICE',
      prompt: 'Blocked?',
      options: ['A', 'B'],
      correctIndices: [0],
    }).expect(403);
    await http.post('/admin/questions/import/preview').send({ csv: 'type,prompt,correctAnswers\n' }).expect(403);
    await http.post('/admin/questions/import/commit').send({ csv: 'type,prompt,correctAnswers\n' }).expect(403);
    await http.post('/admin/questions/ai-generate').send({ topic: 'Safety', count: 1, language: 'vi' }).expect(403);
    console.log('PASS [1] Read-only actor RBAC & ai-status');

    currentActorId = author.id;
    const privCourse = await db.course.create({
      data: {
        title: 'Private Course',
        organizationId: privateOrg.id,
        authorId: author.id,
        status: 'PUBLISHED',
        isPublic: false,
        price: 0,
      },
    });
    const privAssessment = await db.assessment.create({
      data: { title: 'Private Exam', status: 'DRAFT' },
    });
    await db.courseAssessmentLink.create({
      data: {
        assessmentId: privAssessment.id,
        courseId: privCourse.id,
        placement: 'POST_COURSE',
      },
    });
    const listRes = await http.get('/admin/assessments').expect(200);
    assert.ok(!listRes.body.items.some((a) => a.id === privAssessment.id));
    await http.get(`/admin/assessments/${privAssessment.id}`).expect(404);
    await http.patch(`/admin/assessments/${privAssessment.id}`).send({ title: 'X' }).expect(404);
    await http.delete(`/admin/assessments/${privAssessment.id}`).expect(404);
    await http.put(`/admin/assessments/${privAssessment.id}/questions`).send({ items: [] }).expect(404);
    console.log('PASS [2] Cross-workspace isolation');

    await http.post('/admin/assessments').send({ title: 'Bad Publish', status: 'PUBLISHED', graded: false }).expect(400);
    await http.post('/admin/assessments').send({ title: 'Bad Timer', timeLimitEnabled: true, timeLimitMinutes: null }).expect(400);
    const draftRes = await http.post('/admin/assessments').send({ title: 'Valid Draft', status: 'DRAFT', passScore: 20 }).expect(201);
    const assessId = draftRes.body.id;
    await http.patch(`/admin/assessments/${assessId}`).send({ status: 'PUBLISHED' }).expect(400);

    await http.post('/admin/questions').send({
      type: 'SINGLE_CHOICE',
      prompt: 'Dup opts?',
      options: ['Same', 'same'],
      correctIndices: [0],
    }).expect(400);
    await http.post('/admin/questions').send({
      type: 'BOOLEAN',
      prompt: 'Bool 3 opts?',
      options: ['True', 'False', 'Maybe'],
      correctIndices: [0],
    }).expect(400);
    await http.post('/admin/questions').send({
      type: 'SINGLE_CHOICE',
      prompt: 'Out of range?',
      options: ['A', 'B'],
      correctIndices: [2],
    }).expect(400);
    console.log('PASS [3] Config & question content validation');

    const q1 = (await http.post('/admin/questions').send({
      type: 'SINGLE_CHOICE',
      prompt: '  Q1 prompt?  ',
      options: ['  Opt A ', ' Opt B  '],
      correctIndices: [0],
      explanation: '   ',
    }).expect(201)).body;
    assert.equal(q1.options[0], 'Opt A');
    assert.equal(q1.explanation, null);

    const q2 = (await http.post('/admin/questions').send({
      type: 'SINGLE_CHOICE',
      prompt: 'Q2 prompt?',
      options: ['X', 'Y'],
      correctIndices: [1],
    }).expect(201)).body;

    await http.put(`/admin/assessments/${assessId}/questions`).send({
      items: [
        { questionId: q1.id, points: 10, order: 0 },
        { questionId: q2.id, points: 10, order: 1 },
      ],
    }).expect(200);
    await http.patch(`/admin/assessments/${assessId}`).send({ status: 'PUBLISHED' }).expect(200);

    const assess2 = (await http.post('/admin/assessments').send({ title: 'Second Exam', status: 'DRAFT' }).expect(201)).body;
    await http.put(`/admin/assessments/${assess2.id}/questions`).send({
      items: [{ questionId: q1.id, points: 10, order: 0 }],
    }).expect(200);

    await http.put(`/admin/assessments/${assess2.id}/questions`).send({ items: [] }).expect(200);
    const q1Still = await db.question.findUnique({ where: { id: q1.id } });
    assert.ok(q1Still);

    await http.delete(`/admin/questions/${q1.id}`).expect(409);
    await http.delete(`/admin/questions/${q1.id}?force=true`).expect(400);
    console.log('PASS [4] Shared-question reference integrity');

    const activeTimerExam = (await http.post('/admin/assessments').send({ title: 'Timer Exam', status: 'DRAFT' }).expect(201)).body;
    await db.assessmentTimer.create({
      data: {
        assessmentId: activeTimerExam.id,
        userId: learnerActive.id,
        sessionId: 'sess-1',
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    await http.delete(`/admin/assessments/${activeTimerExam.id}`).expect(409);

    const attemptExam = (await http.post('/admin/assessments').send({ title: 'Attempt Exam', status: 'DRAFT' }).expect(201)).body;
    await db.assessmentAttempt.create({
      data: {
        assessmentId: attemptExam.id,
        userId: learnerActive.id,
        answersJson: {},
        score: 10,
        maxScore: 10,
        passed: true,
      },
    });
    await http.delete(`/admin/assessments/${attemptExam.id}`).expect(409);
    console.log('PASS [5] Assessment deletion blocked by attempts and active timers');

    const csvBom =
      '\ufeff' +
      'type,prompt,optionA,optionB,optionC,correctAnswers,language\r\n' +
      'SINGLE_CHOICE,"An toàn, vệ sinh ""chuẩn""?",Có,Không,Khác,A,vi\r\n' +
      'BOOLEAN,"員工必須依規定洗手。",,, ,是,zh-TW\r\n' +
      'SINGLE_CHOICE,Bad lang?,A,B,,A,fr\r\n' +
      'SINGLE_CHOICE,Bad ans?,A,B,,Z,en\r\n';
    const prevRes = await http.post('/admin/questions/import/preview').send({ csv: csvBom }).expect(201);
    assert.equal(prevRes.body.totalRows, 4);
    assert.equal(prevRes.body.validCount, 2);
    assert.equal(prevRes.body.errorCount, 2);
    assert.equal(prevRes.body.rows[0].data.prompt, 'An toàn, vệ sinh "chuẩn"?');
    assert.equal(prevRes.body.rows[1].data.language, 'zh-TW');

    const countBeforePreview = await db.question.count();
    await http.post('/admin/questions/import/preview-file')
      .attach('file', Buffer.from('type,prompt,optionA,optionB,correctAnswers\nSINGLE_CHOICE,Preview only?,1,2,A\n', 'utf8'), 'test.csv')
      .expect(201);
    assert.equal(await db.question.count(), countBeforePreview);

    await http.post('/admin/questions/import/preview-file')
      .attach('file', Buffer.from([0xff, 0xfe, 0x00]), 'bad.csv')
      .expect(400);
    await http.post('/admin/questions/import/preview').send({
      csv: 'type,prompt,question,correctAnswers\nSINGLE_CHOICE,A,B,A\n',
    }).expect(400);
    console.log('PASS [6 & 7] CSV parsing, BOM, zh-TW/vi, duplicate header, invalid UTF-8, and preview read-only');

    const commitCsv =
      'type,prompt,optionA,optionB,correctAnswers\n' +
      'SINGLE_CHOICE,Unique Import Q1?,1,2,A\n' +
      'SINGLE_CHOICE,Unique Import Q2?,1,2,B\n';
    const [c1, c2] = await Promise.all([
      http.post('/admin/questions/import/commit').send({ csv: commitCsv, skipDuplicates: true }),
      http.post('/admin/questions/import/commit').send({ csv: commitCsv, skipDuplicates: true }),
    ]);
    assert.equal(c1.status, 201);
    assert.equal(c2.status, 201);
    assert.equal(c1.body.imported + c2.body.imported, 2);
    assert.equal(c1.body.skippedDuplicates + c2.body.skippedDuplicates, 2);

    const importService = moduleRef.get(QuestionImportService);
    await db.userRole.deleteMany({ where: { userId: author.id } });
    await assert.rejects(
      () => importService.commit(author.id, { csv: 'type,prompt,optionA,optionB,correctAnswers\nSINGLE_CHOICE,Revoked?,1,2,A\n' }),
      (err) => err.status === 403,
    );
    await db.userRole.create({ data: { userId: author.id, roleId: roleAuthor.id } });
    console.log('PASS [8 & 9] Concurrent import serialization & commit permission revalidation');

    const onlineCourse = await db.course.create({
      data: { title: 'Online C', organizationId: 'default-academic', authorId: author.id, deliveryMode: 'ONLINE', status: 'PUBLISHED', isPublic: true, price: 0 },
    });
    const offlineCourse = await db.course.create({
      data: { title: 'Offline C', organizationId: 'default-academic', authorId: author.id, deliveryMode: 'OFFLINE', status: 'PUBLISHED', isPublic: true, price: 0 },
    });
    const otherLesson = await db.lesson.create({
      data: { courseId: offlineCourse.id, title: 'Other L', order: 1 },
    });
    const cancelledSession = await db.offlineSession.create({
      data: {
        courseId: offlineCourse.id,
        proctorUserId: author.id,
        title: 'Cancelled S',
        status: 'CANCELLED',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        qrSecret: 'qr-cancelled',
      },
    });
    const activeSession = await db.offlineSession.create({
      data: {
        courseId: offlineCourse.id,
        proctorUserId: author.id,
        title: 'Active S',
        status: 'SCHEDULED',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        qrSecret: 'qr-active',
      },
    });

    await http.post(`/admin/assessments/${assessId}/course-links`).send({
      courseId: privCourse.id,
      placement: 'POST_COURSE',
    }).expect(404);
    await http.post(`/admin/assessments/${assessId}/course-links`).send({
      courseId: onlineCourse.id,
      placement: 'CHAPTER',
      chapterId: otherLesson.id,
    }).expect(404);
    await http.post(`/admin/assessments/${assessId}/course-links`).send({
      courseId: offlineCourse.id,
      placement: 'CHAPTER',
      chapterId: otherLesson.id,
    }).expect(400);
    await http.post(`/admin/assessments/${assessId}/course-links`).send({
      courseId: offlineCourse.id,
      placement: 'SESSION',
      sessionId: cancelledSession.id,
    }).expect(404);
    await http.post(`/admin/assessments/${assessId}/course-links`).send({
      courseId: offlineCourse.id,
      placement: 'SESSION',
      sessionId: activeSession.id,
    }).expect(201);
    console.log('PASS [10] Course, chapter, and session linking');

    const schedExam = (await http.post('/admin/assessments').send({
      title: 'Scheduled Exam',
      availableFrom: '2026-12-20T08:00:00.000Z',
    }).expect(201)).body;
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      orgUnitIds: [unitActive.id],
      dueAt: '2026-12-20T07:00:00.000Z',
    }).expect(400);
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      orgUnitIds: [unitInactive.id],
    }).expect(400);
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'INDIVIDUAL',
      userIds: [learnerInactive.id],
    }).expect(400);
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'INDIVIDUAL',
      userIds: [learnerActive.id],
      dueAt: '2026-12-21T08:00:00.000Z',
    }).expect(201);

    assert.equal(buildOpenPresetAt(new Date(2026, 11, 13, 23, 30), 'tomorrow'), '2026-12-14T08:00');
    assert.equal(buildOpenPresetAt(new Date(2026, 11, 13, 10, 0), 'nextMonday'), '2026-12-14T08:00');
    assert.equal(buildOpenPresetAt(new Date(2026, 11, 14, 10, 0), 'nextMonday'), '2026-12-21T08:00');
    console.log('PASS [11] Assignment scheduling, active targets, and 08:00 local presets');

    const qCountBeforeAi = await db.question.count();
    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        model: 'mock-model',
        usage: { total_tokens: 100 },
        choices: [{ message: { content: 'not valid json {' } }],
      }),
    });
    await http.post('/admin/questions/ai-generate').send({ topic: 'Safety', count: 1, language: 'vi' }).expect(502);

    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        model: 'mock-model',
        usage: { total_tokens: 100 },
        choices: [{
          message: {
            content: JSON.stringify({
              questions: [
                { type: 'SINGLE_CHOICE', prompt: 'Same Q', options: ['A', 'B'], correctIndices: [0] },
                { type: 'SINGLE_CHOICE', prompt: ' same   q ', options: ['C', 'D'], correctIndices: [1] },
              ],
            }),
          },
        }],
      }),
    });
    await http.post('/admin/questions/ai-generate').send({ topic: 'Safety', count: 2, language: 'vi' }).expect(502);

    global.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
    await http.post('/admin/questions/ai-generate').send({ topic: 'Safety', count: 1, language: 'vi' }).expect(429);

    global.fetch = async () => {
      const err = new Error('Timed out');
      err.name = 'TimeoutError';
      throw err;
    };
    await http.post('/admin/questions/ai-generate').send({ topic: 'Safety', count: 1, language: 'vi' }).expect(504);

    assert.equal(await db.question.count(), qCountBeforeAi);

    global.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        model: 'mock-model',
        usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
        choices: [{
          message: {
            content: JSON.stringify({
              questions: [
                { type: 'BOOLEAN', prompt: 'AI Valid Q?', options: ['Đúng', 'Sai'], correctIndices: [0], explanation: 'Valid' },
              ],
            }),
          },
        }],
      }),
    });
    const aiRes = await http.post('/admin/questions/ai-generate').send({ topic: 'Safety', count: 1, type: 'BOOLEAN', language: 'vi' }).expect(201);
    assert.equal(aiRes.body.questions.length, 1);
    assert.equal(aiRes.body.questions[0].prompt, 'AI Valid Q?');
    console.log('PASS [12] Mocked AI validation, error mapping, and persistence');

    const detailProtected = await http.get(`/admin/assessments/${attemptExam.id}`).expect(200);
    assert.equal(detailProtected.body.protectedFromMaterialEdit, true);

    await http.patch(`/admin/assessments/${attemptExam.id}`).send({ passScore: 10 }).expect(409);
    await http.patch(`/admin/assessments/${attemptExam.id}`).send({ graded: false }).expect(409);
    await http.patch(`/admin/assessments/${attemptExam.id}`).send({ timeLimitEnabled: true, timeLimitMinutes: 15 }).expect(409);
    await http.put(`/admin/assessments/${attemptExam.id}/questions`).send({
      items: [{ questionId: q1.id, points: 10, order: 0 }],
    }).expect(409);

    await http.patch(`/admin/assessments/${attemptExam.id}`).send({
      title: 'Attempt Exam Renamed',
      status: 'DRAFT',
      answerRevealRule: 'NEVER',
      allowRetake: false,
    }).expect(200);
    await http.patch(`/admin/assessments/${attemptExam.id}`).send({ passScore: 5 }).expect(409);
    await http.patch(`/admin/assessments/${attemptExam.id}`).send({ status: 'ARCHIVED' }).expect(200);
    await http.patch(`/admin/assessments/${attemptExam.id}`).send({ graded: false }).expect(409);

    const sharedQ = (await http.post('/admin/questions').send({
      type: 'SINGLE_CHOICE',
      prompt: 'Shared Protected Q?',
      options: ['Yes', 'No'],
      correctIndices: [0],
    }).expect(201)).body;
    const examWithAttemptAndShared = (await http.post('/admin/assessments').send({
      title: 'Protected Shared Exam',
      status: 'DRAFT',
      passScore: 10,
    }).expect(201)).body;
    await http.put(`/admin/assessments/${examWithAttemptAndShared.id}/questions`).send({
      items: [{ questionId: sharedQ.id, points: 10, order: 0 }],
    }).expect(200);
    await http.patch(`/admin/assessments/${examWithAttemptAndShared.id}`).send({ status: 'PUBLISHED' }).expect(200);
    await db.assessmentAttempt.create({
      data: {
        assessmentId: examWithAttemptAndShared.id,
        userId: learnerActive.id,
        answersJson: {},
        score: 10,
        maxScore: 10,
        passed: true,
      },
    });
    await http.patch(`/admin/questions/${sharedQ.id}`).send({ prompt: 'Tampered?' }).expect(409);
    await http.patch(`/admin/questions/${sharedQ.id}`).send({ options: ['Y', 'N'] }).expect(409);
    await http.patch(`/admin/questions/${sharedQ.id}`).send({ correctIndices: [1] }).expect(409);
    await http.delete(`/admin/questions/${sharedQ.id}?force=true`).expect(409);
    await http.patch(`/admin/questions/${sharedQ.id}`).send({ explanation: 'Updated harmlessly' }).expect(200);

    const raceExam = (await http.post('/admin/assessments').send({
      title: 'Race Exam',
      status: 'DRAFT',
      passScore: 10,
      timeLimitEnabled: true,
      timeLimitMinutes: 30,
      visibility: 'PUBLIC',
    }).expect(201)).body;
    await http.put(`/admin/assessments/${raceExam.id}/questions`).send({
      items: [{ questionId: q2.id, points: 10, order: 0 }],
    }).expect(200);
    await http.patch(`/admin/assessments/${raceExam.id}`).send({ status: 'PUBLISHED' }).expect(200);

    const learnerWork = moduleRef.get(LearnerWorkService);
    const [startOutcome, editOutcome] = await Promise.allSettled([
      learnerWork.startAssessment(learnerActive.id, raceExam.id),
      http.patch(`/admin/assessments/${raceExam.id}`).send({ passScore: 5 }),
    ]);
    assert.equal(startOutcome.status, 'fulfilled');
    assert.equal(editOutcome.status, 'fulfilled');
    const timerCount = await db.assessmentTimer.count({ where: { assessmentId: raceExam.id } });
    assert.equal(timerCount, 1);
    if (editOutcome.value.status === 200) {
      await http.patch(`/admin/assessments/${raceExam.id}`).send({ passScore: 8 }).expect(409);
    } else {
      assert.equal(editOutcome.value.status, 409);
    }
    console.log('PASS [13] D09-01 protected assessments, shared-question guards, and lock concurrency');

    const unitParent = await db.orgUnit.create({
      data: { code: 'U-PAR', nameI18n: { vi: 'Parent Unit' }, active: true },
    });
    const unitChild = await db.orgUnit.create({
      data: { code: 'U-CHD', nameI18n: { vi: 'Child Unit' }, parentId: unitParent.id, active: true },
    });
    const unitOther = await db.orgUnit.create({
      data: { code: 'U-OTH', nameI18n: { vi: 'Other Unit' }, active: true },
    });
    const roleScopedAssign = await db.role.create({
      data: {
        code: 'SCOPED_ASSIGN',
        nameI18n: { vi: 'Scoped Assigner' },
        level: 45,
        permissions: {
          quiz: { view: true },
          quiz_assignment: { view: true, create: true, delete: true },
        },
      },
    });
    const scopedAdmin = await db.user.create({
      data: {
        username: 'fl09_scoped_admin',
        email: 'fl09_scoped@test.invalid',
        password: 'h',
        role: 'user',
        canAccessConsole: true,
        orgUnitId: unitParent.id,
      },
    });
    const emptyScopeAdmin = await db.user.create({
      data: {
        username: 'fl09_empty_scope',
        email: 'fl09_empty@test.invalid',
        password: 'h',
        role: 'user',
        canAccessConsole: true,
        orgUnitId: unitOther.id,
      },
    });
    const learnerChild = await db.user.create({
      data: {
        username: 'fl09_child_learner',
        email: 'fl09_child@test.invalid',
        password: 'h',
        role: 'user',
        active: true,
        orgUnitId: unitChild.id,
      },
    });
    const learnerOther = await db.user.create({
      data: {
        username: 'fl09_other_learner',
        email: 'fl09_other@test.invalid',
        password: 'h',
        role: 'user',
        active: true,
        orgUnitId: unitOther.id,
      },
    });
    const learnerNonAcademic = await db.user.create({
      data: {
        username: 'fl09_nonacad_learner',
        email: 'fl09_nonacad@test.invalid',
        password: 'h',
        role: 'user',
        active: true,
        orgUnitId: unitChild.id,
      },
    });
    await db.membership.createMany({
      data: [scopedAdmin, emptyScopeAdmin, learnerChild, learnerOther].map((u) => ({
        userId: u.id,
        organizationId: 'default-academic',
        role: 'learner',
      })),
    });
    await db.membership.create({
      data: { userId: learnerNonAcademic.id, organizationId: privateOrg.id, role: 'learner' },
    });
    await db.userRole.createMany({
      data: [
        { userId: scopedAdmin.id, roleId: roleScopedAssign.id },
        { userId: emptyScopeAdmin.id, roleId: roleScopedAssign.id },
      ],
    });
    await db.orgUnit.update({
      where: { id: unitParent.id },
      data: { managerUserId: scopedAdmin.id },
    });

    currentActorId = author.id;
    const globalRoleAssign = (await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      roleIds: [roleView.id],
    }).expect(201)).body;
    const outOfScopeAssign = (await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      orgUnitIds: [unitOther.id],
    }).expect(201)).body;

    currentActorId = emptyScopeAdmin.id;
    await http.get('/admin/assessments/assignment-options').expect(403);
    await http.get(`/admin/assessments/${schedExam.id}/assignments`).expect(403);
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      orgUnitIds: [unitOther.id],
    }).expect(403);

    currentActorId = scopedAdmin.id;
    const scopedOpts = (await http.get('/admin/assessments/assignment-options').expect(200)).body;
    assert.equal(scopedOpts.roles.length, 0);
    assert.ok(scopedOpts.orgUnits.some((u) => u.id === unitChild.id));
    assert.ok(!scopedOpts.orgUnits.some((u) => u.id === unitOther.id));
    assert.ok(scopedOpts.users.some((u) => u.id === learnerChild.id));
    assert.ok(!scopedOpts.users.some((u) => u.id === learnerOther.id));
    assert.ok(!scopedOpts.users.some((u) => u.id === learnerNonAcademic.id));

    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      roleIds: [roleView.id],
    }).expect(403);
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      orgUnitIds: [unitOther.id],
    }).expect(403);
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'INDIVIDUAL',
      userIds: [learnerOther.id],
    }).expect(403);
    await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'INDIVIDUAL',
      userIds: [learnerNonAcademic.id],
    }).expect(400);

    const inScopeGroup = (await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'GROUP',
      orgUnitIds: [unitChild.id],
    }).expect(201)).body;
    const inScopeIndiv = (await http.post(`/admin/assessments/${schedExam.id}/assignments`).send({
      targetType: 'INDIVIDUAL',
      userIds: [learnerChild.id],
    }).expect(201)).body;

    const scopedList = (await http.get(`/admin/assessments/${schedExam.id}/assignments`).expect(200)).body;
    assert.equal(scopedList.length, 2);
    assert.ok(scopedList.some((a) => a.id === inScopeGroup.id));
    assert.ok(scopedList.some((a) => a.id === inScopeIndiv.id));
    assert.ok(!scopedList.some((a) => a.id === globalRoleAssign.id));
    assert.ok(!scopedList.some((a) => a.id === outOfScopeAssign.id));

    await http.delete(`/admin/assessments/${schedExam.id}/assignments/${globalRoleAssign.id}`).expect(403);
    await http.delete(`/admin/assessments/${schedExam.id}/assignments/${outOfScopeAssign.id}`).expect(403);
    await http.delete(`/admin/assessments/${schedExam.id}/assignments/${inScopeGroup.id}`).expect(200);
    console.log('PASS [14] D09-02 scoped assessment assignments & deny-by-default OrgUnit tree');
  } finally {
    global.fetch = originalFetch;
    if (app) await app.close().catch(() => {});
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`).catch(() => {});
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
