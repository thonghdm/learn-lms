# Wave 6 · Assignment Operations Permission Policy Refactoring

[Seven-wave plan](plan.md) · [Wave 1](wave-1.md) · [Wave 2](wave-2.md) · [Wave 3](wave-3.md) · [Wave 4](wave-4.md) · [Wave 5](wave-5.md) · [FL-17](../flows/FL-17-training-rules.md) · [FL-27](../flows/FL-27-startup-jobs.md)

Only Wave 6 of Release A was authorized. Wave 7, Release B, and Release C remain deferred. This is a behavior-preserving structural refactoring with no RBAC, transaction, SQL, lock, fencing, worker-lifecycle, or business-policy changes.

## 1. Scope and baseline

- **Branch:** `refactor/clean-code-modularity`
- **Starting SHA (Wave 5 closure tip):** `f73537bc35a342e5ea825975b67732272427cf50` (`origin/refactor/clean-code-modularity` parity verified before start; prompt text listed `f73537bc35a342e5ea825975b6773227247b8bc9` with a trailing-12-char typo, whereas actual local and remote Wave 5 HEAD is `f73537bc35a342e5ea825975b67732272427cf50`)
- **Frozen Gate 6 ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958` (`git merge-base --is-ancestor` exit `0`)
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`, PostgreSQL `16-alpine` (disposable Docker container on `127.0.0.1:55442`, never port `5432`).
- **Approved scope:**
  - `backend/src/admin/assignments/assignment-operations.service.ts` (edit — calls `isDeleteOperation` and `requiredActionsForOperation` from `./operation-actions`)
  - `backend/src/admin/assignments/operation-actions.ts` (new pure policy module)
  - `backend/src/admin/assignments/operation-actions.spec.ts` (new unit test suite)
  - `backend/test/fl17-v2-phase08-gate.e2e-spec.ts` (edit — characterization test for admission, worker permission revocation, retry, and cancel)
  - Documentation synchronization: `docs/refactoring/wave-6.md`, `docs/refactoring/wave-5.md`, `docs/refactoring/plan.md`, `docs/PROJECT_OVERVIEW.md`, `docs/flows/FL-17-training-rules.md`

### Skills applied

| Skill file | Phase / Application |
|---|---|
| `.agents/skills/improve-codebase-architecture/SKILL.md` | Phase B/C: read directly from disk (`disable-model-invocation: true`) to confirm the seam between pure operation action policy and stateful orchestration/locking. |
| `.agents/skills/codebase-design/SKILL.md` & `DEEPENING.md` | Phase C: extracted cohesive pure module `operation-actions.ts` exporting only `isDeleteOperation` and `requiredActionsForOperation` behind minimal typed inputs. |
| `.agents/skills/domain-modeling/SKILL.md` | Phase B/C: reused `AssignmentOperationType` and `Prisma.JsonValue` without inventing redundant wrapper types. |
| `.agents/skills/lms-business-rules/SKILL.md` | Phase B/E: preserved FL-17 V2 `ADMIN_MANUAL` protection, Smart Revoke, `MANUAL_RETENTION`, `LEGACY_UNKNOWN`, offline consent, and `NEEDS_REVIEW` recovery. |
| `.agents/skills/permission-and-leak-audit/SKILL.md` | Phase B/F: verified central `course_assignment`, scoped `enrollment_management`, `managedOrgUnitIds`, and `verifyAndLockAuthorizingActor` remain unchanged. |
| `.agents/skills/security-hardening-audit/SKILL.md` | Phase B/F: verified actor revalidation, preview ownership, and cross-org `404` isolation remain in `AssignmentOperationsService`. |
| `.agents/skills/tdd/SKILL.md` | Phase D: added `fl17-v2-phase08-gate.e2e-spec.ts` characterization test and verified it passed against unchanged code before extracting `operation-actions.ts`. |
| `.agents/skills/diagnosing-bugs/SKILL.md` | Phase A: investigated Wave 5 synthetic PDF disappearance systematically using git history, Wave 4/5 records, and filesystem path search without fabricating a root cause. |
| `.agents/skills/seed-and-fixtures/SKILL.md` | Phase A/D: confirmed isolated fixtures and schema-per-suite PG16 isolation (`postgres-test-db.ts`) without touching port `5432` or original uploads. |
| `.agents/skills/failure-injection-testing/SKILL.md` | Phase E: verified `fl17-v2-phase05a-hardening`, `fl27-bootstrap-workers`, and `fl17-v2-phase08-gate` worker crash/lease/revocation recovery. |
| `.agents/skills/performance-load-testing/SKILL.md` | Phase E: verified 50k-pair scale suites (`phase05a-scale`, `phase06-scale`, `phase07-scale`) before and after extraction. |
| `.agents/skills/code-review/SKILL.md` | Phase F: performed sequential 3-pass single-agent review (Spec, Security & Concurrency, Architecture & Maintainability). |
| `C:/Users/Hoang/.agents/skills/verification-before-completion/SKILL.md` | Phase E: verified fresh exit codes, test counts, and SHA-256 equivalence output before completion claims. |
| `.agents/skills/git-integration-safety/SKILL.md` | Pre-work & pre-commit: verified branch, Gate 6 ancestry, allowlist staging, Prisma/AI exclusions, and remote parity. |

