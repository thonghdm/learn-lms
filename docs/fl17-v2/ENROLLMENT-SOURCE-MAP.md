# FL-17 V2 — Enrollment Source Map

All runtime, migration, and script paths that create, update, cancel, reactivate, or reconcile `Enrollment` and `CourseAssignmentRule` records.

## 1. Enrollment Write Paths

| Path & Line | Method | Trigger | Auth & Scope | Current Source Tracking | Status & Lock Behavior | Risk |
| --- | --- | --- | --- | --- | --- | --- |
| `backend/src/enrollments/enrollments.service.ts:35-73` | `EnrollmentsService.enroll` | Learner clicks Enroll on `PUBLIC` course | JWT + `requireAcademicLearner` (`default-academic`) | None (`assignmentRuleId` stays null/unchanged) | `CANCELLED -> ACTIVE` or `createMany` under `lockEnrollmentRequestTarget` | High: self-enrollment not recorded as `SELF_ENROLLMENT` source |
| `backend/src/enrollments/program-registration.ts:38-74` | `applyProgramCourseRegistration` | Learner self-enrolls in `PUBLIC` program (`LearnerCatalogService.enrollInProgram:440`) | JWT + `requireAcademicLearner` (`default-academic`) | None | `CANCELLED -> ACTIVE` or `createMany` under program & course advisory locks | High: self-enrollment via program not recorded as `SELF_ENROLLMENT` |
| `backend/src/admin/assignments/enrollment-targets.service.ts:443-474` | `EnrollmentTargetsService.enrollApproved` | Admin approves `EnrollmentRequest` (`EnrollmentRequestsService.review:83`) | `course_assignment:update` + `reviewScope` + `mutateAcademic` | Sets `assignmentRuleId` only if a matching `dueAt != null` rule exists | Calls `this.enroll()` (`ACTIVE`) under `TenantConfig FOR UPDATE` + request target lock | High: `APPROVAL_REQUEST` source not recorded |
| `backend/src/admin/assignments/assignments.service.ts:232-239` | `AssignmentsService.create` | Admin creates `AUTO_ENROLL` rule | `course_assignment:create` + `mutateAcademic` | Sets `Enrollment.assignmentRuleId` (single FK) | Calls `this.targets.enroll()` (`ACTIVE`) under `TenantConfig FOR UPDATE` | Medium: overwrites/ignores secondary sources |
| `backend/src/admin/assignments/assignment-reconciliation.ts:54-67` | `reconcileGrants` | Course/Program `PUBLISHED`, Program restored/course added (`ProgramsService.save:322`, `reconcileCoursePublication:70`) | `course:update` (+ `course_assignment:create` if grants needed) + `mutateAcademic` | Sets `Enrollment.assignmentRuleId` for first matching rule only | Calls `targets.enroll(..., { onlyMissing: true })` | High: `seen` set skips secondary matching rules |
| `backend/src/admin/assignments/assignment-reconciliation.ts:83-140` | `syncRulePage` | Admin clicks Sync (`POST /admin/course-assignments/:id/sync`) | `course_assignment:create` + `mutateAcademic` | Sets `Enrollment.assignmentRuleId` | Calls `targets.enroll(..., { onlyMissing: true })` | Medium: skips existing active enrollments without recording source |
| `backend/src/admin/assignments/enrollment-targets.service.ts:43-113` | `reconcileAutoEnrollForUser` | HR triggers (user create/reactivate/role change/OrgUnit transfer) | Post-commit `SYSTEM` tx (`TenantConfig FOR SHARE`) | Sets `Enrollment.assignmentRuleId` | Calls `this.enroll(..., { onlyMissing: true })` | Medium: skips existing active enrollments without recording source |
| `backend/src/enrollments/enrollments.service.ts:280-352` | `EnrollmentsService.unenroll` | Learner clicks Unenroll (`DELETE /enrollments/:courseId`) | JWT + `requireAcademicLearner` | None | `ACTIVE -> CANCELLED`, cancels open `REGISTERED` `OfflineAttendance` | High: no `cancellationReason` stored |
| `backend/src/enrollments/active-enrollment.ts:43-63` | `refreshLessonProgress` | Video/lesson progress update (`ProgressService`) | JWT + `lockLearningEnrollment` | N/A (progress only) | Updates `Enrollment.progress` on `ACTIVE` row | Low (preserve) |

## 2. CourseAssignmentRule Write Paths

