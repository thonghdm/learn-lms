# Gate 4 Reduced-Scope Design: Offline Attendance Completion (`M07` / `M08` / `BIZ-05`) & FL-17 Compatibility (`M19`)

- **Date:** 2026-12-18
- **Baseline:** `c5db502e8600b95eb581a39d0b7d06a6f81b97db` (frozen Gate 3)
- **Branch:** `feat/gate-4-offline-attendance-completion`
- **Status:** `APPROVED & IMPLEMENTED`

---

## 1. Intent & Scope

Enable attendance-based course completion for `OFFLINE` courses (`M07` / `M08` under approved `BIZ-05`), including pure offline courses that have `0` lessons, while keeping a single authoritative completion contract across all learner, admin, reporting, certificate, and FL-17 surfaces (`M19`).

### In Scope
- `M07` / `M08` (`BIZ-05`):
  - Allow `requireAttendanceForCompletion: true` on `OFFLINE` courses (create, update, duplicate, course builder UI in `vi` / `zh-TW` / `en`).
  - Keep `requireAttendanceForCompletion: true` rejected (`400`) on `ONLINE` courses.
  - Define and enforce qualifying attendance across at least one non-cancelled `OfflineSession` of the course.
  - Combine attendance, configured lessons (when `totalLessons > 0`), required homework, and required assessments with **AND** logic; allow `totalLessons === 0` only when `deliveryMode === 'OFFLINE' && requireAttendanceForCompletion === true`.
  - Automatically call `CourseCompletionService.reconcileEnrollment` when qualifying attendance is recorded: `TeamAttendanceService.manual` stages certificate assets before opening a single transaction with `Enrollment FOR UPDATE` -> `OfflineSession FOR UPDATE`, while `LearnerAttendanceService.submit` uses a two-transaction boundary (TX1 locks `OfflineSession FOR UPDATE` and commits attendance/signature; TX2 stages certificate assets outside locks and runs `reconcileEnrollmentByUserCourse` under `Enrollment FOR UPDATE`, backed by `CourseCompletionService.recoverPendingAttendanceCompletions` for automatic, durable, idempotent recovery if TX2 fails or crashes without requiring learner re-checkout).
  - Align `computeCourseProgress`, `CourseCompletionService`, `CourseProgressBatchService` (both `evaluateEnrollments` and `canonicalCompletedEnrollmentSql`), `EnrollmentsService`, `LearnerCatalogService`, `LearnerDashboardService`, and `AdminOverviewService` / Team Center reports on the same completion predicate.
- `M19`:
  - Verify existing FL-17 V2 protections (`Smart Revoke`, `EnrollmentsService.unenroll`, `EnrollmentTargetsService`, `AssignmentOperationsService`) remain intact and compatible with attendance-based completion without reopening FL-17 architecture.

### Deferred / Out of Scope (`DEFERRED_APPROVED`)
- `M15` (`BIZ-07`): Course Versioning and explicit retraining — deferred post-Go-Live; preserve `D16-03` structural lock, `D16-04` duplication, and archive.
- `M14` (`BIZ-10`): Survey Template Versioning — deferred post-Go-Live; preserve `D12-01`..`D12-04`.
- All AI-related features (`FL-26`, `M26`, AI portions of `M12`).
- Gate 5 (`M16`, `M17`, `M18`, `M20`, `M21`, `M23`) — kept frozen.

### Non-Goals & Anti-Goals
- Do not allow `ONLINE` courses with `0` lessons to pass completion.
- Do not fabricate historical attendance or silently downgrade existing `APPROVED` certificates or historical completions.
- Do not count `REGISTERED`, `ABSENT`, `CANCELLED` attendance, or `CANCELLED` `OfflineSession`s as qualifying attendance.
- Do not break `Enrollment -> OfflineSession` lock ordering.

---

## 2. Approaches Considered

1. **Approach A — Shared Completion Predicate + Lock-Ordered In-Transaction Reconciliation (Recommended):**
   - Extend `CourseCompletionService` (`evaluateCourseCompletion` + `reconcileEnrollment`), `computeCourseProgress` (`learning-progress.util.ts`), and `CourseProgressBatchService` (`canonicalCompletedEnrollmentSql` + `evaluateEnrollments`) with a single qualifying-attendance rule.
   - In `LearnerAttendanceService.submit` and `TeamAttendanceService.manual`, lock `Enrollment FOR UPDATE` **before** locking `OfflineSession FOR UPDATE`, update `OfflineAttendance`, and invoke `CourseCompletionService.reconcileEnrollment(tx, enrollment.id)` inside the same transaction.
   - **Trade-offs:** Zero schema migration required (`Course.requireAttendanceForCompletion` already exists in PostgreSQL), atomic completion + certificate issuance, no deadlock with `EnrollmentsService.unenroll` or FL-17 `AssignmentOperationsService`.
