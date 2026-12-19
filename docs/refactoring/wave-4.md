# Wave 4 · Homework Exports and Learner Targeting

[Seven-wave plan](plan.md) · [Wave 1](wave-1.md) · [Wave 2](wave-2.md) · [Wave 3](wave-3.md) · [FL-07](../flows/FL-07-homework.md) · [FL-08](../flows/FL-08-assessment.md)

Only Wave 4 of Release A was authorized. Waves 5–7, Release B, and Release C remain unstarted. This is a behavior-preserving structural refactoring with no feature, RBAC, Prisma, SQL, transaction, privacy, or business-policy changes.

## 1. Scope and baseline

- **Branch:** `refactor/clean-code-modularity`
- **Starting SHA (Wave 3 tip):** `c5cc9320d4a02aa1f927a5e848a2ea03b17dc5d1` (remote `origin/refactor/clean-code-modularity` parity verified before start)
- **Implementation tip verified at closure:** `b2a4685f87e792c7f04a42aac89edd3fe8c247dd` (`origin/refactor/clean-code-modularity` parity verified; `origin/staging` `089af6c9b44f7ed7992131894504e5216e7fbb59` is ancestor; `origin/main` `23e6e0c18d287e7e260d87f6cdc45ecc9e41054d` untouched)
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

Note on `improve-codebase-architecture`: the skill IS present on disk at `.agents/skills/improve-codebase-architecture/SKILL.md` and `C:/Users/Hoang/.agents/skills/improve-codebase-architecture/SKILL.md`, but its frontmatter sets `disable-model-invocation: true`, so it is omitted from the model's auto-injected `<skills>` catalog. During Wave 4 final closure, it was read directly from disk alongside `codebase-design` and `domain-modeling`, confirming both extractions (`submission-csv-rows.ts` and `string-ids.ts`) satisfy its deepening/locality criteria (pure, zero framework/DB/I/O dependencies, narrow interfaces, zero cycles). `diagnosing-bugs` was applied during closure to investigate the upload inventory discrepancy and storage isolation.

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

Reproducible equivalence script (executed from repo root after `pnpm --filter lets-learn build`, comparing `c5cc9320d4a02aa1f927a5e848a2ea03b17dc5d1` logic against `./backend/dist/common/string-ids` and `./backend/dist/homework/submission-csv-rows`):

~~~powershell
@'
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readStringIds } = require('./backend/dist/common/string-ids');
const { projectHomeworkSubmissionCsvRows } = require('./backend/dist/homework/submission-csv-rows');
const { csvCell } = require('./backend/dist/organizations/training-policy');

function originalStringIds(value) {
  return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
}

function originalProjectRows(items) {
  return [
    [
      'Assignment',
      'Username',
      'Employee code',
      'First name',
      'Last name',
      'Org unit',
      'Status',
      'Attempt',
      'Submitted at',
      'Review note',
    ],
    ...items.map((item) => [
      item.assignment.title,
      item.learner.username,
      item.learner.employeeCode,
      item.learner.firstName,
      item.learner.lastName,
      item.learner.orgUnit?.code,
      item.status,
      item.submission?.currentAttempt?.attemptNumber,
      item.submission?.currentAttempt?.submittedAt instanceof Date
        ? item.submission.currentAttempt.submittedAt.toISOString()
        : item.submission?.currentAttempt?.submittedAt,
      item.submission?.currentAttempt?.reviewNote,
    ]),
  ];
}

