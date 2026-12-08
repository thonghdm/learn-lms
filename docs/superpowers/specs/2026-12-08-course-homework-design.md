# Course Homework End-to-End Design

## Intent

Turn the existing course-homework settings into an end-to-end workflow where
enrolled learners submit documents for multiple assignments in a course,
assignments may be linked to chapters, and authorized graders review and track
submissions. The current code stores one set of course-level settings but has
no submission model, learner upload route, or review workflow.

## Goals

- Support multiple assignments per course, including course-wide and
  lesson/chapter-linked assignments.
- Keep one current submission per `(assignmentId, userId)` and store every
  submission/review attempt in a normalized `HomeworkSubmissionAttempt` table.
- Prevent concurrent submit/review operations from overwriting one another;
  enforce optional per-assignment submission limits.
- Preserve the existing seven `Course.homework*` fields and
  `PATCH /admin/courses/:id/homework` contract as a compatibility interface to
  the designated default assignment and course-wide homework switch.
- Support private assignment prompt/reference attachments, controlled reopen
  and deadline extensions, and notifications to learners and graders.
- Audit assignment changes, submission/review actions, reopen/extension
  actions, file access, and explicit file deletion.
- Let enrolled learners submit or resubmit supported documents.
- Let administrators and assignment graders review submissions, access files,
  export CSV, and download a filtered ZIP.
- Merge course enrollments with submissions so graders can distinguish
  `NOT_SUBMITTED` from work awaiting review.
- Preserve lesson-progress percentages while withholding completion and
  certificates until all currently required assignments are approved.
- Provide assignment management and review workflows with complete
  Vietnamese, English, and Traditional Chinese translations.

## Non-goals

- Numeric scoring, rubrics, or quiz-style grading.
- Image submissions. The review-preview request conflicts with the accepted
  upload formats; documents only are in scope.
- Replacing or redesigning the existing course-lesson player or unrelated
  course-detail copy.
- Exposing submission or assignment files through the public media-asset
  endpoint.
- Automatic file-retention expiry. The selected policy is manual deletion.
- Revoking certificates that were issued before homework requirements
  changed.

## Approaches

1. **Extend `CourseBuilderService` with learner upload and review.** This
   minimizes module wiring, but combines course editing, file intake, grader
   authorization, and exports in one service. It also makes assignment-scoped
   grader access harder to separate from global RBAC.
2. **Use a dedicated `HomeworkService` and separate learner/admin controllers
   (selected).** Keep the existing settings route and DTO compatible, while
   isolating assignment and submission state, file authorization, review, and
   reporting. Use a normalized attempt table instead of JSON snapshots, and
   optimistic revision checks inside transactions for conflicting writes.
   Reuse managed local/B2 storage, but serve private files through
   authenticated routes. This fits the distinct actors and access rules.
3. **Represent submissions as regular `MediaAsset` records.** Rejected because
   `/media/assets/:id` is unauthenticated and would expose private learner
   documents to anyone with an asset URL.

For attempt history, JSON snapshots would be smaller but difficult to query,
retain files for, and audit. Storing every attempt as a separate independent
submission would complicate the one-current-submission learner/admin views.
The selected design keeps a stable submission aggregate per assignment/learner
and stores its attempts in related rows.

## Constraints and decisions

- PostgreSQL and Prisma Migrate only; add new migrations and never edit an
  applied migration.
- All admin-course operations resolve the course through `academicCourse` and
  remain isolated to `organizationId = 'default-academic'`.
- Use UUID string IDs and maintain all new UI strings in the typed i18n
  contract and all three locale files.
- The accepted submission formats are PDF, `.doc`/`.docx`, and
  `.ppt`/`.pptx`; reject images. Validate filename extension and file content
  signature. Use the existing 25 MiB media upload ceiling unless the
  repository's shared file policy requires a stricter limit.
- Keep submission and assignment files in private managed storage. Validate
  extension, signature, and size; use short-lived authorized access; never put
  storage keys in UI responses, notifications, or audit metadata.
- Do not automatically purge files. An authorized administrator may explicitly
  delete submission files; preserve a deletion audit record without retaining
  the file key.
- Use the existing `AuditService`, `NotificationsService`, and `Notification`
  model. Persist in-app notifications and use the existing email worker when
  `EMAIL_ENABLED` is true; deduplicate events and never include private file
  URLs in notification text.
- Split `course_homework:update` (assignment configuration) from the new
  `course_homework:review` action (grading, reopening, learner-specific
  extensions). Add a separate `course_homework:delete` action for explicit
  submission/file deletion.
