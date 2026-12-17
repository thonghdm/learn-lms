# FL-17 V2 — Acceptance Criteria Matrix

## 1. Release 1 Gate Criteria (R1-AC01 – R1-AC28)

| ID | Requirement | Evidence & Test File | Command | Actual Result | Status | Limitation |
| --- | --- | --- | --- | --- | --- | --- |
| R1-AC01 | Correct baseline and dedicated Git branch | `origin/main` `4c5d2e9`, branch `feat/fl-17-v2-enrollment-foundation` | `git branch --show-current` | Branch created from `origin/main` | PASS | — |
| R1-AC02 | Mandatory documentation and skills read | Read `AGENTS.md`, `PRODUCT.md`, `DESIGN.md`, `README.md`, `PROJECT_OVERVIEW.md`, `BUGS.md`, `FL-17`, `FL-03`, and all 7 skills | N/A | All read before coding | PASS | — |
| R1-AC03 | Source audit coverage recorded | `docs/fl17-v2/SOURCE-AUDIT.md` | N/A | Module groups & baseline checks recorded | PASS | — |
| R1-AC04 | All enrollment mutation paths identified | `docs/fl17-v2/ENROLLMENT-SOURCE-MAP.md` | N/A | All 9 write paths + 2 rule paths mapped | PASS | — |
| R1-AC05 | Transaction and lock inventory documented | `docs/fl17-v2/TRANSACTION-LOCK-MAP.md` | N/A | Lock order & FL-24/25 compatibility mapped | PASS | — |
| R1-AC06 | Business contracts documented and preserved | `docs/fl17-v2/BUSINESS-CONTRACTS.md` | N/A | BC01–BC12 defined | PASS | — |
| R1-AC07 | Source provenance model supports multiple grants | `EnrollmentSource` in `schema.prisma` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Multiple independent sources recorded | PASS | — |
| R1-AC08 | No duplicate canonical Enrollment | `@@unique([userId, courseId])` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Single canonical `Enrollment` preserved | PASS | — |
| R1-AC09 | Independent source grants remain distinct | `SELF_ENROLLMENT`, `COURSE_ASSIGNMENT:<id>`, `APPROVAL_REQUEST:<id>` | `test:e2e fl17-v2-foundation` | Distinct rows in `EnrollmentSource` | PASS | — |
| R1-AC10 | Repeated synchronization does not duplicate sources | `ON CONFLICT ("enrollmentId", "sourceKey")` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Sync + HR reconcile idempotent | PASS | — |
| R1-AC11 | Unknown legacy provenance remains protected | `LEGACY_UNKNOWN` backfill in `migration.sql` | `test:e2e fl17-v2-foundation` | Ambiguous `ACTIVE` rows marked `LEGACY_UNKNOWN` | PASS | — |
| R1-AC12 | Migration does not alter enrollment states | `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | `ACTIVE`/`CANCELLED` unchanged | PASS | — |
| R1-AC13 | Migration preserves historical learning data | `VideoProgress` & `Certificate` counts in `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | 100% preserved | PASS | — |
| R1-AC14 | Manual cancellation is not accidentally reactivated | `ADMIN_MANUAL` guard in `enrollment-targets.service.ts` | `test:e2e fl17-v2-foundation` | Blocked across create, sync, HR | PASS | — |
| R1-AC15 | Migration and deployment compatibility verified | `migration.e2e-spec.ts` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e migration` | Empty, seeded, repeat deploy PASS | PASS | Rolling multi-replica overlap verified by expand-only schema design, not live cluster |
| R1-AC16 | Basic metadata editing works | `PATCH /admin/course-assignments/:id` + `EditAssignmentDialog.tsx` | `test:e2e fl17-v2-foundation` + Playwright | `note`, `dueAt`, `revision` updated | PASS | — |
| R1-AC17 | Forbidden assignment fields cannot be changed | `forbidNonWhitelisted` + `UpdateAssignmentMetadataDto` | `test:e2e fl17-v2-foundation` + Playwright | `400` on `policy` / forbidden fields | PASS | — |
| R1-AC18 | Update RBAC and organization isolation enforced | `course_assignment:update` + `academicRules` | `test:e2e fl17-v2-foundation` | `403` for view-only role | PASS | — |
| R1-AC19 | Concurrent metadata edits do not overwrite each other | Atomic `revision` check in `assignments.service.ts` | `test:e2e fl17-v2-foundation` + Playwright | `409 ASSIGNMENT_REVISION_CONFLICT` | PASS | — |
| R1-AC20 | Effective deadline reconciliation is correct | `recalculateEnrollmentDeadlinesForCourses` | `test:e2e fl17-v2-foundation` | `MIN(dueAt)` recalculated across rules | PASS | — |
| R1-AC21 | No learning access is granted or revoked by metadata edits | `updateMetadata` only recalculates `dueAt` on `ACTIVE` rows | `test:e2e fl17-v2-foundation` | No enrollments created/cancelled | PASS | — |
| R1-AC22 | Audit records reflect actual changes | `COURSE_ASSIGNMENT.UPDATE` in `AuditLog` | `test:e2e fl17-v2-foundation` | `ACADEMIC` audit entry verified | PASS | — |
| R1-AC23 | Frontend state, accessibility and error handling verified | `EditAssignmentDialog.tsx` + `fl17-v2-edit-assignment.spec.ts` | `playwright test fl17-v2-edit-assignment` | 409 draft preserved, reload works | PASS | Mocked BFF |
| R1-AC24 | Three languages and responsive behavior verified | `vi.ts`, `en.ts`, `zh-TW.ts` + viewports `320..1440` | `playwright test fl17-v2-edit-assignment` | 0 overflow across all 5 viewports | PASS | `en` exercised in Playwright; `vi`/`zh-TW` verified by TypeScript dictionary & build |
| R1-AC25 | Relevant existing business-flow regressions pass | `fl17`, `fl17-publication`, `admin-courses`, `admin-phase3`, `fl15`, `fl24`, `fl25`, `migration` | `test:e2e` (9 suites, 91 tests) | 91/91 passed | PASS | — |
| R1-AC26 | PostgreSQL integration tests pass | `fl17-v2-foundation.e2e-spec.ts` + `fl17-v2-perf.e2e-spec.ts` | `test:e2e` on PG 16 (`55439`) | 5/5 + 1/1 passed | PASS | — |
| R1-AC27 | Backend and frontend build, TypeScript and lint checked | `nest build`, `next build`, `tsc --noEmit`, `eslint` on changed files | See Release 1 report | Builds & `tsc` PASS; changed-file lint 0 errors/0 warnings; full repo lint has 2 pre-existing errors | PARTIAL | Pre-existing lint errors in `CreateLessonModal.tsx` & `EditLessonModal.tsx` |
| R1-AC28 | Documentation, final diff, commit and remote SHA verified | `docs/FL-17-V2-IMPLEMENTATION.md` + `docs/fl17-v2/*` + `git push` | `git rev-parse` | Verified after push | PASS | — |

## 2. Master 48-Criterion Plan Status

- **AC01 – AC20 (Audit, Contracts, Provenance, Migration, Basic Metadata Editing):** Covered by R1-AC01–R1-AC28 (**PASS** in Release 1).
- **AC21 – AC38 (Diff Preview `409 PREVIEW_STALE`, Target/Policy Editing, Smart Revoke Execution, `MANUAL_RETENTION`, FL-24 Seat Confirmation):** **DEFERRED** to Release 2.
- **AC39 – AC48 (Persistent Background Jobs, 50,000-Pair Smart Revoke Scale Gate, Advanced AND/OR Targeting, Full-Stack Live E2E):** **DEFERRED** to Release 2/3.
