# Release B — Wave B1 Report: Architecture Hygiene, Auth Dependency Safety & Business Constant Consolidation

**Branch:** `refactor/release-b-deep-architecture`  
**Phase B0 Planning Commit (Wave B1 Start):** `1e25f6f38e7993571694d06043913caa286765c9`  
**Release A Frozen Acceptance Base:** `3d7de6b2153b4ba277fe2c0dc0f09ac8fd68763c`  
**Release A Application Source:** `9046daa568596c76a0dde6b382155a4280108d5f`  
**Frozen Gate 6 Ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958`  
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`, PostgreSQL `16` (`postgres:16-alpine` on disposable loopback ports `55449` and `55439`, never `5432`)  
**Status:** **WAVE B1 — DONE / READY FOR REVIEW** (B2+ not started)

---

## 1. Scope Executed (B1-A, B1-B, B1-C) & Explicit Deferrals

### B1-A — Frontend Runtime Import Cycle Elimination
- **Previous cycle (`1` SCC):** `frontend/lib/auth-client.ts` → `frontend/lib/team-center.ts` → `frontend/lib/api.ts` → `frontend/lib/auth-client.ts`
- **Resolution:**
  - Created zero-dependency leaf module `frontend/lib/team-nav-scope-cache.ts` (imports only `import type { TeamScopeSummary } from '@/types/team-center'`; zero imports of `api.ts`, `auth-client.ts`, `team-center.ts`, Axios, network clients, React, or browser storage).
  - Moved `navScope` state, `TEAM_NAV_SCOPE_TTL_MS = 30_000`, `clearTeamNavScopeCache()`, and `getOrFetchTeamNavScope(userId, loader)` into `team-nav-scope-cache.ts`.
  - Updated `frontend/lib/auth-client.ts` to import `clearTeamNavScopeCache` directly from `./team-nav-scope-cache`.
  - Updated `frontend/lib/team-center.ts` to delegate `fetchTeamNavScope` to `getOrFetchTeamNavScope(userId, () => fetchTeamScope(token))` (preserving `if (signal) return fetchTeamScope(token, signal);`) and re-export `clearTeamNavScopeCache` for backward compatibility.
- **Runtime Cycle Scan (AST over `backend/src` + `frontend`, 746 files):**
  - Before B1-A: **1** runtime cycle SCC (`api.ts <-> team-center.ts <-> auth-client.ts`).
  - After B1-A: **0** runtime cycle SCCs.

#### Cache Behavior Comparison (Before vs After)
| Aspect | Before (`team-center.ts`) | After (`team-nav-scope-cache.ts` + `team-center.ts`) |
|---|---|---|
| Data shape | `{ userId: string; expires: number; request: Promise<TeamScopeSummary> } \| undefined` | Identical |
| TTL | `30_000` ms (`expires > Date.now()`) | Identical (`TEAM_NAV_SCOPE_TTL_MS = 30_000`) |
| Cache key | `userId` (`navScope?.userId === userId`) | Identical |
| Promise deduplication | Concurrent calls for same `userId` within TTL return same `navScope.request` | Identical |
| `AbortSignal` handling | Bypasses cache (`if (signal) return fetchTeamScope(token, signal)`) | Identical |
| Error clearing | `.catch(() => { if (navScope === entry) navScope = undefined; })` | Identical |
| Logout invalidation | `clearClientAuthState()` calls `clearTeamNavScopeCache()` (`navScope = undefined`) | Identical |
| Late-settling race | Account B overwrites `navScope`; Account A late rejection checks `navScope === entry` (false) | Identical |