2. **Approach B — Outbox / Background Worker Reconciliation:**
   - Record attendance in TX1, then enqueue or poll a worker in TX2 to reconcile completion and issue certificates.
   - **Why not chosen:** Introduces eventual consistency (learner dashboard/certificates lag behind check-out), adds operational complexity without need, and complicates error handling.

---

## 3. Detailed Design

### 3.1 Qualifying Attendance Predicate
An `OfflineAttendance` row `oa` joined to `OfflineSession` `s` for `(userId, courseId)` is **qualifying** iff:
1. `s.courseId === courseId` and `s.status !== 'CANCELLED'`
2. `oa.userId === userId` and `oa.status !== 'CANCELLED'`
3. Check-out requirement:
   - If `s.requireCheckOut === true`: `oa.status === 'CHECKED_OUT'` (and `oa.checkedOutAt !== null` or status is `CHECKED_OUT` per FL-25 state machine)
   - If `s.requireCheckOut === false`: `oa.status IN ('CHECKED_IN', 'CHECKED_OUT')`
4. Signature requirement:
   - If `s.requireLearnerSignature === true`: `oa.learnerSignatureKey !== null`

A learner satisfies the course's attendance requirement iff **at least 1** qualifying `OfflineAttendance` row exists for `(userId, courseId)`.

### 3.2 Combined Completion Logic (AND)
For an active academic learner with an `ACTIVE` `Enrollment` in a `PUBLISHED` `default-academic` course:
- **Lessons:**
  - If `course.deliveryMode === 'OFFLINE' && course.requireAttendanceForCompletion === true`:
    - When `totalLessons === 0`: lessons gate is satisfied (`lessonsDone = true`, `progress = 100` when attendance + required homework + required assessments are all satisfied, or `0` / proportional when not yet satisfied—specifically, if `totalLessons === 0` and `requireAttendanceForCompletion === true`, `progress = completed ? 100 : 0` so pure offline courses show `100%` on completion and `0%` before completion).
    - When `totalLessons > 0`: `completedLessons >= totalLessons` is still required.
  - Otherwise (`ONLINE`, or `OFFLINE` with `requireAttendanceForCompletion === false`):
    - `totalLessons > 0 && completedLessons >= totalLessons` (unchanged; `0`-lesson courses remain incomplete).
- **Homework:** If `course.homeworkEnabled`, all `PUBLISHED` `requiredForCompletion` assignments must have an `APPROVED` submission (unchanged).
- **Assessments:** All `PUBLISHED` `requiredForCompletion` `CourseAssessmentLink`s must have a `passed: true` attempt (unchanged).
- **Attendance:** If `course.deliveryMode === 'OFFLINE' && course.requireAttendanceForCompletion === true`, at least 1 qualifying attendance record must exist; otherwise return failure reason `'ATTENDANCE_INCOMPLETE'`.

### 3.3 Admin & Lifecycle Rules (`B-017` Replacement)
- `AdminService.createCourse` & `AdminService.updateCourse`:
  - Reject `requireAttendanceForCompletion: true` with `400 Bad Request` when `deliveryMode !== 'OFFLINE'`.
  - Allow `requireAttendanceForCompletion: true | false` when `deliveryMode === 'OFFLINE'`.
  - `AdminService.duplicateCourse`: copy `source.requireAttendanceForCompletion` when `source.deliveryMode === 'OFFLINE'`, else `false`.
- `CourseBuilderService` / `CourseSettingsFields.tsx` / `admin-course-builder.ts`:
  - Hydrate `requireAttendanceForCompletion` from `course.requireAttendanceForCompletion` instead of hardcoding `false`.
  - Render a toggle for `requireAttendanceForCompletion` in `CourseSettingsFields.tsx` when `offline` (`deliveryMode === 'OFFLINE'`), with `vi` / `zh-TW` / `en` i18n keys.
- `academic-course-lifecycle.ts` (`assertCourseReadyForPublish`):
  - Keep existing `ONLINE` check (must have non-empty chapters).
  - For `OFFLINE` with `requireAttendanceForCompletion === true`: allow publishing even with `0` lessons; if `0` non-cancelled `OfflineSession`s exist, publishing is still allowed (sessions can be scheduled before/after publish), and learners remain `ATTENDANCE_INCOMPLETE` until a qualifying session attendance is recorded.