- Enforce data access inside the `default-academic` workspace. System admins
  have workspace-wide access; users managing org units are limited to those
  units and descendants; assigned graders are further limited to their
  assigned assignments and the same org-unit scope. Accounts without a managed
  unit retain their existing workspace RBAC scope.
- Do not create a dirty-form warning until settings actually differ from the
  normalized initial state. Preserve the existing `useDirtyForm` pattern.
- Do not commit changes.

## Data model

Add `HomeworkAssignmentStatus` with `DRAFT`, `PUBLISHED`, and `ARCHIVED`;
`HomeworkSubmissionStatus` with `SUBMITTED`, `RETURNED`, `APPROVED`, and
`FAILED`; and `HomeworkSubmissionAttemptStatus` with those values plus
`SUPERSEDED`.

Add `HomeworkAssignment`:

- UUID `id`, `courseId`, optional `lessonId`, optional `assignmentKey`, title,
  prompt, status, due date, required-for-completion flag, resubmission policy,
  grader IDs, optional `maxAttempts`, `sortOrder`, and timestamps.
- `maxAttempts = null` means unlimited. Otherwise, count the initial
  submission and every resubmission against the configured limit.
- `lessonId = null` means the assignment applies to the whole course. When set,
  the service verifies the lesson belongs to the same course.
- Reserve `assignmentKey = 'legacy-default'` for the one compatibility
  assignment per course; other assignments use `null`. Enforce uniqueness with
  `@@unique([courseId, assignmentKey])` (PostgreSQL permits multiple nulls).
- `Course.homeworkEnabled` remains the course-wide switch that pauses or
  enables homework for all assignments. The other six legacy fields
  (`homeworkPrompt`, `homeworkDueAt`, `homeworkRequiredForCompletion`,
  `homeworkAllowResubmitBeforeReview`, `homeworkResubmitDays`, and
  `homeworkGraderIds`) mirror the `legacy-default` assignment. The existing
  `PATCH` endpoint updates the switch, default assignment, and mirrors in one
  transaction. When enabled, it publishes the `legacy-default` assignment;
  when disabled, it returns that assignment to `DRAFT`. Additional assignments
  keep their own status and settings, but the course-wide switch pauses them.
- On the legacy endpoint, changing `homeworkPrompt` after the default
  assignment has a submission is rejected; due-date and policy changes remain
  available and audited.
- Migration backfills one `legacy-default` assignment for every existing
  course from its legacy fields. Its initial status is `PUBLISHED` when
  `homeworkEnabled` is true and `DRAFT` otherwise. Keep all existing course
  values intact.
- Add `Course` and optional `Lesson` relations. Index assignments by
  `(courseId, status, sortOrder)` and `(lessonId, status)`.
- Once any learner submits, lock assignment title, prompt, and attachments.
  Administrators may still change due date, grader list, completion
  requirement, attempt limit, resubmission policy, and status; audit those
  changes. To change instructions or reference files after submissions exist,
  create a new assignment.

Add `HomeworkAssignmentAttachment` for private prompt/reference files:

- UUID `id`, `assignmentId`, display name, original name, MIME type, size,
  storage driver/key, uploader ID, and `createdAt`.
- Reuse the accepted PDF/Word/PowerPoint document formats and existing
  upload-size policy.
- A published assignment's attachments are available only to its enrolled
  learners and authorized graders through a protected route. Attachments are
  immutable once the assignment has a submission. Removing one before the
  first submission purges its managed file through the deletion outbox; after
  submission, create a new assignment to change reference materials.

Add `HomeworkSubmission` as the stable one-per-assignment/learner aggregate:

- UUID `id`, `assignmentId`, `userId`, current status, `currentAttemptNumber`,
  optimistic `revision`, `additionalAttemptsGranted`, and timestamps.
- Unique `(assignmentId, userId)` and indexes on `(assignmentId, currentStatus)`
  and `userId`. Resolve the course through the assignment relation rather than
  duplicating it on the submission.

Add `HomeworkSubmissionAttempt`:

- UUID `id`, `submissionId`, `attemptNumber`, status, managed storage driver
  and key, original filename, MIME type, file size, optional learner note,
  `submittedAt`, optional `resubmitDueAt`, optional reviewer ID/time/review
  note, and timestamps.
