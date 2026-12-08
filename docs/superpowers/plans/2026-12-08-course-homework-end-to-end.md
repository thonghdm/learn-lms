# Course Homework End-to-End Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver multi-assignment course homework with private learner submissions, auditable grading, controlled retries, completion gating, and admin/learner interfaces.

**Architecture:** Add normalized assignments, one stable submission aggregate per assignment/learner, and a row for each attempt. A dedicated Homework module owns admin and learner APIs, while shared media, notification, audit, RBAC, and progress services provide storage, access control, events, and idempotent certificate reconciliation.

**Tech Stack:** NestJS 12, Prisma 6, PostgreSQL, Next.js 16, React 19, Tailwind CSS 4, Radix UI, Jest 30, Supertest.

**Spec:** `docs/superpowers/specs/2026-12-08-course-homework-design.md`

## Progress Audit (2026-12-08)

- Backend schema, migration, module, learner/admin routes, submission/review service, private file policy, purge worker, completion gate, and initial e2e/unit seams are present in the current worktree.
- Frontend learner API/types/panel are now implemented and integrated for authenticated enrolled learners.
- The focused homework e2e suite and homework unit suites pass when invoked directly with the bundled Node 24.22.3 and `--experimental-vm-modules`; the suite currently contains five e2e scenarios and seven unit assertions, so the broader plan's unimplemented coverage remains visible below.
- Full repository lint exits 0 with 30 existing warnings (no errors); the changed learner panel has no lint warning. The production build passes in an isolated output directory.

## Global Constraints

- PostgreSQL and Prisma Migrate only; add new migrations and never edit an applied migration.
- All admin-course operations resolve the course through `academicCourse` and remain isolated to `organizationId = 'default-academic'`.
- Use UUID string IDs and maintain all new UI strings in the typed i18n contract and all three locale files.
- The accepted submission formats are PDF, `.doc`/`.docx`, and `.ppt`/`.pptx`; reject images. Validate filename extension and file content signature. Use the existing 25 MiB media upload ceiling unless the repository's shared file policy requires a stricter limit.
- Keep submission and assignment files in private managed storage. Validate extension, signature, and size; use short-lived authorized access; never put storage keys in UI responses, notifications, or audit metadata.
- Do not automatically purge files. An authorized administrator may explicitly delete submission files; preserve a deletion audit record without retaining the file key.
- Split `course_homework:update` (assignment configuration) from the new `course_homework:review` action (grading, reopening, learner-specific extensions). Add a separate `course_homework:delete` action for explicit submission/file deletion.
- Enforce data access inside the `default-academic` workspace. System admins have workspace-wide access; users managing org units are limited to those units and descendants; assigned graders are further limited to their assigned assignments and the same org-unit scope.
- Use zero hardcoded UI strings in `.tsx`; provide complete `vi`, `en`, and `zh-TW` translations.
- Before implementation, read `GLOSSARY.md` if present and any ADRs governing the touched modules.
- Follow the existing `useDirtyForm` pattern; show a dirty-form warning only after state differs from its normalized initial value.
- Do not commit changes. Do not run `pnpm --filter lets-learn build`.
- Run Jest 30/NestJS e2e tests on Node `>=24.9`.

## Review Focus

1. A learner or admin supplies an assignment/course ID from another course or workspace; reject the request without revealing the other record. Test in Tasks 3–5.
2. First submissions race, or grading races with resubmission; exactly one state transition wins and the losing uploaded file is removed. Test in Task 4.
3. A store manager, regional manager, or assigned grader broadens access using search, status, or `orgUnitId`; all result rows, counts, files, and exports remain inside the intersection of assignment and org-unit scope. Test in Task 5.
4. A file has a permitted extension but invalid signature, or a purge partially fails; reject the upload or hide the file and retry deletion without losing the audit record. Test in Tasks 4 and 6.
5. Homework requirements change while enrollments are already complete, or completion reconciliation runs concurrently; preserve lesson percentage, avoid issuing duplicate certificates, and never revoke an existing certificate. Test in Task 7.

## File Structure