### 3.4 Lock Ordering & Attendance Reconciliation
To avoid lock-order deadlocks with `EnrollmentsService.unenroll` and FL-17 `AssignmentOperationsService` (`Enrollment -> OfflineSession`):
- **`LearnerAttendanceService.submit(userId, token, file)` (Two-Transaction + Durable Recovery):**
  1. **TX1 (Attendance Commit):** Inside `$transaction`, `resolveIn(tx, userId, token, true)` locks `OfflineSession FOR UPDATE`, uploads learner signature if required, updates `OfflineAttendance`, and commits. TX1 never locks `Enrollment`.
  2. **TX2 (Completion Reconciliation):** After TX1 commits, stage certificate assets outside any DB lock (`prepareCertificateAssets(courseId)`), then inside a second `$transaction` call `reconcileEnrollmentByUserCourse(tx, userId, courseId, preparedAssets)` (which locks `Enrollment FOR UPDATE` without locking `OfflineSession`, and issues `Certificate` + `CertificateSnapshot` if eligible).
  3. **Durable Idempotent Recovery:** If `prepareCertificateAssets` or TX2 fails or crashes after TX1 commits, committed `OfflineAttendance` and signature files are never rolled back or deleted; `submit` returns the committed attendance status, and `CourseCompletionService.recoverPendingAttendanceCompletions` (periodic sweep + on-demand) durably and idempotently reconciles any active `OFFLINE` `requireAttendanceForCompletion` enrollments that have qualifying attendance and no `Certificate` yet, without requiring the learner to check out again.
- **`TeamAttendanceService.manual(actorId, id, userId, dto, courseId)` (Single-Transaction Lock-Ordered):**
  1. Stage certificate assets outside DB locks (`prepareCertificateAssets(preSession.courseId)`) when marking `CHECKED_IN` or `CHECKED_OUT`.
  2. Inside `$transaction`: lock `Enrollment` for `(userId, courseId)` `FOR UPDATE`, **then** call `this.access.operator(tx, id, actorId, courseId, 'update', true)` (which locks `OfflineSession FOR UPDATE`).
  3. Update `OfflineAttendance`, write `AuditLog`, and call `await this.completion.reconcileEnrollment(tx, enrollment.id, preparedAssets)`.

### 3.5 Cross-Surface Consistency & M19 Compatibility
- Update all `computeCourseProgress` callers (`EnrollmentsService`, `LearnerCatalogService`, `LearnerDashboardService`, `CourseProgressBatchService`) to pass `deliveryMode`, `requireAttendanceForCompletion`, and `attendanceCompleted` (computed in batch via one query on `OfflineAttendance` + `OfflineSession`).
- Update `canonicalCompletedEnrollmentSql()` in `CourseProgressBatchService` so `AdminOverviewService` KPIs and reports match `computeCourseProgress` and `CourseCompletionService`.
- Verify `EnrollmentsService.unenroll` (blocks self-cancel once completed), `CertificatesAdminService.review` (uses `evaluateCourseCompletion`), and `AssignmentOperationsService` (FL-17 Smart Revoke already protects `OfflineAttendance` with evidence and `Certificate`s) work seamlessly.

---

## 4. Planned TDD Seams (To Confirm)
1. **Course Admin & Validation Seam** (`POST /admin/courses`, `PATCH /admin/courses/:id`, `POST /admin/courses/:id/duplicate`): `OFFLINE` allows `requireAttendanceForCompletion: true`, `ONLINE` rejects `400`.
2. **Completion & Certificate Seam** (`CourseCompletionService.evaluateCourseCompletion` & `reconcileEnrollment` via `LearnerAttendanceService.submit` / `TeamAttendanceService.manual`): pure offline (`0` lessons) + blended (`lessons` + `homework` + `assessment` + `attendance`) AND matrix, `requireCheckOut`, `requireLearnerSignature`, `CANCELLED` session/attendance exclusion, and concurrent certificate issuance idempotency.
3. **Cross-Surface & FL-17 Seam** (`EnrollmentsService`, `LearnerDashboardService`, `LearnerCatalogService`, `CourseProgressBatchService`, `AdminOverviewService`, `AssignmentOperationsService`): dashboard/program/admin KPIs agree on completion, `unenroll` blocks after completion, Smart Revoke preserves completed/attended offline pairs.
