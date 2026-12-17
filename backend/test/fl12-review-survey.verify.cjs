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
const { CourseBuilderController } = require(path.join(BACKEND_ROOT, 'dist/admin/courses/course-builder.controller'));
const { validateSurveyQuestions } = require(path.join(BACKEND_ROOT, 'dist/admin/certificates/template-validation'));
const { computeSurveyTemplateRevision } = require(path.join(BACKEND_ROOT, 'dist/learner/survey-template-revision'));
const { feedbackScope } = require(path.join(BACKEND_ROOT, 'dist/learner/feedback-privacy'));
const { resultScope } = require(path.join(BACKEND_ROOT, 'dist/admin/assessments/result-scope'));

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
        userRoles: { create: { role: { create: {
          code: 'FL12_CREATOR', nameI18n: { en: 'Creator' }, level: 50,
          permissions: { course: { create: true } },
        } } } },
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

    const tpl1Rev = computeSurveyTemplateRevision(tpl1.questionsJson);
    const tpl2Rev = computeSurveyTemplateRevision(tpl2.questionsJson);

    await expectError(
      () =>
        pipe.transform(
          {
            answers: [{ questionId: 'q-rate', value: 5 }],
          },
          { type: 'body', metatype: UpsertCourseSurveyDto },
        ),
      400,
      null,
      'missing surveyTemplateId and surveyTemplateRevision rejected',
    );

    await expectError(
      () =>
        surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
          surveyTemplateId: tpl2.id,
          surveyTemplateRevision: tpl2Rev,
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
          surveyTemplateRevision: 'stale-revision-hash',
          answers: [
            { questionId: 'q-rate', value: 5 },
            { questionId: 'q-scale', value: 9 },
            { questionId: 'q-choice', value: 'Yes' },
          ],
        }),
      409,
      'SURVEY_TEMPLATE_CHANGED',
      'stale surveyTemplateRevision rejected with 409',
    );

    await expectError(
      () =>
        surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
          surveyTemplateId: tpl1.id,
          surveyTemplateRevision: tpl1Rev,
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
          surveyTemplateRevision: tpl1Rev,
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
    pass('Survey submission rejects missing context, mismatched template, stale revision, unknown questionId, and duplicate questionId');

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
        surveyTemplateRevision: tpl1Rev,
        anonymous: true,
        answers: [
          { questionId: 'q-rate', value: 5 },
          { questionId: 'q-scale', value: 10 },
          { questionId: 'q-choice', value: 'Yes' },
        ],
      }),
      surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
        surveyTemplateId: tpl1.id,
        surveyTemplateRevision: tpl1Rev,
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

    await expectError(
      () =>
        reviews.upsertLearnerReview(learner1.id, course.id, {
          rating: 4,
          comment: 'Attempt to change anonymity',
          anonymous: false,
        }),
      409,
      'ANONYMITY_IMMUTABLE',
      'explicit review anonymity change rejected with 409',
    );
    await expectError(
      () =>
        surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
          surveyTemplateId: tpl1.id,
          surveyTemplateRevision: tpl1Rev,
          anonymous: false,
          answers: [
            { questionId: 'q-rate', value: 4 },
            { questionId: 'q-scale', value: 9 },
            { questionId: 'q-choice', value: 'Yes' },
          ],
        }),
      409,
      'ANONYMITY_IMMUTABLE',
      'explicit survey anonymity change rejected with 409',
    );
    const revUpdatedOmit = await reviews.upsertLearnerReview(learner1.id, course.id, {
      rating: 4,
      comment: '=SUM(1,2) formula test',
    });
    assert.equal(revUpdatedOmit.anonymous, true);
    const survUpdatedOmit = await surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
      surveyTemplateId: tpl1.id,
      surveyTemplateRevision: tpl1Rev,
      answers: [
        { questionId: 'q-rate', value: 4 },
        { questionId: 'q-scale', value: 10 },
        { questionId: 'q-choice', value: 'Yes' },
      ],
    });
    assert.equal(survUpdatedOmit.anonymous, true);
    pass('D12-03: Anonymity immutable on edit (409 on explicit change, preserved when omitted)');

    await expectError(
      () =>
        templates.update('survey', tpl1.id, {
          nameI18n: { en: 'Template V1 Renamed', vi: 'Mẫu V1 Đổi tên' },
          questionsJson: [
            ...tpl1.questionsJson,
            { id: 'q-extra', prompt: 'Extra', type: 'TEXT', required: false },
          ],
        }),
      409,
      'SURVEY_TEMPLATE_IN_USE',
      'material template edit blocked while attached/referenced',
    );
    await templates.update('survey', tpl1.id, {
      nameI18n: { en: 'Template V1 Renamed', vi: 'Mẫu V1 Đổi tên' },
      questionsJson: tpl1.questionsJson,
    });
    pass('D12-04: Material template edit blocked (409 SURVEY_TEMPLATE_IN_USE) while metadata-only edit succeeds');

    await reviews.upsertLearnerReview(learner2.id, course.id, {
      rating: 4,
      comment: '+cmd_test',
      anonymous: false,
    });
    await surveys.upsertLearnerSurveyResponse(learner2.id, course.id, {
      surveyTemplateId: tpl1.id,
      surveyTemplateRevision: tpl1Rev,
      anonymous: false,
      answers: [
        { questionId: 'q-rate', value: 3 },
        { questionId: 'q-scale', value: 8 },
        { questionId: 'q-choice', value: 'No' },
        { questionId: 'q-opt', value: 'Helpful' },
      ],
    });

    await db.course.update({ where: { id: course.id }, data: { surveyTemplateId: tpl2.id } });
    const lockedState = await surveys.getLearnerSurveyState(learner1.id, course.id);
    assert.equal(lockedState.historicalResponseLocked, true);
    assert.equal(lockedState.eligible, false);
    assert.equal(lockedState.historicalResponse.surveyTemplateId, tpl1.id);
    await expectError(
      () =>
        surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
          surveyTemplateId: tpl2.id,
          surveyTemplateRevision: tpl2Rev,
          anonymous: true,
          answers: [{ questionId: 'q-rate', value: 8 }],
        }),
      409,
      'HISTORICAL_SURVEY_RESPONSE_LOCKED',
      'cross-template overwrite rejected with 409',
    );

    await surveys.upsertLearnerSurveyResponse(learner3.id, course.id, {
      surveyTemplateId: tpl2.id,
      surveyTemplateRevision: tpl2Rev,
      anonymous: false,
      answers: [
        { questionId: 'q-rate', value: 9 },
        { questionId: 'q-multi', value: ['A'] },
      ],
    });

    const crossVerReport = await surveys.getAdminCourseSurveyReport(course.id, {});
    assert.equal(crossVerReport.privacy.anonymousSuppressed, true);
    assert.equal(crossVerReport.summary.totalResponses, 2);
    assert.equal(crossVerReport.summary.anonymousCount, null);
    assert.equal(crossVerReport.summary.currentTemplateResponses, 1);
    assert.equal(crossVerReport.summary.historicalTemplateResponses, 1);
    assert.equal(crossVerReport.questionStats[0].questionId, 'q-rate');
    assert.equal(crossVerReport.questionStats[0].type, 'SCALE');
    assert.equal(crossVerReport.questionStats[0].answerCount, 1);
    assert.equal(crossVerReport.questionStats[0].averageScore, 9);

    await db.course.update({ where: { id: course.id }, data: { surveyTemplateId: tpl1.id } });
    const tpl1Report = await surveys.getAdminCourseSurveyReport(course.id, {});
    assert.equal(tpl1Report.privacy.anonymousSuppressed, true);
    assert.equal(tpl1Report.questionStats.find((q) => q.questionId === 'q-opt').answerCount, 1);
    assert.equal(tpl1Report.questionStats.find((q) => q.questionId === 'q-opt').suppressed, true);
    pass('D12-04 & D12-01: Historical survey response preserved read-only, cross-template overwrite blocked (409), and < 5 anonymous cohort suppressed');

    await expectError(
      () =>
        adminService.createCourse(adminUser.id, {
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
    await db.course.update({ where: { id: course.id }, data: { surveyTemplateId: tpl1.id } });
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
    const suppressedSatPage = await reports.report('satisfaction', baseReportQuery, false);
    assert.equal(suppressedSatPage.privacy.anonymousSuppressed, true);
    assert.equal(suppressedSatPage.items.some((i) => i.anonymous === true), false);
    assert.equal(suppressedSatPage.summary.totalResponses, 2);

    const suppressedSatCsv = await reports.report('satisfaction', baseReportQuery, true);
    assert.ok(!suppressedSatCsv.includes('=SUM(1,2) formula test'));
    assert.ok(!suppressedSatCsv.includes('fl12_secret_anon'));

    const extraAnonLearners = [];
    for (let idx = 1; idx <= 4; idx++) {
      const u = await db.user.create({
        data: {
          username: `fl12_anon_${idx}`,
          email: `fl12_anon_${idx}@test.invalid`,
          employeeCode: `EMP-ANON-EXTRA-${idx}`,
          password: 'h',
          role: 'user',
          orgUnitId: orgUnit.id,
          memberships: {
            create: { organizationId: 'default-academic', role: 'learner', active: true },
          },
        },
      });
      extraAnonLearners.push(u);
      await db.enrollment.create({ data: { userId: u.id, courseId: course.id, status: 'ACTIVE' } });
      await db.videoProgress.create({ data: { userId: u.id, lessonId: lesson.id, courseId: course.id, completed: true, watchTime: 10 } });
      await reviews.upsertLearnerReview(u.id, course.id, {
        rating: 5,
        comment: `Anon review ${idx}`,
        anonymous: true,
      });
      await surveys.upsertLearnerSurveyResponse(u.id, course.id, {
        surveyTemplateId: tpl1.id,
        surveyTemplateRevision: tpl1Rev,
        anonymous: true,
        answers: [
          { questionId: 'q-rate', value: 5 },
          { questionId: 'q-scale', value: 10 },
          { questionId: 'q-choice', value: 'Yes' },
        ],
      });
    }

    const fiveAnonReviews = await reviews.getAdminCourseReviews(course.id, {});
    assert.equal(fiveAnonReviews.privacy.anonymousSuppressed, false);
    assert.equal(fiveAnonReviews.summary.anonymousCount, 5);
    assert.equal(fiveAnonReviews.privacy.distributionSuppressed, true);
    assert.equal(fiveAnonReviews.summary.distribution, null);
    const anonRevItem = fiveAnonReviews.items.find((i) => i.anonymous === true);
    assert.equal(anonRevItem, undefined);

    const filteredStar4 = await reviews.getAdminCourseReviews(course.id, { rating: 4 });
    assert.equal(filteredStar4.privacy.listAnonymousSuppressed, true);
    assert.equal(filteredStar4.items.some((i) => i.anonymous === true), false);

    const satPage = await reports.report('satisfaction', baseReportQuery, false);
    assert.equal(satPage.privacy.anonymousSuppressed, false);
    const anonItem = satPage.items.find((i) => i.anonymous === true);
    assert.equal(anonItem, undefined);
    assert.ok(satPage.summary.totalResponses > satPage.items.length);

    const searchAnonPage = await reports.report('satisfaction', { ...baseReportQuery, search: 'fl12_secret_anon' }, false);
    assert.equal(searchAnonPage.items.length, 0);

    const searchAnonCsv = await reports.report('satisfaction', { ...baseReportQuery, search: 'fl12_secret_anon' }, true);
    assert.ok(!searchAnonCsv.includes('fl12_secret_anon'));
    assert.ok(!searchAnonCsv.includes('=SUM(1,2)'));

    const satCsv = await reports.report('satisfaction', { ...baseReportQuery, search: 'FL12 Audit Course' }, true);
    assert.ok(!satCsv.includes('fl12_secret_anon'));
    assert.ok(!satCsv.includes('EMP-ANON-1'));
    const anonCsvLine = satCsv.split('\r\n').find((line) => line.includes('=SUM(1,2) formula test'));
    assert.equal(anonCsvLine, undefined);

    assert.ok(satCsv.includes("'+cmd_test"));

    const mixedLearner = await db.user.create({
      data: {
        username: 'fl12_mixed',
        email: 'fl12_mixed@test.invalid',
        password: 'h',
        role: 'user',
        orgUnitId: orgUnit.id,
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner', active: true },
        },
      },
    });
    await db.enrollment.create({ data: { userId: mixedLearner.id, courseId: course.id, status: 'ACTIVE' } });
    await db.videoProgress.create({ data: { userId: mixedLearner.id, lessonId: lesson.id, courseId: course.id, completed: true, watchTime: 10 } });
    await reviews.upsertLearnerReview(mixedLearner.id, course.id, {
      rating: 5,
      comment: 'Named review only',
      anonymous: false,
    });
    await surveys.upsertLearnerSurveyResponse(mixedLearner.id, course.id, {
      surveyTemplateId: tpl1.id,
      surveyTemplateRevision: tpl1Rev,
      anonymous: true,
      answers: [
        { questionId: 'q-rate', value: 5 },
        { questionId: 'q-scale', value: 2 },
        { questionId: 'q-choice', value: 'No' },
      ],
    });
    const six = await db.courseSurveyResponse.findMany({
      where: { courseId: course.id, surveyTemplateId: tpl1.id, anonymous: true },
    });
    assert.equal(six.length, 6);
    for (const response of six.slice(0, 5)) {
      await db.courseSurveyResponse.update({
        where: { id: response.id },
        data: { answersJson: [...response.answersJson.filter(a => a.questionId !== 'q-opt'),
          { questionId: 'q-opt', prompt: 'Notes', type: 'TEXT', value: 'private' }] },
      });
    }
    const residual = await surveys.getAdminCourseSurveyReport(course.id, {});
    const optional = residual.questionStats.find(q => q.questionId === 'q-opt');
    assert.equal(optional.suppressed, true);
    assert.equal(optional.answerCount, 1);
    const mixedSat = await reports.report('satisfaction', baseReportQuery, false);
    const mixedNamedRow = mixedSat.items.find((i) => i.username === 'fl12_mixed');
    assert.ok(mixedNamedRow);
    assert.equal(mixedNamedRow.npsScore, 5);
    pass('D12-01: Cohort threshold (4 suppressed vs 5 redacted), small-cell suppression, mixed review/survey isolation verified');

    const childUnit = await db.orgUnit.create({
      data: { code: 'OU-CHILD', nameI18n: { en: 'Child Unit' }, type: 'DEPARTMENT', parentId: orgUnit.id },
    });
    const siblingUnit = await db.orgUnit.create({
      data: { code: 'OU-SIBLING', nameI18n: { en: 'Sibling Unit' }, type: 'DEPARTMENT' },
    });
    const courseViewerRole = await db.role.create({
      data: {
        code: 'COURSE_VIEWER',
        nameI18n: { en: 'Course Viewer' },
        level: 50,
        isSystemAdmin: false,
        permissions: { course: { view: true }, dashboard: { view: true } },
      },
    });
    const scopedMgr = await db.user.create({
      data: {
        username: 'fl12_scoped_mgr',
        email: 'fl12_scoped_mgr@test.invalid',
        password: 'h',
        canAccessConsole: true,
        memberships: { create: { organizationId: 'default-academic', role: 'manager', active: true } },
        userRoles: { create: { roleId: courseViewerRole.id } },
      },
    });
    await db.orgUnit.update({ where: { id: orgUnit.id }, data: { managerUserId: scopedMgr.id } });
    const unscopedActor = await db.user.create({
      data: {
        username: 'fl12_unscoped',
        email: 'fl12_unscoped@test.invalid',
        password: 'h',
        canAccessConsole: true,
        memberships: { create: { organizationId: 'default-academic', role: 'viewer', active: true } },
        userRoles: { create: { roleId: courseViewerRole.id } },
      },
    });
    const siblingUser = await db.user.create({
      data: {
        username: 'fl12_sib_user',
        email: 'fl12_sib_user@test.invalid',
        password: 'h',
        orgUnitId: siblingUnit.id,
        memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
      },
    });
    await db.enrollment.create({ data: { userId: siblingUser.id, courseId: course.id, status: 'ACTIVE' } });
    await db.videoProgress.create({ data: { userId: siblingUser.id, lessonId: lesson.id, courseId: course.id, completed: true, watchTime: 10 } });
    await reviews.upsertLearnerReview(siblingUser.id, course.id, {
      rating: 1,
      comment: 'Sibling unit feedback',
      anonymous: false,
    });

    await expectError(
      () => feedbackScope(db, unscopedActor.id, 'course'),
      403,
      null,
      'empty managed scope rejected for course feedback',
    );
    await expectError(
      () => resultScope(db, unscopedActor.id, 'view', 'dashboard'),
      403,
      null,
      'empty managed scope rejected for dashboard satisfaction',
    );
    const mgrScope = await feedbackScope(db, scopedMgr.id, 'course');
    assert.ok(mgrScope.allowedOrgUnitIds.includes(orgUnit.id));
    assert.ok(mgrScope.allowedOrgUnitIds.includes(childUnit.id));
    assert.ok(!mgrScope.allowedOrgUnitIds.includes(siblingUnit.id));
    const mgrReviews = await reviews.getAdminCourseReviews(course.id, {}, mgrScope);
    assert.equal(mgrReviews.items.some((i) => i.reviewer && i.reviewer.username === 'fl12_sib_user'), false);
    pass('D12-02: Deny-by-default OrgUnit scoping enforced on Course Builder & satisfaction reports');

    const adminCsvHeaders = Reflect.getMetadata('__headers__', AdminOverviewController.prototype.satisfactionCsv) || [];
    const adminJsonHeaders = Reflect.getMetadata('__headers__', AdminOverviewController.prototype.satisfaction) || [];
    const teamCsvHeaders = Reflect.getMetadata('__headers__', TeamCenterController.prototype.satisfactionCsv) || [];
    const teamJsonHeaders = Reflect.getMetadata('__headers__', TeamCenterController.prototype.satisfaction) || [];
    const cbReviewsHeaders = Reflect.getMetadata('__headers__', CourseBuilderController.prototype.courseReviews) || [];
    const cbSurveyHeaders = Reflect.getMetadata('__headers__', CourseBuilderController.prototype.courseSurveyResponses) || [];
    for (const headers of [adminCsvHeaders, adminJsonHeaders, teamCsvHeaders, teamJsonHeaders, cbReviewsHeaders, cbSurveyHeaders]) {
      assert.ok(headers.some((h) => h.name === 'Cache-Control' && h.value === 'private, no-store'));
    }
    pass('All 6 feedback reporting & export endpoints set Cache-Control: private, no-store');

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
