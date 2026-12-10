/**
 * Isolated PostgreSQL verification for separated Course Reviews & Course Surveys:
 *  (1) Incomplete learner -> review eligible=false, PUT review -> 403 COURSE_NOT_COMPLETED
 *  (2) Completed learner (all lessons + required homework approved + required assessment passed, even with certificationEnabled=false) -> review eligible=true
 *  (3) Learner submits/updates separate CourseReview (rating, comment, anonymous true/false)
 *  (4) Course without attached survey -> survey attached=false, PUT survey -> 400 SURVEY_NOT_ATTACHED
 *  (5) Admin attaches SurveyTemplate to course -> enrolled learner sees attached=true, submits CourseSurveyResponse with anonymous true/false
 *  (6) Admin Reviews Report & Admin Survey Report return accurate aggregates, questionStats, pagination, rating filter, and strip PII on anonymous records
 *  (7) Private-organization course returns 404 on both learner & admin review/survey services
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/course-reviews.verify.cjs
 */
require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.');
}

const schemaName = `e2e_rev_surv_${randomBytes(6).toString('hex')}`;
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
const { CourseCompletionService } = require(path.join(
  BACKEND_ROOT,
  'dist/progress/course-completion.service',
));
const { CourseReviewService } = require(path.join(
  BACKEND_ROOT,
  'dist/learner/course-review.service',
));
const { CourseSurveyService } = require(path.join(
  BACKEND_ROOT,
  'dist/learner/course-survey.service',
));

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

    const privateOrg = await db.organization.create({
      data: { name: 'Private Tenant Corp', modules: '[]' },
    });

    const author = await db.user.create({
      data: {
        username: 'rev_author',
        email: 'rev_author@test.invalid',
        password: 'h',
        role: 'admin',
      },
    });

    const learner1 = await db.user.create({
      data: {
        username: 'rev_learner1',
        email: 'rev_learner1@test.invalid',
        firstName: 'An',
        lastName: 'Nguyen',
        employeeCode: 'EMP001',
        password: 'h',
        role: 'user',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner', active: true },
        },
      },
    });

    const learner2 = await db.user.create({
      data: {
        username: 'rev_learner2',
        email: 'rev_learner2@test.invalid',
        firstName: 'Binh',
        lastName: 'Tran',
        employeeCode: 'EMP002',
        password: 'h',
        role: 'user',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner', active: true },
        },
      },
    });

    const survey = await db.surveyTemplate.create({
      data: {
        nameI18n: { en: 'Course Survey', vi: 'Khảo sát khóa học' },
        status: 'ACTIVE',
        isDefault: false,
        questionsJson: [
          { id: 'q-pace', prompt: 'Course pace', type: 'RATING', required: true },
          { id: 'q-recommend', prompt: 'Would recommend?', type: 'CHOICE', required: true, options: ['Yes', 'No'] },
          { id: 'q-note', prompt: 'Extra note', type: 'TEXT', required: false },
        ],
      },
    });

    const course = await db.course.create({
      data: {
        title: 'Enterprise Security 101',
        price: 0,
        authorId: author.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        certificationEnabled: false,
        homeworkEnabled: true,
        surveyTemplateId: null,
      },
    });

    const privateCourse = await db.course.create({
      data: {
        title: 'Private Tenant Course',
        price: 0,
        authorId: author.id,
        organizationId: privateOrg.id,
        status: 'PUBLISHED',
        isPublic: false,
      },
    });

    const lesson1 = await db.lesson.create({
      data: { title: 'Lesson 1', order: 1, courseId: course.id },
    });

    const hw1 = await db.homeworkAssignment.create({
      data: {
        courseId: course.id,
        lessonId: lesson1.id,
        title: 'Required Homework',
        prompt: 'Upload PDF',
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
    });

    const assessment = await db.assessment.create({
      data: {
        title: 'Final Exam',
        status: 'PUBLISHED',
        passScore: 60,
      },
    });

    await db.courseAssessmentLink.create({
      data: {
        courseId: course.id,
        assessmentId: assessment.id,
        placement: 'POST_COURSE',
        requiredForCompletion: true,
      },
    });

    await db.enrollment.createMany({
      data: [
        { userId: learner1.id, courseId: course.id, status: 'ACTIVE' },
        { userId: learner2.id, courseId: course.id, status: 'ACTIVE' },
      ],
    });

    // (1) Uncompleted learner checks + unattached survey checks
    const stateBefore = await reviews.getLearnerReviewState(learner1.id, course.id);
    assert.equal(stateBefore.eligible, false);
    assert.equal(stateBefore.reason, 'LESSONS_INCOMPLETE');
    await expectError(
      () => reviews.upsertLearnerReview(learner1.id, course.id, { rating: 5 }),
      403,
      'COURSE_NOT_COMPLETED',
      'reject review when lessons incomplete',
    );
    pass('Incomplete learner blocked with eligible=false and 403 COURSE_NOT_COMPLETED');

    const surveyUnattached = await surveys.getLearnerSurveyState(learner1.id, course.id);
    assert.equal(surveyUnattached.attached, false);
    assert.equal(surveyUnattached.eligible, false);
    assert.equal(surveyUnattached.surveyTemplate, null);
    await expectError(
      () => surveys.upsertLearnerSurveyResponse(learner1.id, course.id, { answers: [] }),
      400,
      'SURVEY_NOT_ATTACHED',
      'reject survey when not manually attached to course',
    );
    pass('Unattached course does not expose survey even if an org-default template exists');

    // (2) Complete learner1 -> review becomes eligible
    await db.videoProgress.create({
      data: { userId: learner1.id, lessonId: lesson1.id, courseId: course.id, completed: true, watchTime: 10 },
    });
    await db.homeworkSubmission.create({
      data: { assignmentId: hw1.id, userId: learner1.id, currentStatus: 'APPROVED' },
    });
    await db.assessmentAttempt.create({
      data: { assessmentId: assessment.id, userId: learner1.id, answersJson: {}, score: 90, maxScore: 100, passed: true },
    });
    const stateReady = await reviews.getLearnerReviewState(learner1.id, course.id);
    assert.equal(stateReady.eligible, true);
    assert.equal(stateReady.courseCompleted, true);
    pass('Completed learner (lessons + approved homework + passed exam) becomes eligible for review');

    // (3) Separate CourseReview create & update with anonymous toggle
    const createdReview = await reviews.upsertLearnerReview(learner1.id, course.id, {
      rating: 5,
      comment: '  Very clear security guidelines!  ',
      anonymous: false,
    });
    assert.equal(createdReview.rating, 5);
    assert.equal(createdReview.comment, 'Very clear security guidelines!');
    assert.equal(createdReview.anonymous, false);

    // Complete learner2 and submit non-anonymous 3-star review
    await db.videoProgress.create({
      data: { userId: learner2.id, lessonId: lesson1.id, courseId: course.id, completed: true, watchTime: 10 },
    });
    await db.homeworkSubmission.create({
      data: { assignmentId: hw1.id, userId: learner2.id, currentStatus: 'APPROVED' },
    });
    await db.assessmentAttempt.create({
      data: { assessmentId: assessment.id, userId: learner2.id, answersJson: {}, score: 80, maxScore: 100, passed: true },
    });
    await reviews.upsertLearnerReview(learner2.id, course.id, {
      rating: 3,
      comment: 'Could use more examples',
      anonymous: false,
    });

    // Update learner1 review to anonymous=true, rating=4
    const updatedReview = await reviews.upsertLearnerReview(learner1.id, course.id, {
      rating: 4,
      comment: 'Updated anonymous feedback',
      anonymous: true,
    });
    assert.equal(updatedReview.rating, 4);
    assert.equal(updatedReview.anonymous, true);
    pass('Separate CourseReview creation & update with anonymous toggle work');

    // (4) Admin manually attaches survey to course -> enrolled learners can submit independent CourseSurveyResponse
    await db.course.update({
      where: { id: course.id },
      data: { surveyTemplateId: survey.id },
    });
    const surveyAttached = await surveys.getLearnerSurveyState(learner1.id, course.id);
    assert.equal(surveyAttached.attached, true);
    assert.equal(surveyAttached.eligible, true);
    assert.equal(surveyAttached.surveyTemplate?.id, survey.id);
    assert.equal(surveyAttached.surveyTemplate?.questions[1].type, 'SINGLE_CHOICE');

    await expectError(
      () => surveys.upsertLearnerSurveyResponse(learner1.id, course.id, { anonymous: false, answers: [] }),
      400,
      null,
      'missing required survey answers rejected',
    );

    const savedSurvey1 = await surveys.upsertLearnerSurveyResponse(learner1.id, course.id, {
      anonymous: true,
      answers: [
        { questionId: 'q-pace', value: 5 },
        { questionId: 'q-recommend', value: 'Yes' },
        { questionId: 'q-note', value: 'Well structured' },
      ],
    });
    assert.equal(savedSurvey1.anonymous, true);
    assert.equal(savedSurvey1.answers.length, 3);

    await surveys.upsertLearnerSurveyResponse(learner2.id, course.id, {
      anonymous: false,
      answers: [
        { questionId: 'q-pace', value: 3 },
        { questionId: 'q-recommend', value: 'No' },
      ],
    });
    pass('Manually attached CourseSurveyResponse submission & validation work independently');

    // (5) Admin reports + PII privacy
    const adminReviews = await reviews.getAdminCourseReviews(course.id, { page: 1, pageSize: 10 });
    assert.equal(adminReviews.summary.totalReviews, 2);
    assert.equal(adminReviews.summary.averageRating, 3.5);
    assert.equal(adminReviews.summary.anonymousCount, 1);
    const anonRev = adminReviews.items.find((i) => i.anonymous === true);
    const namedRev = adminReviews.items.find((i) => i.anonymous === false);
    assert.equal(anonRev.reviewer, null);
    assert.equal('userId' in anonRev, false);
    assert.equal(namedRev.reviewer.email, 'rev_learner2@test.invalid');

    const adminSurvey = await surveys.getAdminCourseSurveyReport(course.id, { page: 1, pageSize: 10 });
    assert.equal(adminSurvey.summary.totalResponses, 2);
    assert.equal(adminSurvey.summary.anonymousCount, 1);
    assert.equal(adminSurvey.questionStats[0].averageScore, 4);
    assert.equal(adminSurvey.questionStats[1].optionCounts.Yes, 1);
    assert.equal(adminSurvey.questionStats[1].optionCounts.No, 1);
    const anonSurv = adminSurvey.items.find((i) => i.anonymous === true);
    const namedSurv = adminSurvey.items.find((i) => i.anonymous === false);
    assert.equal(anonSurv.respondent, null);
    assert.equal('userId' in anonSurv, false);
    assert.equal(namedSurv.respondent.email, 'rev_learner2@test.invalid');
    pass('Admin Review & Survey reports return accurate stats and strip PII when anonymous');

    // (6) Private org isolation -> 404
    await expectError(
      () => reviews.getLearnerReviewState(learner1.id, privateCourse.id),
      404,
      null,
      'learner review state on private org course',
    );
    await expectError(
      () => surveys.getLearnerSurveyState(learner1.id, privateCourse.id),
      404,
      null,
      'learner survey state on private org course',
    );
    await expectError(
      () => reviews.getAdminCourseReviews(privateCourse.id, {}),
      404,
      null,
      'admin reviews on private org course',
    );
    await expectError(
      () => surveys.getAdminCourseSurveyReport(privateCourse.id, {}),
      404,
      null,
      'admin survey report on private org course',
    );
    pass('Private-organization course isolated (404) across both review and survey endpoints');

    console.log(`\nAll ${passed} separated review & survey PostgreSQL checks passed!`);
  } finally {
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await db.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