- Unique `(submissionId, attemptNumber)` and index `(submissionId, status)`.
- Keep every uploaded attempt as a row. A new pre-review resubmission marks
  the prior `SUBMITTED` attempt `SUPERSEDED`; a `RETURNED` attempt remains in
  history when the learner submits the next attempt. Do not use `historyJson`.
- `HomeworkSubmission.currentStatus` and `currentAttemptNumber` mirror the
  latest attempt and are updated with that attempt in one transaction.
  Conditional writes against the expected `revision` ensure only one
  concurrent submission, review, reopen, or extension succeeds. Return a
  conflict for a stale revision; remove any just-uploaded object when its
  transaction loses.

Add a private `HomeworkFileDeletion` outbox for explicit file purges:

- Store the internal storage driver/key, retry state, and timestamps. Never
  expose this record through APIs or audit metadata.
- Store `ownerType` and owning attachment/submission ID so purge retries can
  remove the associated rows only after every object for that owner is deleted.
- A purge request first creates outbox entries, hides the affected files, and
  records the audit event in one transaction. A retryable worker deletes
  objects from local/B2 storage and then removes the associated submission or
  attachment rows. File routes and learner/admin lists treat pending-purge
  owners as inaccessible immediately. Failed object deletion remains pending
  and is surfaced to administrators; no file expires automatically.

## API and behavior

### Learner

- `GET /courses/:id/homework` returns the course homework switch, published
  assignments, optional lesson labels, attachments, and the learner's current
  submission and attempts per assignment. Require JWT, active enrollment,
  active learner account, active `default-academic` membership, and a course
  in the default academic workspace. When the course switch is off, learners
  cannot submit; return existing submissions and their assignments so results
  remain accessible, including results for assignments no longer published,
  but do not expose other assignments.
- `POST /courses/:id/homework/assignments/:assignmentId/submissions` accepts a
  multipart document and optional learner note. Require the same enrollment
  checks, verify the assignment belongs to the course and is published, and
  reject submissions when the course-wide switch is off.
- `GET /courses/:id/homework/submissions/:submissionId/file` and the
  assignment-attachment file route serve files only to the requesting learner
  when enrolled and authorized for that assignment. Files linked to an
  archived assignment remain accessible to a learner with a submission.
- A first submission after the assignment's `dueAt` is rejected.
  Before-review resubmission is allowed only when that assignment enables it
  and remains subject to its due date. `RETURNED` work may be resubmitted
  through its `resubmitDueAt`; if that value is null, it has no separate
  deadline. `APPROVED` and `FAILED` are terminal unless a grader explicitly
  reopens the submission.
- Enforce `maxAttempts` on the server. An explicit authorized reopen may grant
  a stated number of additional attempts; the limit is
  `maxAttempts + additionalAttemptsGranted`. Reopen must include a reason and
  be audited.
- A resubmission creates a new attempt row and updates the stable aggregate in
  one transaction. If persistence fails after upload or a concurrent operation
  wins, remove the newly uploaded object and return a conflict requiring the
  client to refresh. The unique `(assignmentId, userId)` constraint arbitrates
  simultaneous first submissions; the losing request also returns a conflict
  and removes its uploaded object.

### Administration, graders, and scoped access

- Keep `PATCH /admin/courses/:id/homework` and its `HomeworkDto` contract.
  It updates `Course.homeworkEnabled`, the designated default assignment, and
  the legacy mirror fields atomically.
- Add assignment management routes under
  `/admin/courses/:id/homework/assignments`: list, create, update, and archive.
  Listing requires `course_homework:view`; create, update, and archive require
  `course_homework:update`. The `legacy-default` row cannot be archived.
  Create/update validates that an optional lesson belongs to the course.
  Configuration changes re-evaluate completion for affected enrollments.
- Add protected assignment attachment upload, removal-before-first-submission,
  and file-read routes. Upload/remove requires `course_homework:update`;
  viewing requires workspace view permission or assignment-grader access.
- `GET /admin/courses/:id/homework/grader-options` requires
  `course_homework:view`; return active users, org-unit labels, and role labels
  in a bounded query shape rather than per-user lookups.
- `GET /admin/courses/:id/homework/submissions` supports `assignmentId`,
  `status`, `search`, `orgUnitId`, `page`, and `pageSize`. Return paginated
  merged enrollment rows, `NOT_SUBMITTED` rows, assignment identity/scope,
  current attempt summaries, status counts, and only org units represented by
  enrolled learners. Search username, employee code, first name, and last
  name. Counts follow search/org-unit filters but remain independent of the
  selected status pill and include only assignments and learners visible to
  the requesting user.