## 2. Phase A — Wave 5 storage safety closure

- **Origin of missing files:** Per `docs/refactoring/wave-4.md` (§4), the two 9-byte `.pdf` files (`7faa256e-9617-4ce2-9615-7eba107685fc.pdf` and `670f9ed6-07ae-4d64-8a9a-915a4a21f5a2.pdf`, content `%PDF-1.7\n`, SHA-256 `0716F9264C9FE19F5D7455276107F3DDCC1D3497F63D60689A73558AE8A1BF5E`) were synthetic test fixtures written by `backend/src/learner/external-certificate-safety.spec.ts` (`LearnerCertificatesService.createExternal`) during Wave 4's initial non-isolated Jest run.
- **Filesystem mutation path audit:** `LearnerCertificatesService.storageDir` (`backend/src/learner/learner-certificates.service.ts:52–56`) resolves `resolve(process.cwd(), 'uploads', 'external-certificates')` and ignores `MEDIA_LOCAL_DIR`. `backend/package.json` `prebuild` only runs `rimraf dist`, and Wave 5 E2E suites (`gate3`, `gate4`, `fl24`, `fl25`) only unlink inside their own `mkdtempSync` `uploadDir`. None of the recorded Wave 5 commands target `backend/uploads/external-certificates/` for deletion.
- **Conclusion:** Because `backend/uploads/` is untracked with no filesystem audit log, the exact cause of the `11:51 AM` disappearance during Wave 5 pre-test setup cannot be established from available evidence. Missing files were not recreated, and `W5-AC29` in `docs/refactoring/wave-5.md` was reconciled to `PARTIAL (documented historical exception)`.
- **Wave 6 storage isolation:** `backend/uploads/` contained `0` files before Wave 6, was isolated via temp `cwd` (`<ArtifactDir>/scratch/wave6-iso-unit/backend`), `MEDIA_LOCAL_DIR=<ArtifactDir>/scratch/wave6-iso-unit/media`, and copied `frontend/public` (no symlinks/junctions), and remained at `0` files after all Wave 6 runs.

## 3. Source audit and contract table

Original locations at `f73537bc35a342e5ea825975b67732272427cf50` in `backend/src/admin/assignments/assignment-operations.service.ts`:

| Symbol / Caller | Line (before -> after) | Behavior / Contract |
|---|---|---|
| `isDeleteOperation` | `L150–155` -> `operation-actions.ts` | Returns `true` iff `type === 'DELETE_RULE_KEEP_ENROLLMENTS' \|\| type === 'DELETE_RULE_REVOKE_ELIGIBLE'`; `false` for `DEADLINE_RECONCILE` and `EDIT_RULE`. |
| `requiredActionsForOperation` | `L4223–4249` -> `operation-actions.ts` | Delete variants -> `['delete']`. `EDIT_RULE` -> `['update']`, appending `'create'` if `Boolean(cfg.requiresCreatePermission)`, then `'delete'` if `Boolean(cfg.requiresDeletePermission) \|\| op.actionMode === 'REVOKE_ELIGIBLE' \|\| cfg.removalMode === 'REVOKE_ELIGIBLE'`. `proposedConfig` null/missing falls back to `{}`. `DEADLINE_RECONCILE` -> `['update']`. |
| `retryOperation` | `L1329` -> `L1323` | Derives `requiredActions` via `requiredActionsForOperation(existingMeta)` (fallback `['update']`), passes `requiredActions[0]` to `rbac.mutateAcademic`, then verifies every action in `requiredActions` via `hasPermission(dbActor, 'course_assignment', action)`. |
| `cancelOperation` | `L1561` -> `L1555` | Derives `'delete'` if `existingMeta && isDeleteOperation(existingMeta.type)` else `'update'`, enforces via `rbac.mutateAcademic`. |
| `verifyAndLockAuthorizingActor` | `L1822` -> `L1816` | Locks `User`/`Membership`/`UserRole`/`Role FOR SHARE`, derives `requiredActionsForOperation(op)`, returns `ACTOR_PERMISSION_REVOKED` (`NEEDS_REVIEW`) if any required action is missing. |
| `finalizeOperationInTx` | `L2048` -> `L2042` | Uses `isDeleteOperation(op.type)` to branch rule deletion vs `EDIT_RULE` / `DEADLINE_RECONCILE` swap. |
| `processOperationBatch` | `L2855` -> `L2849` | Uses `isDeleteOperation(op.type)` to dispatch `processDeleteRuleBatchInTx`. |

