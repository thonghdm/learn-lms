# Release B — Master Implementation Plan

**Planning Branch:** `refactor/release-b-deep-architecture` (branched from `3d7de6b2153b4ba277fe2c0dc0f09ac8fd68763c`)  
**Status:** **WAVE B2A COMPLETE — READY FOR REVIEW (B2B–B8 AWAITING SUBSEQUENT APPROVAL)**
**Non-Negotiable Guardrails:** Zero Prisma schema/migration changes; zero AI (`FL-26`/`M26`) changes; zero feature development; preserve all API routes, JSON shapes, HTTP/error codes, RBAC/OrgUnit scopes, transaction boundaries, isolation levels, lock ordering, and worker leases/fencing.

---

## 1. Wave Sequence & Risk Ranking

| Wave | Scope | Risk | Dependencies |
|---|---|---|---|
| **B1** | Architecture Hygiene (B1-A: FE auth import cycle, B1-B: `BUSINESS_TIMEZONE` consolidation, B1-C: Wave 4 formatting findings; `ACADEMIC_ORGANIZATION_ID` explicitly deferred) | **Low** | **DONE** ([Wave B1](wave-B1.md)) |
| **B2A** | Certificate Center Frontend Modularity (`CertificatesCenterView` desktop/mobile → `useCertificatesCenter.ts`) | **Low** | **DONE** ([Wave B2A](wave-B2A.md)) |
| **B2B** | Assignment Targets Picker (`AssignmentStudioTargetsPicker` → `useAssignmentTargetsPicker.ts`, `TargetOrgUnitSection.tsx`, `TargetRoleUserSection.tsx`) | **Low-Medium** | B1 |
| **B2C** | Admin Overview & Assessments (`LearningReportsPanel`, `AssessmentEditDrawer`) | **Low-Medium** | B1 |
| **B2D** | Lesson Player & Exam Session Hooks (`useCourseLessonPlayer`, `useExamSession`) | **Medium** | B1 |
| **B2E** | Course Detail Modularity (`course-detail-content.tsx` → `CourseDetailHeader.tsx`, `CourseCurriculumSection.tsx`) | **Low-Medium** | B1 |
| **B3** | `LearnerWorkService` Decomposition (`assessment-visibility-policy.ts`, `assessment-grading.ts`) | **Medium** | **DONE** ([Wave B3–B4](wave-B3-B4.md)) |
| **B4** | `HomeworkService` Decomposition (`homework-review-policy.ts`, `homework-file-retention.ts`, `homework-submission-validator.ts`) | **Medium-High** | **DONE** ([Wave B3–B4](wave-B3-B4.md)) |
| **B5** | `ReportDataService` Decomposition (`satisfaction-cohort-grouping.ts`) | **Medium** | **DONE** ([Wave B5–B6](wave-B5-B6.md)) |
| **B6** | `CertificateSnapshotService` Decomposition (`certificate-asset-staging.ts`, `certificate-snapshot-payload.ts`) | **Medium** | **DONE** ([Wave B5–B6](wave-B5-B6.md)) |
| **B7A** | Assignment Pure Planning & Canonicalization (`assignment-edit-canonicalizer.ts`, `assignment-offline-consent.ts`, `assignment-batch-planner.ts`, `enrollment-sources.ts` key reuse) | **Medium-High** | **DONE** ([Wave B7A–B7B](wave-B7A-B7B.md)) |
| **B7B** | Assignment Manifest & Effective-State Coordination (`assignment-manifest.helper.ts`) | **High** | **DONE** ([Wave B7A–B7B](wave-B7A-B7B.md)) |
| **B7C** | Assignment Batch Execution Decomposition (`assignment-batch-executor.ts`, `assignment-batch-context.ts`, `assignment-batch-writes.ts`) | **Very High** | **DONE** ([Wave B7C–B7D](wave-B7C-B7D.md)) |
| **B7D** | Assignment Lifecycle, Lease & Recovery (`assignment-operation-lifecycle.ts`) | **High** | **DONE** ([Wave B7C–B7D](wave-B7C-B7D.md)) |
| **B8** | Integrated Acceptance (Gate 6 matrix subset + cumulative Release B regression + scale + fencing + drain + backup/restore) | **High** | B1–B7D |

---

## 2. Implementation-Ready Plan for Wave B1 — Architecture Hygiene

