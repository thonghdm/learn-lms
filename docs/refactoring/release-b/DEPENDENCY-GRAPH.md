# Release B — Dependency Graph, Import Cycle & Transaction Map (Phase B0-D)

---

## 1. Runtime Import Cycle Investigation

### Current Cycle
`frontend/lib/auth-client.ts` → `frontend/lib/team-center.ts` → `frontend/lib/api.ts` → `frontend/lib/auth-client.ts`

### Root Cause
1. `api.ts` imports `{ handleUnauthorizedResponse, resolveAccessToken }` from `./auth-client` for its Axios request/response interceptors.
2. `team-center.ts` imports `api` from `./api` to call `/team-center/*` endpoints, and also defines a module-level `navScope` cache (`clearTeamNavScopeCache`, `fetchTeamNavScope`).
3. `auth-client.ts` imports `{ clearTeamNavScopeCache }` from `./team-center` solely to reset `navScope` inside `clearClientAuthState()`.

### Runtime Impact Assessment
- **Auth initialization:** `auth-client.ts` only calls `clearTeamNavScopeCache()` inside `clearClientAuthState()` (on sign-out / 401), not at module top-level. However, `team-center.ts` evaluates `api` at import time, and `api.ts` evaluates `axios.create(...)` and attaches interceptors at import time, creating fragile evaluation-order coupling if any module-level code in `auth-client.ts` or `team-center.ts` is ever added.
- **Type-only fix sufficient?** No — `clearTeamNavScopeCache()` is a runtime function call.

### Resolved in Wave B1 (0 Runtime Cycles)
Extracted zero-dependency leaf module `frontend/lib/team-nav-scope-cache.ts` (with only `import type { TeamScopeSummary } from '@/types/team-center'`):
- `auth-client.ts` → `./team-nav-scope-cache` (`clearTeamNavScopeCache`)
- `team-center.ts` → `./team-nav-scope-cache` (`clearTeamNavScopeCache`, `getOrFetchTeamNavScope`; re-exports `clearTeamNavScopeCache` for backward compatibility)
- `api.ts` → `./auth-client`

```mermaid
flowchart LR
  TC[team-center.ts] --> API[api.ts]
  API --> AC[auth-client.ts]
  AC --> CACHE[team-nav-scope-cache.ts]
  TC --> CACHE
```
Result: **0 runtime import cycles** across `746` scanned files (`backend/src` + `frontend`), with zero changes to BFF auth, `jti` revocation, account switching, or SSE.

---

## 2. Proposed Dependency Direction (Release B Target)

```mermaid
flowchart TD
  Controllers[Controllers & Workers] --> Facades[Domain Service Facades]
  Facades --> Orchestrators[TX-Scoped Orchestrators / Executors]
  Orchestrators --> PurePolicy[Pure Domain Policies & Planners]
  Orchestrators --> Prisma[(PrismaService / Tx)]
  PurePolicy --> Types[Domain Types & Constants]
```

**Rules:**
1. Pure domain policies (`assignment-batch-planner.ts`, `satisfaction-cohort-grouping.ts`, `assessment-visibility-policy.ts`, `homework-review-policy.ts`, `certificate-snapshot-payload.ts`) MUST NOT import `PrismaService`, `@nestjs/common` DI, `node:fs`, or network clients.
2. Transaction-scoped helpers accept `tx: Prisma.TransactionClient` (or `Db`) as their first parameter and NEVER start nested `$transaction` calls.
3. No new barrels (`index.ts`), no `forwardRef()`, and no speculative repository/adapter interfaces.

---

## 3. Transaction & Lock Ownership Map (Preserved Invariants)