| Path & Line | Method | Trigger | Auth & Scope | Notes |
| --- | --- | --- | --- | --- |
| `backend/src/admin/assignments/assignments.service.ts:148-250` | `AssignmentsService.create` | `POST /admin/course-assignments` | `course_assignment:create` + `mutateAcademic` | Creates rule(s), logs `COURSE_ASSIGNMENT.CREATE`, enrolls if `AUTO_ENROLL`. |
| `backend/src/admin/assignments/assignments.service.ts:270-285` | `AssignmentsService.remove` | `DELETE /admin/course-assignments/:id` | `course_assignment:delete` + `mutateAcademic` | Hard-deletes rule (blocked `409 ASSIGNMENT_OPERATION_ACTIVE` while an active `AssignmentOperation` reserves the rule); `Enrollment.assignmentRuleId` becomes `NULL`. (Smart Revoke deferred to Release 2 Phase 05B). |
| `backend/src/admin/assignments/assignment-operations.service.ts` | `AssignmentOperationsService` | `POST /admin/course-assignments/:id/operations/{deadline-reconcile,delete,edit}` & `AssignmentOperationsWorker` | `course_assignment:{update,delete,create}` + `mutateAcademic` / worker fence | Bounded-batch (`1,000`/tx) deadline, Smart Revoke, and full rule edit/policy transitions without `TenantConfig FOR UPDATE`, preserving `independentDueAt`, `Enrollment.id`, `progress`, and `ADMIN_MANUAL`. |
| `backend/src/admin/assignments/admin-enrollments.service.ts` | `AdminEnrollmentsService` | `POST /admin/enrollments/:id/{cancel,reactivate}` | `course_assignment:{delete,create}` + `managedOrgUnitIds` + `mutateAcademic` | Explicit `ADMIN_MANUAL` cancellation (revoking active sources, blocking protected learning) and explicit reactivation (`ADMIN_MANUAL:<actorId>` source on same `Enrollment.id`). |
| `backend/src/admin/assignments/assignment-preview.service.ts` | `AssignmentPreviewService` | `POST /admin/course-assignments/:id/{edit,delete}-preview`, `POST .../validate` | `course_assignment:{update,delete,view}` + actor binding | Read-only `RepeatableRead` diff preview, live source validity, protection classification, and `409 PREVIEW_STALE` detection; zero `Enrollment`/`EnrollmentSource` mutations. |

## 3. Seed & Migration Paths

- `backend/prisma/migrations/20261216100000_team_center_enrollment_foundation/migration.sql:115`: Backfilled `Enrollment.dueAt` and `Enrollment.assignmentRuleId` from matching `AUTO_ENROLL` rules with `dueAt IS NOT NULL`.
- `backend/prisma/migrations/20261227100000_fl17_v2_enrollment_foundation/migration.sql`: Created `EnrollmentSource`, backfilled `LEGACY_UNKNOWN` cancellation reasons, known `assignmentRuleId` links, and remaining `ACTIVE` rows.
- `backend/prisma/migrations/20261228100000_fl17_v2_harden_legacy_provenance/migration.sql`: Corrective migration adding `LEGACY_UNKNOWN` (`ACTIVE`) alongside backfilled `COURSE_ASSIGNMENT`/`PROGRAM_ASSIGNMENT` links so pre-V2 `ACTIVE` enrollments whose origin could be self-enrollment or approval are never treated as exclusively rule-granted.
- `backend/scripts/seed-demo.cjs`, `seed-sample-data.cjs`, `seed-offline-sessions.cjs`, `seed-team-center-demo.ts`, `seed-team-center-fixtures.cjs`: Create sample `Enrollment` rows directly via Prisma.

## 4. Final Source Identity Strategy (Release 1)

| Source Type | `sourceKey` Format | `programId` | Semantics & FL-03 / B-005 Alignment |
| --- | --- | --- | --- |
| `COURSE_ASSIGNMENT` | `COURSE_ASSIGNMENT:<ruleId>` | `null` | Direct `AUTO_ENROLL` rule (`courseId != null`). Independent per rule. |
| `PROGRAM_ASSIGNMENT` | `PROGRAM_ASSIGNMENT:<ruleId>` | `<programId>` | Program `AUTO_ENROLL` rule (`programId != null`). Independent per rule. |
| `SELF_ENROLLMENT` | `SELF_ENROLLMENT` | `null` | Course-level self-enrollment on a `PUBLIC` course (direct or via `PUBLIC` program registration). |
| `APPROVAL_REQUEST` | `APPROVAL_REQUEST:<requestId>` | `<programId>` or `null` | Approved `EnrollmentRequest`. For program approvals, only `PUBLIC` courses actually granted by FL-03/B-005 receive this source (`APPROVAL_REQUIRED` / `ASSIGNED_ONLY` courses never receive manufactured grants). |
| `LEGACY_UNKNOWN` | `LEGACY_UNKNOWN` | `null` | Conservative protection for pre-V2 `ACTIVE` enrollments with uncertain origin. |

Direct registration and open program registration both record SELF_ENROLLMENT against the same canonical course enrollment. R1-04 checks the source row ID before and after registering through a program. The open program is an entry point. Approval uses a separate request ID. A non-auto schedule applied by enrollApproved preserves its independent date and compatibility link without generating assignment provenance. A later mandatory grant cannot erase that date. See [BC01–BC02](BUSINESS-CONTRACTS.md).
