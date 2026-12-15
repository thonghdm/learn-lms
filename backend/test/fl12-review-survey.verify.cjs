require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');
const { ValidationPipe } = require('@nestjs/common');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.');
}

const schemaName = `e2e_fl12_${randomBytes(6).toString('hex')}`;
const parsedUrl = new URL(baseUrl);
parsedUrl.searchParams.set('schema', schemaName);
const databaseUrl = parsedUrl.toString();

const prismaCli = require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] });
execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  cwd: BACKEND_ROOT,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: 'pipe',
});

const { PrismaService } = require(path.join(BACKEND_ROOT, 'dist/prisma/prisma.service'));
const { CourseCompletionService } = require(path.join(BACKEND_ROOT, 'dist/progress/course-completion.service'));
const { CourseReviewService } = require(path.join(BACKEND_ROOT, 'dist/learner/course-review.service'));
const { CourseSurveyService } = require(path.join(BACKEND_ROOT, 'dist/learner/course-survey.service'));
const { UpsertCourseReviewDto, UpsertCourseSurveyDto } = require(path.join(BACKEND_ROOT, 'dist/learner/course-review.dto'));
const { RbacService } = require(path.join(BACKEND_ROOT, 'dist/rbac/rbac.service'));
const { TemplatesService } = require(path.join(BACKEND_ROOT, 'dist/admin/certificates/templates.service'));
const { AdminService } = require(path.join(BACKEND_ROOT, 'dist/admin/admin.service'));
const { ReportDataService } = require(path.join(BACKEND_ROOT, 'dist/admin/overview/report-data.service'));
const { AdminOverviewController } = require(path.join(BACKEND_ROOT, 'dist/admin/overview/admin-overview.controller'));
const { TeamCenterController } = require(path.join(BACKEND_ROOT, 'dist/team-center/team-center.controller'));
const { validateSurveyQuestions } = require(path.join(BACKEND_ROOT, 'dist/admin/certificates/template-validation'));

