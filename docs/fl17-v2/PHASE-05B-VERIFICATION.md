# FL-17 V2 — Phase 05B Verification Report

**Date:** 2026-12-17  
**Branch:** `feat/fl-17-v2-edit-smart-revoke`  
**Phase 05A Hardened Baseline:** `6e4c90a758dc521fd4e21f47d594f14c289a7b4d`  
**Environment:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`, disposable PostgreSQL 16 (`postgres:16-alpine` on `127.0.0.1:55496`, isolated schemas via `backend/test/postgres-test-db.ts`).

## 1. P01–P28 Acceptance Verification

| ID | Requirement | Verification Evidence | Actual Result |
|---|---|---|---|
| P01 | Baseline & Phase 05A handoff verification | `fl17-v2-phase05b.e2e-spec.ts` (`P01`) + `fl17-v2-phase05a-hardening.e2e-spec.ts` (7/7) | **PASS** |
| P02–P18 | Course/program edit & delete previews, distinct counts, source validity, protections, offline/pending/deadline impacts, deterministic `previewHash` | `fl17-v2-phase05b.e2e-spec.ts` (`P02-P18`) | **PASS** |
| P19–P24 | Stale detection (`409 PREVIEW_STALE`), actor/org isolation, expiration/payload binding, zero access changes | `fl17-v2-phase05b.e2e-spec.ts` (`P19-P24`) | **PASS** |
| P25 | 50,000-pair bounded planning & concurrent HR/learner latency | `fl17-v2-phase05b-scale.e2e-spec.ts` (`P25`) | **PASS** |
| P26–P27 | Frontend error/stale recovery, 3 locales (`vi`/`en`/`zh-TW`), light/dark, `320px`–`1440px` | Playwright `fl17-v2-phase05b-preview.spec.ts` + `fl17-v2-edit-assignment.spec.ts` (3/3) | **PASS** (Mocked BFF) |
| P28 | Regression & documentation gate | E2E suites + `migration.e2e-spec.ts` (10/10) + builds + docs | **PASS** (see §3 for scope) |

## 2. 50,000-Pair Scale & Performance Measurements (`fl17-v2-phase05b-scale.e2e-spec.ts`)

All runs executed on local isolated PostgreSQL 16 (`127.0.0.1:55496`) with **0 ms `TenantConfig FOR UPDATE` lock duration**, **0 timeouts**, and **0 deadlocks**:

| Employees | Courses | Pairs | Preview Planning (ms) | RSS Delta (MB) | Concurrent HR Latency (ms) | Concurrent Learner Latency (ms) |
|---:|---:|---:|---:|---:|---|---|
| 10 | 50 | 500 | 235 ms | 0 MB | — | — |
| 100 | 50 | 5,000 | 715 ms | 8 MB | — | — |
| 500 | 50 | 25,000 | 3,265 ms | 38 MB | — | — |
| 1,000 | 50 | 50,000 | 6,794 ms | 203 MB | `[524, 372, 395]` | `[31, 3, 20]` |

- **Total preview storage across all 4 tiers:** `52,076,544` bytes (~49.7 MB) in `AssignmentChangePreview` + `AssignmentChangePreviewItem`.

## 3. Regression & Build Gate

- **PostgreSQL 16 E2E Suites Passed:**
  - `migration.e2e-spec.ts` (10/10)
  - `fl17-v2-phase05a.e2e-spec.ts` (PASS)
  - `fl17-v2-phase05a-hardening.e2e-spec.ts` (7/7)
  - `fl17-v2-phase05b.e2e-spec.ts` (3/3)
  - `fl17-v2-phase05b-scale.e2e-spec.ts` (1/1)
  - `fl17-v2-foundation.e2e-spec.ts` (PASS)
  - `fl17.e2e-spec.ts` (PASS)
  - `fl17-publication.e2e-spec.ts` (PASS)
  - `admin-phase3.e2e-spec.ts` (PASS)
  - `admin-courses.e2e-spec.ts` (19/19)
  - `org-unit-transfers.e2e-spec.ts` (PASS)
  - `fl24-offline-sessions.e2e-spec.ts` (PASS)
  - `fl25-attendance.e2e-spec.ts` (PASS)
  - `fl27-bootstrap-workers.e2e-spec.ts` (PASS)
- **Playwright UI:** `fl17-v2-edit-assignment.spec.ts` + `fl17-v2-phase05b-preview.spec.ts` (3/3 PASS, mocked BFF against `next start`).
- **Builds & TypeScript:** `nest build` (PASS), `backend` `tsc --noEmit` (PASS), `next build` (PASS, 46 routes), `frontend` `tsc --noEmit` (PASS), changed-file frontend `eslint` (0 errors, 0 warnings).
- **Not Run / Baseline Notes:** Live full-stack browser against real NestJS+PostgreSQL for Phase 05B preview UI was not run separately (covered via mocked BFF Playwright + real PostgreSQL API E2E). Smart Revoke execution remains unimplemented by design.
