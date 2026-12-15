# FL-10 — Audit & Implementation Plan: Certificate Issuance, Approval, Access and Rendering

- **Baseline FL-09 commit**: `241a9666a2e8fd28b090b9b6fb46b37aa271eed7`
- **Branch**: `fix/fl-10-certificate-issuance-approval`
- **Runtime**: Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`
- **Status**: `COMPLETED — READY FOR MERGE` (`D10-01`–`D10-04` implemented & verified; `D10-05` completed as design-only spec with no FL-10 schema migration).

---

## 1. Confirmed Findings & Implemented Fixes

| ID | Severity | Status | CERT IDs | Summary |
| --- | --- | --- | --- | --- |
| `FL10-01` | 🔴 High | CONFIRMED · FIXED | CERT-01, CERT-07, CERT-12, CERT-15 | Learner `GET /enrollments/:courseId/certificate` and `/dashboard/certificates` exposed `PENDING`/`REJECTED` course certificates as issued/downloadable. |
| `FL10-02` | 🟠 High | CONFIRMED · FIXED | CERT-03, CERT-12, CERT-13 | Historical `APPROVED` certificates for `ARCHIVED` courses failed with `404` in `LegacyAccessInterceptor` and `frontend/components/courses/certificate.tsx` (`fetchCourseById`). |
| `FL10-03` | 🟠 High | CONFIRMED · FIXED | CERT-06, CERT-08, CERT-09, CERT-11 | `CertificatesAdminService.review` did not lock the `Certificate` row (`FOR UPDATE`), did not revalidate Team Center scope or Admin RBAC permission inside the transaction after lock acquisition, and skipped `AuditLog` on Admin Console reviews. |
| `FL10-04` | 🟠 High | CONFIRMED · FIXED | CERT-08, CERT-10 | Non-self-review was only enforced in Team Center (`enforceNonSelfReview: true`), allowing an Admin Console reviewer with `certificate:create` to approve/reject their own `PENDING` certificate. |
| `FL10-05` | 🟡 Medium | CONFIRMED · FIXED | CERT-01, CERT-08, CERT-09, CERT-12 | `LearnerCertificatesService.getFile` hardcoded `actor.role !== 'admin'`, denying RBAC `certificate:view` users and in-scope Team Center managers; missing `Cache-Control: private, no-store` on certificate file/enrollment endpoints. |
| `FL10-06` | 🟡 Medium | CONFIRMED · FIXED | CERT-14 | `CertificatesAdminService.preview` ignored `Course.certificateTemplateId` and always loaded the global default template. |
| `FL10-07` | 🟡 Medium | CONFIRMED · FIXED | CERT-11, CERT-17 | `CertificateApprovalsPanel` kept dialog open on `409` and `TeamCertificateDialog` / `CertificateApprovalsPanel` did not surface `ambiguousOutcome` on timeout/network errors. |
| `FL10-08` | 🟡 Medium | CONFIRMED · FIXED | CERT-16, CERT-17 | `frontend/components/courses/certificate.tsx` re-fetched on token refresh, lacked `document.fonts.ready` + account-switch guard during PNG encoding, had unsafe filename slugging for non-ASCII titles, and used mismatched green print fallback colors. |
| `FL10-09` | 🟢 Low | CONFIRMED · FIXED | CERT-18 | Organization certificate loading skeleton (`frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx`) used `p-10` and fixed `w-40`/`w-56` skeletons without `max-w-full`, risking overflow at `320px`. |

### Finding Details

#### `FL10-01` — Learner Course Certificate Access & Action Gating (`PENDING`/`REJECTED` Exposure)
- **CERT IDs**: CERT-01, CERT-07, CERT-12, CERT-15
- **Files**: `backend/src/enrollments/enrollments.service.ts:251-277`, `frontend/components/courses/certificate.tsx`, `frontend/components/learner/CertificatesCenterView.tsx`, `frontend/components/learner/mobile/CertificatesCenterView.tsx`
- **Root cause**: `EnrollmentsService.certificate` queried `certificate.findFirst({ where: { organizationId: 'default-academic', userId, courseId } })` without filtering `source: 'COURSE'` or `approvalStatus: 'APPROVED'`. Desktop and mobile `CertificatesCenterView` also rendered the `/courses/:id/certificate` CTA for all `COURSE` certificates regardless of `approvalStatus`.
- **Reproduction**: Complete a course when `autoIssueCertificates = false` (creates `PENDING` certificate) and call `GET /enrollments/:courseId/certificate`.
- **Actual vs Expected**: Returned `200` with the `PENDING` record; expected `404` until `APPROVED` and UI status badge + hidden issued-certificate CTA for `PENDING`/`REJECTED`.
- **Impact**: Learners could view/export unapproved or rejected certificates as issued credentials.
- **Fix**: Filter `source: 'COURSE', approvalStatus: 'APPROVED'` in `EnrollmentsService.certificate`, defensively check `record.approvalStatus === 'APPROVED'` in `certificate.tsx`, and gate the CTA + display status badges on non-`APPROVED` course cards in both desktop and mobile `CertificatesCenterView`.
- **Verification**: Real PostgreSQL (`certificates-fl10.verify.cjs`: `PENDING` -> `404`, `APPROVED` -> `200`). Frontend `tsc --noEmit` & `next build` PASS; browser UI check chưa kiểm chứng.

#### `FL10-02` — Historical `APPROVED` Certificate Inaccessible After Course `ARCHIVED`
- **CERT IDs**: CERT-03, CERT-12, CERT-13
- **Files**: `backend/src/organizations/legacy-access.interceptor.ts:70-89`, `backend/src/enrollments/enrollments.service.ts:268-277`, `frontend/components/courses/certificate.tsx`
- **Root cause**: `LegacyAccessInterceptor` applied `visibleLearningCourse(userId)` (which requires `status: 'PUBLISHED'`) to `GET /enrollments/:courseId/certificate`, and `certificate.tsx` called `fetchCourseById` (which returns `404` for `ARCHIVED` courses).
- **Reproduction**: Issue an `APPROVED` certificate for a `PUBLISHED` course, archive the course (`status = 'ARCHIVED'`), and request `GET /enrollments/:courseId/certificate`.
- **Actual vs Expected**: Returned `404 Course not found`; expected `200` preserving historical certificate access.
- **Impact**: Learners lost access to legitimately earned certificates when courses were retired/archived.
- **Fix**: Allow `GET /enrollments/:courseId/certificate` in `LegacyAccessInterceptor` to match `{ id: courseId, organizationId: 'default-academic' }` (preserving workspace isolation while `EnrollmentsService.certificate` enforces `userId` + `APPROVED`), return `instructorName` from `EnrollmentsService.certificate`, and remove `fetchCourseById` from `certificate.tsx`.
- **Verification**: Real PostgreSQL (`certificates-fl10.verify.cjs`: `ARCHIVED` course returns `200` with `courseTitle` & `instructorName`).

#### `FL10-03` — Review Transaction Locking, Live Scope/Permission Revalidation & Admin AuditLog
- **CERT IDs**: CERT-06, CERT-08, CERT-09, CERT-11
- **Files**: `backend/src/admin/certificates/certificates-admin.service.ts:16-244`, `backend/src/team-center/team-center.controller.ts:160-171`
- **Root cause**: `CertificatesAdminService.review` did not lock the `Certificate` row (`FOR UPDATE`), relied on pre-transaction `req.managedOrgUnitIds` / `PermissionsGuard` checks that could become stale while waiting on `TenantConfig` lock, and only wrote `AuditLog` when `actor` was loaded (Team Center only).
- **Reproduction**: Hold `TenantConfig` lock, revoke `OrgUnit.managerUserId` or `certificate:create` role permission, and submit a concurrent review.
- **Actual vs Expected**: Stale pre-transaction authorization could succeed after revocation; Admin Console reviews left no `AuditLog`.
- **Fix**: Acquire `SELECT "id" FROM "Certificate" WHERE "id" = $1 FOR UPDATE` inside `rbac.mutate`, recompute `managedOrgUnitIds` + `requestedOrgUnitId` subtree (Team Center) or `hasPermission(actor, 'certificate', 'create')` (Admin Console) inside the transaction, and write `AuditLog` (`CERTIFICATE_APPROVE` / `CERTIFICATE_REJECT` with `channel`) for both channels.
- **Verification**: Real PostgreSQL (`certificates-fl10.verify.cjs`: concurrent approve vs reject returns `[200/201, 409]` with 1 `AuditLog`; lock-wait scope revocation returns `403`; permission revocation returns `403`; Admin review creates `AuditLog`).

#### `FL10-04` — Self-Approval Prevention Across All Review Entry Points
- **CERT IDs**: CERT-08, CERT-10
- **Files**: `backend/src/admin/certificates/certificates-admin.service.ts:224-228`, `backend/src/admin/certificates/certificates-admin.controller.ts:45-50`, `frontend/components/admin/certificates/CertificateApprovalsPanel.tsx`, `frontend/types/admin-settings.ts`
- **Root cause**: `CertificatesAdminService.review` only blocked self-review when `scope?.enforceNonSelfReview` was true (Team Center), allowing Admin Console reviewers to approve their own `PENDING` certificates.
- **Actual vs Expected**: Admin Console allowed self-approval; expected `403` across all review entry points and disabled/hidden review actions in Admin UI when `isSelf === true`.
- **Fix**: Unconditionally enforce `certificate.userId === actorId` -> `403 ForbiddenException` in `CertificatesAdminService.review`, return `isSelf` from `list()` for Admin Console, and show `t.teamCenter.cannotSelfReview` instead of Approve/Reject buttons in `CertificateApprovalsPanel`.
- **Verification**: Real PostgreSQL (`certificates-fl10.verify.cjs`: Admin self-approve and self-reject both return `403`).

#### `FL10-05` — External Certificate File Authorization & Private Cache Headers
- **CERT IDs**: CERT-01, CERT-08, CERT-09, CERT-12
- **Files**: `backend/src/learner/learner-certificates.service.ts:199-245`, `backend/src/learner/learner-dashboard.controller.ts:156-169`, `backend/src/learner/learner.module.ts`, `backend/src/enrollments/enrollments.controller.ts:34-36`
- **Root cause**: `getFile` checked `actor.role !== 'admin'` (hardcoded role name), blocking RBAC `certificate:view` reviewers and in-scope Team Center managers, and file/enrollment certificate responses lacked `Cache-Control: private, no-store`.
- **Fix**: Inject `RbacService` into `LearnerCertificatesService`, authorize `cert.userId === actor.id || (rbacActor.active && isAdmin(rbacActor)) || (cert.user.orgUnitId && managedOrgUnitIds.includes(cert.user.orgUnitId))` (removing the unrestricted `certificate:view` bypass per `D10-01`), and set `Cache-Control: private, no-store` on both endpoints.
- **Verification**: Real PostgreSQL (`certificates-fl10.verify.cjs`: unrelated learner `403`, empty-scope/out-of-scope RBAC `403`, owner `200`, in-scope manager `200`, System Admin `200`, `Cache-Control: private, no-store` verified).

#### `FL10-06` — Course-Specific Certificate Template Resolution in Preview
- **CERT IDs**: CERT-14
- **Files**: `backend/src/admin/certificates/certificates-admin.service.ts:140-160`
- **Root cause**: `preview()` always queried `certificateTemplate.findFirst({ where: { isDefault: true, status: 'ACTIVE' } })`, ignoring `Course.certificateTemplateId`.
- **Fix**: Select `certificateTemplateId` on `course` and resolve that template first, falling back to the active default template.
- **Verification**: Real PostgreSQL (`certificates-fl10.verify.cjs`: preview returns `courseTpl.id`).

#### `FL10-07` — Stale Conflict & Ambiguous Timeout Handling in Review Dialogs
- **CERT IDs**: CERT-11, CERT-17
- **Files**: `frontend/components/admin/certificates/CertificateApprovalsPanel.tsx`, `frontend/components/team-center/team-certificate-dialog.tsx`
- **Fix**: Close the Admin review dialog on `409` while reloading the list, and show `t.common.loading.ambiguousOutcome` + reload (without auto-retry) on `timeout`/`network` errors in both Admin and Team Center dialogs.
- **Verification**: Frontend `eslint`, `tsc --noEmit`, `next build` PASS; Playwright `fl10-certificates.spec.ts` PASS (`409` closes dialog, network abort triggers `ambiguousOutcome` toast and reloads).

#### `FL10-08` — Course Certificate Request Lifecycle, PNG Export & Print Fallback
- **CERT IDs**: CERT-16, CERT-17
- **Files**: `frontend/components/courses/certificate.tsx`, `frontend/lib/api.ts:553-570`
- **Fix**: Key loading on `sessionUserId:courseId` using a ref for `token` (prevents reset on same-account token refresh while clearing state on account/course switch), await `document.fonts.ready` before `html2canvas`, verify `activeKeyRef.current === exportKey` before `downloadBlob`, normalize/sanitize download filename with `certificate-${slug || courseId}.png` fallback, and align print fallback CSS to Ocean Blue `cert` palette.
- **Verification**: Frontend `eslint`, `tsc --noEmit`, `next build` PASS; Playwright `fl10-certificates.spec.ts` PASS (real `html2canvas` PNG download `certificate-course-one.png`, simulated `toBlob` failure cleanup + print fallback, B10 slow-course switch).

#### `FL10-09` — Organization Certificate 320px Loading Skeleton
- **CERT IDs**: CERT-18
- **Files**: `frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx:117-126`
- **Fix**: Change `p-10` to `p-6 sm:p-10` and add `max-w-full` to all fixed-width `Skeleton` elements (`w-40`, `w-80`, `w-56`, `w-72`).
- **Verification**: Frontend `tsc --noEmit` & `next build` PASS; Playwright `fl10-certificates.spec.ts` PASS (`320x640` loading state `scrollWidth <= clientWidth`).

---

## 2. Verified As-Is / Already Fixed Items

- **CERT-02 / CERT-03 (`B-024`)**: `CourseCompletionService.evaluateCourseCompletion` and `reconcileEnrollment` enforce 100% lessons (`totalLessons > 0 && completedLessons >= totalLessons`), 100% required `PUBLISHED` homework `APPROVED` (when `homeworkEnabled`), and 100% required `PUBLISHED` assessments `PASSED`, while keeping course completion independent of `certificationEnabled`.
- **CERT-06 (FL-06–FL-08 concurrency)**: `reconcileEnrollment` acquires `SELECT "id" FROM "Enrollment" WHERE "id" = $1 FOR UPDATE` and inserts `id: "academic-${enrollment.id}"` via `createMany(..., skipDuplicates: true)`, preventing duplicates and preserving existing approval status.
- **CERT-14 (Template validation & media)**: `validateCertificateConfig` validates element bounds, colors, fonts, alignment, `displayUrl` (`https://` or `/images/...`), and rejects invalid payloads (`400`).