async function expectError(fn, expectedStatus, expectedCode, label) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected error (${expectedStatus}) for: ${label}`);
  assert.equal(caught.status, expectedStatus, `Expected HTTP ${expectedStatus} for ${label}, got ${caught.status}`);
  if (expectedCode) {
    const res = caught.getResponse ? caught.getResponse() : {};
    assert.equal(res.code, expectedCode, `Expected code ${expectedCode} for ${label}, got ${res.code}`);
  }
}

async function run() {
  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();

  const completion = new CourseCompletionService();
  const reviews = new CourseReviewService(db, completion);
  const surveys = new CourseSurveyService(db, completion);
  const rbac = new RbacService(db);
  const templates = new TemplatesService(db, rbac);
  const adminService = new AdminService(db, null, rbac);
  const reports = new ReportDataService(db, null);
  const pipe = new ValidationPipe({ whitelist: true, transform: true });

  let passed = 0;
  const pass = (label) => {
    passed++;
    console.log(`  [PASS] ${label}`);
  };

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });

    const orgUnit = await db.orgUnit.create({
      data: {
        code: 'OU-FL12',
        nameI18n: { en: 'Engineering Unit', vi: 'Phòng Kỹ Thuật' },
        type: 'DEPARTMENT',
      },
    });

    const adminUser = await db.user.create({
      data: {
        username: 'fl12_admin',
        email: 'fl12_admin@test.invalid',
        password: 'h',
        role: 'admin',
        canAccessConsole: true,
        memberships: {
          create: { organizationId: 'default-academic', role: 'admin', active: true },
        },
      },
    });

    const learner1 = await db.user.create({
      data: {
        username: 'fl12_l1',
        email: 'fl12_secret_anon@test.invalid',
        firstName: 'Hidden',
        lastName: 'Learner',
        employeeCode: 'EMP-ANON-1',
        password: 'h',
        role: 'user',
        orgUnitId: orgUnit.id,
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner', active: true },
        },
      },
    });

    const learner2 = await db.user.create({
      data: {
        username: 'fl12_l2',
        email: 'fl12_named@test.invalid',
        firstName: 'Visible',
        lastName: 'Learner',
        employeeCode: 'EMP-NAMED-2',
        password: 'h',
        role: 'user',
        orgUnitId: orgUnit.id,
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner', active: true },
        },
      },
    });

    const learner3 = await db.user.create({
      data: {
        username: 'fl12_l3',
        email: 'fl12_l3@test.invalid',
        password: 'h',
        role: 'user',
        orgUnitId: orgUnit.id,
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner', active: true },
        },
      },
    });

    const tpl1 = await db.surveyTemplate.create({
      data: {
        nameI18n: { en: 'Template V1', vi: 'Mẫu V1' },
        status: 'ACTIVE',
        questionsJson: [
          { id: 'q-rate', prompt: 'Quality', type: 'RATING', required: true },
          { id: 'q-scale', prompt: 'NPS', type: 'SCALE', required: true },
          { id: 'q-choice', prompt: 'Recommend', type: 'SINGLE_CHOICE', required: true, options: ['Yes', 'No'] },
          { id: 'q-opt', prompt: 'Notes', type: 'TEXT', required: false },
        ],
      },
    });

    const tpl2 = await db.surveyTemplate.create({
      data: {
        nameI18n: { en: 'Template V2', vi: 'Mẫu V2' },
        status: 'ACTIVE',
        questionsJson: [
          { id: 'q-rate', prompt: 'Quality', type: 'SCALE', required: true },
          { id: 'q-multi', prompt: 'Topics', type: 'MULTIPLE_CHOICE', required: false, options: ['A', 'B'] },
        ],
      },
    });

    const archivedTpl = await db.surveyTemplate.create({
      data: {
        nameI18n: { en: 'Archived Template', vi: 'Mẫu lưu trữ' },
        status: 'ARCHIVED',
        questionsJson: [
          { id: 'q-1', prompt: 'Old Q', type: 'RATING', required: true },
        ],
      },
    });

    const course = await db.course.create({
      data: {
        title: 'FL12 Audit Course',
        price: 0,
        authorId: adminUser.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        surveyTemplateId: tpl1.id,
      },
    });

    const lesson = await db.lesson.create({
      data: { title: 'Lesson 1', order: 1, courseId: course.id },
    });

    await db.enrollment.createMany({
      data: [
        { userId: learner1.id, courseId: course.id, status: 'ACTIVE' },
        { userId: learner2.id, courseId: course.id, status: 'ACTIVE' },
        { userId: learner3.id, courseId: course.id, status: 'ACTIVE' },
      ],
    });

    const zeroReport = await surveys.getAdminCourseSurveyReport(course.id, {});
    assert.equal(zeroReport.summary.totalResponses, 0);
    assert.equal(zeroReport.questionStats[0].averageScore, null);
    assert.equal(zeroReport.questionStats[0].answerCount, 0);
    const zeroReviews = await reviews.getAdminCourseReviews(course.id, {});
    assert.equal(zeroReviews.summary.totalReviews, 0);
    assert.equal(zeroReviews.summary.averageRating, 0);
    pass('Zero-response review & survey reports return safe values without NaN');

    await expectError(
      () => pipe.transform({ rating: true }, { type: 'body', metatype: UpsertCourseReviewDto }),
      400,
      null,
      'boolean rating rejected',
    );
    await expectError(
      () => pipe.transform({ rating: 3.5 }, { type: 'body', metatype: UpsertCourseReviewDto }),
      400,
      null,
      'fractional rating rejected',
    );
    await expectError(
      () => pipe.transform({ rating: 5, comment: 'x'.repeat(2001) }, { type: 'body', metatype: UpsertCourseReviewDto }),
      400,
      null,
      'oversized comment rejected',
    );
    await expectError(
      () => pipe.transform({ answers: Array.from({ length: 101 }, () => ({ questionId: 'q', value: 1 })) }, { type: 'body', metatype: UpsertCourseSurveyDto }),
      400,
      null,
      'oversized survey answers array rejected',
    );
    await expectError(
      () => validateSurveyQuestions([{ id: 'q1', prompt: 'Pick', type: 'SINGLE_CHOICE' }]),
      400,
      null,
      'choice question missing options rejected',
    );
    pass('DTO rejects boolean/fractional ratings, oversized comments/answers, and choice questions without options');

    await expectError(
      () =>
        surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
          surveyTemplateId: tpl2.id,
          answers: [
            { questionId: 'q-rate', value: 5 },
            { questionId: 'q-scale', value: 9 },
            { questionId: 'q-choice', value: 'Yes' },
          ],
        }),
      409,
      'SURVEY_TEMPLATE_CHANGED',
      'mismatched surveyTemplateId rejected with 409',
    );

    await expectError(
      () =>
        surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
          surveyTemplateId: tpl1.id,
          answers: [
            { questionId: 'q-rate', value: 5 },
            { questionId: 'q-scale', value: 9 },
            { questionId: 'q-choice', value: 'Yes' },
            { questionId: 'unknown-q', value: 'bad' },
          ],
        }),
      400,
      'SURVEY_TEMPLATE_CHANGED',
      'unknown questionId rejected',
    );

    await expectError(
      () =>
        surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
          surveyTemplateId: tpl1.id,
          answers: [
            { questionId: 'q-rate', value: 5 },
            { questionId: 'q-rate', value: 4 },
            { questionId: 'q-scale', value: 9 },
            { questionId: 'q-choice', value: 'Yes' },
          ],
        }),
      400,
      null,
      'duplicate questionId rejected',
    );
    pass('Survey submission rejects mismatched template, unknown questionId, and duplicate questionId');

    await db.videoProgress.createMany({
      data: [
        { userId: learner1.id, lessonId: lesson.id, courseId: course.id, completed: true, watchTime: 10 },
        { userId: learner2.id, lessonId: lesson.id, courseId: course.id, completed: true, watchTime: 10 },
      ],
    });

    const [revA, revB] = await Promise.all([
      reviews.upsertLearnerReview(learner1.id, course.id, {
        rating: 5,
        comment: '=SUM(1,2) formula test',
        anonymous: true,
      }),
      reviews.upsertLearnerReview(learner1.id, course.id, {
        rating: 5,
        comment: '=SUM(1,2) formula test',
        anonymous: true,
      }),
    ]);
    assert.equal(revA.id, revB.id);
    const revCount = await db.courseReview.count({ where: { userId: learner1.id, courseId: course.id } });
    assert.equal(revCount, 1);

    const [survA, survB] = await Promise.all([
      surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
        surveyTemplateId: tpl1.id,
        anonymous: true,
        answers: [
          { questionId: 'q-rate', value: 5 },
          { questionId: 'q-scale', value: 10 },
          { questionId: 'q-choice', value: 'Yes' },
        ],
      }),
      surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
        surveyTemplateId: tpl1.id,
        anonymous: true,
        answers: [
          { questionId: 'q-rate', value: 5 },
          { questionId: 'q-scale', value: 10 },
          { questionId: 'q-choice', value: 'Yes' },
        ],
      }),
    ]);
    assert.equal(survA.id, survB.id);
    const survCount = await db.courseSurveyResponse.count({ where: { userId: learner1.id, courseId: course.id } });
    assert.equal(survCount, 1);
    pass('Concurrent review and survey submissions serialize cleanly without duplicate rows');

    await reviews.upsertLearnerReview(learner2.id, course.id, {
      rating: 4,
      comment: '+cmd_test',
      anonymous: false,
    });
    await surveys.upsertLearnerSurveyResponse(learner2.id, course.id, {
      surveyTemplateId: tpl1.id,
      anonymous: false,
      answers: [
        { questionId: 'q-rate', value: 3 },
        { questionId: 'q-scale', value: 8 },
        { questionId: 'q-choice', value: 'No' },
        { questionId: 'q-opt', value: 'Helpful' },
      ],
    });

    await db.course.update({ where: { id: course.id }, data: { surveyTemplateId: tpl2.id } });
    await surveys.upsertLearnerSurveyResponse(learner3.id, course.id, {
      surveyTemplateId: tpl2.id,
      anonymous: false,
      answers: [
        { questionId: 'q-rate', value: 9 },
        { questionId: 'q-multi', value: ['A'] },
      ],
    });

    const crossVerReport = await surveys.getAdminCourseSurveyReport(course.id, {});
    assert.equal(crossVerReport.summary.totalResponses, 3);
    assert.equal(crossVerReport.summary.currentTemplateResponses, 1);
    assert.equal(crossVerReport.summary.historicalTemplateResponses, 2);
    assert.equal(crossVerReport.questionStats[0].questionId, 'q-rate');
    assert.equal(crossVerReport.questionStats[0].type, 'SCALE');
    assert.equal(crossVerReport.questionStats[0].answerCount, 1);
    assert.equal(crossVerReport.questionStats[0].averageScore, 9);

    await db.course.update({ where: { id: course.id }, data: { surveyTemplateId: tpl1.id } });
    const tpl1Report = await surveys.getAdminCourseSurveyReport(course.id, {});
    assert.equal(tpl1Report.questionStats.find((q) => q.questionId === 'q-opt').answerCount, 1);
    pass('Cross-template & cross-type questionStats isolate responses accurately and optional denominators count only answered rows');

    await expectError(
      () =>
        adminService.createCourse({
          title: 'Bad Course',
          code: 'BAD-FL12',
          description: 'Desc',
          deliveryMode: 'ONLINE',
          enrollmentMode: 'PUBLIC',
          instructorId: adminUser.id,
          surveyTemplateId: archivedTpl.id,
        }),
      400,
      null,
      'attaching archived survey template to new course rejected',
    );

    await db.course.update({ where: { id: course.id }, data: { surveyTemplateId: tpl2.id } });
    await expectError(
      () => templates.remove('survey', tpl1.id),
      409,
      null,
      'deleting survey template with historical responses rejected',
    );
    const preservedCount = await db.courseSurveyResponse.count({ where: { surveyTemplateId: tpl1.id } });
    assert.equal(preservedCount, 2);
    pass('Archived template attachment rejected (400) and template with historical responses cannot be deleted (409)');

    await db.user.update({ where: { id: learner1.id }, data: { active: false } });
    await expectError(
      () =>
        reviews.upsertLearnerReview(learner1.id, course.id, {
          rating: 1,
          comment: 'Should fail',
          anonymous: true,
        }),
      403,
      'INACTIVE_USER',
      'inactive user cannot update existing review',
    );
    await db.user.update({ where: { id: learner1.id }, data: { active: true } });
    pass('Deactivated learner cannot edit historical review (403 INACTIVE_USER)');

    const baseReportQuery = { page: 1, pageSize: 20, mode: 'course', minViews: 2 };
    const satPage = await reports.report('satisfaction', baseReportQuery, false);
    const anonItem = satPage.items.find((i) => i.anonymous === true);
    assert.ok(anonItem);
    assert.equal(anonItem.userId, null);
    assert.equal(anonItem.username, null);
    assert.equal(anonItem.email, null);
    assert.equal(anonItem.employeeCode, null);
    assert.equal(anonItem.orgUnitName, null);

    const searchAnonPage = await reports.report('satisfaction', { ...baseReportQuery, search: 'fl12_secret_anon' }, false);
    assert.equal(searchAnonPage.items.length, 0);

    const searchAnonCsv = await reports.report('satisfaction', { ...baseReportQuery, search: 'fl12_secret_anon' }, true);
    assert.ok(!searchAnonCsv.includes('fl12_secret_anon'));
    assert.ok(!searchAnonCsv.includes('=SUM(1,2)'));

    const satCsv = await reports.report('satisfaction', { ...baseReportQuery, search: 'FL12 Audit Course' }, true);
    assert.ok(!satCsv.includes('fl12_secret_anon'));
    assert.ok(!satCsv.includes('EMP-ANON-1'));
    const anonCsvLine = satCsv.split('\r\n').find((line) => line.includes('=SUM(1,2) formula test'));
    assert.ok(anonCsvLine);
    assert.ok(!anonCsvLine.includes('Engineering Unit'));
    assert.ok(satCsv.includes("'=SUM(1,2) formula test"));
    assert.ok(satCsv.includes("'+cmd_test"));

    const adminCsvHeaders = Reflect.getMetadata('__headers__', AdminOverviewController.prototype.satisfactionCsv) || [];
    const teamCsvHeaders = Reflect.getMetadata('__headers__', TeamCenterController.prototype.satisfactionCsv) || [];
    assert.ok(adminCsvHeaders.some((h) => h.name === 'Cache-Control' && h.value === 'private, no-store'));
    assert.ok(teamCsvHeaders.some((h) => h.name === 'Cache-Control' && h.value === 'private, no-store'));
    pass('Satisfaction JSON & CSV redact orgUnitName/PII, block PII search leaks, neutralize CSV formulas, and set Cache-Control: private, no-store');

    console.log(`\nAll ${passed} FL-12 comprehensive PostgreSQL checks passed!`);
  } finally {
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await db.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
