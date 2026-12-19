# Release B — Architecture Audit (Phase B0-A)

**Branch:** `refactor/release-b-deep-architecture`  
**Base SHA:** `3d7de6b2153b4ba277fe2c0dc0f09ac8fd68763c` (Release A Wave 7 acceptance)  
**Application Source SHA:** `9046daa568596c76a0dde6b382155a4280108d5f`  
**Frozen Gate 6 Ancestor:** `6e86e0c611861983715d7a335cd5cc49595af958`  
**Toolchain:** Node `v24.24.0` (matches `.nvmrc` `24`), `pnpm 10.28.2`

---

## 1. Metric Reconciliation (Release A vs Release B Non-AI Scope)

Methodology: `git ls-files backend/src frontend` filtered to `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`, `.css`, excluding `scripts/`, `test/`, `tests/`, `public/`, `.next/`, `dist/`, `node_modules/`, `*.spec.*`, `*.test.*`, `next-env.d.ts`, `*config.*`, and frozen `backend/prisma/`. Physical LOC counts lines through the last nonblank line using `backend/node_modules/typescript` for AST `AnyKeyword` scanning.

| Scope | Files | Production LOC | Production Bytes | Files > 600 LOC | Explicit `any` |
|---|---:|---:|---:|---:|---:|
| **Release A Baseline (with AI)** | 751 | 175,106 | 6,041,307 | 47 | 25 |
| **Release B Scope (AI Excluded, 19 AI files removed)** | 732 | 171,848 | 5,935,226 | 46 | 25 |
| **Excluded AI Delta** | -19 | -3,258 | -106,081 | -1 | 0 |

*(Note: Release A Wave 7 reported `6,039,687` bytes before Wave 7 doc commit; current checkout CRLF byte count for the 751 files is `6,041,307` bytes, while file count `751`, LOC `175,106`, files > 600 LOC `47`, and `any` count `25` match identically.)*

### Excluded AI Files (19 files)
- `backend/src/ai/{ai-course-wizard.service.ts, ai-json.helpers.ts, ai-json.service.ts, ai.controller.ts, ai.module.ts, ai.service.ts, dto/study-coach.dto.ts}`
- `frontend/app/admin/courses/ai-wizard/page.tsx`
- `frontend/components/admin/assessments/AiQuestionGeneratorTab.tsx`
- `frontend/components/admin/courses/ai-wizard/{AiCourseWizard.tsx, ContentStep.tsx, FinalizeStep.tsx, OutlineStep.tsx, QuizStep.tsx, SourceStep.tsx, WizardBanners.tsx, WizardStepper.tsx, wizard-helpers.ts}`
- `frontend/types/admin-ai-wizard.ts`

---

## 2. Skills Applied & Concrete Contributions

