/**
 * Isolated PostgreSQL verification for real-exam grading, answer reveal rules,
 * timeLimitEnabled enforcement, and attempt review endpoint:
 *  (1) Points-based passScore grading on 50-pt (passScore=30) & 200-pt (passScore=150) exams
 *  (2) graded=false passes even with 0 points
 *  (3) answerRevealRule (ALWAYS, AFTER_PASS, AFTER_PERFECT, NEVER) strictly strips
 *      correct / earnedPoints / correctIndices / explanation when revealAnswers=false
 *  (4) getAttemptReview returns authoritative attempt review & enforces user ownership (404)
 *  (5) timeLimitEnabled=false with non-null timeLimitMinutes returns timeLimitMinutes=null
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/assessment-exam-rules.verify.cjs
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
const { CourseCompletionService } = require(path.join(
  BACKEND_ROOT,
  'dist/progress/course-completion.service',
));
const { LearnerWorkService } = require(path.join(
  BACKEND_ROOT,
  'dist/learner/learner-work.service',
));

async function main() {
  const schemaName = `e2e_exam_rules_${randomBytes(6).toString('hex')}`;
  const databaseUrl = schemaUrl(schemaName);
  deployMigrations(databaseUrl);

  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();
  const learnerWork = new LearnerWorkService(db, new CourseCompletionService());

  let checks = 0;
  const pass = (label) => {
    checks++;
    console.log(`  [PASS] ${label}`);
  };

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });

    const admin = await db.user.create({
      data: { username: 'exam_admin', email: 'exam_admin@test.invalid', password: 'h', role: 'admin' },
    });
    const learner = await db.user.create({
      data: { username: 'exam_learner', email: 'exam_learner@test.invalid', password: 'h', role: 'user' },
    });
    const otherLearner = await db.user.create({
      data: { username: 'exam_other', email: 'exam_other@test.invalid', password: 'h', role: 'user' },
    });

    await db.membership.createMany({
      data: [admin, learner, otherLearner].map(({ id }) => ({ userId: id, organizationId: 'default-academic', role: 'learner' })),
    });
    const system = await db.role.findFirstOrThrow({ where: { isSystemAdmin: true } });
    await db.userRole.create({ data: { userId: admin.id, roleId: system.id } });

    const qA = await db.question.create({
      data: {
        type: 'SINGLE_CHOICE',
        prompt: 'Q1',
        optionsJson: ['Wrong', 'Right'],
        correctIndicesJson: [1],
        explanation: 'Q1 explanation',
        createdById: admin.id,
      },
    });
    const qB = await db.question.create({
      data: {
        type: 'BOOLEAN',
        prompt: 'Q2',
        optionsJson: ['True', 'False'],
        correctIndicesJson: [0],
        explanation: 'Q2 explanation',
        createdById: admin.id,
      },
    });

    // (1) 50-point exam with passScore=30 (20 pts = 40% FAILS; 30 pts = 60% PASSES)
    const exam50 = await db.assessment.create({
      data: {
        title: '50-pt Exam',
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        graded: true,
        passScore: 30,
        answerRevealRule: 'AFTER_PASS',
        allowRetake: true,
        timeLimitEnabled: false,
        timeLimitMinutes: 45, // stale value when disabled
        createdById: admin.id,
        questions: {
          create: [
            { questionId: qA.id, order: 0, points: 20 },
            { questionId: qB.id, order: 1, points: 30 },
          ],
        },
        assignments: {
          create: {
            targetType: 'INDIVIDUAL',
            userIds: [learner.id],
            createdById: admin.id,
          },
        },
      },
    });

    const fail50 = await learnerWork.submitAssessment(learner.id, exam50.id, {
      answers: { [qA.id]: [1], [qB.id]: [1] }, // 20/50
    });
    assert.equal(fail50.score, 20);
    assert.equal(fail50.maxScore, 50);
    assert.equal(fail50.percent, 40);
    assert.equal(fail50.passed, false);
    assert.equal(fail50.revealAnswers, false);
    for (const r of fail50.results) {
      assert.equal(r.correct, undefined);
      assert.equal(r.earnedPoints, undefined);
      assert.equal(r.correctIndices, undefined);
      assert.equal(r.explanation, undefined);
    }

    const pass50 = await learnerWork.submitAssessment(learner.id, exam50.id, {
      answers: { [qA.id]: [0], [qB.id]: [0] }, // 30/50
    });
    assert.equal(pass50.score, 30);
    assert.equal(pass50.passed, true);
    assert.equal(pass50.revealAnswers, true);
    assert.equal(pass50.results[0].correct, false);
    assert.equal(pass50.results[1].correct, true);
    assert.equal(pass50.results[1].earnedPoints, 30);
    assert.deepEqual(pass50.results[1].correctIndices, [0]);
    assert.equal(pass50.results[1].explanation, 'Q2 explanation');
    pass('(1) 50-pt exam grades by points (20 < 30 fails, 30 >= 30 passes) & strips/reveals AFTER_PASS');

    // (2) 200-point exam with passScore=150 (140 pts = 70% FAILS; 200 pts PASSES)
    const exam200 = await db.assessment.create({
      data: {
        title: '200-pt Exam',
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        graded: true,
        passScore: 150,
        answerRevealRule: 'AFTER_PERFECT',
        allowRetake: true,
        createdById: admin.id,
        questions: {
          create: [
            { questionId: qA.id, order: 0, points: 140 },
            { questionId: qB.id, order: 1, points: 60 },
          ],
        },
      },
    });
    const fail200 = await learnerWork.submitAssessment(learner.id, exam200.id, {
      answers: { [qA.id]: [1], [qB.id]: [1] }, // 140/200 = 70% (< 150 pts)
    });
    assert.equal(fail200.score, 140);
    assert.equal(fail200.passed, false);
    assert.equal(fail200.revealAnswers, false);
    pass('(2) 200-pt exam with passScore=150 fails at 140 pts (even though 140 < 150 & percent=70)');

    for (const [first, second, full, expected] of [[9999, 1, false, false], [0, 0, true, false], [0.1, 0.2, true, true]]) {
      const exam = await db.assessment.create({
        data: {
          title: 'Perfect boundary', status: 'PUBLISHED', answerRevealRule: 'AFTER_PERFECT',
          passScore: 0, questions: { create: [
            { questionId: qA.id, order: 0, points: first },
            { questionId: qB.id, order: 1, points: second },
          ] },
        },
      });
      const result = await learnerWork.submitAssessment(learner.id, exam.id, {
        answers: { [qA.id]: [1], [qB.id]: full ? [0] : [] },
      });
      const review = await learnerWork.getAttemptReview(learner.id, exam.id, result.attemptId);
      const lobby = await learnerWork.getAssessmentForLearner(learner.id, exam.id);
      for (const response of [result, review, lobby.attempts[0]]) {
        assert.equal(response.percent, 100);
        assert.equal(response.revealAnswers, expected);
        for (const item of response.results ?? [])
          for (const key of ['correct', 'earnedPoints', 'correctIndices', 'explanation'])
            assert.equal(Object.hasOwn(item, key), expected);
      }
    }
    pass('Strict perfect eligibility on submission, review and lobby');
    const multi = await db.question.create({
      data: { type: 'MULTIPLE_CHOICE', prompt: 'Pick both', optionsJson: ['A', 'B', 'C'], correctIndicesJson: [0, 2] },
    });
    const multiExam = await db.assessment.create({
      data: { title: 'Multiple', status: 'PUBLISHED', passScore: 2,
        questions: { create: { questionId: multi.id, order: 1, points: 2 } } },
    });
    for (const [indices, points] of [[[2], 0], [[2, 0], 2]]) {
      const result = await learnerWork.submitAssessment(learner.id, multiExam.id, { answers: { [multi.id]: indices } });
      assert.equal(result.score, points);
    }
    await assert.rejects(learnerWork.submitAssessment(learner.id, multiExam.id, {
      answers: { [multi.id]: [0, 2, 2] },
    }), error => error.status === 400);
    await db.question.update({ where: { id: multi.id }, data: { correctIndicesJson: [5] } });
    await assert.rejects(learnerWork.submitAssessment(learner.id, multiExam.id, { answers: {} }),
      error => error.status === 403);
    pass('Exact multiple choice and invalid key rejection');

    // (3) graded=false passes with 0 pts + NEVER hides answers even at 100% + ALWAYS reveals at 0%
    const ungradedNever = await db.assessment.create({
      data: {
        title: 'Ungraded Never',
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        graded: false,
        passScore: 10,
        answerRevealRule: 'NEVER',
        allowRetake: true,
        createdById: admin.id,
        questions: { create: [{ questionId: qA.id, order: 0, points: 10 }] },
      },
    });
    const ungradedRes = await learnerWork.submitAssessment(learner.id, ungradedNever.id, {
      answers: { [qA.id]: [0] }, // 0/10
    });
    assert.equal(ungradedRes.passed, true);
    assert.equal(ungradedRes.revealAnswers, false);
    assert.equal(ungradedRes.results[0].correct, undefined);
    assert.equal(ungradedRes.results[0].correctIndices, undefined);

    const alwaysReveal = await db.assessment.create({
      data: {
        title: 'Always Reveal',
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        graded: true,
        passScore: 10,
        answerRevealRule: 'ALWAYS',
        allowRetake: true,
        createdById: admin.id,
        questions: { create: [{ questionId: qA.id, order: 0, points: 10 }] },
      },
    });
    const alwaysRes = await learnerWork.submitAssessment(learner.id, alwaysReveal.id, {
      answers: { [qA.id]: [0] }, // 0/10 fails, yet ALWAYS reveals
    });
    assert.equal(alwaysRes.passed, false);
    assert.equal(alwaysRes.revealAnswers, true);
    assert.equal(alwaysRes.results[0].correct, false);
    assert.deepEqual(alwaysRes.results[0].correctIndices, [1]);
    pass('(3) graded=false passes at 0 pts; NEVER & ALWAYS answerRevealRule enforced');

    // (4) getAttemptReview returns stored attempt & rejects non-owner with 404
    const reviewFail = await learnerWork.getAttemptReview(learner.id, exam50.id, fail50.attemptId);
    assert.equal(reviewFail.attemptId, fail50.attemptId);
    assert.equal(reviewFail.revealAnswers, false);
    assert.equal(reviewFail.results[0].correct, undefined);

    const reviewPass = await learnerWork.getAttemptReview(learner.id, exam50.id, pass50.attemptId);
    assert.equal(reviewPass.attemptId, pass50.attemptId);
    assert.equal(reviewPass.revealAnswers, true);
    assert.equal(reviewPass.results[1].correct, true);

    let notFoundErr = null;
    try {
      await learnerWork.getAttemptReview(otherLearner.id, exam50.id, pass50.attemptId);
    } catch (err) {
      notFoundErr = err;
    }
    assert.ok(notFoundErr && notFoundErr.status === 404);
    pass('(4) getAttemptReview matches answerRevealRule and rejects other users (404)');

    // (5) timeLimitEnabled=false returns timeLimitMinutes=null + totalPoints present
    const detail = await learnerWork.getAssessmentForLearner(learner.id, exam50.id);
    assert.equal(detail.timeLimitEnabled, false);
    assert.equal(detail.timeLimitMinutes, null);
    assert.equal(detail.totalPoints, 50);

    const list = await learnerWork.listAssessments(learner.id, {});
    const row50 = list.items.find((i) => i.id === exam50.id);
    assert.ok(row50);
    assert.equal(row50.timeLimitMinutes, null);
    assert.equal(row50.totalPoints, 50);
    pass('(5) timeLimitEnabled=false exposes timeLimitMinutes=null and totalPoints=50');

    console.log(`\nALL ${checks} ASSESSMENT EXAM RULES CHECKS PASSED`);
  } finally {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
