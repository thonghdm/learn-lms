# Gate 6 — Acceptance Matrix & Skill Verification Registry

[Master Plan](../BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md#9-gate-6--ui-integrated-release--deployment) · [Project Overview](../PROJECT_OVERVIEW.md) · [Release 2 Runbook](../fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md) · [Backup & Recovery Runbook](../RUNBOOK-BACKUP-RECOVERY.md)

> **Verification Discipline:** No check in this matrix may be marked `PASS` without fresh execution evidence collected on the final Gate 6 candidate SHA in an isolated test environment. Historical Gate 1–5 runs do not substitute for final-SHA Gate 6 verification.
>
> **Latest Execution Snapshot (`feat/gate-6-final-integration` @ `72e7e05b15e9f2a507aaf0e90ff79566dfbced5a`):**
> - **Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`.
> - **Backend Static & Unit:** `prisma validate` PASS, `prisma generate` PASS, `tsc --noEmit` PASS, `nest build` PASS, Jest unit `18/18` suites (`79/79` tests) PASS.
> - **Frontend Static & Build:** `eslint .` PASS (`0` errors, `4` pre-existing warnings), `tsc --noEmit` PASS, `next build` PASS (`46/46` routes).
> - **Mocked Playwright (`http://localhost:3100`, no live backend):** `25` non-live specs executed (`119` passed, `17` skipped, `47` failed — e.g. `fl08-exam.spec.ts` `3/3` PASS, `fl10-certificates.spec.ts` `4/4` PASS, `fl11-external-certificates.spec.ts` PASS; failures in `fl28-support-contact`, `fl04-program`, `fl15-org-units`, `fl29-personality-assessment`, `dashboard-layout` interactions).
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
| **G6-01** | Real browser login, session refresh, and account switch (no cross-account state/SSE leak). | `lms-business-rules`, `security-hardening-audit` | Live Playwright (`fl20-fullstack-smoke.spec.ts`, `fl29-live-bff.spec.ts`, `fl05-dashboard-profile.spec.ts`) | Live browser trace/log on final SHA; `AuthSession` / SSE switch verified | `BLOCKED` |
| **G6-02** | Learner end-to-end: catalog -> enrollment -> lesson/homework/exam -> completion -> certificate/snapshot. | `lms-business-rules`, `production-readiness-audit` | Playwright (`fl04-program`, `fl06-player`, `fl08-exam`, `fl10-certificates`, `gate3-workflows`) | Mocked vs live browser results recorded separately (`fl08` 3/3, `fl10` 4/4 PASS; `fl04` FAIL; live `BLOCKED`) | `PARTIAL` |
| **G6-03** | Manager review by `OrgUnit` scope (homework, external/course certs, Team Center reports/CSV). | `lms-business-rules`, `permission-and-leak-audit`, `seed-and-fixtures` | Playwright (`fl23-team-center`, `fl20-reports-audit`) + `seed-team-center-demo` parity | `mustNotSeeUnitCodes` / scope isolation + expected JSON parity (no PG16) | `BLOCKED` |
| **G6-04** | Admin assignment edit/delete with diff preview, operation state, stale `409`, bound `consentedOfflineSeats`, and recovery. | `lms-business-rules`, `failure-injection-testing` | Playwright (`fl17-v2-edit-assignment`, `fl17-v2-phase05b-preview`, `fl17-v2-phase06-smart-revoke`, `fl17-v2-phase07-live`, `fl17-v2-ux-pagination`) | Mocked Playwright ran; live BFF (`phase06-live`, `phase07-live`) `BLOCKED` (no PG16) | `PARTIAL` |
| **G6-05** | Learner & Proctor offline attendance (QR/manual, signature, `requireAttendanceForCompletion` toggle & completion). | `lms-business-rules`, `permission-and-leak-audit` | Playwright (`fl24-offline-sessions`, `fl25-attendance`, `gate4-attendance-completion`) | Mocked Playwright had failure in `fl24`; live PG16 E2E `BLOCKED` | `PARTIAL` |
| **G6-06** | File upload & secure download/read (external cert, homework attachment, frozen snapshot asset). | `security-hardening-audit`, `lms-business-rules` | Playwright (`fl11-external-certificates`, `gate3-workflows`) + E2E download headers | Mocked `fl11` & `gate3-workflows` ran; live E2E header check `BLOCKED` (no PG16) | `PARTIAL` |
| **G6-07** | Settings, help/support contact (including missing contact fallback), locale (`vi`/`en`/`zh-TW`), light/dark theme. | `lms-business-rules`, `production-readiness-audit` | Playwright (`fl19-site-settings`, `fl28-support-contact`, `gate1-roles-and-policies`) | `fl28-support-contact` failed when run without `playwright.fl28.config.ts` | `FAIL` |
| **G6-08** | Responsive matrix (`320` / `390` / `767` / `768` / `1440px`), `vi`/`en`/`zh-TW`, keyboard/focus/reduced motion. | `production-readiness-audit`, `verification-before-completion` | Playwright (`dashboard-layout`, `mobile-layout`, `phase3-hover`) | `dashboard-layout` 13/15 PASS (2 catalog interaction failures); physical mobile `NOT_RUN` | `PARTIAL` |

### 2.2 M27 — Integrated Release, Migrations, Workers & Operations (`G6-09`..`G6-16`)

| Check ID | Scope & Acceptance Criteria | Governing Skills | Practical Test / Command | Required Evidence | Status |
|---|---|---|---|---|---|
| **G6-09** | Clean, representative pre-upgrade seeded, and repeat `prisma migrate deploy`; row/ID/invariant preservation. | `production-readiness-audit`, `git-integration-safety` | `migration.e2e-spec.ts` + seeded PG16 schema upgrade script | `prisma validate` PASS; live PG16 migration E2E `BLOCKED` (no PG16) | `BLOCKED` |
| **G6-10** | Rollback & DB+object restore drill (clean pre-upgrade DB + `MEDIA_LOCAL_DIR`/certs/signatures; no `--clean` in-place). | `backup-disaster-recovery` | `gate2-storage-recovery.e2e-spec.ts` + `pg_dump` / `pg_restore` + SHA-256 + `/admin/media/storage/inventory` | Clean-DB restore & B2 staging `BLOCKED` (no PG16 / no isolated B2 bucket) | `BLOCKED` |
| **G6-11** | Worker shutdown/crash before & after commit (`AssignmentOperationsWorker`, `CourseCompletionService.recoverPendingAttendanceCompletions`). | `failure-injection-testing`, `production-readiness-audit` | `fl17-v2-phase05a-hardening.e2e-spec.ts`, `fl27-bootstrap-workers.e2e-spec.ts`, `SIGTERM` drain test | `worker-drain.spec.ts` unit PASS; PG16 E2E & live `SIGTERM` `BLOCKED` | `BLOCKED` |
| **G6-12** | Real two-OS-process replica claim & lease fencing (`fenceToken`, `clock_timestamp()`, `Enrollment FOR UPDATE`). | `failure-injection-testing` | Two separate Node OS processes against same disposable PG16 schema | `BLOCKED` (no PG16) | `BLOCKED` |
| **G6-13** | 50k assignment operations under concurrent HR reconciliation and learner writes (`0` timeouts/deadlocks). | `performance-load-testing` | `fl17-v2-phase05a-scale`, `05b-scale`, `06-scale`, `07-scale.e2e-spec.ts` | `BLOCKED` (no PG16) | `BLOCKED` |
| **G6-14** | Live BFF permissions, access revocation (`User.active`, `jti`, `Membership`), and backend connection-failure handling. | `security-hardening-audit`, `failure-injection-testing` | Live BFF Playwright + `auth-fl01`, `fl14-rbac-security`, `fl15-org-units-security`, `gate1-policies` | `BLOCKED` (no PG16) | `BLOCKED` |
| **G6-15** | Full regression suite on ONE final candidate SHA (backend unit + all E2E suites, `tsc`, `build`, `lint`, Playwright). | `production-readiness-audit`, `verification-before-completion`, `lms-business-rules` | Backend `test` (`18/18`, `79/79`) + `tsc` + `build` PASS; FE `lint` (`0` err) + `tsc` + `build` (`46/46`) PASS; Playwright `119/183` PASS (`47` FAIL); PG16 E2E `BLOCKED` | Exact final `HEAD` SHA `72e7e05`, Node `v24.24.0`, `pnpm 10.28.2` | `PARTIAL` |
| **G6-16** | Final git diff review, authorized non-force push, `HEAD` == `git ls-remote`, clean tree, and `docs/lms-master/` deliverables. | `git-integration-safety`, `code-review`, `production-readiness-audit` | `git status --short`, `git diff --stat`, `git ls-remote`, `docs/lms-master/{FINAL-GATE,DEPLOYMENT-RUNBOOK,DATA-DICTIONARY,OPEN-RISKS}.md` | Initial checkpoint `72e7e05` pushed; final `FINAL-GATE.md` et al. pending full Gate 6 run | `PARTIAL` |

### 2.3 Integrated Skill-Specific Hardening & Gate 4/5 Risk Checks (`G6-17`..`G6-24`)

| Check ID | Scope & Acceptance Criteria | Governing Skills | Practical Test / Command | Required Evidence | Status |
|---|---|---|---|---|---|
| **G6-17** | Frozen branches (`main`, `staging`, Gate 1–5 branches) untouched; no AI (`FL-26`/`M26`) code/config enabled or leaked into diff. | `git-integration-safety` | `git rev-parse` on frozen branches + `git diff --stat ed4382e..HEAD -- backend/src/ai frontend/app/admin/courses/ai-wizard` | Frozen SHAs unchanged (`ed4382e`, `cb7d515`, `c5db502`, `e9f11a2`, `098e56d`, `a02d268`, `d9b01b1`); AI diff empty (`0` files) | `PASS` |
| **G6-18** | Kill-switch & secret hygiene (`PUBLIC_REGISTRATION_DISABLED`, `PRIVATE_ORGANIZATIONS_ENABLED=false`, `MEDIA_CLEANUP_WORKER_ENABLED=false`, `>=32`B secrets). | `production-readiness-audit`, `security-hardening-audit` | `.env.example` audit + `gate1-policies.e2e-spec.ts` + `organizations.e2e-spec.ts` + `gate2-storage-recovery.e2e-spec.ts` | Static `.env.example` defaults verified (`MEDIA_CLEANUP_WORKER_ENABLED=false`, `EMAIL_ENABLED=false`); live PG16 E2E `BLOCKED` | `PARTIAL` |
| **G6-19** | IDOR, `OrgUnit` tree, `Manager`/`Proctor` scope, and `<5` anonymous cohort suppression (`BIZ-12`) across list/detail/export/print. | `permission-and-leak-audit`, `security-hardening-audit` | `fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation`, `fl29-personality-assessment`, `admin-org-rbac` | Code preserves `MIN_ANONYMOUS_COHORT = 5` and MBTI `minimum = 10`; live PG16 E2E `BLOCKED` | `PARTIAL` |
| **G6-20** | SSRF, `lstat`/`realpath` file containment, `FrozenAsset` fail-closed on missing/corrupt file, and `COMMIT_OUTCOME_UNCERTAIN` file preservation. | `security-hardening-audit`, `failure-injection-testing` | `gate3-learning-data-integrity.e2e-spec.ts` + `gate2-storage-recovery.e2e-spec.ts` + missing-asset fault test | `BLOCKED` (no PG16) | `BLOCKED` |
| **G6-21** | Attendance completion recovery (`recoverPendingAttendanceCompletions`) `> 50` backlog drain & head-of-line failure non-starvation. | `performance-load-testing`, `failure-injection-testing` | Isolated PG16 backlog test (`> 50` pending enrollments + 1 failing course at head of `updatedAt ASC`) | `BLOCKED` (no PG16) | `BLOCKED` |
| **G6-22** | Gate 4 + Gate 5 reporting consistency (`CourseCompletionService`, `CourseProgressBatchService`, `DailyLearningActivity`, `Asia/Ho_Chi_Minh`, CSV `REPEATABLE READ`). | `lms-business-rules`, `performance-load-testing`, `seed-and-fixtures` | Integrated Gate 4 + Gate 5 E2E + `Idempotency-Key` replay non-double-counting check | `gate5.spec.ts` unit PASS; PG trigger design verified; live PG16 E2E `BLOCKED` | `PARTIAL` |
| **G6-23** | Backblaze B2 isolated staging object backup/restore & `MediaCleanupWorker` live staging verification. | `backup-disaster-recovery` | Live B2 staging test (requires isolated staging bucket credentials; never `navi-shop`) | Isolated B2 bucket inventory + restore SHA-256 parity | `BLOCKED` |
| **G6-24** | Controlled drain runbook dry-run: stop old writers -> backup -> `prisma migrate deploy` -> `prisma migrate status` -> build -> start -> smoke. | `production-readiness-audit`, `backup-disaster-recovery` | End-to-end staging/isolated container drill per `RELEASE-2-DEPLOYMENT-RUNBOOK.md` | `BLOCKED` (Docker/PG16 unavailable) | `BLOCKED` |

---

## 3. Gate 6 Exit Decision Rules

- **READY FOR REVIEW:** All applicable `G6-01`..`G6-24` checks executed on the single final candidate SHA with zero confirmed unresolved P0/P1 defects; any `BLOCKED` external dependency (e.g., `G6-10`/`G6-23` isolated B2 staging) is explicitly documented with residual risk.
- **READY FOR MERGE:** `READY FOR REVIEW` + owner review approval + `code-review` Standards/Spec sign-off + `git-integration-safety` remote SHA parity.
- **BLOCKED:** Any P0/P1 security, data-loss, migration, or worker-fencing failure, or any mandatory launch dependency remaining unverified.
