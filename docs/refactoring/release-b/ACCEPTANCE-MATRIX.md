# Release B — Testing Strategy & Acceptance Matrix

---

## 1. Environment & Isolation Rules

- **Database:** Isolated PostgreSQL 16 (`postgres:16-alpine` on disposable loopback port, e.g., `55447` or `55439`, **never `5432`**). `TEST_DATABASE_URL` and `DATABASE_URL` must point to the same disposable loopback instance. Every E2E suite uses temporary schemas via `backend/test/postgres-test-db.ts` and drops them on teardown.
- **Storage Isolation:** All unit/E2E tests that touch local files must run with isolated `MEDIA_LOCAL_DIR` and temp `cwd` so `backend/uploads/` remains untouched (`COUNT=0` delta).
- **Toolchain:** Node `v24.24.0` (matching `.nvmrc` `24`), `pnpm 10.28.2`.

---

## 2. Per-Wave Verification Matrix

| Wave | Characterization First | Focused Unit Tests | PG16 E2E Suites | Concurrency / Auth / Isolation | Browser / Playwright | Static Checks |
|---|---|---|---|---|---|---|
| **B1** | **PASS** (`team-nav-scope-cache.test.ts` 5/5) | **PASS** (`0` runtime cycles across 746 files; `business-timezone.spec.ts` 7/7) | **PASS** (`7/7` suites, `46/46` tests on `55449`) | **PASS** (Live BFF/CSRF `403`, SSE `401` post-logout, `smoke-sysadmin` → `smoke-mgr` isolation) | **PASS** (`fl20-reports-audit` 8/8, `fl23-team-center` 8/8, `dashboard-layout` 19/19, `fl20-fullstack-smoke` 2/2) | **PASS** (`tsc`, `nest build`, `next build` 46/46, `fe lint`, `git diff --check`) |
| **B2** | Snapshot DOM, focus, i18n (`vi`/`en`/`zh-TW`), mobile `320px` | Hook unit tests (if pure logic extracted) | N/A (FE only) | BFF session/error states preserved | `fl10-certificates`, `fl17-v2-ux-pagination`, `fl20-reports-audit`, `fl06-player`, `fl08-exam`, `fl02-catalog`, `dashboard-layout` | `fe lint`, `fe tsc`, `next build` |
| **B3** | Pin `listAssessments`, `startAssessment`, `gradeAssessment`, `AnswerRevealRule` | `assessment-visibility-policy.spec.ts`, `assessment-grading.spec.ts` | `gate3-learning-data-integrity`, `lesson-fl06` | `AFTER_PERFECT` exact `Decimal`, `versionId` immutability, OrgUnit `resultScope` | `fl08-exam` | `be tsc`, `nest build`, `eslint` |
| **B4** | Pin `submit` idempotency, `reopen`, `extend`, `grantAttempts`, CSV | `homework-review-policy.spec.ts`, `homework-file-retention.spec.ts` | `homework`, `gate3-learning-data-integrity` | `Idempotency-Key` `409`, `revision` conflict, OrgUnit grader denial, `COMMIT_OUTCOME_UNCERTAIN` | `gate3-workflows` | `be tsc`, `nest build`, `eslint` |
| **B5** | Pin `<5` anonymous suppression (`4` vs `5`), `null` vs `0`, PII search | `satisfaction-cohort-grouping.spec.ts` | `fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation` | `OrgUnit` tree scope, `Cache-Control: private, no-store`, `RepeatableRead` CSV | `fl20-reports-audit`, `fl20-fullstack-smoke` | `be tsc`, `nest build`, `eslint` |
| **B6** | Pin SSRF block, magic bytes, `createSnapshotInTx`, legacy render | `certificate-asset-staging.spec.ts`, `certificate-snapshot-payload.spec.ts` | `gate3-learning-data-integrity`, `gate4-offline-attendance-completion`, `fl25-attendance` | SSRF private IP block, `realpath` containment, fail-closed `FrozenAsset` | `fl10-certificates`, `gate4-attendance-completion` | `be tsc`, `nest build`, `eslint` |
| **B7A–B7D** | Pin `EDIT_RULE`, `DELETE_RULE`, Smart Revoke, `consentedOfflineSeats`, `NEEDS_REVIEW` | `assignment-batch-planner.spec.ts`, `assignment-edit-canonicalizer.spec.ts`, `assignment-offline-consent.spec.ts` | `fl17`, `fl17-publication`, `fl17-v2-*` (`9/9`), `org-unit-transfers`, `fl27-bootstrap-workers` | **B7C/B7D:** 50k scale (`phase05a/05b/06/07-scale`, `fl17-v2-perf`), 2-process `fenceToken`, `TenantConfig` lock order | `fl17-v2-*`, `fl17-v2-phase06-live` | `be tsc`, `nest build`, `eslint` |
| **B8** | Full Gate 6 Matrix | All unit suites | All `40/40` non-scale + `5/5` scale suites | Live BFF/SSE/switch, Linux `SIGTERM` drain, 2-process attendance recovery, PG16+object restore | Full Playwright suite | Full static + `git diff --check` |

---

## 3. Rollback Strategy

Each wave (B1–B7D) is committed atomically on `refactor/release-b-deep-architecture` only after all wave checks pass. If a wave introduces an unresolvable regression, `git revert <wave-commit>` cleanly restores the prior verified state without touching `refactor/clean-code-modularity` or any protected branch.
