require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { writeFile } = require('node:fs/promises');
const { createLocalMediaSandbox } = require('../test/local-media-sandbox.cjs');
require('dotenv').config({ path: resolve(__dirname, '../.env'), quiet: true });

async function scenarios(app, db, sandbox) {
  const { JwtService } = require('@nestjs/jwt');
  const { jwtConstants } = require('../dist/auth/constants');
  const jwt = new JwtService({ secret: jwtConstants.secret });
  const createUser = (username, role) =>
    db.user.create({
      data: {
        username,
        role,
        email: username + '@test.invalid',
        password: 'unused',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: role === 'admin' ? 'admin' : 'learner',
          },
        },
      },
    });
  const admin = await createUser('phase4-admin', 'admin');
  const learner = await createUser('phase4-learner', 'student');
  const origin = await app.getUrl();
  const fetchHttp = global.fetch;
  let providerCalls = 0;
  const answers = new Map([
    [
      'outline',
      {
        title: 'SQL',
        description: 'Basics',
        chapters: [
          { title: 'Select', summary: 'Read rows', estimatedMinutes: 5 },
        ],
      },
    ],
    [
      'content',
      {
        chapters: [
          {
            title: 'Select',
            description: 'Read rows',
            content: 'SELECT reads rows.',
            minReadMinutes: 3,
            glossaryJson: [{ term: 'SELECT', definition: 'Read rows' }],
          },
        ],
      },
    ],
    [
      'quiz',
      {
        questions: Array.from({ length: 3 }, (_, i) => ({
          question: 'Quiz ' + i,
          options: ['A', 'B'],
          correctIndex: 0,
          explanation: 'A',
        })),
      },
    ],
    [
      'bank',
      {
        questions: [
          {
            type: 'SINGLE_CHOICE',
            prompt: 'Generated?',
            options: ['Yes', 'No'],
            correctIndices: [0],
            explanation: 'Yes',
          },
        ],
      },
    ],
  ]);
  global.fetch = async (url, opts) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(process.env.OPENROUTER_API_KEY, 'mock-only');
    providerCalls++;
    const request = JSON.parse(opts.body);
    const payload = JSON.parse(request.messages[1].content);
    const kind = payload.difficulty
      ? 'outline'
      : payload.detailLevel
        ? 'content'
        : payload.chapters
          ? 'quiz'
          : 'bank';
    if (kind === 'outline') {
      assert.match(payload.sourceText, /CSV source/);
      assert.doesNotMatch(payload.sourceText, /unsafe/);
      assert.ok(payload.sourceText.length <= 200000);
    }
    return Response.json({
      model: 'mock-model',
      choices: [{ message: { content: JSON.stringify(answers.get(kind)) } }],
      usage: { prompt_tokens: 80, completion_tokens: 20, total_tokens: 100 },
    });
  };
  const call = async (method, path, expected, body, user = admin) => {
    const headers = user
      ? { Authorization: 'Bearer ' + jwt.sign({ sub: user.id }) }
      : {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetchHttp(origin + '/admin' + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(
      res.status,
      expected,
      method + ' ' + path + ' ' + bytes.toString().slice(0, 500),
    );
    return res.headers.get('content-type')?.includes('application/json')
      ? JSON.parse(bytes)
      : bytes;
  };
  try {
    const wizard = '/courses/ai-wizard';
    const outlineDto = {
      topic: 'SQL',
      difficulty: 'BEGINNER',
      primaryLanguage: 'en',
      chapterCount: 1,
    };
    assert.deepEqual(await call('GET', wizard + '/status', 200), {
      configured: false,
      model: 'phase4-model',
    });
    await call('GET', wizard + '/status', 401, undefined, null);
    await call('GET', wizard + '/status', 403, undefined, learner);
    await call('POST', wizard + '/outline', 400, {
      ...outlineDto,
      sourceText: 'a'.repeat(200001),
    });
    await call('POST', wizard + '/outline', 503, outlineDto);
    await call('POST', '/questions/ai-generate', 503, {
      topic: 'SQL',
      count: 1,
      language: 'en',
    });
    assert.equal(providerCalls, 0);

    const tag = await db.tag.create({ data: { nameI18n: { en: 'SQL' } } });
    const files = [
      {
        storageKey: '3d707254-90bb-42d5-8c29-605bda33aa02.csv',
        mimeType: 'text/csv',
        contents: 'CSV source\nanswer',
      },
      {
        storageKey: '3d707254-90bb-42d5-8c29-605bda33aa03.txt',
        mimeType: 'text/plain',
        contents: 'unsafe\0binary',
      },
    ];
    const mediaAssetIds = [];
    for (const { contents, ...file } of files) {
      await writeFile(resolve(sandbox.directory, file.storageKey), contents);
      mediaAssetIds.push(
        (
          await db.mediaAsset.create({
            data: {
              ...file,
              sizeBytes: Buffer.byteLength(contents),
              originalName: file.storageKey,
            },
          })
        ).id,
      );
    }
    process.env.OPENROUTER_API_KEY = 'mock-only';
    const outline = await call('POST', wizard + '/outline', 201, {
      ...outlineDto,
      mediaAssetIds,
      sourceText: 'x'.repeat(120000),
    });
    assert.deepEqual(outline.outline, answers.get('outline'));
    assert.equal(outline.usage.points, 0.01);
    const content = await call('POST', wizard + '/generate-content', 201, {
      title: 'SQL',
      outline: outline.outline.chapters,
      detailLevel: 'STANDARD',
      primaryLanguage: 'en',
    });
    const quiz = await call('POST', wizard + '/generate-quiz', 201, {
      title: 'SQL',
      chapters: content.chapters,
      questionCount: 3,
      primaryLanguage: 'en',
    });
    const foreignLog = await db.aiUsageLog.create({
      data: { userId: learner.id, feature: 'COURSE_WIZARD', model: 'local' },
    });
    const finalize = {
      title: 'SQL',
      description: 'Basics',
      chapters: content.chapters,
      quizQuestions: quiz.questions,
      status: 'PUBLISHED',
      tagIds: [tag.id],
      imageUrl: '/images/sql.png',
    };
    await call('POST', wizard + '/finalize', 400, {
      ...finalize,
      usageLogIds: [outline.usage.logId, foreignLog.id],
    });
    assert.equal(await db.course.count(), 0);
    await call('POST', wizard + '/finalize', 400, {
      ...finalize,
      quizQuestions: [
        { question: 'invalid', options: ['A', 'B'], correctIndex: 2 },
      ],
    });
    const logs = [outline.usage.logId, content.usage.logId, quiz.usage.logId];
    const finalized = await call('POST', wizard + '/finalize', 201, {
      ...finalize,
      usageLogIds: logs,
    });
    const course = await db.course.findUniqueOrThrow({
      where: { id: finalized.id },
      include: { courseTags: true, lessons: true },
    });
    assert.equal(course.courseTags[0].tagId, tag.id);
    assert.equal(course.authorId, admin.id);
    assert.equal(course.creationMethod, 'AI');
    assert.equal(course.organizationId, 'default-academic');
    assert.equal(course.isPublic, true);
    assert.ok(course.publishedAt);
    assert.equal(course.lessons[0].order, 0);
    assert.match(course.lessons[0].contentHash, /^[a-f0-9]{64}$/);
    assert.equal(
      JSON.parse(course.quizJson).questions[0].prompt,
      quiz.questions[0].question,
    );
    assert.equal(finalized.questionCount, 3);
    assert.equal(
      await db.aiUsageLog.count({
        where: { id: { in: logs }, courseId: course.id },
      }),
      3,
    );
    assert.equal(
      (
        await db.aiUsageLog.findUniqueOrThrow({
          where: { id: quiz.usage.logId },
        })
      ).feature,
      'QUESTION_GEN',
    );
    assert.equal(
      (await db.aiUsageLog.findUniqueOrThrow({ where: { id: foreignLog.id } }))
        .courseId,
      null,
    );

    const q = await call('POST', '/questions', 201, {
      type: 'SINGLE_CHOICE',
      prompt: 'Which query?',
      options: ['SELECT', 'NOOP'],
      correctIndices: [0],
      language: 'en',
      tagIds: [tag.id],
    });
    assert.equal(
      (
        await call('PATCH', '/questions/' + q.id, 200, {
          explanation: 'Read rows',
        })
      ).language,
      'en',
    );
    assert.equal(
      (await call('GET', '/questions?type=&language=ALL&tagId=' + tag.id, 200))
        .items[0].tags[0].id,
      tag.id,
    );
    assert.equal(
      (await call('GET', '/questions?search=missing', 200)).pagination
        .totalPages,
      1,
    );
    assert.equal(
      (await call('GET', '/tags', 200)).items.find((t) => t.id === tag.id)
        .questionCount,
      1,
    );
    const template = await call('GET', '/questions/import-template', 200);
    assert.equal(template.subarray(0, 3).toString('hex'), 'efbbbf');
    const csv =
      '\ufeffprompt,optionB,type,optionA,correctAnswers,language,tags\r\n' +
      ' WHICH  QUERY? ,B,SINGLE_CHOICE,A,A,en,SQL\r\n' +
      '"A new, ""quoted""\r\nprompt",B,SINGLE_CHOICE,A,B,en,SQL\r\n' +
      'Invalid,,SINGLE_CHOICE,A,C,en,';
    const preview = await call('POST', '/questions/import/preview', 201, {
      csv,
    });
    assert.deepEqual(
      [
        preview.totalRows,
        preview.validCount,
        preview.errorCount,
        preview.duplicateCount,
      ],
      [3, 2, 1, 1],
    );
    assert.deepEqual(
      await call('POST', '/questions/import/commit', 201, { csv }),
      { imported: 1, skippedDuplicates: 1, failed: 1 },
    );
    await call('POST', '/questions/import/preview', 400, {
      csv: 'x'.repeat(10 * 1024 * 1024 + 1),
    });
    await call('POST', '/questions/import/preview', 400, {
      csv:
        'type,prompt,optionA,optionB,correctAnswers\n' +
        'SINGLE_CHOICE,Q,A,B,A\n'.repeat(2001),
    });
    assert.deepEqual(
      await call('POST', '/questions/import/commit', 201, {
        csv,
        skipDuplicates: false,
      }),
      { imported: 2, skippedDuplicates: 0, failed: 1 },
    );
    const generated = await call('POST', '/questions/ai-generate', 201, {
      topic: 'SQL',
      count: 1,
      language: 'en',
      tagIds: [tag.id],
    });
    assert.equal(generated.questions.length, 1);
    assert.equal(
      (
        await db.aiUsageLog.findUniqueOrThrow({
          where: { id: generated.usage.logId },
        })
      ).feature,
      'QUESTION_GEN',
    );
    await call('DELETE', '/questions/' + generated.questions[0].id, 200);

    const assessments = '/assessments';
    await call('POST', assessments, 400, {
      title: 'Too few points',
      status: 'PUBLISHED',
    });
    const assessment = await call('POST', assessments, 201, {
      title: 'SQL quiz',
      passScore: 10,
      visibility: 'ASSIGNED_ONLY',
    });
    const url = assessments + '/' + assessment.id;
    await call('PUT', url + '/questions', 200, {
      items: [{ questionId: q.id, points: 9, order: 0 }],
    });
    await call('PATCH', url, 400, { status: 'PUBLISHED' });
    await call('PUT', url + '/questions', 200, {
      items: [{ questionId: q.id, points: 10, order: 0 }],
    });
    await call('PATCH', url, 200, { status: 'PUBLISHED' });
    await call('PUT', url + '/questions', 400, { items: [] });
    await call('DELETE', '/questions/' + q.id, 409);
    await call('DELETE', '/questions/' + q.id + '?force=true', 400);
    const org = await db.organization.create({ data: { name: 'Private' } });
    const privateCourse = await db.course.create({
      data: {
        organizationId: org.id,
        title: 'Private',
        price: 0,
        authorId: admin.id,
      },
    });
    await call('POST', url + '/course-links', 404, {
      courseId: privateCourse.id,
      placement: 'PRE_COURSE',
    });
    const link = await call('POST', url + '/course-links', 201, {
      courseId: course.id,
      placement: 'CHAPTER',
      chapterId: course.lessons[0].id,
    });
    const assignment = await call('POST', url + '/assignments', 201, {
      targetType: 'INDIVIDUAL',
      userIds: [learner.id],
    });
    assert.equal(assignment.matchedUserCount, 1);
    assert.equal(
      (await call('GET', url + '/assignments', 200))[0].targets.users[0].id,
      learner.id,
    );
    const detail = await call('GET', url, 200);
    assert.equal(detail.courseLinks[0].chapter.title, course.lessons[0].title);
    assert.equal(detail.questions[0].question.id, q.id);
    assert.equal(detail.assignments[0].id, assignment.id);
    const listed = (
      await call(
        'GET',
        assessments + '?status=PUBLISHED&visibility=ALL&language=',
        200,
      )
    ).items[0];
    assert.deepEqual(
      [
        listed.questionCount,
        listed.totalPoints,
        listed.linkedCourseCount,
        listed.assignmentCount,
      ],
      [1, 10, 1, 1],
    );
    await call('DELETE', url + '/course-links/' + link.id, 200);
    await call('DELETE', url + '/assignments/' + assignment.id, 200);
    await call('PATCH', url, 200, { status: 'DRAFT' });
    await call('DELETE', '/questions/' + q.id + '?force=true', 200);
    await db.assessmentAttempt.create({
      data: {
        assessmentId: assessment.id,
        userId: learner.id,
        answersJson: [],
        score: 0,
        maxScore: 10,
        passed: false,
      },
    });
    await call('DELETE', url, 409);
    assert.equal(providerCalls, 4);
  } finally {
    global.fetch = fetchHttp;
  }
}

async function main() {
  const schema = 'e2e_phase4_' + randomBytes(6).toString('hex');
  const databaseUrl = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL,
  );
  databaseUrl.searchParams.set('schema', schema);
  Object.assign(process.env, {
    DATABASE_URL: databaseUrl.toString(),
    OPENROUTER_API_KEY: '',
    OPENROUTER_MODEL: 'phase4-model',
    MEDIA_STORAGE_DRIVER: 'local',
    MEDIA_CLEANUP_WORKER_ENABLED: 'false',
    TRAINING_WORKER_ENABLED: 'false',
    ENTERPRISE_USER_WORKER_ENABLED: 'false',
    EMAIL_ENABLED: 'false',
  });
  const sandbox = await createLocalMediaSandbox();
  process.env.MEDIA_LOCAL_DIR = sandbox.directory;
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  let app;
  try {
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      { cwd: resolve(__dirname, '..'), stdio: 'pipe' },
    );
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { AppModule } = require('../dist/app.module');
    const {
      registerAdminJsonParsers,
    } = require('../dist/admin/admin-json-parsers');
    app = await NestFactory.create(AppModule, {
      logger: ['error'],
      abortOnError: false,
    });
    registerAdminJsonParsers(app);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    await scenarios(app, db, sandbox);
    console.log(
      'Phase 4 passed: AI wizard (mocked provider), question bank, CSV import, assessments, course isolation, and assignments.',
    );
  } finally {
    try {
      await app?.close();
    } finally {
      try {
        await db.$executeRawUnsafe(
          'DROP SCHEMA IF EXISTS "' + schema + '" CASCADE',
        );
        console.log('Dropped isolated schema ' + schema);
      } finally {
        await Promise.all([db.$disconnect(), sandbox.cleanup()]);
      }
    }
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
