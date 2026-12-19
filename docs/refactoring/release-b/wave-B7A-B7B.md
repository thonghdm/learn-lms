# Release B — Step 0 Closure & Wave B7A–B7B Consolidated Report

**Branch:** `refactor/release-b-deep-architecture`  
**Starting Baseline:** `6e4a74296757a249310968bf716d0328cd1c96ab`  
**Commits (Separate Logical Commits):**
- **Step 0 (3.1 Certificate Binary Snapshot Asset):** `4e59b02` (`fix(certificates): preserve binary snapshot asset responses`)
- **Step 0 (3.2 Team Reports & BFF Idempotency Retention):** `5bf7a53` (`test(reports,bff): align team-reports privacy expectations and retain BFF idempotency check`)
- **Wave B7A (Pure Planning & Canonicalization):** `f7ae79d` (`refactor(assignments): consolidate canonicalization and pure planning`)
- **Wave B7B (Manifest Coordination):** `163d79b` (`refactor(assignments): extract manifest coordination`)
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`  
**Status:** **STEP 0 + WAVE B7A–B7B — DONE / READY FOR REVIEW** (B7C–B7D and B8 not started)

---

## 1. Step 0 — Closure of B5–B6 Outstanding Findings

### 1.1 Certificate Snapshot Asset Binary Response (`4e59b02`)

- **Root Cause (Historical):** `LegacyAccessInterceptor` (`backend/src/organizations/legacy-access.interceptor.ts`) applied `redact(value)` to every controller return object other than `Date`, converting `StreamableFile` into a plain JSON object `{ options, stream }` via `Object.entries(...)` before NestJS's response handler could pipe the stream.
- **Minimal Scoped Fix:** Updated `redact` in `LegacyAccessInterceptor` to return `StreamableFile` and `Buffer` instances untouched (`value instanceof StreamableFile || Buffer.isBuffer(value)`). Preserved ownership checks, `OrgUnit` scope, SHA-256 integrity verification, `X-Content-Type-Options: nosniff`, and `Cache-Control: private, no-store`.
- **Regression Verification:** Added binary assertions (`content-type: image/png`, `Buffer.isBuffer(body) === true`, `x-content-type-options: nosniff`, `cache-control: private, no-store`, and exact SHA-256 match against `FrozenAsset.assetHash`) to `backend/test/gate3-learning-data-integrity.e2e-spec.ts`. Reproduced failure before fix (`95982d3af...` JSON hash vs `ebf4f635a...` PNG hash) and verified `5/5` PASS after fix (`19.283 s`).

### 1.2 Team Report Verification & BFF Idempotency Retention (`5bf7a53`)

- **`team-reports.verify.cjs:206`:** Confirmed that `mgrN` is a scoped Team Manager (`allowedOrgUnitIds` set), so `D12-01`/`D12-02` (`ReportDataService.satisfactionReport` `restrictAnonymous = true`) intentionally suppresses anonymous feedback in Team Center JSON/CSV exports even when `>= 5` anonymous learners exist. Updated `team-reports.verify.cjs` to expect `anonymousSuppressed === true` and `summary.totalResponses === 1` for `mgrN`, updated `ReportDataService.prototype` monkey-patching for `RepeatableRead` `new ReportDataService(...)` instances, and aligned `sat.pagination.total` (`2` identified rows vs `7` summary responses). *(Note: unrelated pre-existing `team-reports.verify.cjs:358` `/team-center/attendance/sessions` `ONLINE` course fixture remains outside B5–B6 scope.)*
- **BFF Idempotency Test Retention:** Added a retained `node:test` assertion in `frontend/lib/bff.test.ts` verifying `"idempotency-key"` in `FORWARDED_REQUEST_HEADERS` (`12/12` PASS).

---

## 2. Sub-Wave Structural Records

### Wave B7A — Assignment Pure Planning & Canonicalization (`f7ae79d`)

- **Extracted modules:**
  - [`backend/src/admin/assignments/assignment-edit-canonicalizer.ts`](../../../backend/src/admin/assignments/assignment-edit-canonicalizer.ts) (`306` LOC, `8,466` B, `52` AST decision sites): `CANONICAL_DELETE_PAYLOAD_HASH`, `hashCanonicalPayload`, `hasTimezoneOffset`, `normalizeIsoOrNull`, `canonicalizeEditRulePayload`, `assertNoDuplicateAssignmentRule`, `resolveRuleContent`. Reuses `sortedStringIds` from `smart-revoke-decision.ts`.
  - [`backend/src/admin/assignments/assignment-offline-consent.ts`](../../../backend/src/admin/assignments/assignment-offline-consent.ts) (`183` LOC, `5,145` B, `25` AST decision sites): `buildConsentedOfflineSeatsSnapshot`, `parseConsentedOfflineSeats`, `buildConsentedOfflineMap`, `hasBoundSeatConsent`, `hasAllRegisteredSeatsConsent` (preserving M19 binding to `attendanceId` and `updatedAtMs`).
  - [`backend/src/admin/assignments/assignment-batch-planner.ts`](../../../backend/src/admin/assignments/assignment-batch-planner.ts) (`164` LOC, `4,810` B, `15` AST decision sites): `collectAuthoritativeOtherSources`, `planSmartRevokeBatchPair` (consolidating duplicated Smart Revoke + approved preview scope + offline consent planning between `processDeleteRuleBatchInTx` and `processEditRuleBatchInTx`; zero DB writes, locks, or transactions).
- **Unit & characterization tests added:** `assignment-edit-canonicalizer.spec.ts`, `assignment-offline-consent.spec.ts`, `assignment-batch-planner.spec.ts`.

### Wave B7B — Manifest & Effective-State Coordination (`163d79b`)

- **Extracted module:**
  - [`backend/src/admin/assignments/assignment-manifest.helper.ts`](../../../backend/src/admin/assignments/assignment-manifest.helper.ts) (`382` LOC, `11,684` B, `36` AST decision sites): `parseManifestCursor`, `formatManifestCursor`, `prepareManifestChunkInTx` (keyset pagination over `AssignmentChangePreviewItem` / `Enrollment`, `unnest` bulk insert into `AssignmentOperationItem`, cursor progression & `manifestSealed` update using caller `tx`), `computeRemainingImpactSnapshot` (remaining items, `OfflineAttendance` drift check, `remainingPreviewHash`).
- **Preserved ownership:** `AssignmentOperationsService` retains `$transaction`, worker lease/fencing checks, `verifyAndLockAuthorizingActor`, `pauseForReviewInTx`, `finalizeOperationInTx`, and batch execution (`processEditRuleBatchInTx`, `processDeleteRuleBatchInTx`, deferred to B7C–B7D).
- **Unit tests added:** `assignment-manifest.helper.spec.ts`.

---

## 3. Before / After LOC, Bytes & AST Decision Sites

| File | Before LOC / Bytes / Dec | After LOC / Bytes / Dec | Delta LOC / Dec |
|---|---:|---:|---:|
| `legacy-access.interceptor.ts` | `188` / `6,887` / `59` | `195` / `7,014` / `61` | `+7` / `+2` |
| `assignment-operations.service.ts` | `5,670` / `189,947` / `591` | `4,937` / `166,029` / `467` | `-733` / `-124` |
| `assignment-preview.service.ts` | `2,063` / `66,702` / `249` | `1,862` / `61,001` / `204` | `-201` / `-45` |
| `assignment-edit-canonicalizer.ts` | `0` / `0` / `0` | `306` / `8,466` / `52` | `+306` / `+52` |
| `assignment-offline-consent.ts` | `0` / `0` / `0` | `183` / `5,145` / `25` | `+183` / `+25` |
| `assignment-batch-planner.ts` | `0` / `0` / `0` | `164` / `4,810` / `15` | `+164` / `+15` |
| `assignment-manifest.helper.ts` | `0` / `0` / `0` | `382` / `11,684` / `36` | `+382` / `+36` |
| **Total Assignment Production** | **`7,733` / `256,649` / `840`** | **`7,834` / `257,135` / `799`** | **`+101` / `-41`** |

---

## 4. Cumulative Verification Ledger

| Check | Command / Scope | Result / Duration | Status |
|---|---|---|---|
| Backend TypeScript | `pnpm --dir backend exec tsc --noEmit` | Exit `0` | **PASS** |
| Backend Nest build | `pnpm --filter lets-learn build` | Exit `0` | **PASS** |
| Changed-file ESLint | `eslint --fix` + verify on 9 changed/new BE files | `0` errors | **PASS** |
| Runtime import cycles | AST cycle scan over `backend/src/` (`284` files) | `0` cycles | **PASS** |
| Assignment unit suites | `pnpm --dir backend test -- --testPathPatterns="admin/assignments"` | `6/6` suites, `19/19` tests (`12.168 s`) | **PASS** |
| Frontend BFF unit test | `pnpm --dir frontend exec node --test lib/bff.test.ts` | `5/5` suites, `12/12` tests (`155 ms`) | **PASS** |
| Frontend Next build | `pnpm --filter lets-learn-web-frontend build` | `46/46` routes (`12 s`) | **PASS** |
| Gate 3 snapshot binary E2E | `test/gate3-learning-data-integrity.e2e-spec.ts` on `127.0.0.1:55455` | `1/1` suite, `5/5` tests (`19.283 s`) | **PASS** |
| Non-scale Assignment/HR PG16 E2E | `fl17`, `fl17-publication`, `fl17-v2-{foundation,phase05a,phase05a-hardening,phase05b,phase06,phase07,phase08-gate}`, `org-unit-transfers`, `fl27-bootstrap-workers`, `gate1-m19` on `127.0.0.1:55455` | `12/12` suites, `67/67` tests (`172.459 s`) | **PASS** |
| Manifest scale PG16 E2E | `test/fl17-v2-phase05a-scale.e2e-spec.ts` on `127.0.0.1:55455` | `50,000` pairs, `manifestPrepMs=5288`, `timeoutCount=0` (`33.875 s`) | **PASS** |
| FL-17 Preview/Edit Playwright | `fl17-v2-edit-assignment.spec.ts` + `fl17-v2-phase05b-preview.spec.ts` (`127.0.0.1:3177`) | `3/3` tests (`13.6 s`) | **PASS** |
| Storage isolation | `backend/uploads/` before/after inventory + `git diff --check` | `Count: 0`, `0` delta | **PASS** |
