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
| **B2A** | **PASS** (`certificates-center-b2a` + `fl10` + `fl11` 8/8 on baseline `3168`) | **PASS** (`useCertificatesCenter.test.ts` 2/2; `0` runtime cycles across 813 files; BE unit `25/25`, `126/126` isolated) | **PASS** (`gate3-learning-data-integrity` 5/5 on `55451`, isolated `cwd`) | **PASS** (Live `b2a_alice` → `b2a_bob` account switch + `403` cross-account `/file`; `0` original uploads delta) | **PASS** (`35/35` active mocked + `27/27` `320–1440px` × `light/dark` × `vi/en/zh-TW` + live smoke `3171`) | **PASS** (`fe tsc`, `fe lint` 0 errors, `next build` 46/46, `git diff --check`) |
| **B2B–B2E** | Snapshot DOM, focus, i18n (`vi`/`en`/`zh-TW`), mobile `320px` | Hook unit tests (if pure logic extracted) | N/A (FE only) | BFF session/error states preserved | `fl17-v2-ux-pagination`, `fl20-reports-audit`, `fl06-player`, `fl08-exam`, `fl02-catalog`, `dashboard-layout` | `fe lint`, `fe tsc`, `next build` |
| **B3** | **PASS** (`assessment-visibility-policy.spec.ts` + `assessment-grading.spec.ts` 11/11) | **PASS** (`11/11`) | **PASS** (`gate3-learning-data-integrity` + `lesson-fl06` 17/17 on `55453`) | **PASS** (`AFTER_PERFECT` `Decimal`, `versionId` immutability, live timed expiry `403` & untimed/timed resume) | **PASS** (Live full-stack `3173`/`3311` untimed/timed exam & lesson progress) | **PASS** (`be tsc`, `nest build`, `eslint` 0 errors) |
| **B4** | **PASS** (`homework-review-policy.spec.ts` + `homework-file-retention.spec.ts` 9/9) | **PASS** (`23/23` across 7 `homework` unit suites) | **PASS** (`homework` + `gate3-learning-data-integrity` + `gate4` 22/22 on `55453`) | **PASS** (Backend `Idempotency-Key` replay, `revision` conflict, OrgUnit scope, `COMMIT_OUTCOME_UNCERTAIN`; BFF header gap logged in `OPEN-RISKS.md`) | **PASS** (Live full-stack `3173`/`3311` homework submit, review `APPROVED`, completion & certificate) | **PASS** (`be tsc`, `nest build`, `eslint` 0 errors) |
| **B5** | **PASS** (`satisfaction-cohort-grouping.spec.ts` 7/7: `4` vs `5` suppression, `null` vs `0`, PII search) | **PASS** (`src/admin/overview/` 3/3, `32/32`) | **PASS** (`fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation` 3/3, `23/23` on `55453`) | **PASS** (`fl12-review-survey.verify.cjs` 12/12; `OrgUnit` tree scope, `private, no-store`, `RepeatableRead` CSV) | **PASS** (Live BFF `3175`/`3313` 4 vs 5 suppression & CSV `private, no-store`) | **PASS** (`be tsc`, `nest build`, `eslint` 0 errors) |
| **B6** | **PASS** (`certificate-asset-staging.spec.ts` + `certificate-snapshot-payload.spec.ts` 7/7) | **PASS** (`src/progress/` 4/4, `13/13`) | **PASS** (`gate3-learning-data-integrity`, `gate4-offline-attendance-completion`, `fl25-attendance` 3/3, `24/24` on `55453`) | **PASS** (SSRF private IP block, `realpath` containment, fail-closed `FrozenAsset`, `403` cross-learner) | **PASS** (Live BFF `3175`/`3313` approve -> snapshot + `FrozenAsset` + `403`) | **PASS** (`be tsc`, `nest build`, `eslint` 0 errors) |
| **B7A–B7B** | **PASS** (`4e59b02`, `5bf7a53`, `f7ae79d`, `163d79b`) | **PASS** (`6/6` BE assign suites `19/19`; `bff.test.ts` `12/12`) | **PASS** (`12/12` non-scale `67/67` + `gate3` `5/5` + `phase05a-scale` `50k` on `55455`) | **PASS** (Binary `StreamableFile` SHA-256 + `private, no-store`, `ADMIN_MANUAL`, M19 bound consent) | **PASS** (`fl17-v2-edit-assignment` + `fl17-v2-phase05b-preview` `3/3` on `3177`) | **PASS** (`be tsc`, `nest build`, `next build` `46/46`, `0` cycles, `git diff --check`) |
| **B7C–B7D** | **PASS** (`d85ba95`, `10f5207`) | **PASS** (`8/8` BE assign suites `31/31`) | **PASS** (`13/13` non-scale `72/72` + `5/5` 50k scale `296.289 s` on `55457`) | **PASS** (2-OS-process `fenceToken` `1->2`, recovery/drain/actor-revocation; Linux `SIGTERM` `NOT_RUN` on Windows) | Covered in B7A–B7B & B8 | **PASS** (`be tsc`, `nest build`, `eslint` 0 errors, `0` cycles/`288`, `git diff --check`) |
| **B8** | Full Gate 6 Matrix | All unit suites | All `40/40` non-scale + `5/5` scale suites | Live BFF/SSE/switch, Linux `SIGTERM` drain, 2-process attendance recovery, PG16+object restore | Full Playwright suite | Full static + `git diff --check` |

---

## 3. Rollback Strategy

Each wave (B1–B7D) is committed atomically on `refactor/release-b-deep-architecture` only after all wave checks pass. If a wave introduces an unresolvable regression, `git revert <wave-commit>` cleanly restores the prior verified state without touching `refactor/clean-code-modularity` or any protected branch.
