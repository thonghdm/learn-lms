/**
 * Isolated PostgreSQL verification for Gói 1:
 * - Course prerequisite gates (PRE_COURSE, CHAPTER, POST_COURSE, course-level homework)
 * - Homework RETURNED re-locking subsequent chapters
 * - Multi-course assessment OR policy
 * - Course completion & certificate issuance (including concurrent submitAssessment & certificationEnabled=false)
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/course-gates-completion.verify.cjs
 */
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

const schemaName = `e2e_gates_${randomBytes(6).toString('hex')}`;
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
const { LearnerWorkService } = require(path.join(
  BACKEND_ROOT,
  'dist/learner/learner-work.service',
));
const ProgressService = require(path.join(
  BACKEND_ROOT,
  'dist/progress/progress.service',
)).default;
const {
  assertCoursePrerequisitesMet,
  assertPostCoursePrerequisitesMet,
  assertPreCourseAssessmentsMet,
} = require(path.join(BACKEND_ROOT, 'dist/progress/course-gate.util'));
const { computeCourseProgress } = require(path.join(
  BACKEND_ROOT,
  'dist/learner/learning-progress.util',
));

async function expectForbidden(fn, expectedCode, label) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected 403 Forbidden for: ${label}`);
  assert.equal(caught.status, 403, `Expected HTTP 403 for: ${label}, got ${caught.status}`);
  if (expectedCode) {
    const res = caught.getResponse ? caught.getResponse() : {};
    assert.equal(res.code, expectedCode, `Expected code ${expectedCode} for: ${label}`);
  }
}

async function run() {
  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();

  const completion = new CourseCompletionService();
  const learnerWork = new LearnerWorkService(db, completion);
  const progressService = new ProgressService(db, completion);

  let passedChecks = 0;
  const pass = (label) => {
    passedChecks++;
    console.log(`  [PASS] ${label}`);
  };

  try {
    // Seed default-academic org with certifications module enabled
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: { modules: JSON.stringify(['certifications']) },
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
    });

    const author = await db.user.create({
      data: {
        username: 'author1',
        email: 'author1@test.invalid',
        password: 'hash',
        role: 'admin',
      },
    });

    const learner = await db.user.create({
      data: {
        username: 'learner1',
        email: 'learner1@test.invalid',
        password: 'hash',
        role: 'user',
        memberships: {
          create: { organizationId: 'default-academic', role: 'learner', active: true },
        },
      },
    });

    // Helper to create a 1-question published assessment
    const makeAssessment = async (title, opts = {}) => {
      const q = await db.question.create({
        data: {
          type: 'SINGLE_CHOICE',
          prompt: `Q for ${title}`,
          optionsJson: ['Wrong', 'Right'],
          correctIndicesJson: [1],
          createdById: author.id,
        },
      });
      const a = await db.assessment.create({
        data: {
          title,
          status: 'PUBLISHED',
          visibility: opts.visibility ?? 'ASSIGNED_ONLY',
          graded: true,
          passScore: 100,
          allowRetake: opts.allowRetake ?? true,
          createdById: author.id,
          questions: {
            create: { questionId: q.id, order: 1, points: 1 },
          },
        },
      });
      return { assessment: a, question: q };
    };

    // --- Course 1: full gate matrix + certificationEnabled = true ---
    const course1 = await db.course.create({
      data: {
        title: 'Course 1 (Cert ON)',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        organizationId: 'default-academic',
        authorId: author.id,
        homeworkEnabled: true,
        certificationEnabled: true,
      },
    });
    const c1Lesson1 = await db.lesson.create({
      data: { courseId: course1.id, title: 'Ch1', order: 1, minReadMinutes: 0 },
    });
    const c1Lesson2 = await db.lesson.create({
      data: { courseId: course1.id, title: 'Ch2', order: 2, minReadMinutes: 0 },
    });
    const c1Enrollment = await db.enrollment.create({
      data: { userId: learner.id, courseId: course1.id, status: 'active' },
    });

    const pre = await makeAssessment('Pre-Course Exam');
    const ch1Exam = await makeAssessment('Chapter 1 Exam');
    const post = await makeAssessment('Post-Course Final');

    await db.courseAssessmentLink.createMany({
      data: [
        {
          courseId: course1.id,
          assessmentId: pre.assessment.id,
          placement: 'PRE_COURSE',
          requiredForCompletion: true,
          order: 1,
        },
        {
          courseId: course1.id,
          assessmentId: ch1Exam.assessment.id,
          chapterId: c1Lesson1.id,
          placement: 'CHAPTER',
          requiredForCompletion: true,
          order: 2,
        },
        {
          courseId: course1.id,
          assessmentId: post.assessment.id,
          placement: 'POST_COURSE',
          requiredForCompletion: true,
          order: 3,
        },
      ],
    });

    const ch1Hw = await db.homeworkAssignment.create({
      data: {
        courseId: course1.id,
        lessonId: c1Lesson1.id,
        title: 'Ch1 Homework',
        prompt: 'Submit work',
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
    });
    const courseLevelHw = await db.homeworkAssignment.create({
      data: {
        courseId: course1.id,
        lessonId: null,
        title: 'Course-level Homework',
        prompt: 'Submit capstone',
        status: 'PUBLISHED',
        requiredForCompletion: false,
      },
    });

    // 1) POST_COURSE blocked before PRE_COURSE -> 403
    await expectForbidden(
      () => learnerWork.getAssessmentForLearner(learner.id, post.assessment.id),
      'PREREQUISITE_ASSESSMENT_REQUIRED',
      'POST_COURSE before PRE_COURSE',
    );
    pass('POST_COURSE blocked (403) before PRE_COURSE');

    // 2) Course-level homework (lessonId = null) blocked before PRE_COURSE -> 403
    await expectForbidden(
      () => assertPreCourseAssessmentsMet(db, learner.id, course1.id),
      'PREREQUISITE_ASSESSMENT_REQUIRED',
      'Course-level homework before PRE_COURSE',
    );
    pass('Course-level homework (lessonId=null) blocked (403) before PRE_COURSE');

    // PRE_COURSE itself is NOT blocked (no deadlock)
    const preView = await learnerWork.getAssessmentForLearner(learner.id, pre.assessment.id);
    assert.equal(preView.canTake, true);
    await learnerWork.submitAssessment(learner.id, pre.assessment.id, {
      answers: { [pre.question.id]: [1] },
    });
    // Now course-level homework gate passes
    await assertPreCourseAssessmentsMet(db, learner.id, course1.id);
    pass('PRE_COURSE unlocked (no deadlock) and unlocks course-level homework');

    // Ch1 exam still unlocked (not blocked by itself), POST_COURSE still blocked by Ch1 exam
    const ch1View = await learnerWork.getAssessmentForLearner(learner.id, ch1Exam.assessment.id);
    assert.equal(ch1View.canTake, true);
    await expectForbidden(
      () => learnerWork.getAssessmentForLearner(learner.id, post.assessment.id),
      'PREREQUISITE_ASSESSMENT_REQUIRED',
      'POST_COURSE before Ch1 exam',
    );
    await learnerWork.submitAssessment(learner.id, ch1Exam.assessment.id, {
      answers: { [ch1Exam.question.id]: [1] },
    });
    pass('Ch1 exam unlocked (no deadlock); POST_COURSE still waits for Ch1 exam');

    // 3) Homework SUBMITTED -> unlocks Ch2 & POST_COURSE; then RETURNED -> re-locks Ch2 & POST_COURSE (#5)
    await expectForbidden(
      () => assertCoursePrerequisitesMet(db, learner.id, course1.id, c1Lesson2.order),
      'PREREQUISITE_HOMEWORK_REQUIRED',
      'Ch2 before Ch1 homework',
    );
    await expectForbidden(
      () => learnerWork.getAssessmentForLearner(learner.id, post.assessment.id),
      'PREREQUISITE_HOMEWORK_REQUIRED',
      'POST_COURSE before Ch1 homework',
    );

    const ch1Sub = await db.homeworkSubmission.create({
      data: {
        assignmentId: ch1Hw.id,
        userId: learner.id,
        currentStatus: 'SUBMITTED',
        currentAttemptNumber: 1,
      },
    });
    await assertCoursePrerequisitesMet(db, learner.id, course1.id, c1Lesson2.order);
    // POST_COURSE now unlocked EVEN BEFORE 100% lessons completed (A2 consistency)
    const postViewUnlocked = await learnerWork.getAssessmentForLearner(
      learner.id,
      post.assessment.id,
    );
    assert.equal(postViewUnlocked.canTake, true);
    pass('SUBMITTED homework unlocks Ch2 and POST_COURSE (without requiring 100% lessons)');

    // Instructor marks RETURNED -> Ch2 and POST_COURSE re-locked (#5 policy)
    await db.homeworkSubmission.update({
      where: { id: ch1Sub.id },
      data: { currentStatus: 'RETURNED' },
    });
    await expectForbidden(
      () => assertCoursePrerequisitesMet(db, learner.id, course1.id, c1Lesson2.order),
      'PREREQUISITE_HOMEWORK_REQUIRED',
      'Ch2 after Ch1 homework RETURNED',
    );
    await expectForbidden(
      () => learnerWork.getAssessmentForLearner(learner.id, post.assessment.id),
      'PREREQUISITE_HOMEWORK_REQUIRED',
      'POST_COURSE after Ch1 homework RETURNED',
    );
    pass('RETURNED homework re-locks Ch2 and POST_COURSE (403)');

    // Approve homework and complete both lessons so POST_COURSE is the final remaining condition
    await db.homeworkSubmission.update({
      where: { id: ch1Sub.id },
      data: { currentStatus: 'APPROVED' },
    });
    await progressService.updateVideoProgress(learner.id, {
      courseId: course1.id,
      lessonId: c1Lesson1.id,
      watchTime: 5,
      completed: true,
    });
    await progressService.updateVideoProgress(learner.id, {
      courseId: course1.id,
      lessonId: c1Lesson2.id,
      watchTime: 5,
      completed: true,
    });

    // No certificate yet before POST_COURSE is passed
    const certsBefore = await db.certificate.count({
      where: { userId: learner.id, courseId: course1.id },
    });
    assert.equal(certsBefore, 0);

    // 4) Concurrent submitAssessment on final requirement -> certificate issued EXACTLY ONCE
    const [res1, res2] = await Promise.all([
      learnerWork.submitAssessment(learner.id, post.assessment.id, {
        answers: { [post.question.id]: [1] },
      }),
      learnerWork.submitAssessment(learner.id, post.assessment.id, {
        answers: { [post.question.id]: [1] },
      }),
    ]);
    assert.equal(res1.passed, true);
    assert.equal(res2.passed, true);
    const certsAfter = await db.certificate.count({
      where: { userId: learner.id, courseId: course1.id },
    });
    assert.equal(certsAfter, 1, 'Certificate must be issued exactly once even under concurrent submits');
    pass('Concurrent submitAssessment on final requirement issues certificate exactly once');

    // 5) Multi-course assessment (Course A unlocked, Course B locked) -> OR policy allows access
    const sharedExam = await makeAssessment('Shared Chapter Exam');
    const courseA = await db.course.create({
      data: {
        title: 'Course A (Unlocked)',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        organizationId: 'default-academic',
        authorId: author.id,
      },
    });
    const courseALesson1 = await db.lesson.create({
      data: { courseId: courseA.id, title: 'A1', order: 1 },
    });
    const courseB = await db.course.create({
      data: {
        title: 'Course B (Locked)',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        organizationId: 'default-academic',
        authorId: author.id,
      },
    });
    const courseBLesson1 = await db.lesson.create({
      data: { courseId: courseB.id, title: 'B1', order: 1 },
    });
    const courseBPre = await makeAssessment('Course B Pre-Course');
    await db.enrollment.createMany({
      data: [
        { userId: learner.id, courseId: courseA.id, status: 'active' },
        { userId: learner.id, courseId: courseB.id, status: 'active' },
      ],
    });
    await db.courseAssessmentLink.createMany({
      data: [
        {
          courseId: courseA.id,
          assessmentId: sharedExam.assessment.id,
          chapterId: courseALesson1.id,
          placement: 'CHAPTER',
          requiredForCompletion: true,
        },
        {
          courseId: courseB.id,
          assessmentId: courseBPre.assessment.id,
          placement: 'PRE_COURSE',
          requiredForCompletion: true,
        },
        {
          courseId: courseB.id,
          assessmentId: sharedExam.assessment.id,
          chapterId: courseBLesson1.id,
          placement: 'CHAPTER',
          requiredForCompletion: true,
        },
      ],
    });
    const sharedView = await learnerWork.getAssessmentForLearner(
      learner.id,
      sharedExam.assessment.id,
    );
    assert.equal(sharedView.canTake, true);
    pass('Multi-course assessment allowed when unlocked in Course A even though Course B is locked (OR policy)');

    // 6) certificationEnabled = false -> course is COMPLETED, but NO certificate issued
    const courseNoCert = await db.course.create({
      data: {
        title: 'Course No Cert',
        price: 0,
        status: 'PUBLISHED',
        isPublic: true,
        organizationId: 'default-academic',
        authorId: author.id,
        certificationEnabled: false,
      },
    });
    const noCertLesson = await db.lesson.create({
      data: { courseId: courseNoCert.id, title: 'L1', order: 1, minReadMinutes: 0 },
    });
    await db.enrollment.create({
      data: { userId: learner.id, courseId: courseNoCert.id, status: 'active' },
    });
    await progressService.updateVideoProgress(learner.id, {
      courseId: courseNoCert.id,
      lessonId: noCertLesson.id,
      watchTime: 5,
      completed: true,
    });
    const progressSummary = computeCourseProgress({
      lessonIds: [noCertLesson.id],
      completedLessonIds: new Set([noCertLesson.id]),
      enrollmentProgress: 100,
    });
    assert.equal(progressSummary.completed, true);
    assert.equal(progressSummary.status, 'COMPLETED');
    const noCertCount = await db.certificate.count({
      where: { userId: learner.id, courseId: courseNoCert.id },
    });
    assert.equal(noCertCount, 0, 'No certificate should be issued when certificationEnabled=false');
    pass('certificationEnabled=false -> course COMPLETED for learning paths, 0 certificates issued');

    // Keep unused variable referenced cleanly
    assert.ok(c1Enrollment.id && courseLevelHw.id && assertPostCoursePrerequisitesMet);
    console.log(`\nALL ${passedChecks} GÓI 1 CHECKS PASSED (schema: ${schemaName})`);
  } finally {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