| Skill | Concrete Principles & Checks Contributed |
|---|---|
| `improve-codebase-architecture` | Applied deepening/locality criteria; identified shallow pass-through risks vs deep seams; prioritized high-churn hotspots (`git rev-list --count`). |
| `codebase-design` + `DEEPENING.md` | Enforced narrow interfaces, deletion test, interface-as-test-surface, and "one adapter = hypothetical seam, two = real" (no speculative repositories/adapters). |
| `domain-modeling` | Grounded bounded contexts: Assignment Operations, Homework Lifecycle, Learner Work/Assessment, Reporting/Privacy, Certificate Snapshots. |
| `lms-business-rules` | Verified invariants: `Course.status` vs `isPublic`, `ADMIN_MANUAL` protection, Smart Revoke categories, `<5` anonymous cohort suppression, `TX1`/`TX2` attendance recovery. |
| `permission-and-leak-audit` | Audited `Role.isSystemAdmin`, `managedOrgUnitIds` tree scope, `Proctor` isolation, IDOR, and CSV/print leakage boundaries. |
| `security-hardening-audit` | Verified `AuthSession`/`jti` revocation, BFF CSRF/origin, SSRF/magic-bytes/`realpath` containment, `BIZ-12` `<5` suppression, and `0` `$queryRawUnsafe`. |
| `tdd` & `verification-before-completion` | Defined characterization-first test seams and per-wave verification gates on isolated PG16 (never port 5432). |
| `diagnosing-bugs` & `code-review` | Classified outstanding acceptance findings (confirmed defect vs test infra vs evidence gap vs env blocker) and two-axis Standards/Spec gates. |
| `git-integration-safety` | Enforced frozen branch protection (`main`, `staging`, `refactor/clean-code-modularity`, Gate 1–6), zero Prisma/AI diffs, and allowlist staging. |
| `production-readiness-audit`, `failure-injection-testing`, `performance-load-testing`, `backup-disaster-recovery` | Preserved worker lease/fencing (`fenceToken`, `SKIP LOCKED`), `SIGTERM` drain, 50k scale budgets, and storage isolation invariants. |
| `vercel-react-best-practices` & `web-design-guidelines` | Audited FE render-time derived state (`rerender-derived-state-no-effect`), waterfall elimination, mobile/a11y parity, and `vi`/`en`/`zh-TW` i18n. |

---

## 3. Ranked God File Inventory (All 46 Non-AI Production Files > 600 LOC)

*LOC is used as a warning signal alongside `$transaction` count, lock ownership, RBAC scope, external I/O, and git churn (`commits`).*