---

## 3. Approved Business Decisions (`D10-01`–`D10-04` Implemented; `D10-05` Design-Only)

| ID | Topic | Approved Decision & Implementation |
| --- | --- | --- |
| `D10-01` | Scoped Certificate Administration | **APPROVED & IMPLEMENTED**: Only `Role.isSystemAdmin` has global learner-certificate access within `default-academic`. Non-System-Admin Admin Console actors require `certificate` RBAC permission + active academic membership + non-empty `managedOrgUnitIds` (including descendants), revalidated after acquiring locks; unrestricted `certificate:view` file bypass removed (`CertificatesAdminService`, `LearnerCertificatesService.getFile`). Settings/templates remain separate. |
| `D10-02` | Absolute Non-Self-Review | **APPROVED & IMPLEMENTED**: Unconditional non-self-review (`certificate.userId === actorId` -> `403`) for all human reviewers including `Role.isSystemAdmin` across both Admin Console and Team Center. |
| `D10-03` | Historical Access When Certification Is Disabled | **APPROVED & IMPLEMENTED**: `EnrollmentsService.certificate`, `LearnerDashboardService`, and `LearnerCatalogService` allow owners to view/download/print existing `APPROVED` `COURSE` certificates even when `certificationEnabled=false` or academic `certifications` module is disabled, while blocking new issuance and blocking manual approval of `PENDING` `COURSE` certificates (`409`). |
| `D10-04` | Revalidate Course Completion Before Manual Approval | **APPROVED & IMPLEMENTED**: Approving a `PENDING` `COURSE` certificate acquires `TenantConfig` → `Enrollment` → `Certificate` locks (`FOR UPDATE`) and re-evaluates `CourseCompletionService.evaluateCourseCompletion`, `Course.status === 'PUBLISHED'`, `certificationEnabled`, and `'certifications'` module; returns `409` on failure without AuditLog, allows later approval once eligible, and skips completion checks for `REJECTED` or `EXTERNAL` certificates. |
| `D10-05` | Separate Certificate Snapshot Design | **APPROVED — DESIGN ONLY (no FL-10 migration/implementation)**: Created [2026-12-15-certificate-snapshot-design.md](superpowers/specs/2026-12-15-certificate-snapshot-design.md) covering `private, no-store` asset serving, live auth/scope revalidation, pre-transaction staging & orphan cleanup, referential asset protection, `renderContractVersion` + pinned fonts, content vs pixel-identical distinction, fail-closed missing-asset handling, and SSRF/MIME/size ingestion controls. Separately in FL-10, `EXTERNAL` `issuedAt` preservation during approval (`issuedAt` overwritten only for `COURSE`) is implemented. |

