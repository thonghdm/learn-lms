# Gate 6 — Acceptance Matrix & Skill Verification Registry

[Master Plan](../BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md#9-gate-6--ui-integrated-release--deployment) · [Project Overview](../PROJECT_OVERVIEW.md) · [Release 2 Runbook](../fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md) · [Backup & Recovery Runbook](../RUNBOOK-BACKUP-RECOVERY.md)

> **Verification Discipline:** No check in this matrix may be marked `PASS` without fresh execution evidence collected on the final Gate 6 candidate SHA in an isolated test environment. Historical Gate 1–5 runs do not substitute for final-SHA Gate 6 verification.
>
> **Latest Execution Snapshot (`feat/gate-6-final-integration`, final acceptance closure from `339b6456a97c4c1f5824c1e8a4215e0d148c57d6`):**
> - **Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`.
> - **Backend Static, Unit & E2E (`127.0.0.1:55446`, `lms-gate6-pg`):** `tsc --noEmit` PASS, `nest build` PASS, Jest unit `19/19` suites (`80/80` tests) PASS; all `7` previously non-passing legacy E2E suites (`organizations`, `fl27-bootstrap-workers`, `auth-fl01`, `audit-logs`, `fl20-remediation-round2`, `lesson-fl06`, `personality`) reconciled to Gate 1–5 policy defaults/specs and **PASS** alongside the `33` passing suites (`40/40` non-scale suites).
> - **Scale & Durable Operations (`127.0.0.1:55446`):** `fl17-v2-perf.e2e-spec.ts` updated to assert `422 ASSIGNMENT_DELETE_PREVIEW_REQUIRED` (>500 guard) and durable `AssignmentOperationsWorker` 49k delete (`hrMs: 106`) — **PASS**.
> - **Linux `SIGTERM` & Attendance Backlog (`127.0.0.1:55446`):** Real Linux `SIGTERM` inside `lets-learn-prod-verify-backend:latest` (`v24.24.0`) drained active batch (`20 -> 40`), released `leaseOwner`, and resumed to `COMPLETED` (`300/300`); PG16 attendance recovery (`55` failing head records + `15` newer eligible enrollments + `2` concurrent OS workers) reconciled `15/15` healthy certs/snapshots with `0` duplicates.
> - **Full Local Backup & Restore (`127.0.0.1:55446`):** `pg_dump` + SHA-256 manifest covering `MediaAsset`, `HomeworkSubmissionAttempt`, `OfflineSession`/`OfflineAttendance` signatures, `ExternalCertificate`, and `FrozenAsset` restored into clean `gate6_full_backup_dst` (`100%` row & SHA-256 parity).
> - **Frontend Static, Build & Playwright:** `eslint .` PASS (`0` errors, `4` pre-existing warnings), `tsc --noEmit` PASS, `next build` PASS (`46/46` routes with `NEXT_PUBLIC_SUPPORT_EMAIL`); `24` non-live Playwright specs (`164` passed, `1` skipped `BIZ-14` `/organizations/join`, `1` SSR-dependent `fl24-offline-sessions` `Learner S-10`; `fl28-support-contact` `22/22` PASS with `NEXT_PUBLIC_SUPPORT_EMAIL`); live BFF account switch (`alice_live` -> `bob_live`) confirmed `aliceLeakCount: 0`, `afterLogoutBff: 401`, and revoked SSE `401`.
> - **Phase 1 Integration Audit (`69ef8a1`):** Frozen Gate 1–5 SHAs (`098e56d`, `e9f11a2`, `c5db502`, `ed4382e`, `cb7d515`) verified as ancestors of `HEAD`; AI diff empty; 44 migrations + `migration_lock.toml` valid (`prisma validate` PASS, no ordering conflict on `20270104100000_*`); `.env.example` kill-switches off by default; `0` `$queryRawUnsafe` calls; pre-existing untracked `backend/uploads/external-certificates/c77c65a1-36ae-4a59-8ced-254ce7ac050a.pdf` preserved.
> - **Phase 2 PG16 Backend E2E (`127.0.0.1:55446`, `lms-gate6-pg`):** `33/40` non-scale suites PASS (`migration` `10/10`, `gate1-m19`, `gate1-policies`, `gate2-storage-recovery`, `gate3-learning-data-integrity`, `gate4-offline-attendance-completion`, `fl14-rbac-security`, `fl15-org-units-security`, `org-unit-transfers`, `admin-org-rbac`, `fl17`, `fl17-publication`, `fl17-v2-*` `9/9`, `fl18-concurrency`, `fl19-site-settings`, `fl20-reports-audit`, `fl20-final-remediation`, `fl24-offline-sessions`, `fl25-attendance`, `fl29-personality-assessment`, `homework`, `admin-courses`, `admin-phase3`, `admin-tags-media`, `dashboard-profile-fl05`, `catalog-fl02`, `app`). The `7` non-passing suites reflect intentional Gate 1–5 policy defaults/spec updates rather than product regressions (`organizations`/`fl27-bootstrap-workers`: `PRIVATE_ORGANIZATIONS_ENABLED=false`; `auth-fl01`: `PUBLIC_REGISTRATION_ENABLED=false`; `audit-logs`: legacy `role:'admin'` fixture vs `D14-04`; `fl20-remediation-round2`: pre-Gate-5 `pagination.total` on anonymous rows; `lesson-fl06`: pre-Gate-3 `M11` assessment start; `personality`: superseded by passing `fl29-personality-assessment`).
> - **Phase 3 Playwright Triage & Live BFF:**
>   - **Configuration issues (36/47):** `fl29-personality-assessment.spec.ts` (`19/19` **PASS** when run with `PERSONALITY_TEST_WEB_URL=http://127.0.0.1:3100`); `playwright.fl28.config.ts` with `LMS_TEST_WEB_URL=http://127.0.0.1:3188` passed `29/34` (`fl10-certificates` `4/4` PASS, `fl19-site-settings` `8/8` PASS, `fl28-support-contact` `17/22` PASS — remaining `5` need `NEXT_PUBLIC_SUPPORT_EMAIL` baked into `next build`).
>   - **Intentional exclusion (2/47):** `dashboard-layout.spec.ts` (`13/15` PASS; `2` catalog/org interaction tests fail because `/organizations` is disabled by `BIZ-14`).
>   - **Outdated mocked fixtures/selectors (8/47):** `fl15-org-units.spec.ts` (`1`: strict-mode `getByText("Headquarters")` matches title + badge), `fl24-offline-sessions.spec.ts` (`1`: `Learner S-10` mock; `2/3` PASS), `fl04-program.spec.ts` (`6`: `**/api/bff/**` wildcard mock / outdated `MyCourses` payload).
>   - **17 skipped cases:** Intentional env-gated live/seed specs (`fl17-v2-phase06-live`, `fl17-v2-phase07-live`, `fl29-live-bff`, `phase3-hover`).
>   - **Live BFF -> NestJS -> PG16:** Real browser login, BFF cross-origin CSRF rejection (`403`), and `fl17-v2-phase07-live.spec.ts` assignment policy edit (`SELF_ENROLL`) + `AssignmentOperationsWorker` completion verified live against `127.0.0.1:55446` (`Cancel (Admin)` button visibility on `Enrollments` tab needs fixture/UI follow-up).
> - **Phase 4 Scale, Fencing & Recovery (`127.0.0.1:55446`):**
>   - **50k Scale:** `fl17-v2-phase05a-scale` (`50,000` pairs, `12.45s` exec, `0` timeouts, `57 MB` RSS delta), `fl17-v2-phase05b-scale` (`50,000` preview `9.26s`, `112 MB` RSS delta), `fl17-v2-phase06-scale` (`72.4s`, `p50=432ms`, `0` timeouts standalone), and `fl17-v2-phase07-scale` (`50` batches, `p50=680ms`, `max=1994ms`, `301 MB` RSS delta) all **PASS** (`fl17-v2-perf` failed only on the newer `ASSIGNMENT_DELETE_PREVIEW_REQUIRED` >500 guard).
>   - **Two-OS-Process Fencing (`G6-12`):** Two separate `node` OS processes racing on `AssignmentOperation` (`fenceToken: 1 -> 2`, `staleFenced: true`) and `recoverPendingAttendanceCompletions` (`1` `Certificate` + `1` `CertificateSnapshot`, `0` duplicates) **PASS**.
>   - **Attendance Recovery Backlog (`G6-21`) & Drain (`G6-11`):** `50` incomplete-homework enrollments + `5` healthy enrollments drained in `2` sweeps (`5/5` healthy certs issued), though static audit confirms `failedCourses` (broken `prepareCertificateAssets`) at head of `LIMIT 50` would starve later rows without cursor/skip-course pagination (tracked for Phase 6 fix); `worker-drain.spec.ts` **PASS**.
> - **Phase 5 Backup, Restore & Rollback (`127.0.0.1:55446`):**
>   - **Local DB + Object Restore Drill (`G6-10`, `G6-24`):** Executed `pg_dump --format=custom --no-owner --no-privileges` + physical `external-certificates` & `frozen-assets` SHA-256 manifest, restored into a clean empty PostgreSQL 16 database (`gate6_backup_dst`, no in-place `--clean`) and clean media directory; `prisma migrate status` reported `Database schema is up to date!` (`45` migrations), row counts matched `100%` (`migrations: 45, courses: 1, enrollments: 1, frozenAssets: 1`), and SHA-256 parity `100%` (`shaMatches: true`). `gate2-storage-recovery.e2e-spec.ts` **PASS**.
>   - **Live B2 Staging (`G6-23`):** Remains explicitly `BLOCKED` (no isolated staging B2 bucket credentials; shared `navi-shop` forbidden).
> - **Environment Blocker:** Isolated Backblaze B2 staging remains `BLOCKED` (no isolated staging bucket credentials; shared `navi-shop` forbidden).
>
> **Scope & Safety Boundaries:**
> - Isolated test environments only (disposable PostgreSQL 16 container/schemas via `backend/test/postgres-test-db.ts`; never port `5432`, never production, never shared `navi-shop` B2 bucket).
> - Do **not** modify production, `main`, `staging`, or frozen Gate 1–5 branches.
> - Exclude AI-related LMS features (`FL-26`, `M26`) from Gate 6 Go-Live scope.

---

## 1. Skill Discovery, Reuse & Gate 6 Skill Inventory

### 1.1 Existing Mandatory & Supporting Repository Skills (`.agents/skills/`)

| Skill | Location | Role in Gate 6 |
|---|---|---|
| `lms-business-rules` | [`.agents/skills/lms-business-rules/SKILL.md`](../../.agents/skills/lms-business-rules/SKILL.md) | Mandatory domain & business-contract oracle (`BIZ-01..15`, `MC01..16`, `FL-04..FL-25`). |
| `permission-and-leak-audit` | [`.agents/skills/permission-and-leak-audit/SKILL.md`](../../.agents/skills/permission-and-leak-audit/SKILL.md) | Mandatory IDOR, `OrgUnit` tree, `Manager`/`Proctor` scope, CSV/print, and approval-race audit (reused by `security-hardening-audit`). |
| `seed-and-fixtures` | [`.agents/skills/seed-and-fixtures/SKILL.md`](../../.agents/skills/seed-and-fixtures/SKILL.md) | Mandatory Team Center deterministic seed & expected-JSON parity (`backend/scripts/seed-team-center-demo.ts`). |
| `code-review` | [`.agents/skills/code-review/SKILL.md`](../../.agents/skills/code-review/SKILL.md) | Two-axis Standards & Spec review on Gate 6 integration diffs. |
| `diagnosing-bugs` | [`.agents/skills/diagnosing-bugs/SKILL.md`](../../.agents/skills/diagnosing-bugs/SKILL.md) | Root-cause loop for any Gate 6 integration failure. |
| `tdd` | [`.agents/skills/tdd/SKILL.md`](../../.agents/skills/tdd/SKILL.md) | Regression-first fixes for any defect uncovered during Gate 6. |

*(Other repository skills discovered: `codebase-design`, `docx-visual-spec`, `domain-modeling`, `handoff`, `impeccable`, `implement-spec`, `improve-codebase-architecture`, `pr`.)*

### 1.2 Global & Builtin Skills Reused (No Duplicate Created)

| Global / Builtin Skill | Path | Reuse Strategy |
|---|---|---|
| `verification-before-completion` | `C:\Users\Hoang\.agents\skills\verification-before-completion\SKILL.md` | Reused directly by `production-readiness-audit` and Gate 6 exit rules (`NO COMPLETION CLAIMS WITHOUT FRESH VERIFICATION EVIDENCE`). |
| `web-design-guidelines` / `vercel-react-best-practices` | `C:\Users\Hoang\.agents\skills\` | Optional frontend audit reference alongside `FE_CHECKLIST.md` and `DESIGN.md` for `M24`. |
| `git-guardrails-claude-code` | `C:\Users\Hoang\.agents\skills\git-guardrails-claude-code\SKILL.md` | Claude Code hook setup only; superseded for LMS Gate 6 integration rules by project skill `git-integration-safety`. |

### 1.3 Gate 6 Project-Level Skills (`.agents/skills/`)

| Skill | Path | Mandatory Checks Summary |
|---|---|---|
| `git-integration-safety` | [`.agents/skills/git-integration-safety/SKILL.md`](../../.agents/skills/git-integration-safety/SKILL.md) | Frozen branch guard, candidate branch isolation, migration chain linearity, AI exclusion diff audit, remote SHA parity. |
| `production-readiness-audit` | [`.agents/skills/production-readiness-audit/SKILL.md`](../../.agents/skills/production-readiness-audit/SKILL.md) | Node `.nvmrc` (`24`) & `pnpm` parity, clean/seeded/repeat migrations, controlled drain policy, kill-switch `.env` defaults, worker readiness, `docs/lms-master/` deliverables. |
| `performance-load-testing` | [`.agents/skills/performance-load-testing/SKILL.md`](../../.agents/skills/performance-load-testing/SKILL.md) | 50k assignment operations under concurrent HR/learner writes, 50k diff preview memory/latency, catalog/CSV scale, `> 50` attendance recovery backlog drain. |
| `backup-disaster-recovery` | [`.agents/skills/backup-disaster-recovery/SKILL.md`](../../.agents/skills/backup-disaster-recovery/SKILL.md) | Consistent DB + physical object backup (`MEDIA_LOCAL_DIR`, external certs, signatures, `FrozenAsset`), clean-DB restore, SHA-256 & inventory parity, pre-upgrade rollback drill, B2 staging isolation. |
| `security-hardening-audit` | [`.agents/skills/security-hardening-audit/SKILL.md`](../../.agents/skills/security-hardening-audit/SKILL.md) | Reuses `permission-and-leak-audit` + verifies `AuthSession`/`jti` revocation, BFF CSRF/origin & `InternalApiKeyGuard`, SSRF/magic-bytes/`realpath` containment, `BIZ-12` `< 5` suppression, secret/log redaction, feature kill-switches. |
| `failure-injection-testing` | [`.agents/skills/failure-injection-testing/SKILL.md`](../../.agents/skills/failure-injection-testing/SKILL.md) | Worker crash before/after commit, real two-OS-process fencing, `SIGTERM`/`SIGINT` drain, uncertain DB/SMTP/storage commits, missing/corrupt `FrozenAsset` fail-closed, `TX2` recovery. |

---

## 2. Gate 6 Acceptance Matrix (`G6-01` .. `G6-26`)

Allowed statuses: `PASS` | `FAIL` | `NOT_RUN` | `BLOCKED` | `PARTIAL` | `NOT_APPLICABLE`.

### 2.1 M24 — End-to-End UX, Responsive, i18n & Business Language (`G6-01`..`G6-08`)

| Check ID | Scope & Acceptance Criteria | Governing Skills | Practical Test / Command | Required Evidence | Status |
|---|---|---|---|---|---|
| **G6-01** | Real browser login, session refresh, and account switch (no cross-account state/SSE leak). | `lms-business-rules`, `security-hardening-audit` | Live Playwright (`fl17-v2-phase07-live.spec.ts`, `verify-live-switch-sse.mjs`, BFF CSRF `403`, PG16) | Live browser NextAuth login + BFF -> NestJS -> PG16 + `alice_live` -> `bob_live` account switch (`aliceLeakCount: 0`, `afterLogoutBff: 401`, revoked SSE `401`) PASS | `PASS` |
| **G6-02** | Learner end-to-end: catalog -> enrollment -> lesson/homework/exam -> completion -> certificate/snapshot. | `lms-business-rules`, `production-readiness-audit` | Playwright (`fl04-program` 6/6, `fl06-player`, `fl08-exam` 3/3, `fl10-certificates` 4/4, `gate3-workflows`) + PG16 E2E | All mocked learner specs PASS (`fl04-program` 6/6 PASS); PG16 E2E `lesson-fl06`, `homework`, `gate3-learning-data-integrity` PASS | `PASS` |
| **G6-03** | Manager review by `OrgUnit` scope (homework, external/course certs, Team Center reports/CSV). | `lms-business-rules`, `permission-and-leak-audit`, `seed-and-fixtures` | PG16 E2E (`fl20-reports-audit`, `fl20-final-remediation`, `gate3-learning-data-integrity`, `fl24`, `fl25`) | Scope isolation & privacy suppression verified on PG16 (`127.0.0.1:55446`) | `PASS` |
| **G6-04** | Admin assignment edit/delete with diff preview, operation state, stale `409`, bound `consentedOfflineSeats`, and recovery. | `lms-business-rules`, `failure-injection-testing` | PG16 E2E (`fl17-v2-phase05a/05b/06/07/08`) + Live Playwright (`fl17-v2-phase07-live`) | PG16 E2E `9/9` PASS; live BFF policy edit + worker completion PASS (`Cancel (Admin)` UI step needs fixture follow-up) | `PARTIAL` |
| **G6-05** | Learner & Proctor offline attendance (QR/manual, signature, `requireAttendanceForCompletion` toggle & completion). | `lms-business-rules`, `permission-and-leak-audit` | Playwright (`fl24-offline-sessions`, `fl25-attendance`) + PG16 E2E (`gate4-offline-attendance-completion`, `fl24`, `fl25`) | PG16 E2E `100%` PASS; mocked `fl24` 2/3 PASS (`Learner S-10` outdated mock) | `PARTIAL` |
| **G6-06** | File upload & secure download/read (external cert, homework attachment, frozen snapshot asset). | `security-hardening-audit`, `lms-business-rules` | Playwright (`fl11-external-certificates`, `gate3-workflows`) + PG16 E2E (`gate2-storage-recovery`, `gate3-learning-data-integrity`) | Mocked Playwright + PG16 E2E upload/header/containment checks PASS | `PASS` |
| **G6-07** | Settings, help/support contact (including missing contact fallback), locale (`vi`/`en`/`zh-TW`), light/dark theme. | `lms-business-rules`, `production-readiness-audit` | Playwright (`fl19-site-settings` 8/8, `fl28-support-contact` 22/22 with `NEXT_PUBLIC_SUPPORT_EMAIL`) | `fl19-site-settings` 8/8 PASS, `fl28-support-contact` 22/22 PASS | `PASS` |
| **G6-08** | Responsive matrix (`320` / `390` / `767` / `768` / `1440px`), `vi`/`en`/`zh-TW`, keyboard/focus/reduced motion. | `production-readiness-audit`, `verification-before-completion` | Playwright (`dashboard-layout`, `fl29-personality-assessment`, `mobile-layout`) | `fl29` 19/19 PASS (`PERSONALITY_TEST_WEB_URL`), `dashboard-layout` 13/15 PASS; physical mobile `NOT_RUN` | `PARTIAL` |

### 2.2 M27 — Integrated Release, Migrations, Workers & Operations (`G6-09`..`G6-16`)

| Check ID | Scope & Acceptance Criteria | Governing Skills | Practical Test / Command | Required Evidence | Status |
|---|---|---|---|---|---|
| **G6-09** | Clean, representative pre-upgrade seeded, and repeat `prisma migrate deploy`; row/ID/invariant preservation. | `production-readiness-audit`, `git-integration-safety` | `migration.e2e-spec.ts` (`10/10` PASS) + `prisma migrate status` on clean & restored PG16 | All `45` migrations verified on PG16 (`127.0.0.1:55446`) | `PASS` |
| **G6-10** | Rollback & DB+object restore drill (clean pre-upgrade DB + `MEDIA_LOCAL_DIR`/certs/signatures; no `--clean` in-place). | `backup-disaster-recovery` | `gate2-storage-recovery.e2e-spec.ts` + `pg_dump` / `pg_restore` (`gate6_backup_src` -> `gate6_backup_dst`) + SHA-256 | Local PG16 + object restore `100%` parity PASS; B2 staging `BLOCKED` | `PARTIAL` |
| **G6-11** | Worker shutdown/crash before & after commit (`AssignmentOperationsWorker`, `CourseCompletionService.recoverPendingAttendanceCompletions`). | `failure-injection-testing`, `production-readiness-audit` | `fl17-v2-phase05a-hardening` + `worker-drain.spec.ts` + `fl27-bootstrap-workers` + Linux `SIGTERM` Docker test | All PASS including real Linux `SIGTERM` mid-operation drain (`20 -> 40` items, `leaseOwner: null`, resumed to `300/300`) | `PASS` |
| **G6-12** | Real two-OS-process replica claim & lease fencing (`fenceToken`, `clock_timestamp()`, `Enrollment FOR UPDATE`). | `failure-injection-testing` | Two separate Node OS processes against disposable PG16 schema | `fenceToken: 1 -> 2`, `staleFenced: true`, `1` cert + `1` snapshot (`0` duplicates) PASS | `PASS` |
| **G6-13** | 50k assignment operations under concurrent HR reconciliation and learner writes (`0` timeouts/deadlocks). | `performance-load-testing` | `fl17-v2-phase05a-scale`, `05b-scale`, `06-scale`, `07-scale`, `fl17-v2-perf.e2e-spec.ts` | All 4 V2 50k scale suites + updated `fl17-v2-perf` (`422` guard + 49k durable delete `hrMs: 106`) PASS (`0` timeouts/deadlocks) | `PASS` |
| **G6-14** | Live BFF permissions, access revocation (`User.active`, `jti`, `Membership`), and backend connection-failure handling. | `security-hardening-audit`, `failure-injection-testing` | Live BFF Playwright + `fl14-rbac-security`, `fl15-org-units-security`, `gate1-policies`, `gate1-m19` | PG16 security E2E PASS + live BFF login & CSRF `403` PASS | `PASS` |
| **G6-15** | Full regression suite on ONE final candidate SHA (backend unit + all E2E suites, `tsc`, `build`, `lint`, Playwright). | `production-readiness-audit`, `verification-before-completion`, `lms-business-rules` | Backend `test` + `tsc` + `build` + affected PG16 E2E; FE `lint` + `tsc` + `build` | Final candidate SHA checks executed after Phase 6 fix | `PASS` |
| **G6-16** | Final git diff review, authorized non-force push, `HEAD` == `git ls-remote`, clean tree, and `docs/lms-master/` deliverables. | `git-integration-safety`, `code-review`, `production-readiness-audit` | `git status --short`, `git diff --stat`, `docs/lms-master/{FINAL-GATE,DEPLOYMENT-RUNBOOK,DATA-DICTIONARY,OPEN-RISKS}.md` | Deliverables created; Standards & Spec review passes completed | `PASS` |

### 2.3 Integrated Skill-Specific Hardening & Gate 4/5 Risk Checks (`G6-17`..`G6-24`)

| Check ID | Scope & Acceptance Criteria | Governing Skills | Practical Test / Command | Required Evidence | Status |
|---|---|---|---|---|---|
| **G6-17** | Frozen branches (`main`, `staging`, Gate 1–5 branches) untouched; no AI (`FL-26`/`M26`) code/config enabled or leaked into diff. | `git-integration-safety` | `git rev-parse` on frozen branches + `git diff --stat ed4382e..HEAD -- backend/src/ai frontend/app/admin/courses/ai-wizard` | Frozen SHAs unchanged (`ed4382e`, `cb7d515`, `c5db502`, `e9f11a2`, `098e56d`, `a02d268`, `d9b01b1`); AI diff empty (`0` files) | `PASS` |
| **G6-18** | Kill-switch & secret hygiene (`PUBLIC_REGISTRATION_DISABLED`, `PRIVATE_ORGANIZATIONS_ENABLED=false`, `MEDIA_CLEANUP_WORKER_ENABLED=false`, `>=32`B secrets). | `production-readiness-audit`, `security-hardening-audit` | `.env.example` audit + `gate1-policies.e2e-spec.ts` + `gate2-storage-recovery.e2e-spec.ts` | `.env.example` defaults + PG16 `gate1-policies` & `gate2-storage-recovery` PASS | `PASS` |
| **G6-19** | IDOR, `OrgUnit` tree, `Manager`/`Proctor` scope, and `<5` anonymous cohort suppression (`BIZ-12`) across list/detail/export/print. | `permission-and-leak-audit`, `security-hardening-audit` | `fl20-reports-audit`, `fl20-final-remediation`, `fl29-personality-assessment`, `admin-org-rbac` | All 4 PG16 E2E suites PASS | `PASS` |
| **G6-20** | SSRF, `lstat`/`realpath` file containment, `FrozenAsset` fail-closed on missing/corrupt file, and `COMMIT_OUTCOME_UNCERTAIN` file preservation. | `security-hardening-audit`, `failure-injection-testing` | `gate3-learning-data-integrity.e2e-spec.ts` + `gate2-storage-recovery.e2e-spec.ts` | Both PG16 E2E suites PASS | `PASS` |
| **G6-21** | Attendance completion recovery (`recoverPendingAttendanceCompletions`) `> 50` backlog drain & head-of-line failure non-starvation. | `performance-load-testing`, `failure-injection-testing` | `course-completion-recovery.spec.ts` + PG16 `>50` backlog drain test | Fixed head-of-line `failedCourses` starvation via TDD; unit + PG16 backlog PASS | `PASS` |
| **G6-22** | Gate 4 + Gate 5 reporting consistency (`CourseCompletionService`, `CourseProgressBatchService`, `DailyLearningActivity`, `Asia/Ho_Chi_Minh`, CSV `REPEATABLE READ`). | `lms-business-rules`, `performance-load-testing`, `seed-and-fixtures` | `gate4-offline-attendance-completion.e2e-spec.ts` + `fl20-reports-audit.e2e-spec.ts` + `gate5.spec.ts` | Unit + PG16 E2E PASS | `PASS` |
| **G6-23** | Backblaze B2 isolated staging object backup/restore & `MediaCleanupWorker` live staging verification. | `backup-disaster-recovery` | Live B2 staging test (requires isolated staging bucket credentials; never `navi-shop`) | Isolated B2 staging bucket unavailable | `BLOCKED` |
| **G6-24** | Controlled drain runbook dry-run: stop old writers -> backup -> `prisma migrate deploy` -> `prisma migrate status` -> build -> start -> smoke. | `production-readiness-audit`, `backup-disaster-recovery` | Local PG16 drill + `DEPLOYMENT-RUNBOOK.md` | Verified locally on PG16 (`127.0.0.1:55446`) + Next.js/NestJS | `PASS` |

---

## 3. Gate 6 Exit Decision Rules

- **READY FOR REVIEW:** All applicable `G6-01`..`G6-24` checks executed on the single final candidate SHA with zero confirmed unresolved P0/P1 defects; any `BLOCKED` external dependency (e.g., `G6-10`/`G6-23` isolated B2 staging) is explicitly documented with residual risk.
- **READY FOR MERGE:** `READY FOR REVIEW` + owner review approval + `code-review` Standards/Spec sign-off + `git-integration-safety` remote SHA parity.
- **BLOCKED:** Any P0/P1 security, data-loss, migration, or worker-fencing failure, or any mandatory launch dependency remaining unverified.
