# Wave 2 · Report filter presentation

[Seven-wave plan](plan.md) · [Wave 1](wave-1.md) · [FL-20](../flows/FL-20-admin-reports.md) · [FL-12](../flows/FL-12-feedback.md) · [FL-23](../flows/FL-23-team.md) · [FL-29](../flows/FL-29-personality-assessment.md)

Only Wave 2 of Release A was authorized. Waves 3–7, Release B, and Release C remain unstarted. This is a behavior-preserving structural refactoring with no feature, UI redesign, translation, backend, Prisma, or business-policy changes.

## 1. Scope and baseline

- **Branch:** `refactor/clean-code-modularity`
- **Starting SHA (Wave 1):** `b009f4b4bbc12f0335ae40f03072590a0e0e9f65`
- **Wave 2 commit history:**
  - `3390717987796ff5e461686a5df801b8875e91ea` (`wave 0`, `2026-12-19 10:48:07 +0700`): tracked and committed the three Phase 0 documents (`docs/refactoring/audit.md`, `docs/refactoring/graph.md`, `docs/refactoring/inventory.md`).
  - `943ae1fcd9e71454ddaf3aac2b5afb695159a976` (`2026-12-19 10:56:08 +0700`): Wave 2 refactoring and documentation commit; accidentally staged and committed `backend/uploads/external-certificates/1a20a64d-8aa7-41b0-8614-eeb8a1bb68de.pdf` (9 bytes, harmless synthetic test fixture).
  - `ce4f0c7f2f4ebb21d74ca2c99c4919d1e4c75121` (`2026-12-19 10:56:18 +0700`): untracked `backend/uploads/external-certificates/1a20a64d-8aa7-41b0-8614-eeb8a1bb68de.pdf` via `git rm --cached`, leaving the local file unchanged on disk.
  - Closure reconciliation commit: reconciles Wave 2 documentation, reproducible equivalence probe evidence, and missing baseline/post-change verification evidence on `refactor/clean-code-modularity` (local `HEAD` and `origin/refactor/clean-code-modularity` parity verified after push).
- **Frozen Gate 6 ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958` (`git merge-base --is-ancestor` exit `0`)
- **Frozen Gate 1–6 branches & `main` verified unchanged:**
  - `feat/gate-1-access-hr-scope-m19`: `098e56d9fa20825973261020dcd430302067bc91`
  - `feat/gate-2-storage-integrity-recovery`: `e9f11a24b0baf600bbe0803f30fbefb620cef3e2`
  - `feat/gate-3-learning-data-integrity`: `c5db502e8600b95eb581a39d0b7d06a6f81b97db`
  - `feat/gate-4-offline-attendance-completion`: `ed4382eda0d55a78510a38d75e5923c9d45964a6`
  - `feat/gate-5-reporting-operations`: `cb7d515a0f9241d6c1cf1db7b9c81eae0a1ab6e4`
  - `feat/gate-6-final-integration`: `6e86e0c611861983715d7a335cd5cc49595af958`
  - `main`: `23e6e0c18d287e7e260d87f6cdc45ecc9e41054d`
- **Tracked Phase 0 files (since `3390717`):** `docs/refactoring/audit.md`, `docs/refactoring/graph.md`, `docs/refactoring/inventory.md` are tracked in Git as of commit `3390717` (`wave 0`).
- **Untracked local directory preserved:** `backend/uploads/` remains untracked on disk.
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`.
- **Approved scope:**
  - `frontend/components/admin/overview/LearningReportsPanel.tsx` (edit)
  - `frontend/components/admin/overview/report-filter-chips.ts` (new pure typed projection module)
  - `frontend/tests/fl20-reports-audit.spec.ts` (edit — baseline characterization tests)
  - Documentation synchronization: `docs/refactoring/wave-2.md`, `docs/refactoring/plan.md`, `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-20-admin-reports.md`

### Skills applied