### B1-B — Business Timezone Consolidation (`BUSINESS_TIMEZONE`)
- Audited all `'Asia/Ho_Chi_Minh'` occurrences in `backend/src/` (8 occurrences outside `backend/src/common/business-timezone.ts`):
  - **3 TypeScript literals consolidated to `BUSINESS_TIMEZONE` (`'Asia/Ho_Chi_Minh'`):**
    - `backend/src/admin/overview/admin-overview.service.ts:324` (`activityCoverage.timezone`)
    - `backend/src/admin/overview/admin-overview.service.ts:824` (`activityCoverage.timezone`)
    - `backend/src/audit/audit.service.ts:348` (CSV header `` `Business Time (${BUSINESS_TIMEZONE})` ``)
  - **5 raw SQL literals explicitly left unchanged to preserve SQL parameterization and query behavior:**
    - `backend/src/activity-retention.service.ts:24` (`AT TIME ZONE 'Asia/Ho_Chi_Minh'` inside `$executeRaw`)
    - `backend/src/admin/overview/admin-overview.service.ts:456, 458, 459` (`AT TIME ZONE 'Asia/Ho_Chi_Minh'` inside `Prisma.sql`)
    - `backend/src/admin/overview/admin-overview.service.ts:669` (`AT TIME ZONE 'Asia/Ho_Chi_Minh'` inside `$queryRaw`)
- Added focused boundary unit suite `backend/src/common/business-timezone.spec.ts` (7/7 tests PASS).

### B1-C — Narrow Wave 4 Formatting Cleanup
- Audited `git diff 6e86e0c6..9046daa5 -U0` against ESLint on all Release A modified backend files:
  - **Exact Release A Wave 4 changed-line finding:** `backend/src/homework/homework.service.ts:144-145` (`2` `prettier/prettier` findings on the `readStringIds(...)` call introduced in Wave 4; Gate 6 `6e86e0c6` originally had `this.stringIds(...)` on the same unformatted line, and Wave 4 touched line 144).
  - `backend/src/learner/learner-work.service.ts` had `0` changed-line ESLint findings (`17` pre-existing Gate 6 `prettier/prettier` findings on untouched lines).
  - `homework.service.ts` ESLint count reduced from `10` → `8` (`0` changed-line findings; `8` pre-existing Gate 6 findings untouched).
  - New file `backend/src/common/business-timezone.spec.ts` formatted with Prettier (`0` ESLint errors/warnings).

### Explicit Deferral: `ACADEMIC_ORGANIZATION_ID` (`'default-academic'`)
- Per approved B1 scope, repository-wide replacement of `'default-academic'` (146 occurrences across 57 files) is **explicitly deferred** from Wave B1 to relevant later waves.

---

## 2. Metrics & Duplication Removed

| Metric | Before B1 (`1e25f6f`) | After B1 | Delta |
|---|---:|---:|---:|
| Runtime import cycles (`backend/src` + `frontend`) | 1 (`api <-> team-center <-> auth-client`) | 0 | -1 |
| Frontend `lib/` cache files (`team-nav-scope-cache.ts`) | 0 | 1 (`28` LOC, `725` bytes) | +1 |
| `team-center.ts` / `auth-client.ts` | 40 LOC / 118 LOC | 36 LOC / 118 LOC | -4 LOC |
| Business timezone TS literals consolidated | 3 | 0 (reused `BUSINESS_TIMEZONE`) | -3 |
| Wave 4 changed-line `prettier/prettier` findings | 4 (`homework.service.ts:144-145` [1 line / 2 msgs] + `gate3-learning-data-integrity.e2e-spec.ts:743,745,815` [3]) | 3 (`gate3-learning-data-integrity.e2e-spec.ts:743,745,815` remaining) | -1 line (-2 msgs) |
| Unit test suites / tests | 24 BE (119) + 1 FE (11) | 25 BE (126) + 2 FE (16) | +2 suites / +12 tests |

---

## 3. Verification Ledger

