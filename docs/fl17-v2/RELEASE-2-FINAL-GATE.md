# FL-17 V2 — Release 2 Final Acceptance Gate

**Date:** 2026-12-17  
**Repository:** `thonghdm/learn-lms`  
**Branch:** `feat/fl-17-v2-edit-smart-revoke`  
**Phase 07 Baseline HEAD:** `286c881449dd3e71eadc61af102b8e780b594f88`  
**Migration Commit:** `d5f2932d0b6b101a4ae4dce66af789aee0e9ba72`  
**Phase 06 Reference:** `231cd3d48e4b469e00aeeb7ff97d30fed85ef123`  
**Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`, disposable PostgreSQL 16 (`postgres:16-alpine` on `127.0.0.1:55499`, isolated schemas via `backend/test/postgres-test-db.ts`)

---

## 1. Final Verdict

- **Merge Readiness:** **READY FOR MERGE** — all Release 2 critical requirements (G01–G08) are verified on the frozen Release 2 candidate; remaining documented limitations (deferred Release 3 AND/OR targeting, local Windows `prisma generate` EPERM when dev processes lock the DLL, and 2 pre-existing baseline unit/lint issues) do not compromise Release 2 correctness or security.
- **Production Deployment Readiness:** **READY WITH CONTROLLED DRAIN** — rolling mixed-version deployment is **unsupported**; production rollout MUST drain old Release 1 / pre-V2 writers and workers before running `prisma migrate deploy` and starting Release 2 binaries (see [Release 2 Deployment Runbook](RELEASE-2-DEPLOYMENT-RUNBOOK.md)).
- *Do not merge `main` automatically. Awaiting human approval.*

---

## 2. Release 2 Scope Freeze & Functionality Inventory

- **Release 1 Foundation:** `EnrollmentSource` multi-source provenance, conservative `LEGACY_UNKNOWN` backfill, `independentDueAt` preservation, `ADMIN_MANUAL` cancellation protection, optimistic `CourseAssignmentRule.revision`, `PATCH /admin/course-assignments/:id` metadata editing (`<= 500` active enrollments for `AUTO_ENROLL` date edits).
- **Phase 05A (Durable Operations):** `AssignmentOperation`, `AssignmentOperationItem`, `AssignmentReconciliationRequest`, `User.lastHrMutationAt`, bounded keyset manifest preparation, `1,000`-pair batch execution without `TenantConfig FOR UPDATE`, actor `User FOR SHARE` linearization, lease fencing (`fenceToken` + `clock_timestamp()`), retry takeover, and HR reconciliation fencing.
- **Phase 05B (Diff Preview & Stale Detection):** `AssignmentChangePreview`, `AssignmentChangePreviewItem`, read-only `RepeatableRead` `edit-preview` / `delete-preview` / `validate`, `409 PREVIEW_STALE`, deterministic `previewHash`, live source validity, and protection precedence.
- **Phase 06 (Smart Revoke & Learning Protection):** `DELETE_RULE_KEEP_ENROLLMENTS` (`MANUAL_RETENTION`) and `DELETE_RULE_REVOKE_ELIGIBLE` (`SMART_REVOKE` + `offlineSeatConsent`), protection of `VideoProgress`, `AssessmentAttempt`, `AssessmentTimer`, `HomeworkSubmission`, `CourseCompletion`/`Certificate`, `OfflineAttendance` (`CHECKED_IN`/`CHECKED_OUT`/signatures), independent sources, `LEGACY_UNKNOWN`, and `ADMIN_MANUAL`.
- **Phase 07 (Full Editing, Policy Transitions & Admin Enrollment Management):** `EDIT_RULE` (`GROUP`/`INDIVIDUAL` target edits, all 6 policy transitions `AUTO_ENROLL` <-> `SELF_ENROLL` <-> `APPROVAL_REQUIRED`, `RETAIN_ENROLLMENTS` vs `REVOKE_ELIGIBLE`), `effective-rule-state.ts` per-pair effective state, honest `PENDING` request resolution (`reviewedById: null`, no `APPROVAL_REQUEST` source), bound `consentedOfflineSeats`, `GET /admin/assignment-operations/:id/remaining-preview`, renewed-consent `retry`, cross-process `AssignmentPreviewSlot` concurrency limits, and explicit `GET /admin/enrollments`, `POST /admin/enrollments/:id/cancel` (`ADMIN_MANUAL`), `POST /admin/enrollments/:id/reactivate` (`ADMIN_MANUAL:<actorId>`).
- **Deferred to Release 3:** Advanced AND/OR targeting remains `DEFERRED`. Immutable `courseId`, `programId`, `organizationId`, and rule identity preserved.

---

## 3. Confirmed Phase 08 Fixes (with Source Evidence)

1. **Multi-batch program `PENDING` `EnrollmentRequest` resolution (`backend/src/admin/assignments/assignment-operations.service.ts`):**
   - *Defect:* In `processEditRuleBatchInTx`, program-level `PENDING` `EnrollmentRequest` resolution previously checked `progCourseIds.every((cid) => grantedPairs.has(...))` using only the current batch's `grantedPairs`. If a learner's program courses spanned a batch boundary, `allGranted` evaluated to `false` in both batches and left the program request `PENDING`.
   - *Fix:* Queries previously committed `APPLIED` `AssignmentOperationItem` rows for `op.id` and merges them with `grantedPairs` before evaluating `allGranted`. Verified in `fl17-v2-phase08-gate.e2e-spec.ts` (`batchSize: 1` across a 2-course program).
2. **Duplicate rule pause at finalization (`backend/src/admin/assignments/assignment-operations.service.ts`):**
   - *Defect:* `finalizeOperationInTx` called `assertNoDuplicateRule` without catching `ConflictException`, causing a generic `PERMANENT_BATCH_ERROR` instead of a specific `DUPLICATE_ASSIGNMENT_RULE` pause.
   - *Fix:* Catches `ConflictException` from `assertNoDuplicateRule` and calls `pauseForReviewInTx(..., 'DUPLICATE_ASSIGNMENT_RULE', ...)`, allowing clean operator recovery and `retry`. Verified in `fl17-v2-phase08-gate.e2e-spec.ts`.
3. **Preview validation `executionEnabled` flag (`backend/src/admin/assignments/assignment-preview.service.ts`):**
   - *Defect:* `validatePreview` still returned `executionEnabled: false` (leftover from Phase 05B), inconsistent with `formatPreviewResponse` (`executionEnabled: true`).
   - *Fix:* Updated `validatePreview` to return `executionEnabled: true`. Verified in `fl17-v2-phase08-gate.e2e-spec.ts`.
4. **Release 1 mocked Playwright test compatibility (`frontend/tests/fl17-v2-edit-assignment.spec.ts`):**
   - *Defect:* Phase 07 added `AssignmentTargetsPicker` to `EditAssignmentDialog`, which fetches `/admin/org-units`, `/admin/roles`, and `/admin/users?paginated=true`, causing unmocked `ErrorState` alerts in the Release 1 mocked Playwright test.
   - *Fix:* Added route mocks for `/api/bff/admin/org-units*`, `/api/bff/admin/roles*`, and `/api/bff/admin/users?paginated=true*` in `fl17-v2-edit-assignment.spec.ts`.

---

## 4. Gate Verification Summary (G01–G08)

| Gate | Scope | Evidence | Result |
|---|---|---|---|
| **G01** | Business contracts (BC01–BC12) & source audit | Audited `effective-rule-state.ts`, `smart-revoke-decision.ts`, `enrollment-sources.ts`, `mandatory-course.ts`, `assignment-operations.service.ts`, `assignment-preview.service.ts`, `admin-enrollments.service.ts`, `assignment-reconciliation.ts`, `learner-dashboard.service.ts`, `enrollment-targets.service.ts`; SQL NULL/parameterization/lock boundaries verified | **PASS** (3 code fixes applied & verified) |
| **G02** | Authorization & academic isolation matrix | `fl17-v2-phase08-gate.e2e-spec.ts` (G02): anonymous `401`, learner `403`, inactive user `401`, inactive membership `403`, private org `403`/`404`, no managed units `403`, view/update/create/delete permission boundaries, scoped OrgUnit cancel/reactivate, mid-op permission revocation (`fl17-v2-phase05a.e2e-spec.ts`) | **PASS** |
| **G03** | Effective state & enrollment lifecycle | `fl17-v2-phase08-gate.e2e-spec.ts` (G03) + `fl17-v2-phase07.e2e-spec.ts`: all 6 policy transitions, multi-batch program `PENDING` resolution, `ADMIN_MANUAL` exclusion during `AUTO_ENROLL` edit, `ADMIN_MANUAL` reactivation retention during Smart Revoke, `mandatoryDeadlines`, `reconcileGrants`, `syncRulePage`, `LearnerDashboardService` | **PASS** |
| **G04** | Concurrency, recovery & operation consistency | `fl17-v2-phase08-gate.e2e-spec.ts` (G04) + `fl17-v2-phase05a` / `05a-hardening` / `05b` / `06` / `07` / `fl17`: two admins editing same rule, edit vs delete (`409 ASSIGNMENT_OPERATION_ACTIVE`), edit vs sync, duplicate rule finalization pause, worker crash before/after commit, lease expiry & stale fencing, `NEEDS_REVIEW` recovery | **PASS** |
| **G05** | Learning & offline protection | `fl17-v2-phase08-gate.e2e-spec.ts` (G05) + `fl17-v2-phase06.e2e-spec.ts` + `fl24` / `fl25`: `VideoProgress`, `AssessmentAttempt`, `AssessmentTimer`, `HomeworkSubmission`, `Certificate`, `OfflineAttendance` (`CHECKED_IN` + signature), bound `consentedOfflineSeats`, direct cancel seat consent, no auto-restore of cancelled seats on reactivate | **PASS** |
| **G06** | Frontend & real full-stack browser verification | Mocked Playwright (`fl17-v2-edit-assignment`, `fl17-v2-phase05b-preview`, `fl17-v2-phase06-smart-revoke`: **4/4 PASS** across `vi`/`en`/`zh-TW`, light/dark, `320px–1440px`); Live full-stack Chromium → Next.js 16 BFF → NestJS 12 → PG16 → Worker (`fl17-v2-phase07-live.spec.ts`: **1/1 PASS**, `10.5s`) | **PASS** |
| **G07** | Performance (50k pairs) & migration readiness | `fl17-v2-phase07-scale.e2e-spec.ts` (**PASS**, `94.889s`, `1,000×50=50,000` pairs, `p50=791ms`, `p95=1,557ms`, `max=1,602ms`, HR `[109, 74, 55, 58, 55] ms`, `0` timeouts/deadlocks); `migration.e2e-spec.ts` + `fl27-bootstrap-workers.e2e-spec.ts` (**PASS**, 18/18 tests) | **PASS** (Windows local `prisma generate` EPERM limitation documented) |
| **G08** | Full final-candidate regression | Frozen candidate state: **18/18 E2E suites (111/111 tests) PASS** + **migration & fl27-bootstrap-workers (18/18 tests) PASS**; `nest build` & `be tsc` **PASS**; `next build` (46 routes) & `fe tsc` **PASS**; changed-file ESLint **PASS** | **PASS** (2 pre-existing baseline backend unit failures & 2 pre-existing frontend lint errors in `CreateLessonModal`/`EditLessonModal` unchanged) |

---

## 5. Final-Candidate Regression Results (Frozen Candidate State)

| Check | Command | Exit | Result |
|---|---|---|---|
| Backend build | `pnpm --filter lets-learn build` | 0 | **PASS** |
| Backend TypeScript | `pnpm -C backend exec tsc --noEmit` | 0 | **PASS** |
| Frontend TypeScript | `pnpm -C frontend exec tsc --noEmit` | 0 | **PASS** |
| Frontend build | `pnpm --filter lets-learn-web-frontend build` | 0 | **PASS** (46 routes) |
| Frontend changed-file ESLint | `pnpm -C frontend exec eslint components/admin/courses/*.tsx tests/fl17-v2*.ts lib/i18n/...` | 0 | **PASS** (0 errors, 0 warnings) |
| Frontend full ESLint | `pnpm --filter lets-learn-web-frontend lint` | 1 | **BASELINE FAIL** (2 pre-existing `react-hooks/refs` errors in `CreateLessonModal.tsx:118` & `EditLessonModal.tsx:125`, 4 warnings) |
| Backend unit tests | `pnpm --filter lets-learn test --runInBand` | 1 | **PARTIAL** (14/16 suites, 73/75 tests; same 2 pre-existing baseline mock failures in `auth.service.spec.ts` & `courses.service.spec.ts`) |
| FL-17 V2 + flow E2E suites (PG16) | `pnpm --filter lets-learn test:e2e --runInBand fl17-v2-phase08-gate fl17-v2-phase07 fl17-v2-phase06 fl17-v2-phase05b fl17-v2-phase05a-hardening fl17-v2-phase05a fl17-v2-foundation fl17.e2e fl17-publication admin-courses admin-phase3 org-unit-transfers fl24-offline-sessions fl25-attendance` | 0 | **PASS** (18/18 suites, 111/111 tests, `392.761s`) |
| Scale + Migration + Worker E2E (PG16) | `pnpm --filter lets-learn test:e2e --runInBand fl17-v2-phase07-scale migration fl27-bootstrap-workers` | 0 | **PASS** (3/3 suites, 19/19 tests, `229.589s`) |
| Mocked Playwright UI | `playwright test fl17-v2-edit-assignment` & `fl17-v2-phase05b-preview fl17-v2-phase06-smart-revoke` | 0 | **PASS** (4/4 tests) |
| Live Full-Stack Browser E2E | `node .../run-live-p08.mjs` (`fl17-v2-phase07-live`) | 0 | **PASS** (1/1 test, `10.5s`) |

---

## 6. Master Acceptance Reconciliation

- **Release 1 Gate Criteria (R1-AC01 – R1-AC28):** Reconciled in [Acceptance Criteria](ACCEPTANCE-CRITERIA.md) — **26 PASS**, **2 PARTIAL** (`R1-AC15` cluster rollout unverified / mixed writers unsupported; `R1-AC27` pre-existing baseline unit/lint failures).
- **Master 48-Criterion Plan:**
  - `AC01–AC20`: **PARTIAL** (all functional/migration/build criteria PASS; `R1-AC15` & `R1-AC27` baseline caveats).
  - `AC21–AC28`: **PASS** (Phase 05B Diff Preview + `409 PREVIEW_STALE` + Phase 07 target/policy execution + explicit admin cancel/reactivate).
  - `AC29–AC38`: **PASS** (Phase 06 Smart Revoke + learning/offline protection + Phase 07 bound offline consent & remaining-impact preview).
  - `AC39–AC48`: **PARTIAL** (durable batch/worker, 50k scale gate, and live full-stack E2E **PASS**; Release 3 advanced AND/OR targeting remains **DEFERRED**).
  - *Note:* Individual definitions for all 48 Master AC IDs are not enumerated in the repository; original grouped scope is preserved without inventing definitions.
- **D01–D24, H01–H15, P01–P28, S01–S32, E01–E42, C01–C18:** All **PASS** on isolated PostgreSQL 16 (see [Acceptance Criteria](ACCEPTANCE-CRITERIA.md) and [Concurrency Matrix](CONCURRENCY-MATRIX.md)).

---

## 7. Remaining Limitations

1. **Release 3 AND/OR targeting:** Intentionally `DEFERRED`.
2. **Mixed-version rolling deployment:** Unsupported; requires controlled drain before migration (see [Release 2 Deployment Runbook](RELEASE-2-DEPLOYMENT-RUNBOOK.md)).
3. **Local Windows `prisma generate` EPERM:** Pre-existing Windows file-lock limitation when another process holds `query_engine-windows.dll.node`; clean Linux/CI builds are unaffected.
4. **Baseline unit & frontend lint:** 2 pre-existing backend unit spec mock failures (`auth.service.spec.ts`, `courses.service.spec.ts`) and 2 pre-existing frontend lint errors (`CreateLessonModal.tsx`, `EditLessonModal.tsx`) remain outside Release 2 scope.
5. **Local benchmark disclaimer:** Local disposable PostgreSQL 16 measurements (`50,000` pairs) are not production SLA claims.