## 4. Before/after maintainability

| File | Before LOC | After LOC | Before bytes | After bytes | Decision sites (before -> after) | Responsibility |
|---|---:|---:|---:|---:|---|---|
| `backend/src/admin/assignments/assignment-operations.service.ts` | 5,701 | 5,669 | 190,963 | 189,947 | 599 -> 591 | Operation admission, RBAC enforcement, TX/locks, batch execution, fencing, retry/cancel |
| `backend/src/admin/assignments/operation-actions.ts` | 0 | 46 | 0 | 1,276 | 0 -> 8 | Pure operation classification & required-action derivation |
| **Total production** | **5,701** | **5,715** | **190,963** | **191,223** | **599 -> 599** | **+14 LOC from strict TypeScript interfaces and module boundary; `0` net decision-site change** |
| `backend/src/admin/assignments/operation-actions.spec.ts` (test) | 0 | 147 | 0 | 4,410 | 0 -> 0 | Direct unit tests for all operation types, flags, `actionMode`, `removalMode`, ordering, truthiness |

Measurement methodology: physical non-trailing-newline line count, UTF-8 byte length, and TypeScript AST decision-site count (`if`, ternary, `for`/`for-of`/`for-in`, `while`/`do`, `case`, `catch`, `&&`, `||`, `??`) using `backend/node_modules/typescript`.

- **Dependencies:** `operation-actions.ts` imports only `@prisma/client` (`AssignmentOperationType`, `Prisma`); zero NestJS, zero DB/FS/network, zero circular dependencies, zero `any`.
- **Remaining technical debt:** `AssignmentOperationsService` (`5,669` LOC) remains large outside Wave 6's approved scope.

## 5. Behavioral equivalence

Reproducible equivalence script executed after `pnpm --filter lets-learn build`, comparing `f73537bc35a342e5ea825975b67732272427cf50` logic against `./backend/dist/admin/assignments/operation-actions`:

- **Result (`exit 0`):** `EQUIVALENT` across `4` `isDeleteOperation` types (`DEADLINE_RECONCILE: false`, `DELETE_RULE_KEEP_ENROLLMENTS: true`, `DELETE_RULE_REVOKE_ELIGIBLE: true`, `EDIT_RULE: false`) and `16` `requiredActionsForOperation` cases covering null/empty config, create/delete flags, `actionMode`, `removalMode`, `update -> create -> delete` ordering, and truthy/falsy non-boolean values.

## 6. Verification ledger

