# Wave 4 · Homework Exports and Learner Targeting

[Seven-wave plan](plan.md) · [Wave 1](wave-1.md) · [Wave 2](wave-2.md) · [Wave 3](wave-3.md) · [FL-07](../flows/FL-07-homework.md) · [FL-08](../flows/FL-08-assessment.md)

Only Wave 4 of Release A was authorized. Waves 5–7, Release B, and Release C remain unstarted. This is a behavior-preserving structural refactoring with no feature, RBAC, Prisma, SQL, transaction, privacy, or business-policy changes.

## 1. Scope and baseline

- **Branch:** `refactor/clean-code-modularity`
- **Starting SHA (Wave 3 tip):** `c5cc9320d4a02aa1f927a5e848a2ea03b17dc5d1` (remote `origin/refactor/clean-code-modularity` parity verified before start)
- **Frozen Gate 6 ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958` (`git merge-base --is-ancestor` exit `0`)
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`.
- **Approved scope:**
  - `backend/src/homework/homework.service.ts` (edit — calls `projectHomeworkSubmissionCsvRows` and `readStringIds`)
  - `backend/src/homework/submission-csv-rows.ts` (new pure CSV row projection module)
  - `backend/src/homework/submission-csv-rows.spec.ts` (new unit test suite)
  - `backend/src/learner/learner-work.service.ts` (edit — calls `readStringIds`)
  - `backend/src/common/string-ids.ts` (new pure dependency-free string-ID reader)
  - `backend/src/common/string-ids.spec.ts` (new unit test suite)
  - `backend/test/homework.e2e-spec.ts` (edit — baseline characterization for 101-row export, 10 headings, unicode/formula escaping, legacy-default grader scope, audit metadata)
  - `backend/test/gate3-learning-data-integrity.e2e-spec.ts` (edit — baseline characterization for assessment assignment targeting across `userIds`, `roleIds`, ancestor `orgUnitIds`, empty targets, and malformed JSON)
  - Documentation synchronization: `docs/refactoring/wave-4.md`, `docs/refactoring/plan.md`, `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-07-homework.md`, `docs/flows/FL-08-assessment.md`

### Skills applied

| Skill file | Phase / Application |
|---|---|
| `.agents/skills/codebase-design/SKILL.md` & `DEEPENING.md` | Phase C/D: designed cohesive pure modules (`projectHomeworkSubmissionCsvRows`, `readStringIds`) with narrow interfaces and zero framework/DB dependencies. |
| `.agents/skills/domain-modeling/SKILL.md` | Phase A/C: preserved domain distinctions between assignments, submissions, attempts, target IDs, and grading permissions. |
| `.agents/skills/lms-business-rules/SKILL.md` | Phase A/B/F: preserved Homework, Assessment, Assignment, and Gate 3 learning-history contracts. |
| `.agents/skills/permission-and-leak-audit/SKILL.md` | Phase B/F: verified legacy-default grader access, OrgUnit scope, and learner targeting boundaries remain in callers. |
| `.agents/skills/security-hardening-audit/SKILL.md` | Phase B/F: verified CSV formula injection escaping (`csvCell`), UTF-8 BOM + CRLF formatting, and `AuditLog` ordering remain unchanged. |
| `.agents/skills/tdd/SKILL.md` | Phase B: added characterization tests to `homework.e2e-spec.ts` and `gate3-learning-data-integrity.e2e-spec.ts` and verified passing against unmodified services before extraction. |
| `.agents/skills/code-review/SKILL.md` | Phase G: completed sequential Review A (business correctness & security) and Review B (architecture & clean code). |
| `C:/Users/Hoang/.agents/skills/verification-before-completion/SKILL.md` | Phase F: required fresh exit codes, test counts, and byte/SHA-256 equivalence evidence before reporting completion. |
| `.agents/skills/git-integration-safety/SKILL.md` | Pre-work & pre-commit: verified branch, Gate 6 ancestry, staging allowlist, Prisma/AI exclusions, and remote parity. |

Note: `improve-codebase-architecture` skill was not present in the repository or user skill directories and is not claimed. `PRODUCT.md` was checked; `diagnosing-bugs` was not required because no application defect occurred.

## 2. Source audit and extraction mapping

Original locations at `c5cc9320d4a02aa1f927a5e848a2ea03b17dc5d1`:

| Existing source | Responsibility | Callers / Consumers | Side effects | Extraction decision | Regression evidence |
|---|---|---|---|---|---|
| `homework.service.ts` `L2204–2231` (`exportSubmissionCsv`) | 10-heading header row + 10-column row array projection (`Date` → ISO string, optional/null fields) | `HomeworkService.exportSubmissionCsv` (`AdminHomeworkController.exportSubmissions`) | None (pure projection; sequential 100-row pagination, `AuditLog`, and `csvCell` escaping stay in `HomeworkService`) | Extract `HOMEWORK_SUBMISSION_CSV_HEADERS`, `HomeworkSubmissionCsvItem`, `projectHomeworkSubmissionCsvRows` to `submission-csv-rows.ts` | `submission-csv-rows.spec.ts`, `homework.e2e-spec.ts` (101-row export), equivalence probe |
| `homework.service.ts` `L112–116` (`private stringIds(value: Prisma.JsonValue): string[]`) | Filter `Array.isArray(value)` keeping `typeof id === 'string'` in original order | `HomeworkService.assignmentAccess` (`L148`), `HomeworkService.notifyAssignedGraders` (`L1201`) | None | Consolidate into `readStringIds(value: unknown): string[]` in `common/string-ids.ts` | `string-ids.spec.ts`, `homework.e2e-spec.ts`, equivalence probe |
| `learner-work.service.ts` `L1520–1524` (`private stringIds(value: unknown)`) | Filter `Array.isArray(value)` keeping `typeof id === 'string'` in original order | `LearnerWorkService.listAssessments` (`L250–252`), `LearnerWorkService.getAssessment` (`L1358–1360`) | None | Consolidate into `readStringIds(value: unknown): string[]` in `common/string-ids.ts` | `string-ids.spec.ts`, `gate3-learning-data-integrity.e2e-spec.ts` (targeting), equivalence probe |

Both `stringIds` implementations were proven behaviorally identical (`Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []`) before consolidation. Future refactoring candidates left untouched per Wave 4 scope: `assignment-operations.service.ts` `L4251` (deduplicates/sorts) and `learner-work.service.ts` `L1494` (`normalizeIndices`, coerces numbers).

## 3. Before/after maintainability

| File | Before LOC | After LOC | Before bytes | After bytes | Decision sites (before → after) | Responsibility |
|---|---:|---:|---:|---:|---|---|
| `backend/src/homework/homework.service.ts` | 2,834 | 2,803 | 94,865 | 94,056 | 363 → 361 | Assignment access, files, submissions, grading, sequential 100-row export & audit |
| `backend/src/learner/learner-work.service.ts` | 1,525 | 1,520 | 48,783 | 48,677 | 253 → 252 | Assessment & homework listing, attempts, grading & targeting evaluation |
| `backend/src/homework/submission-csv-rows.ts` | 0 | 57 | 0 | 1,492 | 0 → 1 | Pure 10-column homework CSV row projection & header constant |
| `backend/src/common/string-ids.ts` | 0 | 5 | 0 | 165 | 0 → 1 | Pure dependency-free string-ID array reader |
| **Total production** | **4,359** | **4,385** | **143,648** | **143,990** | **616 → 615** | **+26 LOC from explicit interfaces/constants; −1 decision site from deduplicating `stringIds`** |
| `backend/src/homework/submission-csv-rows.spec.ts` (test) | 0 | 120 | 0 | 2,898 | 0 → 0 | Unit tests for homework CSV row projection |
| `backend/src/common/string-ids.spec.ts` (test) | 0 | 44 | 0 | 1,289 | 0 → 0 | Unit tests for `readStringIds` edge cases |

Measurement methodology: physical non-trailing-newline line count, UTF-8 byte length, and TypeScript AST decision-site count (`if`, ternary, `for`/`for-of`/`for-in`, `while`/`do`, `case`, `catch`, `&&`, `||`, `??`) using `backend/node_modules/typescript`.

- **Extracted pure exports:** `HOMEWORK_SUBMISSION_CSV_HEADERS`, `HomeworkSubmissionCsvItem`, `projectHomeworkSubmissionCsvRows`, `readStringIds`.
- **Dependencies:** Both new modules have zero NestJS (`@nestjs/*`), zero Prisma (`@prisma/client`), and zero I/O dependencies; zero circular dependencies; zero new packages.
- **Remaining technical debt:** `HomeworkService` (`2,803` LOC) and `LearnerWorkService` (`1,520` LOC) remain large orchestration services (full decomposition deferred beyond Wave 4 scope).

## 4. Behavioral equivalence