| Skill file | Phase / Application |
|---|---|
| `.agents/skills/improve-codebase-architecture/SKILL.md` | Phase A: mapped repeated label lookup and scattered filter-key predicates inside `ReportContent`. |
| `.agents/skills/codebase-design/SKILL.md` & `DEEPENING.md` | Phase C: designed one narrow in-process pure projection (`projectReportFilters`) with zero adapters or runtime dependencies. |
| `.agents/skills/domain-modeling/SKILL.md` | Phase A/C: separated draft filters, applied filters, defaults, lookup options, secondary filter keys/count, and chip descriptors. |
| `.agents/skills/lms-business-rules/SKILL.md` | Phase A/D: preserved FL-12/FL-20/FL-23/FL-29 invariants and satisfaction course-chip/count distinction. |
| `.agents/skills/permission-and-leak-audit/SKILL.md` | Phase D/F: confirmed no authorization or OrgUnit scope logic moved into the presentation module; live manager scope verified. |
| `.agents/skills/tdd/SKILL.md` | Phase B: added characterization tests to `fl20-reports-audit.spec.ts` and verified 8/8 passing on unmodified code before extraction. |
| `.agents/skills/code-review/SKILL.md` | Phase F: completed sequential Review A (behavior/business correctness) and Review B (architecture/clean code). |
| `C:/Users/Hoang/.agents/skills/verification-before-completion/SKILL.md` | Phase E: required fresh exit codes and exact counts before claiming pass. |
| `.agents/skills/git-integration-safety/SKILL.md` | Pre-work & pre-commit: verified branch, Gate 6 ancestry, frozen branch tips, and excluded paths. |
| `C:/Users/Hoang/.agents/skills/vercel-react-best-practices/SKILL.md` | Phase C/F: kept derived chips/count computed during render (no duplicate state, no effects, no speculative memoization). |
| `C:/Users/Hoang/.agents/skills/web-design-guidelines/SKILL.md` | Phase B/F: verified accessible names, keyboard focus order, aria-expanded, and responsive layouts across 320/390/768/1440px. |
| `.agents/skills/impeccable/SKILL.md` | Phase B/F: preserved existing Brand v2 tokens, light/dark themes, and visual layout without redesign. |

Note: `PRODUCT.md` exists at repo root; `diagnosing-bugs` was not required for application defects (only test selector mismatches in newly added characterization tests were fixed).

## 2. Source audit and extraction mapping

Original location in `frontend/components/admin/overview/LearningReportsPanel.tsx` at Wave 1 (`b009f4b4`):

| Source location | Responsibility | Dependencies | Side effects | Proposed extraction | Regression coverage |
|---|---|---|---|---|---|
| L220–231 | Construct `unitLabelMap`, `courseLabelMap`, `assessmentLabelMap` from `orgSnapshot.byUnit`, `courses.data?.items`, `assessments.data?.items` | `Map`, resolved option arrays | None | `createOptionLabelMap` + `lookupLabel` inside `report-filter-chips.ts` | `fl20-reports-audit.spec.ts` + 25,920-case equivalence probe |
| L233–246 | Compute `secondaryFilterKeys` per tab and `activeSecondaryCount` (`filters[key] !== INITIAL_FILTERS[key]`) | `tab`, `filters`, `defaults` | None | `SECONDARY_FILTER_KEYS` + count derivation in `projectReportFilters` | `fl20-reports-audit.spec.ts` + 25,920-case equivalence probe |
| L248–301 | Build `activeChips` in canonical order (`orgUnitId`, `courseId`, `assessmentId`, `enrollmentType`, `status`, `minViews`, `search`) with raw ID fallback and tab rules (preserving `courseId` chip on `satisfaction`) | `tab`, `filters`, `defaults`, resolved labels, label maps, `resolveEnumLabel` | None | `CHIP_ORDER`, `CHIP_VISIBLE_TABS`, and chip assembly in `projectReportFilters` | `fl20-reports-audit.spec.ts` + 25,920-case equivalence probe |

Retained in `ReportContent` (`LearningReportsPanel.tsx`): React state (`draft`, `filters`, `page`, `pageSize`, `desktopFiltersOpen`, `mobileSheetOpen`), hooks (`useLocale`, `useAdminResource`), API query construction, CSV export URL (`exportParams`), translation resolution (`d`, `resolveMultiLang`), event handlers (`applyFilters`, `resetFilters`, `clearSingleFilter`), JSX/DOM, React keys, and loading/error/empty states.