---

## 4. Canonical Reference Tables

### Table 1 — Completion and Certificate Issuance Eligibility (Academic `default-academic`)

| Condition | Course Completion (`evaluateCourseCompletion`) | New Certificate Creation (`reconcileEnrollment`) |
| --- | --- | --- |
| `Course.status !== 'PUBLISHED'` | Ineligible (`COURSE_NOT_FOUND`) | Blocked |
| `Enrollment.status !== 'ACTIVE'` or inactive user/membership | Ineligible | Blocked |
| `totalLessons === 0` (even if `progress === 100`) | Ineligible (`LESSONS_INCOMPLETE`) | Blocked |
| `completedLessons < totalLessons` | Ineligible (`LESSONS_INCOMPLETE`) | Blocked |
| Required `PUBLISHED` homework not `APPROVED` (when `homeworkEnabled`) | Ineligible (`HOMEWORK_INCOMPLETE`) | Blocked |
| Required `PUBLISHED` assessment not `PASSED` | Ineligible (`ASSESSMENTS_INCOMPLETE`) | Blocked |
| `Course.certificationEnabled === false` | **Eligible** | Blocked (no new cert) |
| `Organization.modules` lacks `'certifications'` | **Eligible** | Blocked (no new cert) |
| All gates met + `certificationEnabled` + `'certifications'` module | **Eligible** | `APPROVED` (`autoIssue=true`) or `PENDING` (`autoIssue=false`) |

