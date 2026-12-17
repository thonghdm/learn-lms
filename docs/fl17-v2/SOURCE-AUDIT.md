# FL-17 V2 — Phase 01: Full Source Audit

> **Baseline SHA:** `4c5d2e988474250b4f01914debaec729610b73b8` (`origin/main`)  
> **Branch:** `feat/fl-17-v2-enrollment-foundation`  
> **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`

## 1. Audit Coverage Inventory

Reviewed module groups (backend, frontend, schema, migrations, and test suites):

- **Database & Migrations:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261216100000_team_center_enrollment_foundation/migration.sql`, `backend/src/prisma/auto-migrate.ts`, `backend/src/prisma/transaction-lock.ts`, `backend/test/postgres-test-db.ts`
- **Assignments & Reconciliation (FL-17):** `backend/src/admin/assignments/assignments.controller.ts`, `assignments.service.ts`, `assignment.dto.ts`, `assignment-reconciliation.ts`, `enrollment-targets.service.ts`, `enrollment-requests.controller.ts`, `enrollment-requests.service.ts`, `review-scope.ts`
- **Enrollments & Catalog (FL-03, FL-04):** `backend/src/enrollments/enrollments.service.ts`, `active-enrollment.ts`, `mandatory-course.ts`, `program-registration.ts`, `pending-enrollment-request.ts`, `course-registration-policy.ts`, `backend/src/learner/learner-catalog.service.ts`, `learner-dashboard.service.ts`
- **Programs & Courses (FL-16, FL-17):** `backend/src/admin/programs/programs.service.ts`, `backend/src/admin/admin.service.ts`, `backend/src/courses/courses.service.ts`
- **HR & OrgUnit Transfers (FL-14, FL-15):** `backend/src/admin/enterprise-users/enterprise-users.service.ts`, `backend/src/admin/org-units/org-units.service.ts`, `org-unit-transfer.service.ts`, `backend/src/rbac/rbac.service.ts`, `rbac.constants.ts`
- **Completion, Team Center & Attendance (FL-06, FL-23, FL-24, FL-25):** `backend/src/progress/course-completion.service.ts`, `backend/src/admin/overview/unit-tree-report.service.ts`, `backend/src/team-center/team-scope.service.ts`, `backend/src/attendance/offline-sessions.service.ts`
- **Frontend Assignment UI:** `frontend/components/admin/courses/CourseAssignmentsTab.tsx`, `AssignmentForm.tsx`, `AssignmentSyncButton.tsx`, `frontend/types/admin-course-builder.ts`, `frontend/lib/i18n/types.ts`

## 2. Baseline Verification Results

| Check | Command | Exit | Result | Notes |
| --- | --- | --- | --- | --- |
| Backend build | `pnpm --filter lets-learn build` | 0 | PASS | Clean build on baseline |
| Backend typecheck | `pnpm --dir backend exec tsc --noEmit` | 0 | PASS | 0 errors |
| Frontend typecheck | `pnpm --dir frontend exec tsc --noEmit` | 0 | PASS | 0 errors |
| Backend unit tests | `pnpm --filter lets-learn test --runInBand` | 1 | PARTIAL (14/16 suites, 73/75 tests) | Pre-existing failures in `auth.service.spec.ts` (`userRoles` mock) and `courses.service.spec.ts` (`RbacService` DI mock); `enrollment-targets.service.spec.ts` PASS |
| FL-17 E2E (PostgreSQL 16) | `TEST_DATABASE_URL=...55439 pnpm --filter lets-learn test:e2e --runInBand fl17` | 0 | PASS (2/2 suites, 15/15 tests) | Isolated `postgres:16-alpine` container on `127.0.0.1:55439` |
| Frontend lint | `pnpm --filter lets-learn-web-frontend lint` | 1 | FAIL (pre-existing) | 2 pre-existing `react-hooks/refs` errors in `CreateLessonModal.tsx:118` & `EditLessonModal.tsx:125` + 4 warnings (documented in `docs/BUGS.md`) |

## 3. Classified Findings

| ID | Classification | Area | Summary & Evidence |
| --- | --- | --- | --- |
| SA-01 | **VERIFIED CORRECT** | Canonical Enrollment | `Enrollment` has `@@unique([userId, courseId])` (`backend/prisma/schema.prisma:659`). All writes upsert or update the single canonical row, preserving `id` and `VideoProgress`. |
| SA-02 | **CONFIRMED DEFECT** (Target Architecture Gap) | Enrollment Provenance | `Enrollment` only stores a single nullable `assignmentRuleId` (`onDelete: SetNull`, `schema.prisma:652-655`). Multiple grants (e.g., direct rule + program rule + self-enroll + approval request) cannot be tracked independently, and deleting a rule sets `assignmentRuleId = NULL`, losing provenance. |
| SA-03 | **CONFIRMED DEFECT** | `reconcileGrants` multi-rule skip | `backend/src/admin/assignments/assignment-reconciliation.ts:35-66` deduplicates `seen` users across `rules` before calling `targets.enroll()`. If a user matches two `AUTO_ENROLL` rules during publication/restoration, only the first rule in `dueAt` order reaches `enroll()`, so the second rule would miss source recording unless handled explicitly. |
| SA-04 | **CONFIRMED DEFECT** | Manual Cancellation Protection | `EnrollmentTargetsService.enroll()` (`enrollment-targets.service.ts:428-437`) reactivates any `Enrollment` where `status <> 'ACTIVE'`. `Enrollment` lacks `cancellationReason` / `cancelledAt` / `cancelledById`, so future admin-cancelled enrollments cannot be distinguished from learner self-unenroll (`EnrollmentsService.unenroll`). |
| SA-05 | **POTENTIAL RISK** | `Enrollment.dueAt` vs Live Deadlines | `EnrollmentsService` and `LearnerDashboardService` compute `dueAt` live via `mandatoryDeadlines()`, whereas `UnitTreeReportService` (`unit-tree-report.service.ts:177`) reads `Enrollment.dueAt` directly. `enroll()` only tightens `dueAt` via `LEAST(...)`; editing or removing a rule's `dueAt` leaves `Enrollment.dueAt` stale unless reconciled. |
| SA-06 | **CONFIRMED DEFECT** (Missing Release 1 Feature) | Rule Editing & Concurrency | `CourseAssignmentRule` (`schema.prisma:585-603`) has no `updatedAt`, no `revision`, and no `PATCH /admin/course-assignments/:id` endpoint. |
| SA-07 | **VERIFIED CORRECT** | FL-24 / FL-25 Concurrency | `EnrollmentsService.unenroll` (`enrollments.service.ts:285-349`) and `OfflineSessionsService` preserve lock order `Enrollment -> OfflineSession` and never delete `CHECKED_IN`/`CHECKED_OUT`/signature history. |
| SA-08 | **VERIFIED CORRECT** | Academic Isolation & RBAC | `AssignmentsController` and `EnrollmentRequestsController` enforce `@AcademicAccess()`, `JwtAuthGuard`, `PermissionsGuard`, and `rbac.mutateAcademic()` (`TenantConfig FOR UPDATE` + session/membership/permission re-check). |