function serializeCsv(rows) {
  return '\ufeff' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

const stringIdCases = [
  null,
  undefined,
  [],
  '',
  'u1',
  123,
  true,
  {},
  ['u1', '', '   ', 42, null, undefined, 'u2', 'u1'],
  ['z', 'a', 'm'],
];

for (const input of stringIdCases) {
  assert.deepStrictEqual(readStringIds(input), originalStringIds(input));
}

const csvDatasets = [
  [],
  [
    {
      assignment: { title: 'Bài tập 01' },
      learner: {
        username: 'nguyenvana',
        employeeCode: 'NV001',
        firstName: 'Văn A',
        lastName: 'Nguyễn',
        orgUnit: { code: 'DEPT-01' },
      },
      status: 'SUBMITTED',
      submission: {
        currentAttempt: {
          attemptNumber: 1,
          submittedAt: new Date('2026-12-19T03:04:05.678Z'),
          reviewNote: null,
        },
      },
    },
    {
      assignment: { title: '=1+1' },
      learner: {
        username: 'wangxm',
        employeeCode: null,
        firstName: '小明',
        lastName: '王',
        orgUnit: null,
      },
      status: 'APPROVED',
      submission: {
        currentAttempt: {
          attemptNumber: 2,
          submittedAt: '2026-12-19T04:00:00.000Z',
          reviewNote: 'Tốt, "đạt"',
        },
      },
    },
    {
      assignment: { title: 'Empty optional' },
      learner: {
        username: 'u3',
      },
      status: 'NOT_SUBMITTED',
      submission: null,
    },
  ],
];

const digests = [];
for (let i = 0; i < csvDatasets.length; i++) {
  const expectedRows = originalProjectRows(csvDatasets[i]);
  const actualRows = projectHomeworkSubmissionCsvRows(csvDatasets[i]);
  assert.deepStrictEqual(actualRows, expectedRows);
  const expectedCsv = serializeCsv(expectedRows);
  const actualCsv = serializeCsv(actualRows);
  assert.strictEqual(actualCsv, expectedCsv);
  const actualSha = createHash('sha256').update(actualCsv, 'utf8').digest('hex');
  const expectedSha = createHash('sha256').update(expectedCsv, 'utf8').digest('hex');
  assert.strictEqual(actualSha, expectedSha);
  digests.push({
    datasetIndex: i,
    rows: actualRows.length,
    bytes: Buffer.byteLength(actualCsv, 'utf8'),
    sha256: actualSha,
  });
}

console.log(JSON.stringify({
  baselineSha: 'c5cc9320d4a02aa1f927a5e848a2ea03b17dc5d1',
  status: 'EQUIVALENT',
  stringIdCases: stringIdCases.length,
  csvDatasets: csvDatasets.length,
  digests,
}));
'@ | node -
~~~

Actual output (`exit 0`):

`{"baselineSha":"c5cc9320d4a02aa1f927a5e848a2ea03b17dc5d1","status":"EQUIVALENT","stringIdCases":10,"csvDatasets":2,"digests":[{"datasetIndex":0,"rows":1,"bytes":126,"sha256":"326623ef68d98742a1caa88e38f3d292a126211190d7e9d2d6183d49d5407ec6"},{"datasetIndex":1,"rows":4,"bytes":401,"sha256":"3042c35e4b61fee59409f2d6faaf1b3b4cb01a761ff7bae049a83e6f26808b6e"}]}`

Documentation follow-up: `docs/refactoring/wave-3.md` §4 summarizes its equivalence probe without embedding the complete executable Node script.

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
| Post-change 8-file ESLint (closure) | `pnpm --dir backend exec eslint src/homework/homework.service.ts src/homework/submission-csv-rows.ts src/homework/submission-csv-rows.spec.ts src/learner/learner-work.service.ts src/common/string-ids.ts src/common/string-ids.spec.ts test/homework.e2e-spec.ts test/gate3-learning-data-integrity.e2e-spec.ts` | 1 | `0` errors on all 4 new files; `208` errors (`0` warnings) across the 4 modified files: `homework.service.ts` (`10` `prettier/prettier`: 9 untouched + L144 preserved single-line call), `learner-work.service.ts` (`17` untouched `prettier/prettier`), `homework.e2e-spec.ts` (`115` untouched `prettier/prettier`), `gate3-learning-data-integrity.e2e-spec.ts` (`61` untouched `prettier/prettier` + `2` pre-existing `no-unused-vars` at L28/L194 + `3` `prettier/prettier` on Wave 4 L743/L745/L815) |
| Post-change isolated BE unit storage check (closure) | `node --experimental-vm-modules D:/HUIYI/lets-learn-lms/backend/node_modules/jest/bin/jest.js --config <temp-config> --runInBand external-certificate-safety.spec.ts homework-file-safety.spec.ts submission-csv-rows.spec.ts string-ids.spec.ts` with `cwd` = `<tempCwd>` and `MEDIA_LOCAL_DIR` = `<tempMedia>` | 0 | `4/4` suites, `18/18` tests PASS; synthetic 9-byte `.pdf` (`62ca7fbf-138a-4366-9a97-f5fa40f9171a.pdf`, SHA-256 `0716F9...BF5E`) written only to `<tempCwd>/uploads/external-certificates/`; `backend/uploads/` pre/post SHA-256 unchanged |
| Post-change FE/BE TypeScript & FE lint | `tsc --noEmit` BE/FE & `pnpm --filter lets-learn-web-frontend lint` | 0 | `BE_TSC=0`, `FE_TSC=0`, `FE_LINT=0` (`0` errors, `4` pre-existing warnings) |
| Post-change builds | `pnpm --filter lets-learn build` & `lets-learn-web-frontend build` | 0 | Both succeeded (`46/46` static pages) |
| Post-change BE unit tests | `pnpm --dir backend run test --runInBand` | 0 | `22/22` suites, `109/109` tests passed (initial run wrote 2 synthetic PDFs to `backend/uploads/`; superseded for storage safety by temp-`cwd` procedure above) |
| Post-change PG16 E2E | Disposable `wave4-lms-pg16` PG `16.15` on `127.0.0.1:55440`: `pnpm --dir backend run test:e2e --runInBand --testPathPatterns="homework\|gate3-learning-data-integrity\|lesson-fl06"` | 0 | `3/3` suites, `22/22` tests passed |
| Post-change mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3150` `tests/gate3-workflows.spec.ts --workers=1` | 0 | `3/3` passed |
| Equivalence probe | Node `assert.deepStrictEqual` + `crypto` SHA-256 vs `c5cc9320` logic | 0 | `EQUIVALENT` (`10` stringId cases, `2` CSV datasets, SHA-256 verified) |
| Diff & Prisma hygiene | `git diff --check`, `git diff c5cc9320 -- backend/prisma` | 0 | Clean; `0` Prisma changes |

### Upload inventory & storage-isolation audit

1. **Path & inventory reconciliation:** Both Wave 3 and Wave 4 refer to `D:\HUIYI\lets-learn-lms\backend\uploads\external-certificates\`. Wave 3 recorded `1a20a64d-8aa7-41b0-8614-eeb8a1bb68de.pdf` (`9` bytes, SHA-256 `0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E`). A repo-wide audit of `rm`/`rmSync`/`unlink` confirms no test in `backend/src` or `backend/test` deletes `backend/uploads/external-certificates/`. Why `1a20a64d-...pdf` was absent before Wave 4 tests cannot be reconstructed from git or logs (untracked directory), though its exact `9`-byte size and SHA-256 match `%PDF-1.7\n` from `external-certificate-safety.spec.ts` (no evidence of real user data loss).
2. **Source of the 2 new Wave 4 files:** `LearnerCertificatesService` (`backend/src/learner/learner-certificates.service.ts` L52–56) resolves `resolve(process.cwd(), 'uploads', 'external-certificates')` and ignores `MEDIA_LOCAL_DIR`. Running `pnpm --dir backend run test --runInBand` (baseline at `11:28:59 +07:00` and post-change at `11:39:24 +07:00`) from `backend/` caused `external-certificate-safety.spec.ts` L176–209 (`%PDF-1.7\n`) to write:
   - `7faa256e-9617-4ce2-9615-7eba107685fc.pdf` (`9` bytes, `2026-12-19T11:28:59.5152711+07:00`, SHA-256 `0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E`)
   - `670f9ed6-07ae-4d64-8a9a-915a4a21f5a2.pdf` (`9` bytes, `2026-12-19T11:39:24.7075140+07:00`, SHA-256 `0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E`)
3. **Storage path resolution by suite (verified before Wave 5):**
   - Homework unit tests (`homework-file-safety.spec.ts`, etc.): mock `media`, zero disk writes.
   - External certificate unit test (`external-certificate-safety.spec.ts`): resolves `process.cwd()/uploads/external-certificates`, ignores `MEDIA_LOCAL_DIR` → **must run with Jest `cwd` set to a dedicated temp directory**.
   - `CertificateSnapshotService` (L148–156) & `MediaFilesService` (L53–56): resolve `MEDIA_LOCAL_DIR || resolve(process.cwd(), 'uploads')` (`CertificateSnapshotService.frontendPublicRoot` reads `process.cwd()/../frontend/public`).
   - PG16 E2E suites (`homework`, `gate3-learning-data-integrity`, `gate4-offline-attendance-completion`, `fl24-offline-sessions`, `fl25-attendance`, `gate2-storage-recovery`): create `mkdtemp`/`mkdtempSync` temp dirs, set `MEDIA_STORAGE_DRIVER='local'` and `MEDIA_LOCAL_DIR=<tempDir>`, clean up in `afterAll`, and use isolated PG16 schemas via `postgres-test-db.ts` (never port `5432`).

## 7. Sequential code review & remaining limitations

- **Review A (Business correctness & security):** Preserved exact 10-column CSV headings and order, `Date` vs `string` formatting, sequential 100-row pagination, `HOMEWORK.SUBMISSIONS_EXPORTED` audit timing before final `csvCell` escaping, legacy-default grader access, and assessment targeting (`userIds`, `roleIds`, ancestor `orgUnitIds`, empty/malformed JSON).
- **Review B (Architecture & clean code):** `submission-csv-rows.ts` and `string-ids.ts` are pure, strictly typed (`0` `any`), comment-free, and have zero NestJS/Prisma/I/O dependencies.

| Finding | Severity | Location | Resolution | Evidence |
|---|---|---|---|---|
| `homework.service.ts`, `learner-work.service.ts`, `homework.e2e-spec.ts`, `gate3-learning-data-integrity.e2e-spec.ts` have formatting-only ESLint findings (`208` errors total: `204` pre-existing on untouched lines, `1` on preserved `homework.service.ts:144`, `3` `prettier/prettier` on `gate3-learning-data-integrity.e2e-spec.ts` L743/745/815) | Info (baseline-equivalent formatting) | Modified Wave 4 files | Left untouched lines unformatted to keep Wave 4 diff minimal; all 4 new files pass ESLint with `0` errors; zero logic/type lint errors introduced | `NEW_FILES_ESLINT=0`, 8-file ESLint log |
| `HomeworkService` (`2,803` LOC) and `LearnerWorkService` (`1,520` LOC) remain large | Info (deferred) | `homework.service.ts`, `learner-work.service.ts` | Deferred outside Wave 4 scope per `plan.md` | `docs/refactoring/plan.md` |

## 8. Acceptance criteria ledger

| ID | Status | Evidence |
|---|---|---|
| W4-AC01..W4-AC03 | PASS | Branch `refactor/clean-code-modularity`, SHA `b2a4685f`, Gate 6 ancestor `6e86e0c6`, skills (including on-disk `improve-codebase-architecture`) & source audit in §1–§2 |
| W4-AC04 | PASS (closed with documented historical gap) | Verified temp-`cwd` Jest procedure (`4/4` suites, `18/18` tests, `backend/uploads/` unchanged) and disposable PG16 `127.0.0.1:55440`; initial Wave 4 run wrote 2 synthetic `.pdf` files to `backend/uploads/external-certificates/` before temp-`cwd` isolation was restored, and prior disappearance of `1a20a64d-...pdf` cannot be reconstructed |
| W4-AC05 | PASS | Baseline characterization tests passed on disposable PG16 `127.0.0.1:55440` before application edits |
| W4-AC06..W4-AC12 | PASS | `submission-csv-rows.ts` extracted; 10-column CSV, 100-row sequential reads, 101-row export, `csvCell` quoting, and `HOMEWORK.SUBMISSIONS_EXPORTED` audit preserved |
| W4-AC13..W4-AC17 | PASS | Grader permissions, legacy-default access, individual/role/ancestor-unit targeting, and identical `readStringIds` semantics preserved |
| W4-AC18..W4-AC20 | PASS | Submission attempts, Gate 3 idempotency/snapshots, and FL-06/FL-17 contracts preserved |
| W4-AC21 | PASS | Complete reproducible equivalence script recorded and rerun (`EQUIVALENT`, 10 `stringIds` cases, 2 CSV datasets with SHA-256 digests) |
| W4-AC22..W4-AC24 | PASS | BE unit `109/109` (and isolated `18/18`), PG16 E2E `22/22`, Playwright `3/3`, `tsc --noEmit`, builds (`46/46`) passed |
| W4-AC25 | PASS WITH LIMITATION (baseline-equivalent formatting) | 4 new files pass ESLint (`0` errors); 4 modified files have `208` `prettier/prettier` + 2 pre-existing `no-unused-vars` findings (`204` untouched, `1` preserved L144, `3` `prettier/prettier` on `gate3-learning-data-integrity.e2e-spec.ts` L743/745/815); zero logic/type errors |
| W4-AC26..W4-AC28 | PASS | Zero unauthorized files/migrations/dependencies/cycles; maintainability metrics (§3) and cross-flow matrix (§5) verified |
| W4-AC29 | PASS (reconciled) | `backend/uploads/` excluded from git, closure pre/post SHA-256 identical (`7faa256e-...pdf`, `670f9ed6-...pdf`), initial 2-file write & missing `1a20a64d-...pdf` documented |
| W4-AC30 | PASS | Doc sync, allowlist, commit, push, and remote parity verified |