## 3. Before/after maintainability

| File | Before LOC | After LOC | Before bytes | After bytes | Decision sites (before → after) | Responsibility change |
|---|---:|---:|---:|---:|---|---|
| `frontend/components/admin/overview/LearningReportsPanel.tsx` | 701 | 651 | 21,400 | 19,824 | 70 → 45 | State owner, data fetching, i18n, handlers, JSX |
| `frontend/components/admin/overview/report-filter-chips.ts` | 0 | 159 | 0 | 3,940 | 0 → 10 | Pure typed filter-chip & count projection |
| **Total production** | **701** | **810** | **21,400** | **23,764** | **70 → 55** | **Net −15 decision sites; +109 LOC from explicit types and tables** |
| `frontend/tests/fl20-reports-audit.spec.ts` (test) | 475 | 817 | 17,216 | 30,922 | 14 → 34 | Added 3 characterization tests (B01–B08) |

Measurement methodology: physical non-trailing-newline line count, UTF-8 byte length, and TypeScript AST decision-site count (`if`, ternary, `for`/`for-of`/`for-in`, `while`/`do`, `case`, `catch`, `&&`, `||`, `??`) using `frontend/node_modules/typescript`.

- **Extracted pure exports:** `projectReportFilters` and types `ReportFilterValues`, `ReportFilterKey`, `ReportFilterChip`, `ReportFilterLabels`, `ReportFilterOption`, `ReportFilterProjectionInput`, `ReportFilterProjection`.
- **Duplicated logic removed:** 3 repeated `new Map(...)` constructions consolidated into `createOptionLabelMap`; 3 repeated `map.get(id) ?? id` lookups consolidated into `lookupLabel`; 7 repeated imperative `if (...) activeChips.push(...)` blocks consolidated into typed `CHIP_ORDER` + `CHIP_VISIBLE_TABS` iteration.
- **Named constants introduced:** `SECONDARY_FILTER_KEYS`, `CHIP_ORDER`, `CHIP_VISIBLE_TABS`.
- **Type safety:** zero `any` casts; `ChipFilterKey = Exclude<ReportFilterKey, "mode">` removes unreachable `"mode"` branch; `INITIAL_FILTERS` explicitly typed as `ReportFilterValues`.
- **Dependencies:** `report-filter-chips.ts` has only one type-only import (`import type { ReportTab } from "@/types/admin-overview-logs"`); zero runtime dependencies, zero cycles, zero new packages.
- **Remaining oversized function / debt:** `ReportContent` remains ~500 lines handling hooks, toolbar, desktop panel, mobile sheet, and table rendering (deferred beyond Wave 2 scope).

## 4. Behavioral equivalence

| Scenario | Baseline result | Refactored result | Evidence | Equivalent |
|---|---|---|---|---|
| Exhaustive matrix across 5 tabs × filter values × empty/loaded lookups × missing IDs × `minViews` × unknown enum codes | Original L220–302 extracted via `git show b009f4b4` | `projectReportFilters` output | Node `assert.deepStrictEqual` probe: `EQUIVALENCE_CHECKS_PASSED=25920` | YES |
| All 5 report tabs & incompatible filter omission | Passed | Passed | `fl20-reports-audit.spec.ts` (8/8) | YES |
| `progress`: draft vs applied, chip order, badge `4`, single-chip clear (`Clear filters Course` → badge `3`), reset, page reset, CSV omits `page`/`pageSize` | Passed | Passed | `fl20-reports-audit.spec.ts` test 6 | YES |
| `satisfaction`: displays `courseId` chip with zero secondary filter toggle/count + suppression banner | Passed | Passed | `fl20-reports-audit.spec.ts` test 7 | YES |
| `repeat-views`: `minViews=5` chip & badge `1` | Passed | Passed | `fl20-reports-audit.spec.ts` test 7 | YES |
| `assessments`: delayed lookup resolves title; failed lookup falls back to raw ID `raw-assess-42` | Passed | Passed | `fl20-reports-audit.spec.ts` tests 7–8 | YES |
| Responsive (`320`, `390`, `768`, `1440px`), dark/light themes, `vi`/`zh-TW`/`en` | Passed | Passed | `fl20-reports-audit.spec.ts` tests 2 & 8 | YES |
| Live full-stack System Admin & scoped manager BFF/CSV | 2/2 passed (5.8s) on isolated `b009f4b4` worktree | 2/2 passed (5.5s) (no API mocks) | `fl20-fullstack-smoke.spec.ts` | YES |

