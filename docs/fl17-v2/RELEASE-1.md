# FL-17 V2 — Release 1 Summary

## Scope Delivered
- **Phase 01 (Source Audit):** `SOURCE-AUDIT.md`, `ENROLLMENT-SOURCE-MAP.md`, `TRANSACTION-LOCK-MAP.md`, `RBAC-MATRIX.md`.
- **Phase 02 (Business Contracts):** `BUSINESS-CONTRACTS.md` (BC01–BC12).
- **Phase 03 (Enrollment Sources & Safe Migration):**
  - Added `EnrollmentSource` model + `EnrollmentSourceType`, `EnrollmentSourceStatus`, `EnrollmentCancellationReason` enums.
  - Added `CourseAssignmentRule.revision` (`@default(1)`) and `updatedAt`.
  - Added `Enrollment.cancellationReason`, `cancelledAt`, `cancelledById`.
  - Conservative migration `20261227100000_fl17_v2_enrollment_foundation` + corrective hardening migration `20261228100000_fl17_v2_harden_legacy_provenance` preserving all existing enrollments, statuses, progress, certificates, and attendance.
  - Updated all enrollment mutation paths (`EnrollmentTargetsService`, `assignment-reconciliation.ts`, `AssignmentsService`, `EnrollmentRequestsService`, `EnrollmentsService`, `program-registration.ts`) to maintain `EnrollmentSource` idempotently and block silent reactivation of `ADMIN_MANUAL` cancellations across all enrollment, program, request, sync, HR, and publication paths.
- **Phase 04 (Basic Assignment Editing):**
  - Added `PATCH /admin/course-assignments/:id` (`course_assignment:update`, `expectedRevision`, `dueAt`, `note`) with atomic optimistic concurrency (`409 ASSIGNMENT_REVISION_CONFLICT`), non-assignment-preserving deadline recalculation (`recalculateEnrollmentDeadlinesForCourses` across metadata edits, rule deletion, HR transfer, and program updates), and `COURSE_ASSIGNMENT.UPDATE` `AuditLog`.
  - Added `EditAssignmentDialog.tsx` in `CourseAssignmentsTab.tsx` with `vi`/`en`/`zh-TW` i18n, 409 draft preservation + reload, uncertain-outcome handling, and responsive layout.

## Deployment Ordering
Expand-and-compatible migration: run `prisma migrate deploy` (or `AUTO_MIGRATE=true`) before rolling out new backend/frontend instances. No existing columns or tables are dropped.
