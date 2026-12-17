# FL-17 V2 — Master Implementation Document (Release 1)

## 1. Executive Summary
Release 1 of **FL-17 V2** establishes the multi-source enrollment provenance foundation (`EnrollmentSource`), conservative PostgreSQL migration, `ADMIN_MANUAL` cancellation protection, optimistic concurrency (`CourseAssignmentRule.revision`), and safe metadata editing (`PATCH /admin/course-assignments/:id` for `note` and `dueAt`) while preserving 100% of existing LMS enrollment, learning progress, certificate, attendance, and reporting behavior.

## 2. Git Baseline and Branch
- **Baseline:** `origin/main` at `4c5d2e988474250b4f01914debaec729610b73b8`
- **Branch:** `feat/fl-17-v2-enrollment-foundation`
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`

## 3. Release Roadmap
- **Release 1 (This Delivery):** Phase 01 Source Audit, Phase 02 Business Contracts, Phase 03 Enrollment Sources & Safe Migration, Phase 04 Basic Assignment Metadata Editing.
- **Release 2 (Deferred):** Diff Preview (`409 PREVIEW_STALE`), Smart Revoke execution, `MANUAL_RETENTION`, FL-24 seat confirmation, target/policy editing, explicit admin cancel/reactivate.
- **Release 3 (Deferred):** Persistent background job infrastructure for 50,000-pair scale, advanced AND/OR targeting.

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

## 5. Verification Summary
- **Backend E2E (PostgreSQL 16, isolated schemas on port 55439):** 9/9 suites, 91/91 tests passed (`fl17`, `fl17-publication`, `fl17-v2-foundation`, `migration`, `admin-courses`, `admin-phase3`, `fl15-org-units-security`, `fl24-offline-sessions`, `fl25-attendance`), plus `fl17-v2-perf` (1/1 passed, 50,000 pairs).
- **Playwright (Mocked BFF):** `fl17-v2-edit-assignment.spec.ts` 1/1 passed across 5 viewports (`320`–`1440px`).
- **Builds & Typecheck:** `nest build`, `next build`, `backend tsc --noEmit`, `frontend tsc --noEmit` all passed. Changed-file `eslint` passed with 0 errors and 0 warnings (repo-wide `eslint` has 2 pre-existing errors in `CreateLessonModal.tsx` and `EditLessonModal.tsx`).
