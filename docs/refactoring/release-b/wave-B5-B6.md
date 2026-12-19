# Release B — BFF Idempotency Fix & Wave B5–B6 Consolidated Backend Report

**Branch:** `refactor/release-b-deep-architecture`  
**Starting Baseline:** `6521f030308608168afe3587b3083670d45d4483`  
**Commits (Separate Logical Commits):**
- **BFF Idempotency Fix:** `8bbf19a` (`fix(bff): preserve idempotency keys for retry-safe mutations`)
- **B5 (`ReportDataService`):** `a03f96e` (`refactor(backend): extract B5 ReportDataService satisfaction cohort grouping module`)
- **B6 (`CertificateSnapshotService`):** `3ecc105` (`refactor(backend): extract B6 CertificateSnapshotService staging and payload modules`)
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`  
**Status:** **BFF FIX + WAVE B5–B6 — DONE / READY FOR REVIEW** (B7A–B7D not started)

---

## 1. Targeted BFF Idempotency Fix (`8bbf19a`, Separate from Refactoring)

- **Root Cause:** `FORWARDED_REQUEST_HEADERS` in [`frontend/app/api/bff/[...path]/route.ts`](../../../frontend/app/api/bff/[...path]/route.ts) omitted `idempotency-key`, stripping browser `Idempotency-Key` headers before forwarding to the NestJS backend on homework submission (`POST /courses/:id/homework/assignments/:assignmentId/submissions`), manual question import commit (`POST /admin/questions/import/commit`), and manual question import commit-file (`POST /admin/questions/import/commit-file`).
- **Reproduction Before Fix:** Live BFF call with `Idempotency-Key` + different payload returned `201` instead of `409`.
- **Minimal Scoped Fix:** Added `"idempotency-key"` to `FORWARDED_REQUEST_HEADERS` without broadening the allowlist or altering authentication, CSRF (`isSameOriginMutation`), `INTERNAL_API_KEY`, tenant scope, or authorization.
- **Live BFF Regression (`9/9` assertions PASS):**
  - Homework submit: same key + identical payload replays original `submissionId` with `1` attempt row (quota preserved); same key + different payload returns `409`; cross-account key reuse by a second learner creates an isolated submission.
  - Question import `commit` & `commit-file`: same key + identical payload replays original result with `1` DB row; same key + different payload returns `409`.
  - Unauthorized & CSRF: unauthenticated (`401`), learner on admin route (`403`), and cross-origin `Origin` (`403`) remain denied.

---

## 2. Sub-Wave Structural Records

### Wave B5 — `ReportDataService` (`a03f96e`)

- **Changed files:**
  - [`backend/src/admin/overview/report-data.service.ts`](../../../backend/src/admin/overview/report-data.service.ts)
  - [`backend/src/admin/overview/satisfaction-cohort-grouping.ts`](../../../backend/src/admin/overview/satisfaction-cohort-grouping.ts) (new)
  - [`backend/src/admin/overview/satisfaction-cohort-grouping.spec.ts`](../../../backend/src/admin/overview/satisfaction-cohort-grouping.spec.ts) (new, test)
- **Moved & consolidated responsibilities:**
  - `satisfaction-cohort-grouping.ts`: `buildSatisfactionSearchWhere` (PII search restricted to `anonymous: false`), `projectSatisfactionEntry` (masking `id`, `userId`, `username`, `email`, `employeeCode`, `orgUnitName`, `comment`, `submittedAt` on anonymous rows), `buildSatisfactionEntries` (privacy-mode-aware pairing of reviews & surveys), and `groupAndSuppressSatisfactionCohorts` (`MIN_ANONYMOUS_COHORT = 5` overall and per-cohort complementary suppression, `null` vs `0` summary semantics).
  - `report-data.service.ts`: consolidated duplicate cursor-paginated batch loops (`fetchAllReviews` / `fetchAllSurveys`) into shared `fetchCursorBatches`.
- **Preserved contracts:** `RepeatableRead` transaction (`timeout: 30_000`), `OrgUnit` tree scope, `Cache-Control: private, no-store`, `REPORT_CSV_MAX_ROWS` (`10,000` -> `413`), distinct-user counting, and MBTI threshold (`10`) separation.
- **Before/after LOC & complexity (AST decision sites):**
  - `report-data.service.ts`: `1,051 -> 862` LOC (`177 -> 138` decision sites)
  - `satisfaction-cohort-grouping.ts`: `0 -> 272` LOC (`0 -> 34` decision sites)
  - Unit tests: `+210` LOC (`12` decision sites)

### Wave B6 — `CertificateSnapshotService` (`3ecc105`)

- **Changed files:**
  - [`backend/src/progress/certificate-snapshot.service.ts`](../../../backend/src/progress/certificate-snapshot.service.ts)
  - [`backend/src/progress/certificate-asset-staging.ts`](../../../backend/src/progress/certificate-asset-staging.ts) (new)
  - [`backend/src/progress/certificate-asset-staging.spec.ts`](../../../backend/src/progress/certificate-asset-staging.spec.ts) (new, test)
  - [`backend/src/progress/certificate-snapshot-payload.ts`](../../../backend/src/progress/certificate-snapshot-payload.ts) (new)
  - [`backend/src/progress/certificate-snapshot-payload.spec.ts`](../../../backend/src/progress/certificate-snapshot-payload.spec.ts) (new, test)
- **Moved responsibilities:**
  - `certificate-asset-staging.ts`: `isPrivateOrReservedIp` (SSRF protection), `detectImageMagicBytes` (PNG/JPEG/WEBP), `readSafeLocalAssetFile` (`lstat` + `realpath` containment + `MAX_ASSET_BYTES`), `fetchSafeRemoteAsset` (HTTPS-only, DNS check, `redirect: 'error'`, timeout), `loadCertificateAssetBuffer`, and `stageCertificateAssetUrl` (`wx` atomic write + `FrozenAsset` `STAGED` upsert outside DB transaction locks).
  - `certificate-snapshot-payload.ts`: `RENDER_CONTRACT_VERSION`, `PINNED_FONTS`, `formatCertificateDisplayName`, `buildExternalCertificateSnapshotPayload`, and `buildCourseCertificateSnapshotPayload`.
- **Preserved contracts:** `createSnapshotInTx(tx, ...)` caller TX ownership, atomic certificate issuance, offline attendance TX2 recovery, `getSnapshotAsset` owner/admin/`OrgUnit` authorization + SHA-256 fail-closed integrity check, historical/legacy dynamic rendering, and `cleanupStagedOrphanAssets`.
- **Before/after LOC & complexity (AST decision sites):**
  - `certificate-snapshot.service.ts`: `608 -> 338` LOC (`142 -> 36` decision sites)
  - `certificate-asset-staging.ts`: `0 -> 221` LOC (`0 -> 66` decision sites)
  - `certificate-snapshot-payload.ts`: `0 -> 183` LOC (`0 -> 40` decision sites)
  - Unit tests: `+193` LOC (`79 + 114`)

---

## 3. Combined B5–B6 LOC & Complexity Summary

| Metric | Before | After | Delta |
|---|---:|---:|---:|
| Production LOC (B5 + B6) | `1,659` | `1,876` | `+217` (`ReportDataService` `-189`, `CertificateSnapshotService` `-270`) |
| Test LOC added | `0` | `403` | `+403` (`3` new unit spec files) |
| AST Decision Sites (B5 + B6) | `319` | `314` | `-5` (`ReportDataService` `-39`, `CertificateSnapshotService` `-106`) |

---

## 4. Cumulative Verification Ledger

| Check | Command / Scope | Result | Status |
|---|---|---|---|
| Backend TypeScript | `pnpm --dir backend exec tsc --noEmit` | Exit `0` | **PASS** |
| Backend Nest build | `pnpm --filter lets-learn build` | Exit `0` | **PASS** |
| Frontend ESLint | `pnpm --filter lets-learn-web-frontend lint` | `0` errors, `4` pre-existing warnings | **PASS** |
| Frontend TypeScript | `pnpm --dir frontend exec tsc --noEmit` | Exit `0` | **PASS** |
| Frontend Next build | `pnpm --filter lets-learn-web-frontend build` | `46/46` routes | **PASS** |
| Frontend BFF unit test | `pnpm --dir frontend exec node --test lib/bff.test.ts` | `4/4` suites, `11/11` tests | **PASS** |
| B5 + B6 unit tests | `src/admin/overview/` (`3/3`, `32/32`) + `src/progress/` (`4/4`, `13/13`) | `7/7` suites, `45/45` tests | **PASS** |
| Isolated PG16 E2E (`127.0.0.1:55453`) | `fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation` (`3/3`, `23/23`); `gate3-learning-data-integrity`, `gate4-offline-attendance-completion`, `fl25-attendance` (`3/3`, `24/24`) | `6/6` suites, `47/47` tests | **PASS** |
| FL-12 live PG16 script | `node backend/test/fl12-review-survey.verify.cjs` | `12/12` checks | **PASS** |
| Live BFF Idempotency (`127.0.0.1:3312`/`3174`) | Homework submit, question import `commit` & `commit-file`, `409` conflict, quota, cross-account, `401`/`403` CSRF | `9/9` assertions | **PASS** |
| Live B5 & B6 BFF checks (`127.0.0.1:3313`/`3175`) | 4 vs 5 anonymous suppression, CSV `private, no-store`, certificate approve -> `CertificateSnapshot` + `FrozenAsset` + `403` cross-learner | `6/6` assertions | **PASS** |
| Storage isolation | `Get-ChildItem -Recurse -File backend/uploads` + SHA-256 inventory + `git status --short backend/uploads` | `Count: 0`, `0` delta | **PASS** |

---

## 5. Remaining Limitations & Blockers

- **Pre-existing `team-reports.verify.cjs:206`:** Fails on `/team-center/reports/satisfaction` because the legacy script expects `anonymousSuppressed === false` for a Team Manager scope, whereas `D12-01`/`D12-02` intentionally enforces `restrictAnonymous = true` on scoped `allowedOrgUnitIds`.
- **Pre-existing `StreamableFile` serialization on `GET /learner/certificates/:id/snapshot-assets/:assetHash`:** Observed in live BFF check (`ct=image/png; charset=utf-8`, `{"options":{"length":67},"stream":...}`) due to controller `StreamableFile` + `@Res({ passthrough: true })` outside B6 scope; `CertificateSnapshotService.getSnapshotAsset` itself verifies SHA-256 integrity on disk and returns the exact buffer.
- **Unchanged blockers:** Live Backblaze B2 staging (`OR-01`) and physical mobile device verification (`OR-05`) remain unchanged.
- **Deferred:** Waves B7A–B7D and B8 (including 50k assignment scale tests) were not started in this batch.

---

## 6. Cross-Flow Documentation Updates

- [`docs/PROJECT_OVERVIEW.md`](../../PROJECT_OVERVIEW.md)
- [`docs/BUGS.md`](../../BUGS.md)
- [`docs/flows/FL-07-homework.md`](../../flows/FL-07-homework.md)
- [`docs/flows/FL-09-assessment-admin.md`](../../flows/FL-09-assessment-admin.md)
- [`docs/flows/FL-10-certificates.md`](../../flows/FL-10-certificates.md)
- [`docs/flows/FL-12-feedback.md`](../../flows/FL-12-feedback.md)
- [`docs/flows/FL-20-admin-reports.md`](../../flows/FL-20-admin-reports.md)
- [`docs/flows/FL-23-team.md`](../../flows/FL-23-team.md)
- [`docs/flows/FL-25-attendance.md`](../../flows/FL-25-attendance.md)
- [`docs/refactoring/release-b/MASTER-PLAN.md`](MASTER-PLAN.md)
- [`docs/refactoring/release-b/ACCEPTANCE-MATRIX.md`](ACCEPTANCE-MATRIX.md)
- [`docs/refactoring/release-b/OPEN-RISKS.md`](OPEN-RISKS.md)