### Reproducible 25,920-case equivalence probe

- **Command (PowerShell from repository root):**
  - `node -e "..."` (inline script below using Node `v24.24.0` `node:module` `stripTypeScriptTypes` and `node:assert/strict`)
- **Tested input ranges (`5 × 2 × 3 × 3 × 3 × 2 × 2 × 3 × 2 × 2 × 2 = 25,920` combinations):**
  - `tab`: `['progress', 'assessments', 'units', 'repeat-views', 'satisfaction']` (5)
  - `mode`: `['learner', 'course']` (2)
  - `orgUnitId`: `['', 'u1', 'u-missing']` (3)
  - `courseId`: `['', 'c1', 'c-missing']` (3)
  - `assessmentId`: `['', 'a1', 'a-missing']` (3)
  - `enrollmentType`: `['', 'SELF_ENROLL']` (2)
  - `status`: `['', 'COMPLETED']` (2)
  - `minViews`: `['2', '5', '']` (3)
  - `search`: `['', 'alice']` (2)
  - `defaults.minViews`: `['2', '1']` (2)
  - `hasLookups`: `[false, true]` (2; empty vs populated `units`/`courses`/`assessments` option lists)
- **Actual output at `ce4f0c7`:** `EQUIVALENCE_CHECKS_PASSED=25920` (exit `0`).

~~~js
const assert = require('node:assert/strict');
const { execSync } = require('node:child_process');
const { stripTypeScriptTypes } = require('node:module');
const fs = require('node:fs');

const baselineFile = execSync('git show b009f4b4:frontend/components/admin/overview/LearningReportsPanel.tsx', { encoding: 'utf8' });
const lines = baselineFile.split(/\r?\n/);
const snippet = lines.slice(219, 302).join('\n');

const baselineFnSrc = stripTypeScriptTypes(
  'function baselineProject(tab, filters, INITIAL_FILTERS, d, data, courses, assessments, locale, resolveMultiLang) {\n' +
  snippet +
  '\nreturn { secondaryFilterKeys, activeSecondaryCount, activeChips };\n}',
  { mode: 'transform' }
);
const baselineProject = new Function(baselineFnSrc + '; return baselineProject;')();

const refactoredTs = fs.readFileSync('frontend/components/admin/overview/report-filter-chips.ts', 'utf8');
const refactoredJs = stripTypeScriptTypes(refactoredTs, { mode: 'transform' })
  .replace(/export /g, '')
  .replace(/import\s+type\s+[^;]+;\s*/g, '');
const { projectReportFilters } = new Function(refactoredJs + '; return { projectReportFilters };')();

const tabs = ['progress', 'assessments', 'units', 'repeat-views', 'satisfaction'];
const modes = ['learner', 'course'];
const orgUnitIds = ['', 'u1', 'u-missing'];
const courseIds = ['', 'c1', 'c-missing'];
const assessmentIds = ['', 'a1', 'a-missing'];
const enrollmentTypes = ['', 'SELF_ENROLL'];
const statuses = ['', 'COMPLETED'];
const minViewsList = ['2', '5', ''];
const searches = ['', 'alice'];
const defaultMinViewsList = ['2', '1'];
const lookupStates = [false, true];

const labels = {
  orgUnitId: 'Unit',
  courseId: 'Course',
  assessmentId: 'Assessment',
  enrollmentType: 'Type',
  status: 'Status',
  minViews: 'Min views',
  search: 'Search',
  SELF_ENROLL: 'Self enroll',
  COMPLETED: 'Completed',
};