| Check | Exact command / environment | Exit | Result |
|---|---|---|---|
| Baseline BE/FE TypeScript | `pnpm --dir backend exec tsc --noEmit` & `pnpm --dir frontend exec tsc --noEmit` | 0 | `BE_TSC=0`, `FE_TSC=0` |
| Baseline FE lint & builds | `pnpm --filter lets-learn-web-frontend lint`, `lets-learn build`, `lets-learn-web-frontend build` | 0 | `FE_LINT=0` (`0` errors, `4` pre-existing warnings), `BE_BUILD=0`, `FE_BUILD=0` (`46/46` pages) |
| Baseline BE unit | Jest 30 `--runInBand` | 0 | `23/23` suites, `114/114` tests passed |
| Baseline PG16 functional E2E (+ char test) | `wave6-lms-pg16` (`127.0.0.1:55442`): `fl17\|org-unit-transfers\|fl27-bootstrap-workers\|gate1` (`13` suites) + `fl17-v2-phase08-gate` characterization test | 0 | `13/13` suites (`72/72`), then `5/5` on `fl17-v2-phase08-gate` |
| Baseline PG16 scale E2E | `wave6-lms-pg16` (`127.0.0.1:55442`): `phase05a-scale\|phase06-scale\|phase07-scale` | 0 | `3/3` suites, `3/3` tests (50k pairs each, `0` HR timeouts) |
| Post-change BE/FE TypeScript & builds | `tsc --noEmit`, `lets-learn build`, `lets-learn-web-frontend lint/build`, `git diff --check` | 0 | `BE_TSC=0`, `FE_TSC=0`, `FE_LINT=0`, `BE_BUILD=0`, `FE_BUILD=0` (`46/46`), `DIFF_CHECK=0` |
| Post-change ESLint (new files) | `pnpm --dir backend exec eslint src/admin/assignments/operation-actions.ts src/admin/assignments/operation-actions.spec.ts` | 0 | `0` errors, `0` warnings |
| Post-change ESLint (modified files) | `pnpm --dir backend exec eslint src/admin/assignments/assignment-operations.service.ts test/fl17-v2-phase08-gate.e2e-spec.ts` | 1 | `0` errors on `fl17-v2-phase08-gate.e2e-spec.ts`; `0` new errors on modified lines; `11` pre-existing errors on untouched lines of `assignment-operations.service.ts` |
| Post-change isolated BE unit | `cwd = <ArtifactDir>/scratch/wave6-iso-unit/backend`, `MEDIA_LOCAL_DIR=.../media` | 0 | `24/24` suites, `119/119` tests passed (`5/5` in `operation-actions.spec.ts`) |
| Post-change PG16 functional E2E | `wave6-lms-pg16` (`127.0.0.1:55442`): `13` suites | 0 | `13/13` suites, `73/73` tests passed |
| Post-change PG16 scale E2E | `wave6-lms-pg16` (`127.0.0.1:55442`): `phase05a-scale\|phase06-scale\|phase07-scale` | 0 | `3/3` suites, `3/3` tests (50k pairs each, `0` HR timeouts) |
| Post-change mocked Playwright | `LMS_TEST_WEB_URL=http://127.0.0.1:3156` (`fl17-v2-edit-assignment\|phase05b-preview\|phase06-smart-revoke\|ux-pagination`) | 0 | `6/6` passed |
| Live full-stack Playwright | `fl17-v2-phase06-live.spec.ts`, `fl17-v2-phase07-live.spec.ts` | — | `NOT_RUN` (no seeded live full-stack server started) |
| Equivalence script | Node `assert.deepStrictEqual` + `crypto` SHA-256 vs `f73537bc` logic | 0 | `EQUIVALENT` (`4` type checks, `16` action cases) |

## 7. Sequential single-agent code review

- **Review 1 — Specification compliance:** Verified `isDeleteOperation` and `requiredActionsForOperation` are the sole exports of `operation-actions.ts`, all `EDIT_RULE` / delete / `DEADLINE_RECONCILE` variants and `update -> create -> delete` ordering match `f73537bc`, and FL-17 V2 contracts remain intact.
- **Review 2 — Security and concurrency:** Verified `rbac.mutateAcademic`, `verifyAndLockAuthorizingActor`, `TenantConfig FOR UPDATE`, `RepeatableRead`, `FOR UPDATE SKIP LOCKED`, fencing, and `managedOrgUnitIds` scope remain untouched inside `AssignmentOperationsService`.
- **Review 3 — Architecture and maintainability:** Verified `operation-actions.ts` (`46` LOC) has zero NestJS/DB/FS/network dependencies, zero `any`, zero circular dependencies, and zero duplicated logic.

## 8. Acceptance criteria ledger

| ID | Status | Evidence |
|---|---|---|
| W6-AC01 | PASS | Branch `refactor/clean-code-modularity`, Wave 5 HEAD `f73537bc35a342e5ea825975b67732272427cf50`, Gate 6 ancestor `6e86e0c6` verified |
| W6-AC02 | PASS | Phase A storage closure completed; `W5-AC29` reconciled as `PARTIAL` in `wave-5.md`; `backend/uploads/` stayed at `0` files |
| W6-AC03 | PASS | Characterization test added to `fl17-v2-phase08-gate.e2e-spec.ts` and passed against unchanged code |
| W6-AC04 | PASS | `operation-actions.ts` (`46` LOC) and `operation-actions.spec.ts` (`147` LOC) created with `0` ESLint errors/warnings |
| W6-AC05 | PASS | Equivalence (`4` types + `16` cases), isolated unit (`24/24`, `119/119`), PG16 E2E (`13/13`, `73/73`), scale (`3/3`, 50k), mocked Playwright (`6/6`) |
| W6-AC06 | NOT_RUN | Live Playwright (`fl17-v2-phase06-live`, `fl17-v2-phase07-live`) not run (no seeded live full-stack server) |
| W6-AC07 | PASS | `wave-6.md`, `wave-5.md`, `plan.md`, `PROJECT_OVERVIEW.md`, and `FL-17-training-rules.md` synchronized |
