# Release B — Wave B3–B4 Consolidated Backend Report

**Branch:** `refactor/release-b-deep-architecture`  
**Starting Baseline:** `ba9ae1b54fc33c88fd3482bed271ac69c73881b2`  
**Commits:**
- **B3 (`LearnerWorkService`):** `a9fe1ab`
- **B4 (`HomeworkService`):** `d51f03d`
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`  
**Status:** **WAVE B3–B4 — DONE / READY FOR REVIEW** (B5–B6 not started)

---

## 1. Sub-Wave Records

### Wave B3 — `LearnerWorkService` (`a9fe1ab`)

- **Changed files:**
  - [`backend/src/learner/learner-work.service.ts`](../../../backend/src/learner/learner-work.service.ts)
  - [`backend/src/learner/assessment-visibility-policy.ts`](../../../backend/src/learner/assessment-visibility-policy.ts) (new)
  - [`backend/src/learner/assessment-visibility-policy.spec.ts`](../../../backend/src/learner/assessment-visibility-policy.spec.ts) (new, test)
  - [`backend/src/learner/assessment-grading.ts`](../../../backend/src/learner/assessment-grading.ts) (new)
  - [`backend/src/learner/assessment-grading.spec.ts`](../../../backend/src/learner/assessment-grading.spec.ts) (new, test)
- **Moved responsibilities:**
  - `assessment-visibility-policy.ts`: `buildOrgUnitAncestorIds` (cycle-safe ancestor chain), `isAssessmentTargetMatch`, `resolveAssessmentDueAt`, `isAssessmentSessionActive` (`TIMED`/`UNTIMED`), `shouldRevealAnswers` (`ALWAYS`/`AFTER_PASS`/`AFTER_PERFECT` with exact `Decimal` equality/`NEVER`), `projectAssessmentListEntry`, `projectAssessmentDetail`, and `projectLegacyAttemptReview`.
  - `assessment-grading.ts`: `normalizeAnswerIndices`, `scoreAssessmentAttempt` (exact `Prisma.Decimal` scoring & pass threshold), `formatResultItems`, and `projectAttemptReview` (enforcing `stricterRevealRule`).
- **Preserved contracts:** All 3 `$transaction` owners (`ensureAssessmentVersion`, `startAssessment`, `submitAssessment`), lock ordering (`assessment-structure` shared lock -> `assessment-timer` exclusive lock), `P2034` conflict handling, `TIMED`/`UNTIMED` `AssessmentTimer` semantics, immutable `AssessmentVersion`, historical attempts (`versionId IS NULL` legacy summary), attempt limits & `additionalAttemptsGranted`, prerequisite gates, and `CourseCompletionService.reconcileEnrollment`.
- **Before/after LOC & complexity (AST decision sites):**
  - `learner-work.service.ts`: `1,520 -> 1,144` LOC (`252 -> 156` decision sites)
  - `assessment-visibility-policy.ts`: `0 -> 490` LOC (`0 -> 69` decision sites)
  - `assessment-grading.ts`: `0 -> 161` LOC (`0 -> 9` decision sites)
  - Unit tests: `+378` LOC (`255 + 123`)

### Wave B4 — `HomeworkService` (`d51f03d`)

- **Changed files:**
  - [`backend/src/homework/homework.service.ts`](../../../backend/src/homework/homework.service.ts)
  - [`backend/src/homework/homework-review-policy.ts`](../../../backend/src/homework/homework-review-policy.ts) (new)
  - [`backend/src/homework/homework-review-policy.spec.ts`](../../../backend/src/homework/homework-review-policy.spec.ts) (new, test)
  - [`backend/src/homework/homework-file-retention.ts`](../../../backend/src/homework/homework-file-retention.ts) (new)
  - [`backend/src/homework/homework-file-retention.spec.ts`](../../../backend/src/homework/homework-file-retention.spec.ts) (new, test)
  - [`backend/src/homework/homework-submission-validator.ts`](../../../backend/src/homework/homework-submission-validator.ts) (new)
- **Moved responsibilities:**
  - `homework-review-policy.ts`: `assertReviewableSubmissionState`, `computeReviewResubmitDueAt`, `assertGrantAttemptsAllowed`, `assertFutureResubmitDeadline`, `assertReopenSubmissionAllowed`, and `assertExtendDeadlineAllowed`.
  - `homework-file-retention.ts`: `ACTIVE_PURGE_STATUSES`, `isAmbiguousTransactionOutcome` (`commitPending` and transient PG/network error codes preserving `COMMIT_OUTCOME_UNCERTAIN`), `isPurgePending`, `isSubmissionPurgePending`, `isAttachmentPurgePending`, `removeUnreferencedStoredFile` (6-table reference count guard), and `cleanupUploadOnError`.
  - `homework-submission-validator.ts`: `dateValue`, `sameDate`, `hideAssignmentContent`, `assertValidSchedule`, `validateCourseLesson`, `validateCourseGraders`, `loadLearnerCourse`, and `assertCanSubmitHomework`.
- **Preserved contracts:** All 7 `$transaction` owners (`submit`, `reviewSubmission`, `reopenSubmission`, `extendSubmissionDeadline`, `grantAttempts`, `deleteSubmission`, `updateLegacySettings`), `Idempotency-Key` (`HOMEWORK_SUBMIT`) replay & `409` payload conflict detection, `revision` optimistic concurrency, grader `OrgUnit` scope, post-commit file cleanup & `COMMIT_OUTCOME_UNCERTAIN` protection, and `CourseCompletionService.reconcileEnrollment` / certificate issuance. Kept `private assertCanSubmit(...)` delegation on `HomeworkService` for compatibility with `homework-file-safety.spec.ts`.
- **Before/after LOC & complexity (AST decision sites):**
  - `homework.service.ts`: `2,806 -> 2,576` LOC (`361 -> 302` decision sites)
  - `homework-review-policy.ts`: `0 -> 111` LOC (`0 -> 19` decision sites)
  - `homework-file-retention.ts`: `0 -> 141` LOC (`0 -> 15` decision sites)
  - `homework-submission-validator.ts`: `0 -> 163` LOC (`0 -> 23` decision sites)
  - Unit tests: `+195` LOC (`116 + 79`)

---

## 2. Combined LOC & Complexity Summary

| Metric | Before | After | Delta |
|---|---:|---:|---:|
| Production LOC (B3 + B4) | `4,326` | `4,786` | `+460` (`LearnerWorkService` `-376`, `HomeworkService` `-230`) |
| Test LOC added | `0` | `573` | `+573` (`4` new unit spec files) |
| AST Decision Sites (B3 + B4) | `613` | `593` | `-20` (`LearnerWorkService` `-96`, `HomeworkService` `-59`) |

---

## 3. Cumulative Verification Ledger

| Check | Command / Scope | Result | Status |
|---|---|---|---|
| Backend TypeScript | `pnpm --dir backend exec tsc --noEmit` | Exit `0` | **PASS** |
| Backend Nest build | `pnpm --filter lets-learn build` | Exit `0` | **PASS** |
| Changed-file ESLint | `11` B3–B4 files (`src/learner/*`, `src/homework/*`) | `0` errors, `0` warnings | **PASS** |
| Backend unit tests | `9` suites (`assessment-visibility-policy`, `assessment-grading`, `homework-review-policy`, `homework-file-retention`, `submission-csv-rows`, `homework-file-policy`, `homework-file-safety`, `homework-access`, `homework-zip`) | `9/9` suites, `34/34` tests | **PASS** |
| Isolated PG16 E2E (`127.0.0.1:55453`, temp `MEDIA_LOCAL_DIR`) | `gate3-learning-data-integrity`, `homework`, `lesson-fl06`, `gate4-offline-attendance-completion` | `4/4` suites, `28/28` tests | **PASS** |
| Targeted live full-stack checks (`127.0.0.1:3311` + `127.0.0.1:3173`, isolated PG16 schema) | Untimed start/resume/submit, Timed start/resume/expiry (`403`), Lesson `watchTime` persistence & completion, Homework BFF submit + backend `Idempotency-Key` replay + Admin `APPROVED` review + course completion & certificate issuance | `4/4` live checks | **PASS** |
| Storage isolation | `git status --short backend/uploads` | `0` delta (`COUNT=0`) | **PASS** |

---

## 4. Remaining Limitations & Findings

- **Frontend BFF `Idempotency-Key` header forwarding gap (observed during live check):** `frontend/app/api/bff/[...path]/route.ts` does not include `idempotency-key` in `FORWARDED_REQUEST_HEADERS`, so browser calls to `/api/bff/courses/:id/homework/assignments/:assignmentId/submissions` do not forward `Idempotency-Key` to the backend. Backend `Idempotency-Key` replay was verified directly against `POST /courses/:id/homework/assignments/:assignmentId/submissions` and in `gate3-learning-data-integrity.e2e-spec.ts`. Frontend files were not modified per B3–B4 guardrails; logged in [`OPEN-RISKS.md`](OPEN-RISKS.md).
- **Frontend & B2E:** Unchanged frontend code was not rebuilt; Playwright UI checks for B2E (`fl06-player`, `fl08-exam`) were supplemented by live full-stack verification of lesson progress persistence, exam start/resume/submit/expiry, and homework submission/review.
- **Unrelated suites:** 50k assignment scale suites and B5–B8 were not run in this batch.

---

## 5. Cross-Flow Documentation Updates

- [`docs/PROJECT_OVERVIEW.md`](../../PROJECT_OVERVIEW.md)
- [`docs/flows/FL-07-homework.md`](../../flows/FL-07-homework.md)
- [`docs/flows/FL-08-assessment.md`](../../flows/FL-08-assessment.md)
- [`docs/refactoring/release-b/MASTER-PLAN.md`](MASTER-PLAN.md)
- [`docs/refactoring/release-b/ACCEPTANCE-MATRIX.md`](ACCEPTANCE-MATRIX.md)
- [`docs/refactoring/release-b/OPEN-RISKS.md`](OPEN-RISKS.md)
