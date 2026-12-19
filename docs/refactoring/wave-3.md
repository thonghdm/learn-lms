# Wave 3 · Admin Report CSV Serialization

[Seven-wave plan](plan.md) · [Wave 1](wave-1.md) · [Wave 2](wave-2.md) · [FL-20](../flows/FL-20-admin-reports.md) · [FL-12](../flows/FL-12-feedback.md) · [FL-23](../flows/FL-23-team.md)

Only Wave 3 of Release A was authorized. Waves 4–7, Release B, and Release C remain unstarted. This is a behavior-preserving structural refactoring with no feature, RBAC, Prisma, SQL, transaction, privacy, or business-policy changes.

## 1. Scope and baseline

- **Branch:** `refactor/clean-code-modularity`
- **Starting SHA (Wave 2 tip):** `c66cfa2725c91bcdac837cc3217d0b98a06618dd` (remote `origin/refactor/clean-code-modularity` parity verified before start)
- **Frozen Gate 6 ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958` (`git merge-base --is-ancestor` exit `0`)
- **Untracked local directory preserved:** `backend/uploads/` remains untracked on disk (`git diff --cached --name-only` empty at start).
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`.
- **Approved scope:**
  - `backend/src/admin/overview/report-data.service.ts` (edit — compatibility facade)
  - `backend/src/admin/overview/report-csv.ts` (new pure CSV serialization module)
  - `backend/src/admin/overview/gate5.spec.ts` (edit — baseline characterization tests B01–B07)
  - Documentation synchronization: `docs/refactoring/wave-3.md`, `docs/refactoring/plan.md`, `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-20-admin-reports.md`, `docs/flows/FL-12-feedback.md`, `docs/flows/FL-23-team.md`

### Skills applied

| Skill file | Phase / Application |
|---|---|
| `.agents/skills/improve-codebase-architecture/SKILL.md` | Phase A: separated CSV serialization from report data selection and orchestration inside `ReportDataService`. |
| `.agents/skills/codebase-design/SKILL.md` & `DEEPENING.md` | Phase C: designed a cohesive pure module (`serializeReportCsv`) with a narrow interface and zero framework/DB dependencies. |
| `.agents/skills/domain-modeling/SKILL.md` | Phase A/C: separated row records, column discovery, cell/business-time formatting, and row-limit error signaling from HTTP exceptions and report authorization. |
| `.agents/skills/lms-business-rules/SKILL.md` | Phase A/D: preserved `Asia/Ho_Chi_Minh` (`+07:00`) `submittedAtBusiness` semantics, anonymous cohort rules, and export limits. |
| `.agents/skills/permission-and-leak-audit/SKILL.md` | Phase D/F: confirmed authorization, `OrgUnit` scope, and privacy suppression remain in callers before calling `reportCsv`. |
| `.agents/skills/security-hardening-audit/SKILL.md` | Phase B/F: verified `csvCell` formula injection escaping (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, leading whitespace) and `Cache-Control: private, no-store` contracts remain unchanged. |
| `.agents/skills/tdd/SKILL.md` | Phase B: added characterization tests B01–B07 to `gate5.spec.ts` and verified 9/9 passing against unmodified `report-data.service.ts` before extraction. |
| `.agents/skills/code-review/SKILL.md` | Phase G: completed sequential Review A (business correctness & security) and Review B (architecture & clean code). |
| `C:/Users/Hoang/.agents/skills/verification-before-completion/SKILL.md` | Phase F: required fresh exit codes, test counts, and byte/SHA-256 equivalence evidence before reporting completion. |
| `.agents/skills/git-integration-safety/SKILL.md` | Pre-work & pre-commit: verified branch, Gate 6 ancestry, staging allowlist, Prisma/AI exclusions, and remote parity. |

Note: `PRODUCT.md` exists at repo root; `diagnosing-bugs` was not required because no application defect occurred.

## 2. Source audit and extraction mapping

Original location in `backend/src/admin/overview/report-data.service.ts` at `c66cfa27`:

| Existing source | Responsibility | Callers / Consumers | Side effects | Extraction decision | Regression evidence |
|---|---|---|---|---|---|
| `L36`: `REPORT_CSV_MAX_ROWS = 10_000` | Authoritative 10,000-row CSV export cap | `report-data.service.ts` (12 limit/take sites), `team-center.controller.ts:105` (`unitsCsv`), `team-reports.verify.cjs` | None | Move definition to `report-csv.ts`; re-export `REPORT_CSV_MAX_ROWS` from `report-data.service.ts` | `gate5.spec.ts` B07, `fl20-reports-audit.e2e-spec.ts`, equivalence probe |
| `L39, L47–90`: `Row` & `reportCsv(rows, emptyColumns)` | Row-limit check (`> 10_000`), first-seen column discovery, `submittedAtBusiness` insertion/fallback, `Date`/object/`csvCell` formatting, UTF-8 BOM + CRLF assembly | `ReportDataService.readReport`, `satisfactionReport`, `unitsReport`; `AdminLogsService.exportCsv`; `gate5.spec.ts`; `fl20-reports-audit.e2e-spec.ts` | Throws `PayloadTooLargeException('CSV row limit exceeded')` on `> 10_000` rows | Extract pure `serializeReportCsv` + `ReportCsvRowLimitError` into `report-csv.ts`; retain `reportCsv` facade in `report-data.service.ts` mapping `ReportCsvRowLimitError` → `PayloadTooLargeException` | `gate5.spec.ts` B01–B07, `fl20-*.e2e-spec.ts`, `fl20-fullstack-smoke.spec.ts`, byte-level equivalence probe |
| `L246–279, L544, L578, L727, L806, L923, L984, L1030` | Caller-specific `413` (`CSV export exceeds the 10,000 row limit...`), `RepeatableRead` (`30_000 ms`), `resultScope`, `MIN_ANONYMOUS_COHORT`, Prisma queries | `AdminOverviewController`, `TeamCenterController` | DB reads & HTTP `413`/`403` | Retained in `ReportDataService` (unchanged) | `fl20-final-remediation`, `fl20-remediation-round2`, `fl20-reports-audit` E2E |

Note: `UnitTreeReportService.flattenForCsv` (`backend/src/admin/overview/unit-tree-report.service.ts:285`) uses `csvCell` directly with localized tree headers and was left untouched per Wave 3 scope.

## 3. Before/after maintainability

| File | Before LOC | After LOC | Before bytes | After bytes | Decision sites (before → after) | Responsibility |
|---|---:|---:|---:|---:|---|---|
| `backend/src/admin/overview/report-data.service.ts` | 1,080 | 1,050 | 34,540 | 33,553 | 186 → 177 | Report querying, scope/privacy enforcement, `RepeatableRead` orchestration, and `reportCsv` / `REPORT_CSV_MAX_ROWS` compatibility facade |
| `backend/src/admin/overview/report-csv.ts` | 0 | 82 | 0 | 2,276 | 0 → 11 | Pure CSV serialization (`serializeReportCsv`), `REPORT_CSV_MAX_ROWS`, `ReportCsvRowLimitError` |
| **Total production** | **1,080** | **1,132** | **34,540** | **35,829** | **186 → 188** | **+52 LOC from explicit pure helpers & types; +2 decisions from facade error-mapping boundary** |
| `backend/src/admin/overview/gate5.spec.ts` (test) | 25 | 165 | 1,305 | 5,748 | 0 → 0 | Added B01–B07 characterization tests |

Measurement methodology: physical non-trailing-newline line count, UTF-8 byte length, and TypeScript AST decision-site count (`if`, ternary, `for`/`for-of`/`for-in`, `while`/`do`, `case`, `catch`, `&&`, `||`, `??`) using `backend/node_modules/typescript`.

- **Extracted pure exports:** `REPORT_CSV_MAX_ROWS`, `ReportCsvRow`, `ReportCsvRowLimitError`, `serializeReportCsv`.
- **Named constants centralized:** `REPORT_CSV_MAX_ROWS = 10_000`, `CSV_UTF8_BOM = '\ufeff'`, `CSV_LINE_SEPARATOR = '\r\n'`, `SUBMITTED_AT_COLUMN = 'submittedAt'`, `SUBMITTED_AT_BUSINESS_COLUMN = 'submittedAtBusiness'`, `CSV_ROW_LIMIT_EXCEEDED_MESSAGE = 'CSV row limit exceeded'`.
- **Helpers reused:** `csvCell` (`../../organizations/training-policy`) and `formatBusinessDateTime` (`../../common/business-timezone`).
- **Dependencies:** `report-csv.ts` has zero NestJS (`@nestjs/*`), zero Prisma (`@prisma/client`), and zero I/O dependencies; no circular dependencies; no new packages.
- **Remaining technical debt:** `ReportDataService` (`1,050` LOC) still owns report querying, grouping, and satisfaction orchestration (deferred beyond Wave 3 scope).