### Exact Scope & File Tree
```text
frontend/
  lib/
    team-nav-scope-cache.ts             (NEW — leaf cache module)
    auth-client.ts                      (EDIT — import clearTeamNavScopeCache from ./team-nav-scope-cache)
    team-center.ts                      (EDIT — use ./team-nav-scope-cache, re-export clearTeamNavScopeCache)
backend/
  src/
    admin/overview/admin-overview.service.ts (EDIT — replace 6 'Asia/Ho_Chi_Minh' literals with BUSINESS_TIMEZONE)
    activity-retention.service.ts       (EDIT — replace 1 'Asia/Ho_Chi_Minh' literal with BUSINESS_TIMEZONE)
    audit/audit.service.ts              (EDIT — replace 1 'Asia/Ho_Chi_Minh' literal with BUSINESS_TIMEZONE)
```
*(B1-C: Resolve the 4 Wave 4 `prettier/prettier` changed-line findings in `homework.service.ts` / `learner-work.service.ts` in a dedicated formatting commit. `ACADEMIC_ORGANIZATION_ID` (`'default-academic'`, 146 occurrences across 57 files) is explicitly deferred from Wave B1 to relevant later waves.)*

### Prohibited Files in B1
- `backend/prisma/**`, `backend/src/ai/**`, `frontend/app/admin/courses/ai-wizard/**`, `backend/src/auth/**`, `backend/src/rbac/**`, `frontend/app/api/bff/**`.

### B1 Verification Commands (PowerShell)
```powershell
pnpm --filter lets-learn build
pnpm --dir backend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend lint
pnpm --dir frontend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend build
# Verify 0 import cycles via TypeScript / madge or AST cycle check
# Isolated PG16 E2E (loopback non-5432):
pnpm --dir backend run test:e2e --runInBand --testPathPatterns="fl20|audit-logs|fl23"
# Frontend BFF & Team Center Playwright:
pnpm --dir frontend exec playwright test "tests[\\/](fl20-reports-audit|fl23-team-center).*\.spec\.ts" --workers=1
```

### B1 Acceptance Criteria
- `auth-client.ts -> team-center.ts -> api.ts -> auth-client.ts` cycle is completely eliminated (`0` runtime cycles).
- Live/mocked BFF auth, `clearClientAuthState()`, and `fetchTeamNavScope()` behave identically.
- `tsc --noEmit`, `nest build`, `next build`, `frontend lint`, and selected PG16 E2E + Playwright specs PASS.

---

## 3. Detailed Wave Specifications (B2 – B8)

### Wave B2 — Frontend Modularity
- **Files Allowed:** `frontend/components/learner/{CertificatesCenterView.tsx, mobile/CertificatesCenterView.tsx, useCertificatesCenter.ts}`, `frontend/components/admin/courses/{AssignmentStudioTargetsPicker.tsx, useAssignmentTargetsPicker.ts, TargetOrgUnitSection.tsx, TargetRoleUserSection.tsx}`, `frontend/components/admin/overview/{LearningReportsPanel.tsx, ReportFilterBar.tsx, ReportResultsTable.tsx}`, `frontend/components/admin/assessments/{AssessmentEditDrawer.tsx, AssessmentBasicSettingsForm.tsx}`, `frontend/hooks/{useCourseLessonPlayer.ts, useLessonPlaybackSync.ts, useLessonNavigation.ts}`, `frontend/components/learner/assessment/{useExamSession.ts, useExamTimer.ts, useExamDraft.ts}`, `frontend/components/courses/{course-detail-content.tsx, CourseDetailHeader.tsx, CourseCurriculumSection.tsx}`, plus unit tests.
- **Files Prohibited:** `frontend/lib/i18n/**` (unless fixing a verified bug), `frontend/app/globals.css`, `frontend/app/api/bff/**`, `backend/**`.
- **Verification:** `frontend lint`, `tsc --noEmit`, `next build`, Playwright (`fl10-certificates`, `fl17-v2-ux-pagination`, `fl20-reports-audit`, `fl06-player`, `fl08-exam`, `fl02-catalog`, `dashboard-layout`).

### Wave B3 — `LearnerWorkService` Decomposition
- **Files Allowed:** `backend/src/learner/{learner-work.service.ts, assessment-visibility-policy.ts, assessment-visibility-policy.spec.ts, assessment-grading.ts, assessment-grading.spec.ts}`, `backend/test/gate3-learning-data-integrity.e2e-spec.ts`.
- **Transaction Ownership:** Retained in `LearnerWorkService` (`3` `$transaction` calls).
- **Verification:** Unit tests + PG16 E2E (`gate3-learning-data-integrity`, `lesson-fl06`).