- A `course_homework:view` permission can list all assignments and submissions
  within the user's data scope. A grader assigned to an assignment may view
  and review only that assignment, still intersected with their org-unit scope.
  Configuration requires `course_homework:update`; review decisions,
  controlled reopen, and learner-specific extensions require
  `course_homework:review` or assigned-grader membership. For the
  `legacy-default` assignment, grader membership comes from
  `Course.homeworkGraderIds`; for other assignments, it comes from the
  assignment's grader IDs. `course_homework:delete` is required for explicit
  submission/file deletion. System admins retain workspace-wide access.
- Scope store/region data using the existing `OrgUnit` parent tree (including
  `BRANCH` units). A manager's data scope is their managed unit and descendants.
  An `orgUnitId` filter can narrow that scope but never widen it. Resolve the
  learner's current org unit for listings; a transfer changes which manager
  can see the learner, while workspace admins retain access to historical
  submissions.
- `POST /admin/courses/:id/homework/submissions/:submissionId/review` accepts
  `APPROVED`, `RETURNED`, or `FAILED` and optional review text; only the current
  `SUBMITTED` attempt can be reviewed. Verify reviewer access against the
  assignment and org-unit scope. Store reviewer ID/time/note in the attempt
  row and update the aggregate atomically. For `RETURNED`, calculate
  `resubmitDueAt = null` when the assignment due date is null; otherwise use
  the later of the original due date and `now + resubmitDays`.
- Add a controlled reopen route for a `FAILED` or `APPROVED` submission.
  Require `course_homework:review` or assignment-grader access, a reason, a
  resubmit deadline, and an explicit additional-attempt grant if the normal
  limit is already reached. Reopening does not revoke a certificate already
  issued.
- Add a learner-specific returned-work deadline-extension route. Require the
  same review authorization, a later deadline, and a reason. Assignment-wide
  due-date changes after the first submission also require a reason and audit
  record. Do not silently change per-learner `resubmitDueAt` when changing the
  assignment due date.
- Explicit submission/file deletion requires `course_homework:delete`, reason,
  and an audit record. Enqueue all files for the aggregate's attempts, hide
  them immediately, and remove associated rows after storage deletion
  succeeds. Retain the audit event without file keys; retry failures through
  the private deletion outbox.
- Add authorized file routes for inline PDF preview and attachment download.
  Office files are downloaded rather than rendered in the browser. Serve local
  files only after authorization; use a signed URL of at most five minutes for
  remote storage.
- `GET .../export` returns BOM-prefixed UTF-8 CSV using active filters,
  proper CSV escaping, and spreadsheet-safe treatment of untrusted cell values.
- `GET .../download-bulk` returns a streamed ZIP of matching current submission
  files. Sanitize each archive path and disambiguate duplicate names. Return a
  clear 404 when no files match; do not aggregate the whole archive in memory.

Every `/admin/courses/:id/homework*` route resolves the course with
`academicCourse`. Learner routes perform equivalent workspace, membership,
enrollment, assignment, and file-access checks before reading or writing data.

### Audit and notifications

- Record explicit audit actions for assignment create/update/publish/archive,
  attachment upload/removal, submission and resubmission, review decisions,
  reopen, deadline extension, protected file access, and explicit deletion.
  Include actor, resource/assignment/submission IDs, org-unit scope, outcome,
  and non-sensitive change metadata; never record file bytes, storage keys,
  private URLs, or full learner notes.
- Persist critical success audit events through the same database transaction
  as the state change using a transaction-aware `AuditService` method. Keep the
  existing HTTP interceptor for generic request failures, and avoid duplicate
  generic success rows for actions explicitly audited by `HomeworkService`.
- Use the existing `Notification` records and `NotificationsService.queue`
  for `default-academic` in-app notifications, with dedupe keys. Notify
  enrolled learners when an assignment is published while the course-wide
  switch is enabled; notify assigned graders on new submissions; notify
  learners after review, reopen, or deadline extension. Queue email delivery
  through the existing worker when `EMAIL_ENABLED` is true. Notification links
  lead to authenticated pages and never contain file URLs.

## Completion and certificate behavior

`Enrollment.progress` remains the percentage of completed lessons; do not
change its meaning or hold it at an arbitrary 99%. Derive overall completion
from lesson completion plus the assignment gate; do not reinterpret or
overwrite `Enrollment.progress`. When the course-wide homework switch is on,
every published, required assignment must have an `APPROVED` current
submission before the learner is considered complete or receives a
certificate. Draft and archived assignments do not gate completion.