**Backend schema and migration**
- Modify `backend/prisma/schema.prisma` for assignments, attachments, submission aggregates, attempts, deletion outbox, enums, relations, and indexes.
- Create `backend/prisma/migrations/<timestamp>_course_homework/migration.sql` for schema changes and legacy course-setting backfill.
- Test migration/data behavior in `backend/test/homework.e2e-spec.ts` using `backend/test/postgres-test-db.ts`.

**Backend domain and shared infrastructure**
- Create `backend/src/homework/homework.module.ts`, `homework.service.ts`, `homework.dto.ts`, `admin-homework.controller.ts`, `learner-homework.controller.ts`, `homework-access.service.ts`, `homework-file-policy.ts`, and `homework-file-purge.worker.ts`.
- Create `backend/src/homework/homework-file-policy.spec.ts` for pure extension/signature/size validation.
- Create `backend/src/homework/homework-access.service.spec.ts` for org-unit subtree resolution.
- Create `backend/src/admin/media/media-files.module.ts` to export the existing managed `MediaFilesService` to Admin and Homework modules.
- Create `backend/src/organizations/notifications.module.ts`; update `organizations.module.ts` to use/export the existing notification provider.
- Modify `backend/src/audit/audit.service.ts` and `audit.interceptor.ts` for transaction-bound domain events without duplicate generic success events.
- Modify `backend/src/rbac/rbac.constants.ts`, `backend/src/admin/roles/roles.service.ts`, `backend/src/admin/admin.module.ts`, `backend/src/admin/courses/course-builder.controller.ts`, `backend/src/admin/courses/course-builder.dto.ts`, `backend/src/admin/courses/course-builder.service.ts`, and `backend/src/app.module.ts`.
- Modify `backend/src/admin/media/media-files.service.ts` only for short-lived signed URLs; keep local/B2 storage implementation shared.
- Modify `backend/src/progress/progress.service.ts` and `progress.module.ts`; create `backend/src/progress/course-completion.service.ts`.
- Add `archiver` to `backend/package.json` and the workspace lockfile only if no streamed ZIP dependency exists.

**Frontend**
- Evolve `frontend/components/admin/courses/builder/HomeworkTab.tsx`; create focused assignment form, review panel, and submission drawer components under `frontend/components/admin/courses/builder/`.
- Modify `frontend/app/admin/courses/[id]/page.tsx`, `frontend/types/admin-course-builder.ts`, `frontend/types/admin-org-rbac.ts`, `frontend/lib/admin-role-permissions.ts`, and `frontend/components/admin/roles/PermissionMatrix.tsx`.
- Create `frontend/components/courses/CourseHomeworkPanel.tsx` and `frontend/types/course-homework.ts`; integrate them in `frontend/components/courses/course-detail-content.tsx` and request helpers in `frontend/lib/api.ts`.
- Add typed keys to `frontend/lib/i18n/types.ts` and translations to `frontend/lib/i18n/locales/vi.ts`, `en.ts`, and `zh-TW.ts`.

---