| Rank | File | LOC | Bytes | Commits | TX | Locks | RBAC | Audit | I/O | Refactoring Risk & Disposition |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | `backend/src/admin/assignments/assignment-operations.service.ts` | 5,669 | 189,947 | 10 | 3 | 20 | 6 | 8 | 0 | **Critical** — Wave B7A–B7D |
| 2 | `frontend/lib/i18n/locales/vi.ts` | 5,485 | 281,307 | 115 | 0 | 0 | 0 | 1 | 0 | **Hold** — Data dictionary (locale) |
| 3 | `frontend/lib/i18n/locales/en.ts` | 5,454 | 236,941 | 113 | 0 | 0 | 0 | 1 | 0 | **Hold** — Data dictionary (locale) |
| 4 | `frontend/lib/i18n/locales/zh-TW.ts` | 5,069 | 225,187 | 113 | 0 | 0 | 0 | 1 | 0 | **Hold** — Data dictionary (locale) |
| 5 | `frontend/lib/i18n/types.ts` | 4,940 | 131,329 | 107 | 0 | 0 | 0 | 1 | 0 | **Hold** — Type contract |
| 6 | `backend/src/homework/homework.service.ts` | 2,803 | 94,056 | 16 | 7 | 7 | 11 | 16 | 2 | **High** — Wave B4 |
| 7 | `backend/src/admin/assignments/assignment-preview.service.ts` | 2,062 | 66,702 | 5 | 4 | 1 | 1 | 0 | 0 | **High** — Wave B7A/B7B (dedup w/ Ops) |
| 8 | `backend/src/learner/learner-dashboard.service.ts` | 1,670 | 50,908 | 21 | 0 | 0 | 0 | 0 | 0 | **Defer** — Read-only aggregation |
| 9 | `backend/src/learner/learner-work.service.ts` | 1,520 | 48,677 | 16 | 3 | 0 | 0 | 0 | 0 | **Medium-High** — Wave B3 |
| 10 | `backend/src/admin/admin.service.ts` | 1,191 | 38,975 | 21 | 0 | 1 | 16 | 0 | 0 | **Defer** — Facade (has 1 `any` at L1092) |
| 11 | `backend/src/admin/overview/report-data.service.ts` | 1,050 | 33,553 | 16 | 1 | 0 | 0 | 0 | 0 | **Medium** — Wave B5 |
| 12 | `backend/src/admin/announcements/announcements.service.ts` | 1,049 | 33,162 | 9 | 0 | 0 | 26 | 5 | 0 | **Defer** — Tightly bound to schedule/RBAC |
| 13 | `backend/src/admin/media/media.service.ts` | 1,047 | 33,970 | 9 | 0 | 2 | 20 | 0 | 2 | **Defer** — Purpose-coupled I/O routing |
| 14 | `backend/src/admin/assignments/enrollment-targets.service.ts` | 962 | 32,278 | 16 | 1 | 3 | 1 | 0 | 0 | **High** — Wave B7B |
| 15 | `frontend/components/admin/courses/AssignmentStudioTargetsPicker.tsx` | 882 | 34,071 | 5 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 |
| 16 | `backend/src/learner/course-survey.service.ts` | 876 | 27,327 | 6 | 1 | 0 | 0 | 0 | 0 | **Defer** — Cohesive survey lifecycle |
| 17 | `backend/src/admin/overview/admin-overview.service.ts` | 866 | 27,927 | 9 | 0 | 0 | 5 | 0 | 3 | **Low** — B1 (`Asia/Ho_Chi_Minh` constant) |
| 18 | `backend/src/learner/learner-catalog.service.ts` | 824 | 29,717 | 15 | 2 | 0 | 2 | 0 | 0 | **Defer** — Cohesive catalog/program reg |
| 19 | `frontend/app/admin/personality/questions/page.tsx` | 817 | 30,082 | 3 | 0 | 0 | 0 | 0 | 0 | **Low** — Wave B2 (optional sub-wave) |
| 20 | `backend/src/attendance/offline-sessions.service.ts` | 790 | 27,926 | 9 | 8 | 1 | 11 | 19 | 0 | **Defer** — Sensitive FL-24 lock ordering |
| 21 | `backend/src/admin/org-units/org-units.service.ts` | 787 | 26,123 | 8 | 0 | 0 | 16 | 4 | 0 | **Defer** — Cohesive OrgUnit tree mutations |
| 22 | `frontend/components/admin/assessments/AssessmentEditDrawer.tsx` | 765 | 25,642 | 11 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 |
| 23 | `frontend/hooks/useCourseLessonPlayer.ts` | 760 | 22,938 | 4 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 |
| 24 | `frontend/lib/api.ts` | 746 | 19,237 | 23 | 0 | 0 | 0 | 0 | 0 | **Low** — Wave B1 (import cycle check) |
| 25 | `backend/src/admin/courses/chapter-import.service.ts` | 728 | 21,428 | 5 | 0 | 0 | 6 | 0 | 0 | **Defer** — Bounded import pipeline |
| 26 | `backend/src/admin/assignments/admin-enrollments.service.ts` | 726 | 22,960 | 2 | 1 | 3 | 15 | 2 | 0 | **Defer** — Bounded admin enrollment ops |
| 27 | `frontend/components/courses/course-detail-content.tsx` | 721 | 28,084 | 20 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 |
| 28 | `backend/src/admin/assessments/question-import.service.ts` | 719 | 20,396 | 4 | 0 | 0 | 3 | 0 | 0 | **Defer** — Bounded import pipeline |
| 29 | `frontend/components/admin/assessments/QuestionImportClient.tsx` | 713 | 25,922 | 8 | 0 | 0 | 0 | 0 | 0 | **Defer** — Bounded import UI |
| 30 | `frontend/components/learner/CertificatesCenterView.tsx` | 701 | 28,721 | 12 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 (dedup w/ mobile) |
| 31 | `backend/src/admin/media/storage-inventory.service.ts` | 694 | 21,424 | 2 | 0 | 0 | 0 | 0 | 2 | **Defer** — Read-only storage scanner |
| 32 | `frontend/components/learner/assessment/useExamSession.ts` | 691 | 20,478 | 3 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 |
| 33 | `frontend/components/learner/mobile/CertificatesCenterView.tsx` | 661 | 26,826 | 4 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 (shared hook) |
| 34 | `backend/src/admin/assessments/assessments.service.ts` | 654 | 22,193 | 13 | 2 | 0 | 7 | 2 | 0 | **Defer** — Cohesive assessment CRUD |
| 35 | `frontend/components/admin/overview/LearningReportsPanel.tsx` | 651 | 19,824 | 8 | 0 | 0 | 0 | 0 | 0 | **Low-Medium** — Wave B2 |
| 36 | `frontend/components/admin/courses/AssignmentPreviewPanel.tsx` | 637 | 25,484 | 3 | 0 | 0 | 0 | 0 | 0 | **Defer** — Cohesive preview panel |
| 37 | `frontend/components/admin/courses/builder/AssessmentsLinkTab.tsx` | 637 | 23,974 | 8 | 0 | 0 | 0 | 0 | 0 | **Defer** — Cohesive builder tab |
| 38 | `frontend/components/admin/shared/AdminRichTextEditor.tsx` | 637 | 20,898 | 7 | 0 | 0 | 0 | 0 | 0 | **Defer** — Tiptap wrapper |
| 39 | `frontend/components/learner/RegistrationCenterView.tsx` | 637 | 25,796 | 15 | 0 | 0 | 0 | 0 | 0 | **Defer** — Cohesive registration view |
| 40 | `frontend/components/admin/courses/builder/BatchChaptersModal.tsx` | 635 | 23,680 | 5 | 0 | 0 | 0 | 0 | 0 | **Defer** — Cohesive modal |
| 41 | `frontend/components/admin/assessments/AssessmentAssignmentsTab.tsx` | 634 | 26,839 | 4 | 0 | 0 | 0 | 0 | 0 | **Defer** — Cohesive tab |
| 42 | `frontend/components/courses/CourseSurveyDialog.tsx` | 632 | 25,102 | 6 | 0 | 0 | 0 | 0 | 0 | **Defer** — Cohesive survey dialog |
| 43 | `frontend/app/profile/page.tsx` | 627 | 23,485 | 11 | 0 | 0 | 0 | 0 | 3 | **Defer** — Profile page |
| 44 | `backend/src/admin/enterprise-users/enterprise-users.service.ts` | 624 | 20,366 | 15 | 0 | 0 | 22 | 2 | 0 | **Defer** — Cohesive user admin |
| 45 | `frontend/components/admin/courses/builder/homework/HomeworkReviewDrawer.tsx` | 624 | 23,586 | 6 | 0 | 0 | 0 | 0 | 0 | **Defer** — Cohesive review drawer |
| 46 | `backend/src/progress/certificate-snapshot.service.ts` | 607 | 19,496 | 3 | 0 | 0 | 4 | 0 | 2 | **Medium** — Wave B6 |

---

## 4. Explicit TypeScript `any` Nodes (25 Total, Non-AI)

All 25 `AnyKeyword` nodes are confined to 10 backend files (0 in frontend, 0 in AI):
- `backend/src/admin/admin.service.ts:1092` (1)
- `backend/src/auth/{auth.service.ts:38,71, jwt.strategy.ts:17, local-auth.guard.ts:12,13,15, local.strategy.ts:13(x2)}` (8)
- `backend/src/courses/{courses.controller.ts:25,42, courses.service.ts:34,407}` (4)
- `backend/src/lessons/{lessons.controller.ts:24,52, lessons.service.ts:27,215}` (4)
- `backend/src/organizations/{legacy-access.interceptor.ts:68,175(x2), notifications.service.ts:116, training-policy.ts:13, training.service.ts:100,136}` (7)
- `backend/src/users/users.controller.ts:62` (1)

*Disposition:* Do not alter NestJS decorator metadata, `PassportStrategy` signatures, or `LegacyAccessInterceptor` request/response typing without dedicated contract tests. Narrowing `admin.service.ts:1092` and `training-policy.ts:13` may be considered only with explicit type-contract verification.