Apply configuration changes to existing enrollments immediately:

- Publishing or marking an assignment as required gates learners who have not
  had that assignment approved. Do not revoke a certificate already issued.
- Disabling homework course-wide, archiving an assignment, or removing its
  completion requirement releases the corresponding gate immediately.
- When a gate is released, re-evaluate learners whose lessons are complete and
  whose remaining required assignments are approved; issue a certificate only
  if all existing certification conditions are met.
- When a grader approves an assignment, or reopens a previously approved
  assignment, run the same completion re-evaluation. Previously issued
  certificates remain valid and are never duplicated.
- Centralize default-academic certificate issuance behind one idempotent
  helper. Preserve the existing deterministic
  `academic-${enrollment.id}` certificate ID and the unique enrollment
  `(userId, courseId)` constraint; check existing learner/course certificates
  before issuing to avoid duplicates, including legacy certificate rows.

Expose outstanding required assignments and their submission state to the
learner without changing the displayed lesson-progress percentage.

## User experience

- In `/admin/courses/[id]`, turn the Homework tab into segmented
  `Assignments` and `Review submissions (pending count)` modes.
- The Assignments mode shows the course-wide homework switch and a compact
  list of assignments with title, course/chapter scope, status, due date,
  required marker, attempt limit, attachments, and submission counts. The
  legacy-default row is clearly identified and edits through the existing
  compatible settings contract.
- Creating or editing an assignment opens a focused form for title,
  instructions, optional chapter, due date, completion requirement,
  resubmission policy, max attempts, graders, attachments, and draft/published
  state. After the first submission, lock title/instructions/attachments in
  the form and explain that changed instructions require a new assignment.
- The Review mode filters by assignment and status, includes merged enrollment
  rows, progress summary, quick-review entry, CSV/ZIP actions, and a drawer
  that can advance to the next pending submission. Provide audited reopen and
  deadline-extension controls with required reason and attempt/deadline fields.
- Add a learner Homework view on the enrolled course detail page when homework
  is enabled or a current submission exists. Show published assignments,
  chapter association, instructions, protected reference-file links, due date,
  attempts remaining, review state, supported file input, and learner-owned
  submission-file access. If the course-wide switch is off, keep existing
  results visible but disable uploads.
- A lesson-linked assignment follows the linked lesson's learner visibility
  and access rules, as well as course enrollment and assignment status.
- Show in-app notices for published assignments, review results, reopened
  work, and deadline changes; show notification/email state only where useful.
- Keep all new loading, empty, error, button, status, audit-reason, and
  accessibility copy localized. Use semantic light/dark classes, aligned
  `h-10` filters, and bounded scroll containers for long grader lists.

## Verification

- Generate Prisma Client and deploy migrations against an isolated PostgreSQL
  schema. Verify legacy assignment backfill and all existing course fields
  remain unchanged.
- Test file type/signature and size validation, private attachment/submission
  access, retryable manual deletion of all attempt files, and audit retention
  after deletion.
- Test deadline boundaries, strict first-submission and pre-review deadlines,
  returned-work deadlines, max-attempt limits, authorized reopen/extension,
  and required reasons for controlled operations.
- Exercise simultaneous first submission, simultaneous resubmission/review,
  stale revision conflicts, attempt status/history, and cleanup of objects
  uploaded by losing operations.
- Verify assignment content/attachments lock after first submission; due,
  grader, status, requirement, and attempt-limit updates remain audited.
- Test workspace isolation, manager subtree scope, assigned-grader scope,
  filters that cannot widen scope, learner membership/enrollment checks, and
  protected attachment/submission-file access.
- Verify compatibility writes, multiple assignments per course,
  course/chapter association, review permissions separate from configuration,
  notification deduplication/email queueing, and required audit actions.
- Exercise enrollment/submission merging and counts, filtering/pagination,
  all review decisions, CSV BOM, empty and non-empty ZIPs, and learner uploads
  using isolated PostgreSQL e2e tests and local storage.
- Verify immediate completion re-evaluation and concurrent/idempotent
  certificate issuance, including existing certificates and reopened work.
- Run backend and frontend `tsc --noEmit`, lint all changed frontend files,
  and frontend production build with `NEXT_BUILD_DIR=.next-verify`. Remove only
  that generated build directory and restore any build-generated
  `frontend/tsconfig.json` edits.
- Do not run `pnpm --filter lets-learn build`, per request.