### Task 1: Persist Homework Assignments and Attempts

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_course_homework/migration.sql`
- Test: `backend/test/homework.e2e-spec.ts`

**Interfaces:**
- Produces `HomeworkAssignment`, `HomeworkAssignmentAttachment`, `HomeworkSubmission`, `HomeworkSubmissionAttempt`, and `HomeworkFileDeletion` Prisma models.
- `HomeworkSubmission` is unique on `(assignmentId, userId)` and stores `currentStatus`, `currentAttemptNumber`, `revision`, and `additionalAttemptsGranted`.
- `HomeworkSubmissionAttempt` is unique on `(submissionId, attemptNumber)` and stores immutable file/review data for each attempt.

- [ ] **Step 1: Write the failing migration/backfill test**

Add `it('backfills one legacy-default assignment and preserves course homework fields')` to `backend/test/homework.e2e-spec.ts`. Start from the pre-feature migration state, seed enabled and disabled courses with distinct legacy settings, deploy the new migration, then assert one linked default assignment per course, mapped settings/status, and unchanged original `Course.homework*` values.

- [ ] **Step 2: Run the targeted e2e test and confirm it fails**

Run: `pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json --runInBand ./test/homework.e2e-spec.ts`
Expected: FAIL because the assignment tables/relations do not exist.

- [ ] **Step 3: Add the Prisma models and migration**

Backfill `assignmentKey = 'legacy-default'` with status derived from `homeworkEnabled`; set its title fallback to the course title, with the UI using a localized legacy-default label. Set `maxAttempts = null` for all backfilled assignments. Keep existing columns and values unchanged.

- [ ] **Step 4: Generate Prisma Client and run the test**

Run: `pnpm --filter lets-learn exec prisma generate`
Then run the targeted e2e command from Step 2.
Expected: migration deploy succeeds; enabled/disabled courses receive exactly one mapped assignment and legacy values are unchanged.

### Task 2: Add Scoped RBAC and Shared Audit/Notification/Storage Providers

**Files:**
- Create: `backend/src/homework/homework-access.service.ts`
- Create: `backend/src/homework/homework-access.service.spec.ts`
- Create: `backend/src/admin/media/media-files.module.ts`
- Create: `backend/src/organizations/notifications.module.ts`
- Modify: `backend/src/admin/media/media-files.service.ts`
- Modify: `backend/src/admin/admin.module.ts`
- Modify: `backend/src/organizations/organizations.module.ts`
- Modify: `backend/src/rbac/rbac.constants.ts`
- Modify: `backend/src/admin/roles/roles.service.ts`
- Modify: `backend/src/audit/audit.service.ts`
- Modify: `backend/src/audit/audit.interceptor.ts`
- Modify: `frontend/types/admin-org-rbac.ts`
- Modify: `frontend/lib/admin-role-permissions.ts`
- Modify: `frontend/components/admin/roles/PermissionMatrix.tsx`
- Modify: `frontend/lib/i18n/types.ts` and all three locale files
- Test: `backend/test/homework.e2e-spec.ts`

**Interfaces:**
- `HomeworkAccessService.visibleOrgUnitIds(actorId: string): Promise<string[] | null>` returns the manager's unit plus descendants, or `null` for workspace-wide scope.
- `AuditService.recordInTransaction(db: Prisma.TransactionClient, input: AuditRecordInput): Promise<void>` writes an audit row without swallowing transaction failures.
- `MediaFilesModule` exports the existing `MediaFilesService`; `NotificationsModule` exports the existing `NotificationsService`.

- [ ] **Step 1: Write failing permission/scope tests**

Add e2e coverage asserting the roles endpoint advertises `course_homework.review` and `course_homework.delete`; a unit test for `HomeworkAccessService` must assert a manager receives exactly their managed unit and descendants, excluding siblings.

- [ ] **Step 2: Run the targeted tests and confirm they fail**

Run: `pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json --runInBand ./test/homework.e2e-spec.ts`
Expected: FAIL because `review`/`delete` are not module actions and no scope resolver exists.

- [ ] **Step 3: Implement the permission and provider seams**

Add only `review` and `delete` to the `course_homework` module action list; do not add `review` to unrelated modules or grant it by default. Make role editing display the module-specific action through existing role APIs. Resolve managed-unit descendants using `OrgUnit.parentId`; system admins and users with no managed unit retain workspace RBAC scope. Extract shared modules without changing existing organization email behavior. Add transaction-aware audit persistence and prevent duplicate generic success rows on explicitly audited homework routes. Allow `MediaFilesService.signedUrl(key, expiresInSeconds)` and cap homework links at 300 seconds.

- [ ] **Step 4: Run tests and type checks**

Run the targeted e2e test plus `pnpm --filter lets-learn exec jest --runInBand src/homework/homework-access.service.spec.ts`.
Expected: scoped IDs exclude sibling branches; role response includes only supported actions; existing admin/media/organization providers still resolve.

### Task 3: Manage Assignments and Legacy Settings

**Files:**
- Create: `backend/src/homework/homework.module.ts`
- Create: `backend/src/homework/homework.service.ts`
- Create: `backend/src/homework/homework.dto.ts`
- Create: `backend/src/homework/admin-homework.controller.ts`
- Modify: `backend/src/admin/courses/course-builder.controller.ts`
- Modify: `backend/src/admin/courses/course-builder.dto.ts`
- Modify: `backend/src/admin/courses/course-builder.service.ts`
- Modify: `backend/src/admin/admin.service.ts`
- Modify: `backend/src/ai/ai-course-wizard.service.ts`
- Modify: `backend/src/organizations/organizations.service.ts`
- Modify: `backend/src/courses/courses.service.ts`
- Modify: `backend/src/app.module.ts`
- Modify: `backend/src/admin/admin.module.ts`
- Create: `backend/src/homework/homework-default.ts`
- Test: `backend/test/homework.e2e-spec.ts`

**Interfaces:**
- Admin routes preserve `PATCH /admin/courses/:id/homework`; add `GET/POST /admin/courses/:id/homework/assignments`, `PATCH /admin/courses/:id/homework/assignments/:assignmentId`, and `POST /admin/courses/:id/homework/assignments/:assignmentId/archive`.
- `HomeworkService.updateLegacySettings(courseId: string, dto: HomeworkDto, actorId: string)` updates the legacy course fields and default assignment in one transaction.
- `HomeworkService.listAssignments(courseId: string, actorId: string)` returns assignment summaries, attachment metadata, and current submission counts filtered by the actor's scope.

- [ ] **Step 1: Write failing assignment/settings tests**

Add tests that create a course through the admin API and assert it receives a `DRAFT` legacy-default assignment; create course-wide and lesson-linked assignments; verify the legacy PATCH updates both the default assignment and mirror fields; reject a lesson from another course; reject changing the default prompt after a submission; require a reason for deadline changes after submissions; confirm assignment lists do not cross `default-academic`; and assert create/update/archive writes an audit event.

- [ ] **Step 2: Run the targeted e2e tests and confirm they fail**

Run: `pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json --runInBand ./test/homework.e2e-spec.ts`
Expected: FAIL because the endpoints and Homework module are not registered.

- [ ] **Step 3: Implement the assignment API and module**

Move the legacy PATCH handler from `CourseBuilderController` into `AdminHomeworkController` at the identical route and permission. Implement list/create/update/archive, default-row compatibility, same-course lesson validation, title/prompt lock after the first submission, assignment-specific grader lists, and required assignment-field validation. Create the legacy-default assignment transactionally in every course-creation path (admin, duplicate, AI wizard, organization workspace, and legacy service). The legacy-default row cannot be archived; the course-wide switch publishes/drafts that row and pauses/resumes other assignments without changing their individual status. Once submissions exist, assignment-wide due-date changes require a reason and audit record. Preserve course deletion only when no homework file objects remain. Register `HomeworkModule` in `AppModule`; use the shared media and notification modules.

- [ ] **Step 4: Run assignment e2e tests**

Run the targeted e2e command from Step 2.
Expected: all legacy-compatibility, assignment-scope, content-lock, audit, and cross-course tests pass.

### Task 4: Accept Learner Submissions with Attempt Limits and Concurrency Control

**Files:**
- Create: `backend/src/homework/learner-homework.controller.ts`
- Create: `backend/src/homework/homework-file-policy.ts`
- Create: `backend/src/homework/homework-file-policy.spec.ts`
- Modify: `backend/src/homework/homework.module.ts`
- Modify: `backend/src/homework/homework.service.ts`
- Modify: `backend/src/homework/admin-homework.controller.ts`
- Test: `backend/test/homework.e2e-spec.ts`

**Interfaces:**
- `GET /courses/:id/homework` returns published assignments and the learner's current aggregate/attempts; with the course switch off, it returns only existing submission context.
- `POST /courses/:id/homework/assignments/:assignmentId/submissions` creates or advances the aggregate and returns the current attempt summary.
- `POST /admin/courses/:id/homework/assignments/:assignmentId/attachments`, `DELETE .../attachments/:attachmentId`, and protected learner/admin attachment file routes manage private references.
- `validateHomeworkFile(file: Express.Multer.File): Express.Multer.File` accepts only supported document extensions/MIME/signatures up to 25 MiB.

- [ ] **Step 1: Write failing file-policy tests**

Add tests `acceptsPdfDocDocxPptAndPptxWithMatchingSignatures`, `rejectsExtensionMimeAndSignatureMismatches`, and `rejectsFilesOver25MiB`. Use valid PDF magic, OOXML ZIP magic, and legacy Office compound-file magic.

- [ ] **Step 2: Run the file-policy test and confirm it fails**

Run: `pnpm --filter lets-learn exec jest --runInBand src/homework/homework-file-policy.spec.ts`
Expected: FAIL because the homework validator does not exist.

- [ ] **Step 3: Implement and verify the validator**

Implement a homework-specific allowlist without broadening generic media uploads. Do not trust browser MIME type; compare normalized extension, supported MIME, signature, and byte length.
Expected: the three file-policy tests pass.

- [ ] **Step 4: Write failing learner API tests**

Add e2e tests for enrollment/member/workspace checks, first-submission deadline, pre-review resubmission flag, `RETURNED` deadline, terminal statuses, `maxAttempts`, unique aggregate creation, private learner-owned file access, attachment immutability after the first submission, attachment reads for enrolled learners only, lesson-linked assignment visibility, and archived/existing result visibility while the course switch is off.

- [ ] **Step 5: Run the targeted e2e tests and confirm they fail**

Run: `pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json --runInBand ./test/homework.e2e-spec.ts`
Expected: FAIL because learner routes and submission transitions are absent.

- [ ] **Step 6: Implement submission and attempt transactions**

Store files through `MediaFilesService`; create `HomeworkSubmission` and attempt 1 atomically. A null `maxAttempts` is unlimited; otherwise enforce `maxAttempts + additionalAttemptsGranted`. Reject a first submission after `dueAt`; allow pre-review resubmission only when enabled and before `dueAt`; allow `RETURNED` resubmission through `resubmitDueAt` (null means no separate deadline); treat `APPROVED` and `FAILED` as terminal until reopened. For later submissions, use a conditional update on the current `revision`; insert the new attempt, mark a prior pre-review `SUBMITTED` attempt `SUPERSEDED`, keep returned attempts in history, and update aggregate status/attempt number/revision. On unique-key or stale-revision conflict, remove the newly uploaded file and return HTTP 409. Enforce course enrollment, active membership, assignment ownership/status, and lesson visibility before accepting or serving files. Implement private assignment attachment upload and read routes with the same validator and authorization checks; keep removal on the explicit purge path in Task 6.

- [ ] **Step 7: Run file-policy and learner e2e tests**

Expected: allowed document types pass; invalid content and size are rejected; one simultaneous first submit wins; losing submissions do not leave orphan files; unauthorized users cannot fetch files.

### Task 5: Add Scoped Grading, Submission Reports, Exports, Audit, and Notifications

**Files:**
- Modify: `backend/src/homework/admin-homework.controller.ts`
- Modify: `backend/src/homework/homework.service.ts`
- Modify: `backend/src/homework/homework-access.service.ts`
- Modify: `backend/src/homework/homework.module.ts`
- Modify: `backend/src/audit/audit.service.ts`
- Modify: `backend/src/audit/audit.interceptor.ts`
- Modify: `backend/package.json` and `pnpm-lock.yaml` if adding `archiver`
- Test: `backend/test/homework.e2e-spec.ts`

**Interfaces:**
- `GET /admin/courses/:id/homework/submissions` filters by `assignmentId`, status, search, `orgUnitId`, and pagination; counts apply the same authorization scope.
- Review writes only the current `SUBMITTED` attempt status and aggregate in one transaction and calls `CourseCompletionService.reconcileEnrollment`; for `RETURNED`, set `resubmitDueAt` to null when the assignment due date is null, otherwise to the later of the original due date and `now + resubmitDays`.
- Add `GET /admin/courses/:id/homework/grader-options`, protected file preview/download, `GET /admin/courses/:id/homework/submissions/export`, and `GET /admin/courses/:id/homework/submissions/download-bulk`.
- Review route: `POST /admin/courses/:id/homework/submissions/:submissionId/review`.
- Grader options return bounded active users with their org-unit and role labels; listings resolve learners' current org units so transfers update manager visibility.

- [ ] **Step 1: Write failing scope/review tests**

Add tests `restrictsManagersToManagedOrgUnitDescendants`, `restrictsAssignedGradersToTheirAssignments`, `keepsCountsAndExportsInsideVisibleScope`, `rejectsConcurrentReviewAfterResubmission`, and `auditsAuthorizedPrivateFileAccess`. Assert that `orgUnitId`, search, and status filters cannot widen scope.

- [ ] **Step 2: Run the targeted e2e tests and confirm they fail**

Expected: FAIL because reviewer routes and scoped query construction are absent.

- [ ] **Step 3: Implement reviewer authorization and list/query behavior**

Apply the intersection of course workspace, actor's unit subtree, assignment membership, and explicit permissions before building rows/counts. Merge enrollments with current submissions and return `NOT_SUBMITTED` rows. A review decision may transition only the current `SUBMITTED` attempt and must compare the aggregate revision.

- [ ] **Step 4: Add audit and notification behavior**

Write success audit records inside each state-change transaction through `AuditService.recordInTransaction`; include assignment changes, submission/resubmission, review, and protected file access, with domain-specific action/resource IDs and no file keys, private URLs, or learner notes. Send deduplicated in-app notifications through `NotificationsService.queue` for assignment publication, submission to graders, and review to learners; use the existing email worker when enabled.

- [ ] **Step 5: Implement protected files and exports**

Authorize before reading any local/B2 object; use signed URLs no longer than 300 seconds and record the authorized access in the audit trail without sensitive file metadata. Return BOM-prefixed CSV with spreadsheet-safe escaping. Add `archiver` only if the repository has no ZIP library; stream current submission files and sanitize/disambiguate archive names.

- [ ] **Step 6: Run scope, audit, notification, and export tests**

Expected: review permissions are independent of configuration permissions; managers/graders see only scoped rows/files/counts/exports; assignment, submit, review, and file-access actions are audited once; publication notifications are queued only while the course switch is enabled; repeated notification events deduplicate; CSV starts with UTF-8 BOM; an empty ZIP request returns 404; non-empty ZIP streams without buffering all files.

### Task 6: Implement Controlled Reopen, Deadline Changes, and Manual File Purge

**Files:**
- Create: `backend/src/homework/homework-file-purge.worker.ts`
- Modify: `backend/src/homework/admin-homework.controller.ts`
- Modify: `backend/src/homework/homework.service.ts`
- Modify: `backend/src/homework/homework.module.ts`
- Modify: `backend/src/admin/media/media-files.service.ts`
- Test: `backend/test/homework.e2e-spec.ts`

**Interfaces:**
- `POST /admin/courses/:id/homework/submissions/:submissionId/reopen` requires a reason, `resubmitDueAt`, and an optional positive `additionalAttempts` grant when the configured limit has been reached.
- `POST /admin/courses/:id/homework/submissions/:submissionId/extend-deadline` extends returned work; assignment-wide deadline updates use the assignment PATCH route. Both require a later date, `course_homework:review` or grader assignment, and a reason.
- `DELETE /admin/courses/:id/homework/submissions/:submissionId` requires `course_homework:delete` and a reason. Manual purge creates private `HomeworkFileDeletion` outbox rows; pending owners become inaccessible immediately; successful deletion removes associated DB rows.

- [ ] **Step 1: Write failing reopen/extension tests**

Add tests for reopening `APPROVED`/`FAILED`, rejecting reopen without reason/deadline, granting additional attempts, extending only to a later date, requiring `course_homework:delete` and a reason for purge, and leaving already-issued certificates intact.

- [ ] **Step 2: Run the targeted e2e tests and confirm they fail**

Expected: FAIL because controlled endpoints do not exist.

- [ ] **Step 3: Implement guarded reopen and extension**

Use the same revision-checked transaction as review. Record old/new deadlines and reason in audit metadata without including learner note or file key. Assignment-wide deadline updates after the first submission and learner-specific extensions both require a later date and reason; changing the assignment due date does not silently change existing `resubmitDueAt` values. Reopened approved work re-enters the completion gate but does not revoke a certificate.

- [ ] **Step 4: Write failing purge/retry tests**

Add tests `hidesFilesImmediatelyWhenPurgeIsQueued`, `retriesFailedFileDeletion`, and `retainsAuditAfterSubmissionPurge`. Simulate storage failure for one object in a multi-attempt submission.

- [ ] **Step 5: Implement the explicit purge outbox**

Queue one job per private object and one owner reference in the same transaction as the audit event. The worker retries only explicitly requested purges, blocks file routes/lists for pending owners, deletes storage objects, and removes submission/attachment rows only when all owner objects are gone. It never schedules age-based expiry.

- [ ] **Step 6: Run reopen, extension, and purge tests**

Expected: attempts/deadlines change only after authorized audited operations; failed purges stay inaccessible and retry; no submission row is removed before every associated object is deleted.

### Task 7: Gate Completion and Issue Certificates Idempotently

**Files:**
- Create: `backend/src/progress/course-completion.service.ts`
- Modify: `backend/src/progress/progress.service.ts`
- Modify: `backend/src/progress/progress.module.ts`
- Modify: `backend/src/homework/homework.service.ts`
- Test: `backend/test/homework.e2e-spec.ts`

**Interfaces:**
- `CourseCompletionService.reconcileEnrollment(tx: Prisma.TransactionClient, enrollmentId: string): Promise<void>` derives eligibility from completed lessons, the course-wide homework switch, and an `APPROVED` current submission for every published required assignment, then idempotently issues an eligible default-academic certificate.
- `ProgressService.updateVideoProgress` and all homework configuration/review/reopen transitions call that method in the same transaction.

- [ ] **Step 1: Write failing completion/certificate tests**

Add tests `doesNotIssueCertificateUntilEveryPublishedRequiredAssignmentIsApproved`, `releasesGateWhenHomeworkIsDisabledOrArchived`, `doesNotRevokePreviouslyIssuedCertificate`, and `issuesOnlyOneCertificateForConcurrentReconciliation`.

- [ ] **Step 2: Run the targeted e2e tests and confirm they fail**

Expected: FAIL because current video-progress logic issues a certificate at 100% without a homework gate.

- [ ] **Step 3: Implement transaction-aware reconciliation**

Keep `Enrollment.progress` as the lesson percentage. Move certificate eligibility into `CourseCompletionService`, reuse the deterministic `academic-${enrollment.id}` ID, check existing learner/course certificates (including legacy rows), and call the helper from video progress plus homework changes. Re-evaluate existing enrollments immediately when a requirement is published/removed, an assignment is archived, or homework is disabled; never revoke an already-issued certificate.

- [ ] **Step 4: Run completion and certificate tests**

Expected: lesson percentage remains unchanged; required pending/returned/failed work blocks new issuance; approval or gate removal releases eligible learners; concurrent calls leave one certificate.

### Task 8: Build Admin Assignment and Review UI

**Files:**
- Modify: `frontend/components/admin/courses/builder/HomeworkTab.tsx`
- Create: `frontend/components/admin/courses/builder/HomeworkAssignmentForm.tsx`
- Create: `frontend/components/admin/courses/builder/HomeworkReviewPanel.tsx`
- Create: `frontend/components/admin/courses/builder/HomeworkSubmissionDrawer.tsx`
- Modify: `frontend/app/admin/courses/[id]/page.tsx`
- Modify: `frontend/types/admin-course-builder.ts`
- Modify: `frontend/types/admin-org-rbac.ts`
- Modify: `frontend/lib/admin-role-permissions.ts`
- Modify: `frontend/components/admin/roles/PermissionMatrix.tsx`
- Modify: `frontend/lib/i18n/types.ts` and all three locale files

**Interfaces:**
- `HomeworkTab` consumes `CourseBuilderDetail` for the legacy switch/default fields and fetches assignment/report routes for normalized data.
- Review actions send only supported statuses and required reason/date inputs; display authorization-filtered counts from the API.

- [ ] **Step 1: Define typed assignment/review API models**

Add frontend types for assignment summaries, attachments, current submissions, attempt rows, paging/counts, reopen, and extension payloads; add `review` and `delete` permission action types.

- [ ] **Step 2: Implement the compact assignment management UI**

Replace the single form with segmented `Assignments` and `Review submissions (pending count)` modes, assignment list + course-wide switch + create/edit form. Preserve the legacy PATCH shape for the default row. Lock title/prompt/attachments after submissions; expose due, graders, completion, retry, limit, status, attachment, and localized validation states. Reuse existing form primitives, `useDirtyForm`, semantic light/dark classes, aligned `h-10` filters, and bounded scroll areas.

- [ ] **Step 3: Implement review and permission UI**

Add assignment/status filters, enrollment rows, search/org-unit filters, CSV/ZIP actions, and review drawer. Add controlled reopen/extension reason forms. Ensure role permission matrix displays `review`/`delete` only where supported and all text is localized.

- [x] **Step 4: Run frontend type/lint validation**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Run: `pnpm --filter lets-learn-web-frontend lint`
Expected: zero TypeScript errors and no new lint warnings in changed files.

### Task 9: Build Learner Homework and Attempt UI

**Files:**
- Create: `frontend/components/courses/CourseHomeworkPanel.tsx`
- Create: `frontend/types/course-homework.ts`
- Modify: `frontend/components/courses/course-detail-content.tsx`
- Modify: `frontend/lib/api.ts`
- Modify: `frontend/lib/i18n/types.ts` and all three locale files

**Interfaces:**
- `CourseHomeworkPanel` consumes the authenticated learner homework response and supports document upload, attempt list, status display, and protected file reads.
- `course-detail-content.tsx` shows the homework tab only when homework is enabled or the learner has a current submission.

- [x] **Step 1: Add typed learner API helpers**

Add GET homework, multipart submit, and protected-file download helpers. Ensure `FormData` requests let Axios set the multipart boundary and do not expose storage keys.

- [x] **Step 2: Implement the learner panel**

Show chapter association, instructions, protected assignment attachments, due date, attempts remaining, submission history/status, review notes, and upload/resubmit controls. Keep existing results accessible when the course-wide switch is off; disable new uploads. Preview PDFs inline and download Office documents. Localize every new UI string.

- [ ] **Step 3: Integrate into course detail**

Add the learner Homework tab only for authenticated enrolled learners when the API reports homework or an existing submission. Preserve overview/curriculum behavior for users who are not enrolled.

- [ ] **Step 4: Run frontend type/lint validation**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Run: `pnpm --filter lets-learn-web-frontend lint`
Expected: zero TypeScript errors and no new lint warnings in changed files.

### Task 10: Verify the End-to-End Homework Feature

**Files:**
- Test: `backend/test/homework.e2e-spec.ts`
- Verify all files listed above; do not alter unrelated user changes.

**Interfaces:**
- The e2e suite runs through the public HTTP routes against an isolated PostgreSQL schema and local private storage.

- [ ] **Step 1: Run the complete homework e2e suite**

Run: `pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json --runInBand ./test/homework.e2e-spec.ts`
Expected: migration, settings compatibility, multi-assignment, files, concurrency, scope, audit, notifications, reports, purge, and completion tests pass; the isolated schema is dropped by test teardown.

- [x] **Step 2: Run backend TypeScript validation**

Run: `Push-Location backend; npx tsc --noEmit; Pop-Location`
Expected: exit code 0.

- [ ] **Step 3: Run frontend TypeScript and lint**

Run: `Push-Location frontend; npx tsc --noEmit; Pop-Location`
Run: `pnpm --filter lets-learn-web-frontend lint`
Expected: exit code 0; no new warnings in modified files.

- [x] **Step 4: Run frontend production build in an isolated output directory**

Run: `$env:NEXT_BUILD_DIR = '.next-verify'; pnpm --filter lets-learn-web-frontend build`
Expected: exit code 0. Remove only `frontend/.next-verify` and restore only generated `frontend/tsconfig.json` changes.

- [x] **Step 5: Review the final diff**

Run: `git diff --check` and inspect `git status --short`.
Expected: no whitespace errors or unrelated reverts; do not commit.

## Test Seams Proposed for Approval

- Pure unit seam: `validateHomeworkFile(file)` verifies extension, MIME, signature, and 25 MiB size limits.
- HTTP/database seam: `backend/test/homework.e2e-spec.ts` exercises assignment, submission, review, authorization, files, and completion against isolated PostgreSQL and local storage.
- The frontend has no configured test runner; validate UI changes with typed API contracts, TypeScript, lint, and production build rather than introducing a new testing framework.