### Table 2 — Certificate Sources and Uniqueness Identities

| Source | Workspace | Primary Identity / Uniqueness | Creation Path |
| --- | --- | --- | --- |
| `COURSE` (Academic) | `default-academic` | Deterministic `id = "academic-" + enrollment.id` + `skipDuplicates` | `CourseCompletionService.reconcileEnrollment` |
| `EXTERNAL` (Academic) | `default-academic` | UUID `id` | `LearnerCertificatesService.createExternal` |
| `COURSE` (Legacy Org) | Private `Organization` | `cycleId` (`@unique` on `Certificate`) | `TrainingService.finish` |

### Table 3 — Certificate Approval State Transitions

| From | To | Trigger | Side Effects |
| --- | --- | --- | --- |
| (none) | `APPROVED` | `reconcileEnrollment` (`autoIssue=true`) | `issuedAt = now()`, `skipDuplicates: true` |
| (none) | `PENDING` | `reconcileEnrollment` (`autoIssue=false`) or `createExternal` | `issuedAt = null` (course) or form `issuedAt` (external) |
| `PENDING` | `APPROVED` | Admin or Team Center `approve` | `approvedById`, `reviewedAt = now()`, `reviewNote`, `issuedAt = now()` for `COURSE` (preserves original `issuedAt` for `EXTERNAL`), `AuditLog` |
| `PENDING` | `REJECTED` | Admin or Team Center `reject` | `approvedById`, `reviewedAt`, `reviewNote`, `AuditLog` |
| `APPROVED` / `REJECTED` | Any | Any review call | `409 Conflict` (immutable; no reopening/revocation) |