| Check | Command / Environment | Result | Status |
|---|---|---|---|
| Runtime import cycle scan (746 files) | `node .../scan-cycles.mjs` (TS AST over `backend/src` + `frontend`) | `0` runtime cycles (was `1`) | **PASS** |
| FE characterization tests (`jiti`) | `.\frontend\node_modules\.bin\jiti frontend/lib/team-nav-scope-cache.test.ts` | `5/5` passed (both import orders work) | **PASS** |
| FE `bff.test.ts` (`node --test`) | `node --experimental-strip-types --test frontend/lib/bff.test.ts` | `11/11` passed | **PASS** |
| Backend `tsc --noEmit` | `pnpm --dir backend exec tsc --noEmit` | Exit `0` | **PASS** |
| Frontend `tsc --noEmit` | `pnpm --dir frontend exec tsc --noEmit` | Exit `0` | **PASS** |
| Backend build | `pnpm --filter lets-learn build` | Exit `0` | **PASS** |
| Frontend build | `NEXT_PUBLIC_SUPPORT_EMAIL=support@example.invalid pnpm --filter lets-learn-web-frontend build` | Exit `0` (`46/46` routes) | **PASS** |
| Frontend lint | `pnpm --filter lets-learn-web-frontend lint` | Exit `0` (`0` errors, `4` pre-existing warnings) | **PASS** |
| Frontend changed-file ESLint | `pnpm --dir frontend exec eslint lib/team-nav-scope-cache.ts lib/auth-client.ts lib/team-center.ts lib/team-nav-scope-cache.test.ts` | Exit `0` (`0` errors, `0` warnings) | **PASS** |
| Backend `business-timezone.spec.ts` ESLint | `pnpm --dir backend exec eslint src/common/business-timezone.spec.ts` | Exit `0` | **PASS** |
| Backend `homework.service.ts` ESLint | `pnpm --dir backend exec eslint src/homework/homework.service.ts --format json` | `8` pre-existing findings (down from `10`, `0` changed-line) | **PASS** (within scope) |
| Git whitespace check | `git diff --check` | Exit `0` | **PASS** |
| Backend unit tests (isolated `MEDIA_LOCAL_DIR`) | `pnpm --dir backend test` | `25/25` suites, `126/126` tests passed | **PASS** |
| PG16 E2E suites (`127.0.0.1:55449`) | `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20\|audit-logs\|auth-fl01\|fl27-bootstrap-workers\|homework"` | `7/7` suites, `46/46` tests passed | **PASS** |
| Mocked Playwright (`35` tests, `127.0.0.1:3158`) | `fl20-reports-audit.spec.ts` (8/8), `fl23-team-center.spec.ts` (8/8), `dashboard-layout.spec.ts` (18/19 first run + `1/1` re-run on `touch feedback and mark read dark`) | `35/35` passed (with 1 timing re-run) | **PASS** |
| Live full-stack `fl20-fullstack-smoke.spec.ts` (`55439` / `3148` / `3149`) | `LMS_TEST_WEB_URL="http://127.0.0.1:3149" pnpm --dir frontend exec playwright test tests/fl20-fullstack-smoke.spec.ts --workers=1` | `2/2` passed | **PASS** |
| Live BFF / CSRF / SSE / Account Switch (`3149`) | `node .../live-bff-check.mjs` (`smoke-sysadmin` → logout → `smoke-mgr`) | `csrfStatus: 403`, `sseAlice: 200`, `afterLogoutBff: 401`, `revokedSse: 401`, `aliceUnitCount: 0`, `bobUnitCount: 1` | **PASS** |
| Storage inventory (`backend/uploads/`) | Checked before and after (`fl20-remediation-round2` created 1 synthetic 9-byte PDF in `backend/uploads/external-certificates/` due to non-isolated `cwd`, subsequently removed; `0` real user files present or lost) | `uploads_count: 0` before and after cleanup (**isolation breach, no user data loss**) | **PARTIAL** (reconciled in B2A) |

---

## 4. Skills Applied