## 4. Behavioral equivalence

| Scenario | Original result (`c66cfa27`) | Refactored result | Comparison method | Equivalent |
|---|---|---|---|---|
| Empty rows (`[]`, `[]`, `['a','b']`, `['id','submittedAt']`, `['id','submittedAtBusiness','submittedAt']`) | Exact BOM + header output | Identical string & UTF-8 bytes | Node `assert.strictEqual` & `Buffer` compare + `gate5.spec.ts` B01 | YES |
| Heterogeneous row keys & first-seen column order | First-seen key order; `emptyColumns` ignored | Identical | Node `assert.strictEqual` + `gate5.spec.ts` B02 | YES |
| Escaping, multiline, whitespace, Vietnamese, Traditional Chinese, emoji | UTF-8 BOM + CRLF + RFC-4180 quoting | Identical string & UTF-8 bytes | Node `assert.strictEqual` & `Buffer` compare + `gate5.spec.ts` B03 | YES |
| Numbers (`-42`, `0`, `-0`, `NaN`, `Infinity`), booleans, objects, arrays, `null`, `undefined`, invalid `Date` | Exact serialization & `RangeError` on invalid `Date` | Identical | Node `assert.strictEqual` & `assert.throws` + `gate5.spec.ts` B04 | YES |
| Formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, leading whitespace, quoted `"=1"`, numeric `-123` vs string `'-123'`) | Identical `csvCell` prefixing | Identical | Node `assert.strictEqual` + `gate5.spec.ts` B05 | YES |
| `Date` ISO + `Asia/Ho_Chi_Minh` (`+07:00`) `submittedAtBusiness` auto/explicit/`null` | Identical | Identical | Node `assert.strictEqual` + `gate5.spec.ts` B06 | YES |
| 10,000-row dataset (`803,385` UTF-8 bytes) | SHA-256 `2b2c1ab4476420bdae70ab61a56fed8655f9eb3b2551a8a67186bb8f30774e2e` | SHA-256 `2b2c1ab4476420bdae70ab61a56fed8655f9eb3b2551a8a67186bb8f30774e2e` | Node `crypto` SHA-256 & byte-length comparison | YES |
| 10,001-row boundary (`reportCsv` vs `serializeReportCsv`) | `PayloadTooLargeException('CSV row limit exceeded')` | `reportCsv` throws `PayloadTooLargeException`; `serializeReportCsv` throws `ReportCsvRowLimitError` | Node `assert.throws` + `gate5.spec.ts` B07 | YES |

Reproducible probe command (run from repo root after `pnpm --filter lets-learn build`): pipe the Node comparison script reading `git show c66cfa27:backend/src/admin/overview/report-data.service.ts` L47–90 vs `./backend/dist/admin/overview/report-data.service` and `./backend/dist/admin/overview/report-csv` → `{"cases":9,"largeBytes":803385,"largeSha256":"2b2c1ab4476420bdae70ab61a56fed8655f9eb3b2551a8a67186bb8f30774e2e","status":"EQUIVALENT"}`.

## 5. Cross-flow impact

| Flow | Consumer / module | Direct / indirect impact | Business behavior changed? | Documentation update | Regression evidence |
|---|---|---|---|---|---|
| FL-20 — Admin reporting, audit and CSV | `report-data.service.ts`, `report-csv.ts`, `admin-logs.service.ts` | Direct (`reportCsv` & `REPORT_CSV_MAX_ROWS` extracted; facade retained) | No | Updated `docs/flows/FL-20-admin-reports.md` | `gate5.spec.ts` (9/9), PG16 FL-20 E2E (23/23), `fl20-reports-audit.spec.ts` (8/8), `fl20-fullstack-smoke.spec.ts` (2/2) |
| FL-12 — Feedback and survey reporting | `ReportDataService.satisfactionReport` (`report-data.service.ts`) | Indirect (calls `reportCsv` via `ReportDataService` facade) | No | Updated `docs/flows/FL-12-feedback.md` | `fl20-remediation-round2.e2e-spec.ts` (in 23/23 FL-20 E2E) |
| FL-23 — Team Center reporting | `TeamCenterController` (`team-center.controller.ts`) | Indirect (imports `REPORT_CSV_MAX_ROWS` & `ReportDataService` via facade) | No | Updated `docs/flows/FL-23-team.md` | `fl20-remediation-round2.e2e-spec.ts` & facade export compatibility |
| FL-29 — Personality assessment and MBTI reporting | None | None (no import of `report-data.service.ts` or `reportCsv`) | No | No change required | Codebase search (`Select-String`) |