### Table 4 — Admin and Team Center Authorization

| Capability | Admin Console | Team Center |
| --- | --- | --- |
| Settings & Templates (`GET`/`POST`/`PATCH`/`DELETE`) | `certificate:view` / `create` / `delete` | Not exposed |
| List & Preview Certificates | `certificate:view` + (`isSystemAdmin` global OR non-empty `managedOrgUnitIds`) | `TeamManagerGuard` (`managedOrgUnitIds` non-empty) + subtree filter |
| Approve / Reject Certificate | `certificate:create` + (`isSystemAdmin` OR `managedOrgUnitIds`) + `D10-04` completion check + `AuditLog` | `TeamManagerGuard` + live `managedOrgUnitIds` + `D10-04` completion check + active learner membership + `AuditLog` |
| External Certificate File (`GET /learner/certificates/:id/file`) | Owner OR `isSystemAdmin` OR in-scope `managedOrgUnitIds` | In-scope `managedOrgUnitIds` |

### Table 5 — Self-Approval Rules

| Channel | API Behavior (`certificate.userId === actorId`) | UI Behavior |
| --- | --- | --- |
| Team Center | `403 Forbidden` | `canReview = false`, `isSelf = true`, shows `cannotSelfReview` |
| Admin Console | `403 Forbidden` | `isSelf = true`, hides Approve/Reject, shows `cannotSelfReview` |

