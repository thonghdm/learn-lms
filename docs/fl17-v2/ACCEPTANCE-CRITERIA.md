# FL-17 V2 — Acceptance Criteria Matrix

Evidence from the original audit is retained for R1-AC01–R1-AC05. See [commands and final gate](RELEASE-1.md) for reruns and [measurements](PERFORMANCE-REPORT.md) for the controlled lock order.

## 1. Release 1 Gate Criteria (R1-AC01 – R1-AC28)

| ID | Requirement | Evidence & Test File | Command | Actual Result | Status | Limitation |
| --- | --- | --- | --- | --- | --- | --- |
| R1-AC01 | Correct baseline and dedicated Git branch | `origin/main` `4c5d2e9`, branch `feat/fl-17-v2-enrollment-foundation` | `git status -sb` | On `feat/fl-17-v2-enrollment-foundation` | PASS | — |
| R1-AC02 | Mandatory documentation and skills read | Read `AGENTS.md`, `PRODUCT.md`, `DESIGN.md`, `PROJECT_OVERVIEW.md`, `BUGS.md`, `FL-17`, `FL-03`, and required skills | N/A | Read before implementation & hardening | PASS | — |
| R1-AC03 | Source audit coverage recorded | `docs/fl17-v2/SOURCE-AUDIT.md` | N/A | Module groups & baseline checks recorded | PASS | — |
| R1-AC04 | All enrollment mutation paths identified | `docs/fl17-v2/ENROLLMENT-SOURCE-MAP.md` | N/A | All runtime write paths & final source identity strategy mapped | PASS | — |
| R1-AC05 | Transaction and lock inventory documented | `docs/fl17-v2/TRANSACTION-LOCK-MAP.md` | N/A | Lock order, FL-24/25 compatibility, and lock-hold risk mapped | PASS | — |
| R1-AC06 | Business contracts documented and preserved | `docs/fl17-v2/BUSINESS-CONTRACTS.md` | N/A | BC01–BC12 finalized without unresolved draft text | PASS | — |
| R1-AC07 | Source provenance model supports multiple grants | `EnrollmentSource` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Multiple independent sources recorded | PASS | Tracking-only in R1 (invalidation implemented in R2 Phases 06–07) |
| R1-AC08 | No duplicate canonical Enrollment | `@@unique([userId, courseId])` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Single canonical `Enrollment` preserved | PASS | — |
| R1-AC09 | Independent source grants remain distinct | `SELF_ENROLLMENT`, `COURSE_ASSIGNMENT:<id>`, `PROGRAM_ASSIGNMENT:<id>`, `APPROVAL_REQUEST:<id>` | `test:e2e fl17-v2-foundation` | Distinct rows in `EnrollmentSource`; no manufactured restricted grants | PASS | — |
| R1-AC10 | Repeated synchronization does not duplicate sources | `ON CONFLICT ("enrollmentId", "sourceKey")` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Sync + HR reconcile idempotent | PASS | — |
| R1-AC11 | Unknown legacy provenance remains protected | `20261227100000` + corrective `20261228100000` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Pre-V2 `ACTIVE` rows (even with `assignmentRuleId`) protected with `LEGACY_UNKNOWN` | PASS | — |
| R1-AC12 | Migration does not alter enrollment states | `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | `ACTIVE`/`CANCELLED` unchanged | PASS | — |
| R1-AC13 | Migration preserves historical learning data | `VideoProgress` & `Certificate` counts in `fl17-v2-foundation.e2e-spec.ts` | `test:e2e fl17-v2-foundation` | Fixture progress and certificate counts preserved | PASS | — |
| R1-AC14 | Manual cancellation is not accidentally reactivated | `NON_ADMIN_MANUAL_CANCELLED` + `enroll()` + `applyProgramCourseRegistration` + `requests.review()` | `test:e2e fl17-v2-foundation` | Blocked across all enrollment, program, request, sync, HR, and publication paths | PASS | Explicit reactivation endpoint implemented in R2 Phase 07 (`POST /admin/enrollments/:id/reactivate`) |
| R1-AC15 | Migration and deployment compatibility verified | `migration.e2e-spec.ts` + `fl17-v2-foundation.e2e-spec.ts` | `test:e2e migration` | Empty, seeded, repeat deploy PASS | PARTIAL | Mixed R1/R2 writers unsafe (drain old writers before migration). Multi-replica R2 worker coordination verified in Phase 05A/07 |
| R1-AC16 | Basic metadata editing works | `PATCH /admin/course-assignments/:id` + `EditAssignmentDialog.tsx` | `test:e2e fl17-v2-foundation` + Playwright | `expectedRevision` in request, `revision` in response. Notes and bounded date edits verified | PASS | — |
| R1-AC17 | Forbidden assignment fields cannot be changed | `forbidNonWhitelisted` + `UpdateAssignmentMetadataDto` | `test:e2e fl17-v2-foundation` + Playwright | `400` on `policy` / forbidden fields | PASS | — |
| R1-AC18 | Update RBAC and organization isolation enforced | `course_assignment:update` + `academicRules` + R1-06 tests | `test:e2e fl17-v2-foundation` | `403` for view-only/inactive membership; `404` for cross-org | PASS | — |
| R1-AC19 | Concurrent metadata edits do not overwrite each other | Atomic `revision` check in `assignments.service.ts` | `test:e2e fl17-v2-foundation` + Playwright | `409 ASSIGNMENT_REVISION_CONFLICT` | PASS | — |
| R1-AC20 | Effective deadline reconciliation is correct | `recalculateEnrollmentDeadlinesForCourses` + `AssignmentsService.remove` + `ProgramsService.save` + `reconcileAutoEnrollForUser` | `test:e2e fl17-v2-foundation` | Earlier/later/clear, overlap, delete, HR, archive, restore, independent schedule and report checks passed | PASS | AUTO_ENROLL date edits limited to 500 ACTIVE rows. Larger requests roll back with 422 |
| R1-AC21 | No learning access is granted or revoked by metadata edits | `updateMetadata` only recalculates `dueAt` on `ACTIVE` rows | `test:e2e fl17-v2-foundation` | No enrollments created/cancelled | PASS | — |
| R1-AC22 | Audit records reflect actual changes | `COURSE_ASSIGNMENT.UPDATE` in `AuditLog` | `test:e2e fl17-v2-foundation` | `ACADEMIC` audit entry verified | PASS | — |
| R1-AC23 | Frontend state, accessibility and error handling verified | `EditAssignmentDialog.tsx` + `fl17-v2-edit-assignment.spec.ts` | `playwright test fl17-v2-edit-assignment` | 409 draft and reload, 422 recovery and note-only payload verified | PASS | Mocked errors plus live BFF success with seeded session |
| R1-AC24 | Three languages and responsive behavior verified | `vi.ts`, `en.ts`, `zh-TW.ts` + viewports `320..1440` + dark mode | `playwright test fl17-v2-edit-assignment` | No document overflow at 320, 390, 767, 768 and 1440 across light/dark and `vi`/`en`/`zh-TW` | PASS | Mocked BFF |
| R1-AC25 | Relevant existing business-flow regressions pass | `fl17`, `fl17-publication`, `admin-courses`, `admin-phase3`, `fl15`, `fl24`, `fl25`, `migration` | `test:e2e` | Included in 99/99 PostgreSQL run | PASS | — |
| R1-AC26 | PostgreSQL integration tests pass | `fl17-v2-foundation.e2e-spec.ts` + `fl17-v2-perf.e2e-spec.ts` | `test:e2e` on PG 16.15 (`55483`) | 12 foundation tests plus one scale test with 11 forced waits | PASS | — |
| R1-AC27 | Backend and frontend build, TypeScript and lint checked | `nest build`, `next build`, `tsc --noEmit`, `eslint` on changed files | See Release 1 report | Builds & `tsc` PASS; changed-file lint 0 errors/0 warnings; frontend lint has 2 pre-existing baseline errors | PARTIAL | Pre-existing baseline lint errors in `CreateLessonModal.tsx` & `EditLessonModal.tsx`; 2 pre-existing backend unit spec failures |
| R1-AC28 | Documentation, final diff, commit and remote SHA verified | `docs/FL-17-V2-IMPLEMENTATION.md` + `docs/fl17-v2/*` + `git push` | `git rev-parse` & `git ls-remote` | Verified on Release 2 delivery branch (`feat/fl-17-v2-edit-smart-revoke`) | PASS | — |

## 2. Master 48-Criterion Plan Status

| Master Range | Scope | Release 2 Status |
| --- | --- | --- |
| **AC01 – AC20** | Phase 01 Source Audit, Phase 02 Business Contracts, Phase 03 Provenance & Safe Migration, Phase 04 Basic Metadata Editing | **PARTIAL** (see R1-AC15 and R1-AC27) |
| **AC21 – AC28** | Diff Preview (`409 PREVIEW_STALE`), Target/Policy Editing, Explicit Admin Cancel/Reactivate | **PASS** (Phase 05B P01–P28 + Phase 07 E01–E42 + Phase 08 G01–G08 **PASS**) |
| **AC29 – AC38** | Smart Revoke Execution (`MANUAL_RETENTION`, FL-06/07/08/10 protection, FL-24 seat confirmation, FL-25 preservation) | **PASS** (Phase 06 S01–S32 + Phase 07 bound offline seat consent & remaining-preview **PASS**) |
| **AC39 – AC48** | Persistent Background Batch/Worker Infrastructure, 50,000-Pair Scale Gate (without `TenantConfig FOR UPDATE` blocking), Advanced AND/OR Targeting, Full-Stack Live E2E | **PARTIAL** (Phase 05A D01–D24, Phase 06 S29/S31, Phase 07 E39/E40, and Phase 08 G06–G08 **PASS**; Release 3 AND/OR targeting **DEFERRED**) |

## 3. Phase 05A – Phase 08 Gate Criteria

- **Phase 05A (D01–D24, H01–H15):** All **PASS** (`fl17-v2-phase05a.e2e-spec.ts`, `fl17-v2-phase05a-hardening.e2e-spec.ts`, `fl17-v2-phase05a-scale.e2e-spec.ts`). See [Phase 05A Verification](PHASE-05A-VERIFICATION.md) and [Phase 05A Hardening](PHASE-05A-HARDENING.md).
- **Phase 05B (P01–P28):** All **PASS** (`fl17-v2-phase05b.e2e-spec.ts`, `fl17-v2-phase05b-scale.e2e-spec.ts`, Playwright `fl17-v2-phase05b-preview.spec.ts`). See [Phase 05B Verification](PHASE-05B-VERIFICATION.md).
- **Phase 06 (S01–S32):** All **PASS** (`fl17-v2-phase06.e2e-spec.ts`, `fl17-v2-phase06-scale.e2e-spec.ts`, Playwright `fl17-v2-phase06-smart-revoke.spec.ts` & `fl17-v2-phase06-live.spec.ts`). See [Phase 06 Verification](PHASE-06-VERIFICATION.md).
- **Phase 07 (E01–E42):** All **PASS** (`fl17-v2-phase07.e2e-spec.ts`, `fl17-v2-phase07-scale.e2e-spec.ts`, Playwright `fl17-v2-phase07-live.spec.ts`). See [Phase 07 Verification](PHASE-07-VERIFICATION.md).
- **Phase 08 (G01–G08):** All **PASS** (`fl17-v2-phase08-gate.e2e-spec.ts`, 18-suite final-candidate E2E regression, 50k scale, migration/worker lifecycle, mocked + live Playwright). See [Release 2 Final Gate](RELEASE-2-FINAL-GATE.md).
- **Gate 1 (`BIZ-01..04`, `BIZ-14`, `M19`):** All **PASS** (`gate1-policies.e2e-spec.ts`, `gate1-m19.e2e-spec.ts`, `fl17-v2-phase08-gate.e2e-spec.ts`). See [Master Hardening Plan §16](../BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md).

Master scopes retain the repository’s groupings. The checked-in baseline has no individual definitions for all 48 IDs. No new ID-to-requirement mapping is inferred. Phase 05A brings the durable prerequisite forward without changing acceptance meanings; Phase 06–08 Smart Revoke and Edit/Policy execution are verified under `AC21–AC38`.