| Domain | Transaction Owner | Isolation / Timeout | Canonical Lock Order (Unchanged) |
|---|---|---|---|
| **Admin Mutations (FL-14/15/16/17)** | `RbacService.mutateAcademic()` | Default (`20s` / `3s` PATCH) | `TenantConfig FOR UPDATE` → Entity (`Course` / `LearningProgram` / `CourseAssignmentRule`) `FOR UPDATE` |
| **Assignment Operation Admission** | `AssignmentOperationsService.create*Operation` | Default | `TenantConfig FOR UPDATE` → `CourseAssignmentRule FOR UPDATE` → `AssignmentChangePreview FOR UPDATE` → `AssignmentOperation` insert |
| **Assignment Worker Batch** | `AssignmentOperationsService.processOperationBatch` (delegates to `assignment-batch-executor.ts`) | Default | `AssignmentOperation FOR UPDATE` → `User (actor) FOR SHARE` → `Enrollment (ORDER BY userId, courseId) FOR UPDATE` → `OfflineSession (ORDER BY id ASC) FOR UPDATE` (NO `TenantConfig FOR UPDATE`) |
| **Assignment Finalization** | `finalizeOperationInTx` (in `assignment-operation-lifecycle.ts`) | Default | `AssignmentOperation FOR UPDATE` → `CourseAssignmentRule FOR UPDATE` → `User`/`Membership`/`UserRole`/`Role FOR SHARE` |
| **HR Reconciliation** | `EnrollmentTargetsService.reconcileAutoEnrollForUser` | `5s` (11 retries on `55P03`) | `TenantConfig FOR SHARE` → `AssignmentReconciliationRequest FOR UPDATE` → `CourseAssignmentRule FOR SHARE` → `Enrollment` |
| **Homework Lifecycle** | `HomeworkService` (7 `$transaction` sites) | Default | `HomeworkAssignment` / `HomeworkSubmission` / `OperationIdempotency` → `Enrollment` (post-commit file unlink with `COMMIT_OUTCOME_UNCERTAIN` guard) |
| **Learner Assessment** | `LearnerWorkService` (3 `$transaction` sites) | Default | `AssessmentTimer` / `AssessmentAttempt` → `CourseCompletionService.reconcileEnrollmentByUserCourse` |
| **Reports & CSV Export** | `ReportDataService.report` | `RepeatableRead` (`timeout: 30_000` for CSV) | Read-only snapshot; scope resolved prior to export and re-checked post-lock |
| **Certificates & Snapshots** | `CourseCompletionService` / `CertificatesAdminService` -> `CertificateSnapshotService.createSnapshotInTx` | Default | `TenantConfig` → `Enrollment` → `Certificate FOR UPDATE` (asset HTTP/FS staging strictly BEFORE transaction) |
| **Offline Attendance (FL-24/25)** | `OfflineSessionsService` / `LearnerAttendanceService` | Default | `Enrollment FOR SHARE` → `OfflineSession FOR UPDATE`; `TX1` (`OfflineSession`) then `TX2` (`Enrollment FOR UPDATE`) |

---

## 4. Cross-Module Duplication Audit & Equivalence Decisions

| Pattern | Occurrences | Semantically Equivalent? | Release B Disposition |
|---|---|---|---|
| `canonicalizeEditPayload`, `sortedStringList`, `resolveRuleContent` | `assignment-operations.service.ts` (L4226) & `assignment-preview.service.ts` (L706) | **Yes** — identical rule target/policy/date canonicalization | **Consolidate** into `assignment-edit-canonicalizer.ts` (Wave B7A) |
| `CertificatesCenterView` state/fetch/upload/delete/lightbox | `CertificatesCenterView.tsx` & `mobile/CertificatesCenterView.tsx` | **Yes** for state/API/validation; **No** for JSX layout | **Consolidate hook** (`useCertificatesCenter.ts`, Wave B2); keep separate desktop/mobile views |
| `Asia/Ho_Chi_Minh` literal | `common/business-timezone.ts`, `admin-overview.service.ts` (6x), `activity-retention.service.ts`, `audit.service.ts`, `frontend/lib/business-timezone.ts` | **Yes** — all denote business reporting/retention timezone | **Consolidate** backend to `BUSINESS_TIMEZONE` in `common/business-timezone.ts` (Wave B1) |
| `'default-academic'` literal | 146 hits across 57 non-AI files | **Yes** for workspace ID; **Keep separate** from `TenantConfig.id = 'default'` | **Explicitly deferred from Wave B1**; consolidate incrementally to `ACADEMIC_ORGANIZATION_ID` in later waves after per-occurrence verification |
| `COURSE_ASSIGNMENT:` / `PROGRAM_ASSIGNMENT:` source keys | `enrollment-sources.ts` (`ruleSourceMeta`) vs `assignment-preview.service.ts` (inline) | **Yes** — identical `EnrollmentSource.sourceKey` format | **Consolidate** to `ruleSourceMeta` / `sourceKey` helpers in `enrollment-sources.ts` (Wave B7A) |
| `10 * 1024 * 1024` (10 MB) | 7 files (spreadsheets, external certs, snapshot assets, mobile/desktop cert views, question import) | **No** — distinct domain limits (spreadsheet vs cert vs snapshot) | **Keep domain-owned**; share only between desktop & mobile `CertificatesCenterView` via `useCertificatesCenter.ts` |
| `csvCell` | 18 hits across 8 files | Already centralized in `training-policy.ts` | **Keep** (`reportCsv` vs `submission-csv-rows` have distinct column/audit contracts) |
