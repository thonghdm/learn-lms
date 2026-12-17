# FL-17 V2 — RBAC and Scope Matrix

## 1. Academic Isolation Invariant

All FL-17 assignment, program, and enrollment routes operate exclusively on `organizationId = 'default-academic'`. Private `Organization` workspaces use separate `/organizations/:id/*` routes and `TrainingAssignment`.

## 2. Endpoint & Permission Matrix

| Endpoint / Operation | Auth & Guard | Required Permission | Scope | Post-Lock Re-check |
| --- | --- | --- | --- | --- |
| `GET /admin/course-assignments/options` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:view` | `default-academic` | N/A (read-only) |
| `GET /admin/course-assignments` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:view` | `default-academic` | N/A (read-only) |
| `POST /admin/course-assignments` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:create` | `default-academic` | Yes (`rbac.mutateAcademic`) |
| `PATCH /admin/course-assignments/:id` *(Release 1)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:update` | `default-academic` | Yes (`rbac.mutateAcademic`) |
| `POST /admin/course-assignments/:id/sync` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:create` | `default-academic` | Yes (`rbac.mutateAcademic`) |
| `DELETE /admin/course-assignments/:id` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:delete` | `default-academic` | Yes (`rbac.mutateAcademic`) |
| `GET /admin/enrollment-requests` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:view` | `isSystemAdmin`: global; others: `managedOrgUnitIds` (`403` if empty) | N/A (read-only) |
| `POST /admin/enrollment-requests/:id/approve\|reject` | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:update` | `isSystemAdmin`: global; others: `managedOrgUnitIds` (`404` outside scope) | Yes (`rbac.mutateAcademic` + `reviewScope`) |
| `POST /enrollments`, `DELETE /enrollments/:courseId` | `JwtAuthGuard` | Active learner + active `default-academic` `Membership` | Self (`req.user.id`) | Yes (`requireAcademicLearner`) |
| `POST /admin/course-assignments/:id/operations/deadline-reconcile` *(Phase 05A)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:update` | `default-academic` | Yes (`rbac.mutateAcademic`) |
| `POST /admin/course-assignments/:id/operations/delete` *(Phase 06)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:delete` | `default-academic` + `preview.actorId === actor.id` | Yes (`rbac.mutateAcademic`) |
| `POST /admin/course-assignments/:id/operations/edit` *(Phase 07)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:update` (+ `create` for grant expansion, + `delete` for `REVOKE_ELIGIBLE`) | `default-academic` + `preview.actorId === actor.id` | Yes (`rbac.mutateAcademic`) |
| `GET /admin/assignment-operations/:id` & `/items` & `/remaining-preview` *(Phase 05A / 07)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:view` | `default-academic` (`404` cross-org) | N/A (read-only) |
| `POST /admin/assignment-operations/:id/retry\|cancel` *(Phase 05A / 06 / 07)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:update` / `delete` / `create` matching operation permissions | `default-academic` (`404` cross-org) | Yes (`rbac.mutateAcademic`) |
| `GET /admin/enrollments` *(Phase 07)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:view` | `isSystemAdmin`: global; others: `managedOrgUnitIds` (`403` if empty) | N/A (read-only) |
| `POST /admin/enrollments/:id/cancel` *(Phase 07)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:delete` | `isSystemAdmin`: global; others: `managedOrgUnitIds` (`403` outside scope) | Yes (`rbac.mutateAcademic`) |
| `POST /admin/enrollments/:id/reactivate` *(Phase 07)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:create` | `isSystemAdmin`: global; others: `managedOrgUnitIds` (`403` outside scope) | Yes (`rbac.mutateAcademic`) |
| `POST /admin/course-assignments/:id/edit-preview` *(Phase 05B)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:update` | `default-academic` (`404` cross-org) | Read-only (`RepeatableRead`) |
| `POST /admin/course-assignments/:id/delete-preview` *(Phase 05B)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:delete` | `default-academic` (`404` cross-org) | Read-only (`RepeatableRead`) |
| `GET /admin/assignment-previews/:previewId` & `/items` *(Phase 05B)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:view` | `default-academic` + `actorId === actor.id` (`403` otherwise) | N/A (read-only) |
| `POST /admin/assignment-previews/:previewId/validate` *(Phase 05B)* | `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()` | `course_assignment:update` (`EDIT`) / `course_assignment:delete` (`DELETE`) | `default-academic` + `actorId === actor.id` (`403` otherwise) | Read-only (`RepeatableRead`) |

## 3. Release 1 & Gate 1 RBAC Decision

`RBAC_MODULES.course_assignment` (`backend/src/rbac/rbac.constants.ts:8`) covers central training administration (`/admin/course-assignments*`, `/admin/assignment-previews*`, `/admin/assignment-operations*`). In Gate 1 (`BIZ-04`), `RBAC_MODULES.enrollment_management` was added for scoped regional/store management (`/admin/enrollment-requests*`, `/admin/enrollments*` within `managedOrgUnitIds`). `EnrollmentRequestsController` and `AdminEnrollmentsController` accept `enrollment_management:<action>` or `course_assignment:<action>` (preserving FL-17 V2 compatibility), while `storeManager` and `regionalManager` role presets use `enrollment_management` so local managers are denied (`403`) on central rule administration.
