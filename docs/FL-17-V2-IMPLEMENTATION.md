# FL-17 V2 — Master Implementation Document (Release 1)

## 1. Executive Summary
Release 1 of **FL-17 V2** establishes the multi-source enrollment provenance foundation (`EnrollmentSource`), conservative PostgreSQL migration + corrective hardening migration, `ADMIN_MANUAL` cancellation protection across all enrollment and sync paths, optimistic concurrency (`CourseAssignmentRule.revision`), and safe metadata editing (`PATCH /admin/course-assignments/:id` for `note` and `dueAt`) with the [final gate and evidence](fl17-v2/RELEASE-1.md). Changing an AUTO_ENROLL deadline is limited to 500 active enrollments across covered courses.

## 2. Git Baseline and Branch
- **Baseline:** `origin/main` at `4c5d2e988474250b4f01914debaec729610b73b8`
- **Branch:** `feat/fl-17-v2-enrollment-foundation`
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`

## 3. Release Roadmap
- **Release 1 (This Delivery):** Phase 01 Source Audit, Phase 02 Business Contracts, Phase 03 Enrollment Sources & Safe Migration, Phase 04 Basic Assignment Metadata Editing, Release 1 Hardening.
- **Release 2 (Completed & Gate-Verified):**
  - [Phase 05A — Durable Assignment Operations](fl17-v2/PHASE-05A.md) ([Implementation](fl17-v2/PHASE-05A-IMPLEMENTATION.md), [Verification D01–D24](fl17-v2/PHASE-05A-VERIFICATION.md), [Hardening H01–H15](fl17-v2/PHASE-05A-HARDENING.md))
  - [Phase 05B — Assignment Diff Preview & Confirmation Foundation](fl17-v2/PHASE-05B-IMPLEMENTATION.md) ([Verification P01–P28](fl17-v2/PHASE-05B-VERIFICATION.md))
  - [Phase 06 — Smart Revoke & Learning Data Protection](fl17-v2/PHASE-06-IMPLEMENTATION.md) ([Verification S01–S32](fl17-v2/PHASE-06-VERIFICATION.md))
  - [Phase 07 — Full Assignment Editing, Policy Transitions & Admin Enrollment Management](fl17-v2/PHASE-07-IMPLEMENTATION.md) ([Verification E01–E42](fl17-v2/PHASE-07-VERIFICATION.md))
  - **Phase 08 — Final Integration & Acceptance Gate:** [Release 2 Final Gate](fl17-v2/RELEASE-2-FINAL-GATE.md) · [Release 2 Deployment Runbook](fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md) — **READY FOR MERGE** (controlled drain required for production rollout).
- **Release 3 (Deferred):** Advanced AND/OR targeting.

## 4. Supporting Documentation
- [Source Audit](fl17-v2/SOURCE-AUDIT.md)
- [Enrollment Source Map](fl17-v2/ENROLLMENT-SOURCE-MAP.md)
- [Transaction & Lock Map](fl17-v2/TRANSACTION-LOCK-MAP.md)
- [RBAC Matrix](fl17-v2/RBAC-MATRIX.md)
- [Business Contracts (BC01–BC12)](fl17-v2/BUSINESS-CONTRACTS.md)
- [Acceptance Criteria (28 R1 + 48 Master)](fl17-v2/ACCEPTANCE-CRITERIA.md)
- [Concurrency Matrix (18 Scenarios)](fl17-v2/CONCURRENCY-MATRIX.md)
- [Performance Report (10–1,000 users × 50 courses)](fl17-v2/PERFORMANCE-REPORT.md)
- [Release 1 Summary](fl17-v2/RELEASE-1.md)

## 5. Historical hardening findings at 922cfa8

The [final gate](fl17-v2/RELEASE-1.md) supersedes these measurements and the assignment-origin heuristic.

| Finding ID | Severity | Reproduction | File & Line Evidence | Resolution | Regression Test | Actual Result | Remaining Limitations |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **R1-01** | **P0 Critical** | Pre-V2 `ACTIVE` enrollment originated from self-enroll or approval, then received `assignmentRuleId` before V2; migration `20261227100000` only created `COURSE_ASSIGNMENT:<ruleId>` without `LEGACY_UNKNOWN`. | `backend/prisma/migrations/20261227100000_fl17_v2_enrollment_foundation/migration.sql:108-150` | Added corrective idempotent migration `20261228100000_fl17_v2_harden_legacy_provenance/migration.sql` adding `LEGACY_UNKNOWN` (`ACTIVE`) alongside backfilled rule links (`es."grantedAt" = e."createdAt" AND es."grantedAt" < es."createdAt"`). | `fl17-v2-foundation.e2e-spec.ts` (`M01-M08`) | PASS (10/10 suite) | Applied to pre-V2 rows; post-V2 runtime rows unaffected |
| **R1-02** | **P0 Critical** | `EnrollmentsService.enroll`, `applyProgramCourseRegistration`, and `EnrollmentRequestsService.review` could reactivate or approve `ADMIN_MANUAL`-cancelled enrollments; `BUSINESS-CONTRACTS.md` contained draft `"rejects ADMIN_MANUAL? Wait"`. | `backend/src/enrollments/enrollments.service.ts:46-75`, `backend/src/enrollments/program-registration.ts:61-69`, `backend/src/admin/assignments/enrollment-requests.service.ts:143-160`, `docs/fl17-v2/BUSINESS-CONTRACTS.md:89` | Added shared `NON_ADMIN_MANUAL_CANCELLED` & `ADMIN_MANUAL_REACTIVATION_MESSAGE` in `enrollment-sources.ts`, enforced in `enroll()`, `applyProgramCourseRegistration()`, and `EnrollmentRequestsService.review()`; finalized BC03/BC04 text. | `fl17-v2-foundation.e2e-spec.ts` (`R1-02`) | PASS | Explicit admin reactivation endpoint deferred to R2 |
| **R1-03** | **P1 High** | `EnrollmentSource.status = 'ACTIVE'` is not invalidated in R1 on rule delete (`SetNull`), audience exit, program removal, or unenroll; risked being misread as live access proof. | `backend/src/enrollments/enrollment-sources.ts:42-98`, `docs/fl17-v2/BUSINESS-CONTRACTS.md:67-70` | Documented R1 tracking-only lifecycle and mandatory R2 live-validity checks; verified existing access is never unexpectedly altered. | `fl17-v2-foundation.e2e-spec.ts` (`R1-03`) | PASS | Source invalidation / Smart Revoke deferred to R2 |
| **R1-04** | **P1 High** | Multi-program `PUBLIC` / `APPROVAL_REQUIRED` / `ASSIGNED_ONLY` source semantics needed verification against FL-03 and B-005. | `backend/src/enrollments/program-registration.ts:43-91`, `backend/src/admin/assignments/enrollment-targets.service.ts:488-533` | Verified and documented final source identity strategy in `ENROLLMENT-SOURCE-MAP.md`. | `fl17-v2-foundation.e2e-spec.ts` (`R1-04`) | PASS | `SELF_ENROLLMENT` is course-level (`sourceKey = 'SELF_ENROLLMENT'`) |
| **R1-05** | **P1 High** | `recalculateEnrollmentDeadlinesForCourses()` could clear non-assignment `dueAt`, and wasn't called on rule deletion, HR transfer, or program republish/course removal. | `backend/src/enrollments/enrollment-sources.ts:108-220`, `assignments.service.ts:417-427`, `enrollment-targets.service.ts:120-133`, `programs.service.ts:353-377` | Added `has_assignment_origin` guard to preserve non-assignment `dueAt`, optional `userIds` filter, and wired recalculation into `remove()`, `reconcileAutoEnrollForUser()`, and `ProgramsService.save()`. | `fl17-v2-foundation.e2e-spec.ts` (`R1-05`) | PASS | — |
| **R1-06** | **P1 High** | Needed overlapping R1 concurrency & isolation verification and accurate deadlock wording. | `docs/fl17-v2/TRANSACTION-LOCK-MAP.md`, `backend/test/fl17-v2-foundation.e2e-spec.ts` | Corrected lock-map deadlock wording; added R1-06 tests for metadata vs sync, FL-24 seat, cross-org `404`, and inactive membership `403`. | `fl17-v2-foundation.e2e-spec.ts` (`R1-06`) | PASS | — |
| **R1-07** | **P1 High** | Prior perf benchmark only timed raw `enroll()`/`recalculate()`, not full R1 `updateMetadata()` + `TenantConfig FOR UPDATE` blocking. | `backend/test/fl17-v2-perf.e2e-spec.ts`, `docs/fl17-v2/PERFORMANCE-REPORT.md` | Measured full `updateMetadata()` (`63–94 ms` note-only, `5.6s–10.5s` `dueAt` at 5k–50k pairs); observed concurrent HR `reconcileAutoEnrollForUser()` timing out at `>5s` behind `TenantConfig FOR UPDATE`. | `fl17-v2-perf.e2e-spec.ts` | FAILED contention | R2 MUST use durable chunked/batch execution for 50k pairs |
| **R1-08** | **P1 High** | Acceptance & concurrency matrices needed strict alignment with original 48 AC / 18 C meanings and honest R1/R2 status. | `docs/fl17-v2/ACCEPTANCE-CRITERIA.md`, `docs/fl17-v2/CONCURRENCY-MATRIX.md` | Restored original C11–C18 & AC21–AC48 `DEFERRED` statuses; marked R1-AC15 and R1-AC27 `PARTIAL`. | Doc audit | PASS | Live cluster rolling-upgrade overlap unverified |