## 6. Verification ledger

| Check | Exact command / environment | Exit | Result |
|---|---|---:|---|
| Baseline FE/BE TypeScript | `pnpm --dir backend exec tsc --noEmit` & `pnpm --dir frontend exec tsc --noEmit` | 0 | `BE_TSC=0`, `FE_TSC=0` |
| Baseline builds | `NEXT_PUBLIC_SUPPORT_EMAIL=support@example.invalid` `pnpm --filter lets-learn build` & `lets-learn-web-frontend build` | 0 | Both succeeded (`46/46` static pages) |
| Baseline isolated BE unit tests | Jest 30 in temp `cwd` (`jest-cwd-wave3`, `--runInBand`) | 0 | `20/20` suites, `96/96` tests passed |
| Baseline characterization (`gate5.spec.ts`) | Jest 30 in temp `cwd` against unmodified `report-data.service.ts` | 0 | `1/1` suite, `9/9` tests passed |
| Baseline PG16 FL-20 E2E | Disposable `wave3-lms-smoke` PG `16.15` on `127.0.0.1:55439`: `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20"` | 0 | `3/3` suites, `23/23` tests passed |
| Baseline mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3149` `tests/fl20-reports-audit.spec.ts --workers=1` | 0 | `8/8` passed |
| Baseline live full-stack Playwright | Seeded `e2e_smoke_wave3` on `127.0.0.1:55439`, API `3148`, Next `3149`: `tests/fl20-fullstack-smoke.spec.ts --workers=1` | 0 | `2/2` passed |
| Post-change BE changed-file ESLint | `pnpm --dir backend exec eslint src/admin/overview/report-csv.ts src/admin/overview/gate5.spec.ts src/admin/overview/report-data.service.ts` | 0 | `0` errors, `0` warnings |
| Post-change FE/BE TypeScript | `pnpm --dir backend exec tsc --noEmit` & `pnpm --dir frontend exec tsc --noEmit` | 0 | `BE_TSC=0`, `FE_TSC=0` |
| Post-change builds | `pnpm --filter lets-learn build` & `pnpm --filter lets-learn-web-frontend build` | 0 | Both succeeded (`46/46` static pages) |
| Post-change FE lint | `pnpm --filter lets-learn-web-frontend lint` | 0 | `0` errors, `4` pre-existing warnings |
| Post-change isolated BE unit tests | Jest 30 in temp `cwd` (`jest-cwd-wave3-post`, `--runInBand`) | 0 | `20/20` suites, `103/103` tests passed |
| Equivalence probe | Node `assert.strictEqual` + SHA-256 vs `git show c66cfa27` L47–90 | 0 | `EQUIVALENT` (`9` cases + `10,000`-row SHA-256 + `10,001`-row & invalid-`Date` exceptions) |
| Post-change PG16 FL-20 E2E | Disposable `wave3-lms-smoke` PG `16.15` on `127.0.0.1:55439`: `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20"` | 0 | `3/3` suites, `23/23` tests passed |
| Post-change mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3149` `tests/fl20-reports-audit.spec.ts --workers=1` | 0 | `8/8` passed |
| Post-change live full-stack Playwright | Seeded `e2e_smoke_wave3_post` on `127.0.0.1:55439`, API `3148`, Next `3149`: `tests/fl20-fullstack-smoke.spec.ts --workers=1` | 0 | `2/2` passed |
| Storage & diff hygiene | `backend/uploads/` SHA-256 before/after, `git diff --check`, `git diff c66cfa27 -- backend/prisma` | 0 | `9 bytes | 0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E` identical; 0 Prisma changes |

## 7. Sequential code review & remaining limitations

- **Review A (Business correctness & security):** Byte-for-byte CSV equivalence confirmed across empty inputs, heterogeneous columns, Unicode/CRLF escaping, formula injection, `Date`/`Asia/Ho_Chi_Minh` `submittedAtBusiness`, and `10,000`/`10,001` boundaries. Zero authorization, scope, privacy, or transaction code moved.
- **Review B (Architecture & clean code):** `report-csv.ts` is cohesive, strictly typed (`0` `any`), comment-free, and has zero NestJS/Prisma/I/O dependencies; `report-data.service.ts` preserves exact public exports (`reportCsv`, `REPORT_CSV_MAX_ROWS`).

| Finding | Severity | Location | Resolution | Evidence |
|---|---|---|---|---|
| `PayloadTooLargeException` is a NestJS HTTP exception while `report-csv.ts` must have no NestJS dependency | Low (design) | `report-csv.ts` & `report-data.service.ts` | `report-csv.ts` throws pure `ReportCsvRowLimitError('CSV row limit exceeded')`; `reportCsv` facade in `report-data.service.ts` maps it to `PayloadTooLargeException` | `gate5.spec.ts` (9/9), `report-csv.ts` imports |
| `ReportDataService` remains `1,050` LOC and `UnitTreeReportService.flattenForCsv` uses its own CSV loop | Info (deferred) | `report-data.service.ts`, `unit-tree-report.service.ts` | Deferred outside Wave 3 scope per `plan.md` | `docs/refactoring/plan.md` |

## 8. Acceptance criteria ledger

| ID | Status | Evidence |
|---|---|---|
| W3-AC01 | PASS | Branch `refactor/clean-code-modularity`, local & remote `c66cfa27`, Gate 6 ancestor exit `0` |
| W3-AC02 | PASS | Skills table in §1 |
| W3-AC03 | PASS | Source audit & consumer map in §2 |
| W3-AC04 | PASS | Isolated temp Jest `cwd` & disposable PG16 `127.0.0.1:55439`; `backend/uploads/` untouched |
| W3-AC05 | PASS | B01–B07 characterization tests in `gate5.spec.ts` passed 9/9 before application edits |
| W3-AC06 | PASS | Pure `report-csv.ts` extracted without NestJS/Prisma/DB dependencies |
| W3-AC07 | PASS | `reportCsv` and `REPORT_CSV_MAX_ROWS` preserved on `report-data.service.ts` |
| W3-AC08 | PASS | `REPORT_CSV_MAX_ROWS = 10_000` centralized in `report-csv.ts`; caller 413 guards unchanged |
| W3-AC09 | PASS | First-seen column discovery & `submittedAtBusiness` placement preserved (B01–B02) |
| W3-AC10 | PASS | UTF-8 BOM, CRLF, RFC-4180 quoting & bytes unchanged (B03, equivalence probe) |
| W3-AC11 | PASS | Vietnamese, Traditional Chinese, and emoji unchanged (B03) |
| W3-AC12 | PASS | Numeric, `null`, `undefined`, boolean, object, array, invalid-`Date` unchanged (B04) |
| W3-AC13 | PASS | `csvCell` formula injection escaping preserved (B05) |
| W3-AC14 | PASS | `Date` ISO & `Asia/Ho_Chi_Minh` (`+07:00`) semantics unchanged (B06) |
| W3-AC15 | PASS | `submittedAtBusiness` auto/explicit/`null` handling preserved (B06) |
| W3-AC16 | PASS | `10,000` & `10,001` boundary behavior preserved (B07, equivalence probe) |
| W3-AC17 | PASS | Caller-specific `413` messages & `PayloadTooLargeException` preserved |
| W3-AC18 | PASS | Organizational scope & authorization unchanged (PG16 E2E 23/23, live smoke 2/2) |
| W3-AC19 | PASS | Anonymous cohort suppression (`>= 5`) & consent rules unchanged (FL-20 E2E) |
| W3-AC20 | PASS | `RepeatableRead` (`30_000 ms`), timeout, and permission rechecks unchanged |
| W3-AC21 | PASS | Reproducible equivalence probe (`EQUIVALENT`, 10,000-row SHA-256) |
| W3-AC22 | PASS | Unit (`96/96` → `103/103`) & PG16 FL-20 E2E (`23/23` before & after) passed |
| W3-AC23 | PASS | Mocked Playwright (`8/8`) & live full-stack Playwright (`2/2`) passed before & after |
| W3-AC24 | PASS | `tsc --noEmit`, builds (`46/46`), BE changed-file ESLint (`0` errors), FE lint (`0` errors) passed |
| W3-AC25 | PASS | Zero new dependencies, zero circular imports, zero unauthorized application edits |
| W3-AC26 | PASS | Before/after maintainability table in §3 |
| W3-AC27 | PASS | Cross-flow impact matrix in §5 |
| W3-AC28 | PASS | `PROJECT_OVERVIEW.md` and `FL-20`, `FL-12`, `FL-23` flow docs synchronized |
| W3-AC29 | PASS | `backend/uploads/` SHA-256 identical; frozen branches, migrations, AI exclusions unchanged |
| W3-AC30 | PASS | Staging allowlist, commit inspection, push, and remote parity verified at handoff |