### Table 6 — Learner Certificate Visibility by Status

| Status | `GET /enrollments/:courseId/certificate` | `GET /learner/certificates` | `/dashboard/certificates` Card |
| --- | --- | --- | --- |
| `APPROVED` | `200` (`Cache-Control: private, no-store`, works for `ARCHIVED` courses) | Listed | `COURSE`: link to `/courses/:id/certificate`; `EXTERNAL`: view file |
| `PENDING` | `404` | Listed | `COURSE`: `PENDING` badge, no issued CTA; `EXTERNAL`: view file + delete |
| `REJECTED` | `404` | Listed | `COURSE`: `REJECTED` badge + `reviewNote`, no issued CTA; `EXTERNAL`: view file + delete |

### Table 7 — Historical Data and Template Behavior

| Event | Persisted Record Impact | Visual Rendering Impact |
| --- | --- | --- |
| Course `ARCHIVED` | Preserved | Accessible via `/enrollments/:courseId/certificate` (`FL10-02`) |
| Homework reopened / config changed | Preserved (no auto-revocation) | Unchanged |
| `Course.certificateTemplateId` set | Unchanged | Admin/Team preview uses course template (`FL10-06`), fallback to default `ACTIVE` |
| Learner `firstName`/`lastName` or `OrgUnit` renamed | Persisted `courseTitle`/`issuedAt` unchanged | Preview reflects current profile/org unit (`D10-05`) |

### Table 8 — Reconciliation and Review Transaction Locking

| Operation | Lock Order | Concurrency Guarantee |
| --- | --- | --- |
| `reconcileEnrollment` | `Enrollment` (`FOR UPDATE`) -> read/eval -> `Certificate.createMany(..., skipDuplicates: true)` | At most 1 `academic-${enrollmentId}` cert; never overwrites existing status |
| `CertificatesAdminService.review` | `TenantConfig` (`FOR UPDATE` via `rbac.mutate`) -> `Enrollment` (`FOR UPDATE` for `COURSE`) -> `Certificate` (`FOR UPDATE`) -> live auth/scope + `D10-04` completion check -> `update` + `AuditLog` | Compatible with `HomeworkService.reopenSubmission` (`Enrollment` -> `Certificate`); conflicting reviews serialize (`200`/`201` then `409`); revoked scope/permission fails `403`; stale eligibility fails `409` |