| Scenario | Original result (`c5cc9320`) | Refactored result | Comparison method | Equivalent |
|---|---|---|---|---|
| `readStringIds` across 10 input shapes (`null`, `undefined`, `[]`, `''`, `'u1'`, `123`, `true`, `{}`, mixed array with empty/whitespace/duplicates, `['z','a','m']`) | Exact filtered `string[]` | Identical array elements & order | Node `assert.deepStrictEqual` + `string-ids.spec.ts` | YES |
| Homework CSV row projection (empty dataset, `Date` vs `string`, `null`/`undefined` optional fields, Vietnamese/Traditional Chinese, `=1+1` formula cell) | Exact 10 headings + row arrays + UTF-8 BOM + CRLF + SHA-256 | Identical row arrays & UTF-8 bytes | Node `assert.deepStrictEqual` + `crypto` SHA-256 + `submission-csv-rows.spec.ts` | YES |

Reproducible equivalence command (run from repo root after `pnpm --filter lets-learn build`): compare `readStringIds` from `./backend/dist/common/string-ids` and `projectHomeworkSubmissionCsvRows` from `./backend/dist/homework/submission-csv-rows` against the original `c5cc9320` logic across `stringIdCases` (10) and `csvDatasets` (2) → `{"status":"EQUIVALENT","stringIdCases":10,"csvDatasets":2}`.

## 5. Cross-flow impact

| Flow | Consumer / module | Direct / indirect impact | Business behavior changed? | Documentation update | Regression evidence |
|---|---|---|---|---|---|
| FL-07 — Homework submission, review & export | `homework.service.ts`, `submission-csv-rows.ts`, `common/string-ids.ts` | Direct (CSV row projection & `stringIds` extracted) | No | Updated `docs/flows/FL-07-homework.md` | `submission-csv-rows.spec.ts`, `homework.e2e-spec.ts` (101-row export, legacy grader, audit) |
| FL-08 — Assessment targeting & visibility | `learner-work.service.ts`, `common/string-ids.ts` | Direct (`stringIds` extracted; targeting logic retained) | No | Updated `docs/flows/FL-08-assessment.md` | `string-ids.spec.ts`, `gate3-learning-data-integrity.e2e-spec.ts` (targeting), `gate3-workflows.spec.ts` (3/3) |
| FL-06 — Learning progress & gates | `lesson-fl06.e2e-spec.ts` | None (no changes to progress/gate code) | No | No change required | `lesson-fl06.e2e-spec.ts` PASS |
| FL-17 — Assignment targeting & data protection | `assignment-operations.service.ts` | None (separate deduplicating/sorting reader untouched) | No | No change required | Out of Wave 4 scope per `plan.md` |
| FL-20 — Admin reporting & CSV | `report-csv.ts` | None (Wave 3 CSV serializer untouched) | No | No change required | Out of Wave 4 scope |
| FL-23 — Team Center grading & scope | `homework-access.service.ts` | None (OrgUnit scope & permissions untouched) | No | No change required | `homework.e2e-spec.ts` manager/stranger scope tests PASS |

## 6. Verification ledger

| Check | Exact command / environment | Exit | Result |
|---|---|---|---|
| Baseline FE/BE TypeScript | `pnpm --dir backend exec tsc --noEmit` & `pnpm --dir frontend exec tsc --noEmit` | 0 | `BE_TSC=0`, `FE_TSC=0` |
| Baseline FE lint | `pnpm --filter lets-learn-web-frontend lint` | 0 | `0` errors, `4` pre-existing warnings |
| Baseline builds | `NEXT_PUBLIC_SUPPORT_EMAIL=support@example.invalid` `pnpm --filter lets-learn build` & `lets-learn-web-frontend build` | 0 | Both succeeded (`46/46` static pages) |
| Baseline BE unit tests | `pnpm --dir backend run test --runInBand` | 0 | `20/20` suites, `103/103` tests passed |
| Baseline PG16 E2E + characterization | Disposable `wave4-lms-pg16` PG `16.15` on `127.0.0.1:55440`: `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="homework\|gate3-learning-data-integrity\|lesson-fl06"` | 0 | `homework` + `lesson-fl06` PASS, `gate3-learning-data-integrity` 4/4 PASS |
| Baseline mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3150` `tests/gate3-workflows.spec.ts --workers=1` | 0 | `3/3` passed |
| Post-change new-file ESLint | `pnpm --dir backend exec eslint src/common/string-ids.ts src/common/string-ids.spec.ts src/homework/submission-csv-rows.ts src/homework/submission-csv-rows.spec.ts` | 0 | `0` errors, `0` warnings (`homework.service.ts` and `learner-work.service.ts` have pre-existing prettier formatting diffs on untouched lines) |
| Post-change FE/BE TypeScript & FE lint | `tsc --noEmit` BE/FE & `pnpm --filter lets-learn-web-frontend lint` | 0 | `BE_TSC=0`, `FE_TSC=0`, `FE_LINT=0` (`0` errors, `4` pre-existing warnings) |
| Post-change builds | `pnpm --filter lets-learn build` & `lets-learn-web-frontend build` | 0 | Both succeeded (`46/46` static pages) |
| Post-change BE unit tests | `pnpm --dir backend run test --runInBand` | 0 | `22/22` suites, `109/109` tests passed |
| Post-change PG16 E2E | Disposable `wave4-lms-pg16` PG `16.15` on `127.0.0.1:55440`: `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="homework\|gate3-learning-data-integrity\|lesson-fl06"` | 0 | `3/3` suites, `22/22` tests passed |
| Post-change mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3150` `tests/gate3-workflows.spec.ts --workers=1` | 0 | `3/3` passed |
| Equivalence probe | Node `assert.deepStrictEqual` + `crypto` SHA-256 vs `c5cc9320` logic | 0 | `EQUIVALENT` (`10` stringId cases, `2` CSV datasets) |
| Diff & Prisma hygiene | `git diff --check`, `git diff c5cc9320 -- backend/prisma` | 0 | Clean; `0` Prisma changes |

