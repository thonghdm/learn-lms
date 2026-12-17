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
| `backend/src/admin/assignments/assignments.service.ts:270-285` | `AssignmentsService.remove` | `DELETE /admin/course-assignments/:id` | `course_assignment:delete` + `mutateAcademic` | Hard-deletes rule; `Enrollment.assignmentRuleId` becomes `NULL`. (Smart Revoke deferred to Release 2). |

## 3. Seed & Migration Paths

- `backend/prisma/migrations/20261216100000_team_center_enrollment_foundation/migration.sql:115`: Backfilled `Enrollment.dueAt` and `Enrollment.assignmentRuleId` from matching `AUTO_ENROLL` rules with `dueAt IS NOT NULL`.
- `backend/scripts/seed-demo.cjs`, `seed-sample-data.cjs`, `seed-offline-sessions.cjs`, `seed-team-center-demo.ts`, `seed-team-center-fixtures.cjs`: Create sample `Enrollment` rows directly via Prisma.
