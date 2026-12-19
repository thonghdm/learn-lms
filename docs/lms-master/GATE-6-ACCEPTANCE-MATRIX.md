# Gate 6 — Acceptance Matrix & Skill Verification Registry

[Master Plan](../BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md#9-gate-6--ui-integrated-release--deployment) · [Project Overview](../PROJECT_OVERVIEW.md) · [Release 2 Runbook](../fl17-v2/RELEASE-2-DEPLOYMENT-RUNBOOK.md) · [Backup & Recovery Runbook](../RUNBOOK-BACKUP-RECOVERY.md)

> **Verification Discipline:** No check in this matrix may be marked `PASS` without fresh execution evidence collected on the final Gate 6 candidate SHA in an isolated test environment. Historical Gate 1–5 runs do not substitute for final-SHA Gate 6 verification.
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
| **G6-01** | Real browser login, session refresh, and account switch (no cross-account state/SSE leak). | `lms-business-rules`, `security-hardening-audit` | Live Playwright (`fl20-fullstack-smoke.spec.ts`, `fl29-live-bff.spec.ts`, `fl05-dashboard-profile.spec.ts`) | Live browser trace/log on final SHA; `AuthSession` / SSE switch verified | `NOT_RUN` |
| **G6-02** | Learner end-to-end: catalog -> enrollment -> lesson/homework/exam -> completion -> certificate/snapshot. | `lms-business-rules`, `production-readiness-audit` | Playwright (`fl04-program`, `fl06-player`, `fl08-exam`, `fl10-certificates`, `gate3-workflows`) | Mocked vs live browser results recorded separately | `NOT_RUN` |
| **G6-03** | Manager review by `OrgUnit` scope (homework, external/course certs, Team Center reports/CSV). | `lms-business-rules`, `permission-and-leak-audit`, `seed-and-fixtures` | Playwright (`fl23-team-center`, `fl20-reports-audit`) + `seed-team-center-demo` parity | `mustNotSeeUnitCodes` / scope isolation + expected JSON parity | `NOT_RUN` |
| **G6-04** | Admin assignment edit/delete with diff preview, operation state, stale `409`, bound `consentedOfflineSeats`, and recovery. | `lms-business-rules`, `failure-injection-testing` | Playwright (`fl17-v2-edit-assignment`, `fl17-v2-phase05b-preview`, `fl17-v2-phase06-smart-revoke`, `fl17-v2-phase07-live`, `fl17-v2-ux-pagination`) | Live BFF + mocked Playwright logs; business wording verified | `NOT_RUN` |
| **G6-05** | Learner & Proctor offline attendance (QR/manual, signature, `requireAttendanceForCompletion` toggle & completion). | `lms-business-rules`, `permission-and-leak-audit` | Playwright (`fl24-offline-sessions`, `fl25-attendance`, `gate4-attendance-completion`) | Live/mocked Playwright logs; `CourseSettingsFields.tsx` toggle verified | `NOT_RUN` |
| **G6-06** | File upload & secure download/read (external cert, homework attachment, frozen snapshot asset). | `security-hardening-audit`, `lms-business-rules` | Playwright (`fl11-external-certificates`, `gate3-workflows`) + E2E download headers | `Cache-Control: private, no-store`, `nosniff`, magic-bytes rejection | `NOT_RUN` |
| **G6-07** | Settings, help/support contact (including missing contact fallback), locale (`vi`/`en`/`zh-TW`), light/dark theme. | `lms-business-rules`, `production-readiness-audit` | Playwright (`fl19-site-settings`, `fl28-support-contact`, `gate1-roles-and-policies`) | Zero hardcoded UI strings; 3-locale & theme checks pass | `NOT_RUN` |
| **G6-08** | Responsive matrix (`320` / `390` / `767` / `768` / `1440px`), `vi`/`en`/`zh-TW`, keyboard/focus/reduced motion. | `production-readiness-audit`, `verification-before-completion` | Playwright (`dashboard-layout`, `mobile-layout`, `phase3-hover`) | Desktop/mobile viewport matrix; physical mobile labeled `NOT_RUN` if unavailable | `NOT_RUN` |

### 2.2 M27 — Integrated Release, Migrations, Workers & Operations (`G6-09`..`G6-16`)

| Check ID | Scope & Acceptance Criteria | Governing Skills | Practical Test / Command | Required Evidence | Status |
|---|---|---|---|---|---|
| **G6-09** | Clean, representative pre-upgrade seeded, and repeat `prisma migrate deploy`; row/ID/invariant preservation. | `production-readiness-audit`, `git-integration-safety` | `migration.e2e-spec.ts` + seeded PG16 schema upgrade script | Pre/post row counts, `_prisma_migrations` parity, zero edited applied migrations | `NOT_RUN` |
| **G6-10** | Rollback & DB+object restore drill (clean pre-upgrade DB + `MEDIA_LOCAL_DIR`/certs/signatures; no `--clean` in-place). | `backup-disaster-recovery` | `gate2-storage-recovery.e2e-spec.ts` + `pg_dump` / `pg_restore` + SHA-256 + `/admin/media/storage/inventory` | Clean-DB restore log + 100% file SHA-256 match (B2 staging `BLOCKED` if no isolated bucket) | `BLOCKED` |
| **G6-11** | Worker shutdown/crash before & after commit (`AssignmentOperationsWorker`, `CourseCompletionService.recoverPendingAttendanceCompletions`). | `failure-injection-testing`, `production-readiness-audit` | `fl17-v2-phase05a-hardening.e2e-spec.ts`, `fl27-bootstrap-workers.e2e-spec.ts`, `SIGTERM` drain test | Shutdown drain logs, exit codes, zero duplicate certs/grants | `NOT_RUN` |
| **G6-12** | Real two-OS-process replica claim & lease fencing (`fenceToken`, `clock_timestamp()`, `Enrollment FOR UPDATE`). | `failure-injection-testing` | Two separate Node OS processes against same disposable PG16 schema | PIDs, stale-worker rejection log, `1` cert + `1` snapshot SQL assertion | `NOT_RUN` |
| **G6-13** | 50k assignment operations under concurrent HR reconciliation and learner writes (`0` timeouts/deadlocks). | `performance-load-testing` | `fl17-v2-phase05a-scale`, `05b-scale`, `06-scale`, `07-scale.e2e-spec.ts` | `p50`/`p95`/`max` batch timings, HR/learner sample latencies, `rssDelta` | `NOT_RUN` |
| **G6-14** | Live BFF permissions, access revocation (`User.active`, `jti`, `Membership`), and backend connection-failure handling. | `security-hardening-audit`, `failure-injection-testing` | Live BFF Playwright + `auth-fl01`, `fl14-rbac-security`, `fl15-org-units-security`, `gate1-policies` | Error-state/draft-preservation proof; `401`/`403`/`409`/`422` handling | `NOT_RUN` |
| **G6-15** | Full regression suite on ONE final candidate SHA (backend unit + all E2E suites, `tsc`, `build`, `lint`, Playwright). | `production-readiness-audit`, `verification-before-completion`, `lms-business-rules` | Full backend `test` + `test:e2e` + `tsc` + `build`; frontend `lint` + `tsc` + `build` + Playwright | Exact final `HEAD` SHA, Node (`v24.x` vs `.nvmrc`), `pnpm`, and per-suite counts | `NOT_RUN` |
| **G6-16** | Final git diff review, authorized non-force push, `HEAD` == `git ls-remote`, clean tree, and `docs/lms-master/` deliverables. | `git-integration-safety`, `code-review`, `production-readiness-audit` | `git status --short`, `git diff --stat`, `git ls-remote`, `docs/lms-master/{FINAL-GATE,DEPLOYMENT-RUNBOOK,DATA-DICTIONARY,OPEN-RISKS}.md` | Exact SHAs, frozen-branch untouched proof, AI exclusion verified | `NOT_RUN` |

### 2.3 Integrated Skill-Specific Hardening & Gate 4/5 Risk Checks (`G6-17`..`G6-24`)

| Check ID | Scope & Acceptance Criteria | Governing Skills | Practical Test / Command | Required Evidence | Status |
|---|---|---|---|---|---|
| **G6-17** | Frozen branches (`main`, `staging`, Gate 1–5 branches) untouched; no AI (`FL-26`/`M26`) code/config enabled or leaked into diff. | `git-integration-safety` | `git show-ref` comparison against frozen SHAs + `git diff` audit | SHA table proving frozen branches unchanged; AI diff count = `0` | `NOT_RUN` |
| **G6-18** | Kill-switch & secret hygiene (`PUBLIC_REGISTRATION_DISABLED`, `PRIVATE_ORGANIZATIONS_ENABLED=false`, `MEDIA_CLEANUP_WORKER_ENABLED=false`, `>=32`B secrets). | `production-readiness-audit`, `security-hardening-audit` | `.env.example` audit + `gate1-policies.e2e-spec.ts` + `organizations.e2e-spec.ts` + `gate2-storage-recovery.e2e-spec.ts` | Verified `403`/`404`/dry-run responses with default flags | `NOT_RUN` |
| **G6-19** | IDOR, `OrgUnit` tree, `Manager`/`Proctor` scope, and `<5` anonymous cohort suppression (`BIZ-12`) across list/detail/export/print. | `permission-and-leak-audit`, `security-hardening-audit` | `fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation`, `fl29-personality-assessment`, `admin-org-rbac` | Zero cross-unit leaks; `<5` anonymous cells return `null` | `NOT_RUN` |
| **G6-20** | SSRF, `lstat`/`realpath` file containment, `FrozenAsset` fail-closed on missing/corrupt file, and `COMMIT_OUTCOME_UNCERTAIN` file preservation. | `security-hardening-audit`, `failure-injection-testing` | `gate3-learning-data-integrity.e2e-spec.ts` + `gate2-storage-recovery.e2e-spec.ts` + missing-asset fault test | `500`/`404` fail-closed on missing asset; file preserved on uncertain commit | `NOT_RUN` |
| **G6-21** | Attendance completion recovery (`recoverPendingAttendanceCompletions`) `> 50` backlog drain & head-of-line failure non-starvation. | `performance-load-testing`, `failure-injection-testing` | Isolated PG16 backlog test (`> 50` pending enrollments + 1 failing course at head of `updatedAt ASC`) | Sweep count & SQL verification that all healthy enrollments reconcile | `NOT_RUN` |
| **G6-22** | Gate 4 + Gate 5 reporting consistency (`CourseCompletionService`, `CourseProgressBatchService`, `DailyLearningActivity`, `Asia/Ho_Chi_Minh`, CSV `REPEATABLE READ`). | `lms-business-rules`, `performance-load-testing`, `seed-and-fixtures` | Integrated Gate 4 + Gate 5 E2E + `Idempotency-Key` replay non-double-counting check | Zero double-counting on `DailyLearningActivity`; consistent completion timestamps | `NOT_RUN` |
| **G6-23** | Backblaze B2 isolated staging object backup/restore & `MediaCleanupWorker` live staging verification. | `backup-disaster-recovery` | Live B2 staging test (requires isolated staging bucket credentials; never `navi-shop`) | Isolated B2 bucket inventory + restore SHA-256 parity | `BLOCKED` |
| **G6-24** | Controlled drain runbook dry-run: stop old writers -> backup -> `prisma migrate deploy` -> `prisma migrate status` -> build -> start -> smoke. | `production-readiness-audit`, `backup-disaster-recovery` | End-to-end staging/isolated container drill per `RELEASE-2-DEPLOYMENT-RUNBOOK.md` | Step-by-step timestamped command log + health/smoke pass | `NOT_RUN` |

---

## 3. Gate 6 Exit Decision Rules

- **READY FOR REVIEW:** All applicable `G6-01`..`G6-24` checks executed on the single final candidate SHA with zero confirmed unresolved P0/P1 defects; any `BLOCKED` external dependency (e.g., `G6-10`/`G6-23` isolated B2 staging) is explicitly documented with residual risk.
- **READY FOR MERGE:** `READY FOR REVIEW` + owner review approval + `code-review` Standards/Spec sign-off + `git-integration-safety` remote SHA parity.
- **BLOCKED:** Any P0/P1 security, data-loss, migration, or worker-fencing failure, or any mandatory launch dependency remaining unverified.