const resolveMultiLang = (i18n, loc) => i18n[loc] || i18n.en;

let checks = 0;
for (const tab of tabs) {
  for (const mode of modes) {
    for (const orgUnitId of orgUnitIds) {
      for (const courseId of courseIds) {
        for (const assessmentId of assessmentIds) {
          for (const enrollmentType of enrollmentTypes) {
            for (const status of statuses) {
              for (const minViews of minViewsList) {
                for (const search of searches) {
                  for (const defMinViews of defaultMinViewsList) {
                    for (const hasLookups of lookupStates) {
                      const defaults = { mode: 'learner', orgUnitId: '', courseId: '', assessmentId: '', enrollmentType: '', status: '', search: '', minViews: defMinViews };
                      const filters = { mode, orgUnitId, courseId, assessmentId, enrollmentType, status, search, minViews };
                      const units = hasLookups ? [{ unitId: 'u1', unitNameI18n: { en: 'Engineering' } }] : [];
                      const courses = hasLookups ? { data: { items: [{ id: 'c1', title: 'Course 1' }] } } : {};
                      const assessments = hasLookups ? { data: { items: [{ id: 'a1', title: 'Quiz 1' }] } } : {};
                      const expected = baselineProject(tab, filters, defaults, labels, { orgSnapshot: { byUnit: units } }, courses, assessments, 'en', resolveMultiLang);
                      const actual = projectReportFilters({
                        tab,
                        filters,
                        defaults,
                        labels,
                        units: units.map(u => ({ id: u.unitId, label: resolveMultiLang(u.unitNameI18n, 'en') })),
                        courses: (courses.data?.items ?? []).map(c => ({ id: c.id, label: c.title })),
                        assessments: (assessments.data?.items ?? []).map(a => ({ id: a.id, label: a.title })),
                        resolveEnumLabel: (v) => labels[v] ?? v,
                      });
                      assert.deepStrictEqual(actual, expected);
                      checks++;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
console.log('EQUIVALENCE_CHECKS_PASSED=' + checks);
~~~

## 5. Cross-flow impact

| Flow | Affected file/module | Direct/indirect impact | Behavior changed? | Documentation update | Regression evidence |
|---|---|---|---|---|---|
| FL-20 — Admin reporting, audit and CSV | `LearningReportsPanel.tsx`, `report-filter-chips.ts` | Direct (UI filter chip & secondary count projection) | No | Updated `docs/flows/FL-20-admin-reports.md` | `fl20-reports-audit.spec.ts` (8/8), `fl20-fullstack-smoke.spec.ts` (2/2), PG16 FL-20 E2E (23/23) |
| FL-12 — Feedback and survey reporting | None imported | None (does not import `LearningReportsPanel.tsx`; backend contracts untouched) | No | No change required | Covered indirectly by FL-20 PG16 E2E & satisfaction characterization test |
| FL-23 — Team Center and scoped reporting | None imported | None (uses `team-dashboard-panel.tsx` independently) | No | No change required | Verified via codebase search; backend `ReportDataService` untouched |
| FL-29 — Personality assessment and MBTI reporting | None imported | None (uses `/admin/personality/*` independently) | No | No change required | Verified via codebase search; backend personality modules untouched |

## 6. Verification ledger

| Check | Exact command / environment | Exit | Result |
|---|---|---:|---|
| Baseline FE/BE TypeScript | `pnpm --dir frontend exec tsc --noEmit` & `pnpm --dir backend exec tsc --noEmit` | 0 | `FE_TSC=0`, `BE_TSC=0` |
| Baseline FE lint | `pnpm --filter lets-learn-web-frontend lint` | 0 | 0 errors, 4 existing warnings (`page.tsx`, `CreateLessonModal.tsx`, `EditLessonModal.tsx`, `theme-toggle.tsx`) |
| Isolated BE unit tests | Jest 30 via temp `cwd` scratch config (`--runInBand`), redirecting `process.cwd()/uploads/` away from `backend/uploads/` | 0 | 20/20 suites, 96/96 tests passed |
| Baseline builds | `NEXT_PUBLIC_SUPPORT_EMAIL=support@example.invalid` `pnpm --filter lets-learn build` & `lets-learn-web-frontend build` | 0 | Both succeeded (46/46 static pages) |
| Baseline mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3149` `pnpm --dir frontend exec playwright test tests/fl20-reports-audit.spec.ts --workers=1` | 0 | 8/8 passed (16.7s) after fixing test locators (`main section`, `Apply filters`, `Clear filters`) |
| Baseline PG16 FL-20 E2E (`b009f4b4` worktree) | Isolated worktree at `b009f4b4` against disposable PG `16.15` on `127.0.0.1:55439`: `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20"` | 0 | 3/3 suites, 23/23 tests passed (140.363s) |
| Baseline live full-stack Playwright (`b009f4b4` worktree) | Isolated worktree at `b009f4b4`, seeded `e2e_smoke_wave2_baseline` on `127.0.0.1:55439`, API `3148`, Next `3149`: `tests/fl20-fullstack-smoke.spec.ts --workers=1` | 0 | 2/2 passed (5.8s) |
| Equivalence probe | Node `assert.deepStrictEqual` vs `git show b009f4b4` L220–302 | 0 | `EQUIVALENCE_CHECKS_PASSED=25920` (re-verified at `ce4f0c7`) |
| Post-change isolated BE unit tests (`ce4f0c7`) | Jest 30 via temp `cwd` scratch config (`--runInBand`) at `ce4f0c7`, redirecting `process.cwd()/uploads/` away from `backend/uploads/` | 0 | 20/20 suites, 96/96 tests passed (42.42s) |
| Post-change changed-file lint | `pnpm --dir frontend exec eslint components/admin/overview/LearningReportsPanel.tsx components/admin/overview/report-filter-chips.ts tests/fl20-reports-audit.spec.ts` | 0 | 0 errors, 0 warnings |
| Post-change FE/BE TypeScript | `pnpm --dir frontend exec tsc --noEmit` & `pnpm --dir backend exec tsc --noEmit` | 0 | `FE_TSC=0`, `BE_TSC=0` |
| Post-change FE lint | `pnpm --filter lets-learn-web-frontend lint` | 0 | 0 errors, 4 existing warnings |
| Post-change builds | `pnpm --filter lets-learn build` & `pnpm --filter lets-learn-web-frontend build` | 0 | Both succeeded (46/46 static pages) |
| Post-change mocked Playwright | `pnpm --dir frontend exec playwright test tests/fl20-reports-audit.spec.ts --workers=1` | 0 | 8/8 passed (17.8s) |
| Isolated PG16 FL-20 E2E | Disposable `wave2-lms-smoke` PG `16.15` on `127.0.0.1:55439` (never `5432`): `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20"` | 0 | 3/3 suites, 23/23 tests passed (131.3s) |
| Live full-stack Playwright smoke | Seeded `e2e_smoke_wave2` on `127.0.0.1:55439`, API `3148` (`AUTO_MIGRATE=false`), Next `3149`: `tests/fl20-fullstack-smoke.spec.ts --workers=1` | 0 | 2/2 passed (5.5s); initial run timed out on readiness URL path check before switching to TCP `3148` check |
| Diff & scope hygiene | `git diff --check`, `git diff b009f4b4 -- backend/prisma backend/src frontend/lib/i18n` | 0 | Clean, 0 lines changed in backend, Prisma, or i18n |

## 7. Storage safety

`LearnerCertificatesService` resolves `uploads/external-certificates` from `process.cwd()` without an env override. During backend unit tests, Jest was run with `cwd` pointing to a dedicated scratch directory (`jest-cwd-wave2`), which received the 9-byte test PDF (`0745d502-3db2-4507-b659-2d1bde5bbb17.pdf`) and was removed afterward.

Pre-Wave 2 and post-Wave 2 read-only `backend/uploads/` inventory:

- **Pre-Wave 2:** `9 bytes | 0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E | backend/uploads/external-certificates/1a20a64d-8aa7-41b0-8614-eeb8a1bb68de.pdf`
- **Post-Wave 2:** `9 bytes | 0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E | backend/uploads/external-certificates/1a20a64d-8aa7-41b0-8614-eeb8a1bb68de.pdf`

Identical byte-for-byte across Wave 2. Historical pre-Wave 1 upload integrity remains unprovable as documented in [wave-1.md](wave-1.md).

### Accidental PDF staging incident and classification

- **Incident:** In commit `943ae1fcd9e71454ddaf3aac2b5afb695159a976` (`2026-12-19 10:56:08 +0700`), the pre-existing untracked file `backend/uploads/external-certificates/1a20a64d-8aa7-41b0-8614-eeb8a1bb68de.pdf` was accidentally staged and committed because `backend/uploads/` is not in `.gitignore`.
- **Cleanup:** Commit `ce4f0c7f2f4ebb21d74ca2c99c4919d1e4c75121` (`2026-12-19 10:56:18 +0700`) ran `git rm --cached` to untrack the file while preserving the local file on disk.
- **Sensitivity classification:** **Non-sensitive synthetic test fixture.** Git blob `98980c84e75d4b2868e8b381a1f90eb157cd3e57` is 9 bytes with SHA-256 `0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E`, which matches `Buffer.from('%PDF-1.7\n')` generated by `backend/src/learner/external-certificate-safety.spec.ts` and contains zero personal data, credentials, or secrets.
- **Current tree & disk status:** `git ls-files backend/uploads/` is empty (absent from tracked tree); the local file on disk remains 9 bytes with SHA-256 `0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E`.
- **Historical Git retention:** Because Git history was not rewritten, blob `98980c84e75d4b2868e8b381a1f90eb157cd3e57` remains in the historical tree of commit `943ae1f` (accepted as harmless synthetic fixture).

## 8. Sequential code review

- **Review A (Behavioral & Business Correctness):** All 5 report tabs, draft/applied separation, chip labels/order/fallback, satisfaction `courseId` chip vs zero secondary count, single-chip clear, reset, page reset, API/CSV query params, suppression banners, locales, and responsive layouts match baseline. Zero authorization, scope, fetching, or translation responsibilities leaked into `report-filter-chips.ts`.
- **Review B (Architecture & Clean Code):** Cohesive leaf module with narrow interface, type-only import, zero runtime dependencies, zero `any`, zero comments, no unnecessary state/effects/memoization. Removed unreachable `key === "mode"` check by narrowing `ChipFilterKey = Exclude<ReportFilterKey, "mode">`.

| Finding | Severity | Source location | Reproduction | Resolution | Evidence |
|---|---|---|---|---|---|
| Unreachable `key === "mode"` guard in initial draft of loop | Low | `report-filter-chips.ts` | Static type review | Narrowed `CHIP_ORDER` to `readonly ChipFilterKey[]` and removed dead guard | `CHANGED_LINT=0`, `FE_TSC=0`, `EQUIVALENCE_CHECKS_PASSED=25920` |
| `overviewLogs.clear` renders as `"Clear filters"` in `en.ts` (chip aria-label reads `"Clear filters Course"`) | Low (pre-existing) | `frontend/lib/i18n/locales/en.ts:789` | Open `/admin` in English with active Course chip | Left unchanged (i18n outside Wave 2 scope); documented for future UX review | Playwright snapshot |
| `satisfaction` shows `courseId` chip while secondary count excludes `courseId` | Info (intentional) | `LearningReportsPanel.tsx` / `report-filter-chips.ts` | Select course on Satisfaction tab | Explicitly preserved per Wave 2 spec | `fl20-reports-audit.spec.ts` test 7 |

## 9. Remaining limitations

- Historical pre-Wave 1 `backend/uploads/` file-level integrity cannot be proven.
- `ReportContent` in `LearningReportsPanel.tsx` remains ~500 lines (deferred; Wave 2 scope covers L220–302 extraction only).
- 4 pre-existing `react-hooks/set-state-in-effect` warnings remain in unrelated files (`app/admin/courses/[id]/page.tsx`, `CreateLessonModal.tsx`, `EditLessonModal.tsx`, `theme-toggle.tsx`).
- Phase 0 files (`docs/refactoring/audit.md`, `graph.md`, `inventory.md`) were committed in `3390717` (`wave 0`); only `backend/uploads/` remains untracked on disk.
- Historical Git blob `98980c84e75d4b2868e8b381a1f90eb157cd3e57` (the 9-byte synthetic PDF fixture from `external-certificate-safety.spec.ts`) remains in the historical tree of commit `943ae1f` because Git history was not rewritten.

## 10. Acceptance criteria ledger

| ID | Status | Evidence |
|---|---|---|
| W2-AC01 | PASS | Branch `refactor/clean-code-modularity`, local & remote `b009f4b4`, Gate 6 ancestor exit `0` |
| W2-AC02 | PASS | Skills table in §1 |
| W2-AC03 | PASS | Audit & extraction table in §2 |
| W2-AC04 | PASS | Isolated temp Jest `cwd`; `backend/uploads/` untouched |
| W2-AC05 | PASS | Baseline 8/8 mocked Playwright passed before extraction |
| W2-AC06 | PASS | `report-filter-chips.ts` pure typed projection |
| W2-AC07 | PASS | Consolidated `Map` builders, lookups, and chip loop |
| W2-AC08 | PASS | No new hardcoding, state, effects, or abstractions |
| W2-AC09 | PASS | All 5 tabs verified in mocked Playwright & equivalence probe |
| W2-AC10 | PASS | Draft vs applied separation verified in test 6 |
| W2-AC11 | PASS | Chip order, labels, raw ID fallback verified |
| W2-AC12 | PASS | Satisfaction `courseId` chip with zero secondary count preserved |
| W2-AC13 | PASS | Single clear, reset, page reset verified |
| W2-AC14 | PASS | Delayed assessment lookup verified in test 7 |
| W2-AC15 | PASS | API & CSV params (no `page`/`pageSize` on export) verified |
| W2-AC16 | PASS | Accessible names, `aria-expanded`, keyboard submit verified |
| W2-AC17 | PASS | `320`/`390`/`768`/`1440px`, light/dark, `vi`/`zh-TW`/`en` verified |
| W2-AC18 | PASS | Live manager scope smoke + no auth logic moved |
| W2-AC19 | PASS (reconciled incident) | 0 lines changed in `backend/prisma`, `backend/src`, `frontend/lib/i18n`; commit `943ae1f` accidentally staged `backend/uploads/external-certificates/1a20a64d-8aa7-41b0-8614-eeb8a1bb68de.pdf`, untracked in `ce4f0c7` and classified as a harmless 9-byte synthetic fixture |
| W2-AC20 | PASS | 96/96 unit (isolated, both baseline & post-change at `ce4f0c7`) & 23/23 PG16 FL-20 E2E (both `b009f4b4` baseline & post-change) passed |
| W2-AC21 | PASS | 8/8 mocked & 2/2 live full-stack Playwright (both `b009f4b4` baseline & post-change) passed |
| W2-AC22 | PASS | Both `tsc --noEmit`, both builds, and `eslint` passed |
| W2-AC23 | PASS | Leaf module with type-only import; 0 new runtime deps |
| W2-AC24 | PASS | Metrics table in §3 |
| W2-AC25 | PASS | Cross-flow matrix in §5 |
| W2-AC26 | PASS | `docs/PROJECT_OVERVIEW.md` updated |
| W2-AC27 | PASS | `docs/flows/FL-20-admin-reports.md` updated |
| W2-AC28 | PASS | Pre/post SHA-256 `backend/uploads/` identical |
| W2-AC29 | PASS | Frozen branches, migrations, and AI exclusions unchanged |
| W2-AC30 | PASS (closure reconciled) | Pre-closure parity verified at `ce4f0c7f2f4ebb21d74ca2c99c4919d1e4c75121`; final closure docs committed, pushed normally, and remote SHA parity verified in handoff |