### Wave B4 — `HomeworkService` Decomposition
- **Files Allowed:** `backend/src/homework/{homework.service.ts, homework-review-policy.ts, homework-review-policy.spec.ts, homework-file-retention.ts, homework-file-retention.spec.ts, homework-submission-validator.ts}`, `backend/test/homework.e2e-spec.ts`.
- **Transaction Ownership:** Retained in `HomeworkService` (`7` `$transaction` calls); `homework-file-retention.ts` runs post-commit and preserves `COMMIT_OUTCOME_UNCERTAIN`.
- **Verification:** Isolated unit tests + PG16 E2E (`homework`, `gate3-learning-data-integrity`).

### Wave B5 — `ReportDataService` Decomposition
- **Files Allowed:** `backend/src/admin/overview/{report-data.service.ts, satisfaction-cohort-grouping.ts, satisfaction-cohort-grouping.spec.ts}`, `backend/test/fl20-remediation-round2.e2e-spec.ts`.
- **Transaction Ownership:** Retained in `ReportDataService` (`RepeatableRead`, `timeout: 30_000`).
- **Verification:** Unit tests (including 4 vs 5 anonymous learners, `null` vs `0`, PII search exclusion) + PG16 E2E (`fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation`).

### Wave B6 — `CertificateSnapshotService` Decomposition
- **Files Allowed:** `backend/src/progress/{certificate-snapshot.service.ts, certificate-asset-staging.ts, certificate-asset-staging.spec.ts, certificate-snapshot-payload.ts, certificate-snapshot-payload.spec.ts}`, `backend/test/gate3-learning-data-integrity.e2e-spec.ts`.
- **Transaction Ownership:** `createSnapshotInTx(tx: Db, ...)` consumes caller TX; `certificate-asset-staging.ts` executes SSRF/magic-byte/FS I/O strictly outside DB locks.
- **Verification:** Unit tests + PG16 E2E (`gate3-learning-data-integrity`, `gate4-offline-attendance-completion`, `fl25-attendance`).

### Waves B7A–B7D — Assignment Architecture Decomposition
- **B7A (Pure & Canonicalization):** `backend/src/admin/assignments/{assignment-edit-canonicalizer.ts, assignment-offline-consent.ts, assignment-batch-planner.ts}` + `*.spec.ts`, editing `assignment-operations.service.ts` and `assignment-preview.service.ts`.
- **B7B (Manifest & Coordination):** `backend/src/admin/assignments/assignment-manifest.helper.ts` (or service), editing `assignment-operations.service.ts` and `enrollment-targets.service.ts` (if needed).
- **B7C (Batch Execution):** `backend/src/admin/assignments/assignment-batch-executor.ts`, decomposing `processEditRuleBatchInTx` (`1,067` LOC) and `processDeleteRuleBatchInTx` (`764` LOC) into bounded context-load -> pure plan -> lock-ordered write steps.
- **B7D (Lifecycle, Lease & Recovery):** `backend/src/admin/assignments/assignment-operation-lifecycle.ts`, decomposing `claimNextOperation`, `verifyAndLockAuthorizingActor`, `finalizeOperationInTx`, `releaseLeaseOnShutdown`, `retryOperation`, `cancelOperation`.
- **Verification (each B7 sub-wave):** `fl17`, `fl17-publication`, `fl17-v2-*` (all non-scale + hardening E2E), `org-unit-transfers`, `fl27-bootstrap-workers`. B7C & B7D must ALSO re-run `50k` scale suites (`phase05a-scale`, `05b-scale`, `06-scale`, `07-scale`, `fl17-v2-perf`) and 2-OS-process fencing.

### Wave B8 — Integrated Acceptance
- Full static checks (`tsc`, `nest build`, `next build`, `eslint`), full unit suite, all 40 non-scale PG16 E2E suites, all 5 scale/perf suites, live BFF/SSE/account-switch, Linux `SIGTERM` drain, 2-OS-process attendance recovery, and local DB+object backup/restore drill.

---

## 4. Stop & Approval Conditions

1. **Explicit Owner Approval Required:** Do not begin Wave B1 or any application edit until the owner approves this Release B Master Plan.
2. **Stop Immediately On:** Any unexpected diff in `backend/prisma/`, `backend/src/ai/`, or protected branches; any unexplained regression in characterization tests; any `55P03`/deadlock regression in 50k scale tests; or any cross-tenant/cross-OrgUnit data leak.