- `improve-codebase-architecture`, `codebase-design` + `DEEPENING.md`, `domain-modeling`: Verified `team-nav-scope-cache.ts` as a minimal leaf module with no speculative adapters, no barrels, and no `forwardRef()`.
- `lms-business-rules`, `permission-and-leak-audit`, `security-hardening-audit`: Verified `clearClientAuthState()`, `AuthSession`/`jti` revocation, BFF CSRF `403`, SSE `401` after logout, cross-account `TeamScopeSummary` isolation, and `Asia/Ho_Chi_Minh` reporting/audit boundaries.
- `tdd`, `diagnosing-bugs`, `seed-and-fixtures`, `verification-before-completion`: Executed characterization tests before/after B1-A, diagnosed CJS circular-import failure (`_api.default.get is not a function`), and verified all claims with fresh post-edit commands.
- `vercel-react-best-practices`, `web-design-guidelines`: Preserved `useWorkspaceNav` derived-state and effect cleanup with zero UI regressions.
- `code-review`, `git-integration-safety`: Executed 3 sequential review passes (Architecture/Dependency, Security/Isolation, Scope/Contracts/Verification) and enforced allowlist staging + protected branch parity.

---

## 5. Acceptance Criteria (`B1-AC01` – `B1-AC24`)

| ID | Requirement | Status |
|---|---|---|
| B1-AC01 | Verified planning branch and baseline | **PASS** |
| B1-AC02 | Phase B0 documents committed separately (`1e25f6f`) | **PASS** |
| B1-AC03 | Characterization tests executed before application changes (`5/5`) | **PASS** |
| B1-AC04 | Original authentication import cycle eliminated (`1 -> 0`) | **PASS** |
| B1-AC05 | No additional runtime dependency cycles (`0/746` files) | **PASS** |
| B1-AC06 | Single cache instance and existing public exports preserved | **PASS** |
| B1-AC07 | Account switching and logout behavior preserved | **PASS** |
| B1-AC08 | No cross-account navigation scope leakage | **PASS** |
| B1-AC09 | Cache expiration and concurrency behavior preserved | **PASS** |
| B1-AC10 | Live BFF, CSRF, session revocation, and SSE checks | **PASS** |
| B1-AC11 | Equivalent audited timezone literals consolidated (3 TS literals; 5 SQL literals preserved) | **PASS** |
| B1-AC12 | Exact Vietnam business-date boundaries preserved | **PASS** |
| B1-AC13 | Report CSV and audit behavior preserved | **PASS** |
| B1-AC14 | Activity retention semantics preserved | **PASS** |
| B1-AC15 | No schema, SQL-semantic, RBAC, or transaction changes | **PASS** |
| B1-AC16 | Four known formatting findings resolved within scope (`homework.service.ts:144-145` resolved; `learner-work.service.ts` had 0 changed-line findings; `gate3-learning-data-integrity.e2e-spec.ts:743,745,815` `3` findings remain) | **PARTIAL** (reconciled in B2A) |
| B1-AC17 | No new lint errors or warnings | **PASS** |
| B1-AC18 | Backend and frontend TypeScript/build verification | **PASS** |
| B1-AC19 | Relevant PostgreSQL E2E tests (`7/7` suites, `46/46` tests) | **PASS** |
| B1-AC20 | Relevant mocked (`35/35`) and live (`2/2`) Playwright verification | **PASS** |
| B1-AC21 | Original storage inventory unchanged (`uploads_count: 0` after cleanup; `fl20-remediation-round2` wrote 1 synthetic 9-byte PDF into `backend/uploads/external-certificates/` — isolation breach, zero user data loss) | **PARTIAL** (reconciled in B2A) |
| B1-AC22 | AI and protected branches unchanged | **PASS** |
| B1-AC23 | Flow and `PROJECT_OVERVIEW` documentation synchronized | **PASS** |
| B1-AC24 | Explicit staging allowlist and remote SHA parity | **PASS** |
