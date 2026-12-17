# FL-17 V2 — Phase 06 Verification Report

**Date:** 2026-12-17  
**Branch:** `feat/fl17-v2-edit-smart-revoke`  
**Phase 05B Baseline:** `c3983f9f2436a97cb090d26942e7e1cc6f22a732`  
**Environment:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`, disposable PostgreSQL 16 (`postgres:16-alpine` on `127.0.0.1:55497`, isolated schemas via `backend/test/postgres-test-db.ts`).

## 1. Acceptance & Concurrency Gate Summary

- **S01–S28, S30, C12–C16 (`backend/test/fl17-v2-phase06.e2e-spec.ts`):** **4/4 PASS** — covers preview confirmation admission, `PREVIEW_STALE`, atomic reservation, idempotent & conflicting idempotency keys, `DELETE_RULE_KEEP_ENROLLMENTS` + `MANUAL_RETENTION`, effective deadline recalculation, independent source & `LEGACY_UNKNOWN` protection, `VideoProgress`/`AssessmentAttempt`/`AssessmentTimer`/`HomeworkSubmission`/`Certificate` protection, explicit offline seat consent & `CHECKED_IN` signature preservation, `ADMIN_MANUAL` invariants, HR reconciliation protection during active delete, lease fencing, `NEEDS_REVIEW` on offline drift + retry recovery, RBAC/org isolation, legacy `DELETE` guard, and safe preview cleanup.
- **S29 & S30 50,000-Pair Scale Gate (`backend/test/fl17-v2-phase06-scale.e2e-spec.ts`):** **1/1 PASS** — executed `1,000` employees × `50` courses (`49,999` active + `1` `ADMIN_MANUAL` = `50,000` pairs) with mixed protections, concurrent HR reconciliations (`[32, 21, 38, 17, 27] ms`), `0` timeouts, `0` deadlocks, `0` `TenantConfig FOR UPDATE` lock holds during execution:
  - Delete preview planning: `10,493 ms`
  - Operation admission: `201 ms`
  - Manifest preparation: `6,029 ms`
  - 50-batch execution: `36,966 ms` (`p50 = 674 ms`, `p95 = 928 ms`, `p99 = 3,757 ms`, `max = 3,757 ms`)
  - RSS delta: `313 MB`
- **S31 Live Full-Stack Browser Verification (`frontend/tests/fl17-v2-phase06-live.spec.ts`):** **1/1 PASS** — real Chromium → Next.js 16 BFF → NestJS 12 → PostgreSQL 16 → `AssignmentOperationsWorker` verified end-to-end (`u-eligible` `CANCELLED`/`SMART_REVOKE`, `u-inprogress` `ACTIVE`/`MANUAL_RETENTION`, rule deleted).
- **Playwright UI (`next start` on `127.0.0.1:3106`, mocked BFF):** **4/4 PASS** (`fl17-v2-phase06-smart-revoke.spec.ts`, `fl17-v2-phase05b-preview.spec.ts`, `fl17-v2-edit-assignment.spec.ts`).
- **Regression Suites (`--runInBand` on isolated PG 16):**
  - `migration.e2e-spec.ts` (**10/10 PASS**)
  - `fl17-v2-phase05b.e2e-spec.ts` (**3/3 PASS**)
  - `fl17-v2-phase05a.e2e-spec.ts`, `fl17-v2-phase05a-hardening.e2e-spec.ts`, `fl17-v2-foundation.e2e-spec.ts`, `fl17.e2e-spec.ts`, `fl17-publication.e2e-spec.ts`, `fl24-offline-sessions.e2e-spec.ts`, `fl25-attendance.e2e-spec.ts` (**7/7 suites, 73/73 tests PASS**).
- **Builds, TypeScript & Lint:**
  - Backend: `tsc --noEmit` (**PASS**), `nest build` (**PASS**).
  - Frontend: `tsc --noEmit` (**PASS**), `next build` (**PASS**, 46 routes), changed-file `eslint` (**0 errors, 0 warnings**).
- **Deferred Scope:** `C17` (policy transition `AUTO_ENROLL <-> APPROVAL_REQUIRED`), general target/policy mutation execution, explicit admin cancel/reactivate endpoints, and AND/OR targeting remain `DEFERRED` to subsequent phases. Local PostgreSQL 16 measurements do not constitute a production SLA claim.