Note on `backend/uploads/`: before Wave 4 tests, `backend/uploads/external-certificates/` had 0 files; during test execution, 2 synthetic 9-byte `.pdf` files were written to `backend/uploads/external-certificates/` by existing tests that do not override `MEDIA_LOCAL_DIR`. They are untracked and excluded from staging/commit.

## 7. Sequential code review & remaining limitations

- **Review A (Business correctness & security):** Preserved exact 10-column CSV headings and order, `Date` vs `string` formatting, sequential 100-row pagination, `HOMEWORK.SUBMISSIONS_EXPORTED` audit timing before final `csvCell` escaping, legacy-default grader access, and assessment targeting (`userIds`, `roleIds`, ancestor `orgUnitIds`, empty/malformed JSON).
- **Review B (Architecture & clean code):** `submission-csv-rows.ts` and `string-ids.ts` are pure, strictly typed (`0` `any`), comment-free, and have zero NestJS/Prisma/I/O dependencies.

| Finding | Severity | Location | Resolution | Evidence |
|---|---|---|---|---|
| `homework.service.ts` and `learner-work.service.ts` have pre-existing Prettier formatting differences on untouched lines | Info (pre-existing) | `homework.service.ts`, `learner-work.service.ts` | Left untouched lines unformatted to keep Wave 4 diff minimal; all 4 new files pass ESLint with 0 errors | `NEW_FILES_ESLINT=0` |
| `HomeworkService` (`2,803` LOC) and `LearnerWorkService` (`1,520` LOC) remain large | Info (deferred) | `homework.service.ts`, `learner-work.service.ts` | Deferred outside Wave 4 scope per `plan.md` | `docs/refactoring/plan.md` |

## 8. Acceptance criteria ledger

| ID | Status | Evidence |
|---|---|---|
| W4-AC01..W4-AC03 | PASS | Branch `refactor/clean-code-modularity`, SHA `c5cc9320`, Gate 6 ancestor `6e86e0c6`, skills & source audit in §1–§2 |
| W4-AC04..W4-AC05 | PASS | Disposable PG16 `127.0.0.1:55440`; baseline characterization tests passed before application edits |
| W4-AC06..W4-AC12 | PASS | `submission-csv-rows.ts` extracted; 10-column CSV, 100-row sequential reads, 101-row export, `csvCell` quoting, and `HOMEWORK.SUBMISSIONS_EXPORTED` audit preserved |
| W4-AC13..W4-AC17 | PASS | Grader permissions, legacy-default access, individual/role/ancestor-unit targeting, and identical `readStringIds` semantics preserved |
| W4-AC18..W4-AC20 | PASS | Submission attempts, Gate 3 idempotency/snapshots, and FL-06/FL-17 contracts preserved |
| W4-AC21..W4-AC25 | PASS | Equivalence probe (`EQUIVALENT`), BE unit `109/109`, PG16 E2E `22/22`, Playwright `3/3`, `tsc --noEmit`, builds (`46/46`), and new-file ESLint passed |
| W4-AC26..W4-AC30 | PASS | Zero unauthorized files/migrations/dependencies/cycles; maintainability metrics (§3), cross-flow matrix (§5), doc sync, allowlist, commit, push, and remote parity verified |
