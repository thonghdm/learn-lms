# FL-17 V2 — Business Contracts and Architecture

> **Scope:** Release 1 establishes the data foundation, business contracts, safe migration, and basic metadata editing (`note`, `dueAt`, `expectedRevision`) for `CourseAssignmentRule`. Destructive execution (Smart Revoke, Diff Preview UI, target/policy editing, rule deletion revoke) is **deferred to Release 2/3**.

## 1. Domain Model & Entity Relationships

```mermaid
erDiagram
  User ||--o{ Enrollment : has
  Course ||--o{ Enrollment : has
  CourseAssignmentRule ||--o{ Enrollment : "legacy primary link"
  Enrollment ||--o{ EnrollmentSource : "provenance grants"
  CourseAssignmentRule ||--o{ EnrollmentSource : "grants (SetNull on delete)"
  LearningProgram ||--o{ EnrollmentSource : "program context (SetNull)"
  EnrollmentRequest ||--o{ EnrollmentSource : "approval context (SetNull)"
  User ||--o{ Enrollment : "cancelledBy"

  Enrollment {
    string id PK
    string userId FK
    string courseId FK
    EnrollmentStatus status "ACTIVE | CANCELLED"
    EnrollmentCancellationReason cancellationReason "nullable"
    datetime cancelledAt "nullable"
    string cancelledById "nullable"
    datetime dueAt "effective min mandatory dueAt"
    string assignmentRuleId FK "legacy compatibility"
  }

  EnrollmentSource {
    string id PK
    string enrollmentId FK
    string organizationId "default-academic"
    EnrollmentSourceType sourceType
    EnrollmentSourceStatus status "ACTIVE | REVOKED"
    string sourceKey "canonical idempotency key"
    string assignmentRuleId FK "nullable, SetNull"
    string programId FK "nullable, SetNull"
    string enrollmentRequestId FK "nullable, SetNull"
    string grantedById "nullable"
    datetime grantedAt
    string revokedById "nullable"
    datetime revokedAt "nullable"
    string revokeReason "nullable"
  }

  CourseAssignmentRule {
    string id PK
    int revision "optimistic concurrency, default 1"
    datetime updatedAt
    string note
    datetime dueAt
  }
```

## 2. Business Contracts (BC01 – BC12)

### BC01 — Enrollment Source Provenance
- **Source Types (`EnrollmentSourceType`):**
  - `COURSE_ASSIGNMENT`: Granted by a direct `CourseAssignmentRule` (`courseId != null`, `policy = AUTO_ENROLL`). `sourceKey = "COURSE_ASSIGNMENT:<ruleId>"`.
  - `PROGRAM_ASSIGNMENT`: Granted by a program `CourseAssignmentRule` (`programId != null`, `policy = AUTO_ENROLL`). `sourceKey = "PROGRAM_ASSIGNMENT:<ruleId>"`.
  - `SELF_ENROLLMENT`: Learner self-enrolled on a `PUBLIC` course (directly or via open program registration). `sourceKey = "SELF_ENROLLMENT"`.
  - `APPROVAL_REQUEST`: Granted by an approved `EnrollmentRequest`. Program approval covers only PUBLIC courses actually granted. It does not manufacture self-enrollment. `sourceKey = "APPROVAL_REQUEST:<requestId>"`.
  - `ADMIN_MANUAL`: Explicit administrative enrollment (reserved for future explicit admin enroll/reactivate). `sourceKey = "ADMIN_MANUAL:<actorId|system>"`.
  - `MANUAL_RETENTION`: Explicitly retained access when the last assignment source is removed (reserved for Release 2 Smart Revoke). `sourceKey = "MANUAL_RETENTION:<ruleId|operationId>"`.
  - `LEGACY_UNKNOWN`: Conservative backfill for pre-V2 `ACTIVE` enrollments whose origin cannot be proven from existing records (including pre-V2 `ACTIVE` rows with `assignmentRuleId` via corrective migration `20261228100000_fl17_v2_harden_legacy_provenance`, preserving known rule references while preventing unsafe auto-revocation). `sourceKey = "LEGACY_UNKNOWN"`.
- **Release 1 Lifecycle Limitation (Tracking-Only):** In Release 1, `EnrollmentSource` is **append/upsert provenance tracking only** (Smart Revoke / source invalidation is deferred to Release 2). Therefore, an `EnrollmentSource.status = 'ACTIVE'` row is **not** standalone proof of valid current access. Runtime access remains gated by `Enrollment.status === 'ACTIVE'`, `User.active === true`, active `'default-academic'` `Membership`, and `Course.status === 'PUBLISHED'`. Release 2 Smart Revoke MUST verify rule existence (`assignmentRuleId IS NOT NULL`, `policy = 'AUTO_ENROLL'`), live audience membership and current published program coverage for assignment grants. For approvals verify the approved request, beneficiary and granted course. For self-enrollment verify the successful course grant and absence of later cancellation or revocation. Program context does not make an open registration a second grant. Uncertain historical grants require protection and review.
- **Uniqueness:** `@@unique([enrollmentId, sourceKey])` guarantees idempotency across repeated syncs, HR reconciliations, overlapping OrgUnits/roles, and retries.
- **Referential Integrity:** `assignmentRuleId`, `programId`, and `enrollmentRequestId` on `EnrollmentSource` use `onDelete: SetNull` so deleting a rule never erases historical provenance.

### BC02 — Mandatory Training Obligations and Deadlines
- FL-03 mandatory obligations come exclusively from live applicable AUTO_ENROLL rules. The learner's mandatory deadline is their earliest non-null date. An undated obligation still blocks cancellation.
- Enrollment.dueAt stores the earlier of that minimum and Enrollment.independentDueAt. The latter snapshots non-auto schedules at approval (B-005) and preserves identified standalone legacy dates. A schedule by itself grants no access. Approval creates APPROVAL_REQUEST. Later schedule edits do not rewrite prior approval snapshots. Historical dates already overwritten before migration cannot be inferred. Reconcile ambiguous imports from authoritative records before rollout.
- Recalculate active academic rows on admitted AUTO_ENROLL date edits, dated rule deletion, HR reconciliation for the affected user and changes to published program coverage. Metadata cannot create, cancel or reactivate an enrollment. Program grant processing and HR retain their existing authority.

### BC03 — Enrollment States and Cancellation Reasons
- `Enrollment.status`: `ACTIVE` | `CANCELLED`.
- `Enrollment.cancellationReason` (`EnrollmentCancellationReason?`):
  - `LEARNER_SELF`: Learner cancelled via `DELETE /enrollments/:courseId`.
  - `ADMIN_MANUAL`: Explicitly cancelled by an administrator (protected from auto-reactivation).
  - `SMART_REVOKE`: Revoked by Release 2 Smart Revoke (reserved).
  - `LEGACY_UNKNOWN`: Pre-V2 `CANCELLED` enrollment whose cancellation reason is unknown.
- **Protection Rule (Confirmed BC03/BC04):** An `ADMIN_MANUAL` cancellation (`status = 'CANCELLED'`, `cancellationReason = 'ADMIN_MANUAL'`) requires an explicit, authorized administrative reactivation action (deferred to Release 2; no unapproved reactivation endpoint is introduced in Release 1). Neither automatic synchronization (`syncRulePage`, `reconcileAutoEnrollForUser`, `reconcileGrants`, `AssignmentsService.create`, course/program publication or restoration) nor ordinary enrollment paths (`EnrollmentsService.enroll`, `applyProgramCourseRegistration`, `EnrollmentRequestsService.review`) may silently reactivate it. Direct self-enrollment and course request approval return `409 Conflict` when encountering an `ADMIN_MANUAL` cancellation. Pre-V2 `LEARNER_SELF` and `LEGACY_UNKNOWN` `CANCELLED` enrollments preserve existing `FL-03`/`FL-17` reactivation behavior.

### BC04 — Explicit Reactivation
- Reactivating an `ADMIN_MANUAL`-cancelled enrollment requires an explicit authorized action (deferred to Release 2) and preserves the same canonical `Enrollment.id` and historical `VideoProgress` / `AssessmentAttempt` / `HomeworkSubmission` / `Certificate`.
- Learner self-enrollment (`EnrollmentsService.enroll`) on a `PUBLIC` course continues to reactivate `LEARNER_SELF` / `LEGACY_UNKNOWN` `CANCELLED` enrollments, and rejects `ADMIN_MANUAL` with `409 Conflict`. Program registration (`applyProgramCourseRegistration`) skips `ADMIN_MANUAL`-cancelled courses via `NON_ADMIN_MANUAL_CANCELLED`.

### BC05 — Assignment Rule Lifecycle (Release 1)
- **Immutable identity:** `courseId`, `programId`, `organizationId` (`default-academic`), `targetType`, `orgUnitIds`, `roleIds`, `userIds`, `policy` CANNOT be changed via `PATCH /admin/course-assignments/:id`.
- **Release 1 editable fields:** `note` (trimmed string or `null`, max 10,000 chars), `dueAt` (ISO-8601 date string or `null`), accompanied by required `expectedRevision: number` (`>= 1`). Responses expose `revision`. Send ISO timestamps with offset. The DTO validates strict ISO dates and does not require an offset.
- **Concurrency:** Atomic `UPDATE "CourseAssignmentRule" SET ..., "revision" = "revision" + 1 WHERE "id" = $1 AND "revision" = $2`. Mismatch returns `409 Conflict` (`ASSIGNMENT_REVISION_CONFLICT`).

### BC06 — Preview Revision and Stale Detection (Design for Release 2)
- Future Diff Preview responses will bind `{ actorId, organizationId, ruleId, ruleRevision, requestedPatchHash, affectedPairs, sourceGrants, protectionCategories, effectiveDeadlines }`.
- Confirmation in Release 2 will recheck live grant validity, independent deadlines, protection outcomes and permission in a short admission transaction and return `409 PREVIEW_STALE` if `ruleRevision` or computed outcome diverges.

### BC07 — Smart Revoke Protection Categories (Design for Release 2)
- **Deferred execution.** Categories designed for Release 2 evaluation:
  - `COMPLETED_OR_CERTIFIED` (protected)
  - `IN_PROGRESS_LEARNING` (`VideoProgress`, `HomeworkSubmission`, `AssessmentAttempt`, `AssessmentTimer`)
  - `OFFLINE_REGISTERED_SEAT` (requires separate explicit confirmation per D17-V2-04; `CHECKED_IN`/`CHECKED_OUT`/signatures never deleted)
  - `OTHER_ACTIVE_SOURCE` (a different grant passes BC01 checks after applying the proposed change. ACTIVE alone is insufficient. LEGACY_UNKNOWN requires conservative review)
  - `MANUAL_RETENTION` (admin chooses to retain access)

### BC08 — Enrollment Policy Transitions (Design for Release 2)
- **Deferred execution.** Policy changes (`AUTO_ENROLL` <-> `SELF_ENROLL` <-> `APPROVAL_REQUIRED`) are forbidden in Release 1 (`400 Bad Request` via `forbidNonWhitelisted`).
- Per D17-V2-03, future `AUTO_ENROLL` grants that resolve `PENDING` `EnrollmentRequest`s will not fabricate an approval actor or `APPROVAL_REQUEST` source.

### BC09 & BC10 — Organization, Membership, and Program Changes
- HR transfers/role changes (`reconcileAutoEnrollForUser`) and program/course publication (`reconcileGrants`) record `COURSE_ASSIGNMENT` / `PROGRAM_ASSIGNMENT` `EnrollmentSource` rows for **every** matching `AUTO_ENROLL` rule (even when the canonical `Enrollment` already exists and is `ACTIVE`!).
- `reconcileGrants` must record sources for secondary matching rules even if `seen` already enrolled the user via the first rule.

### BC11 — Authorization and Academic Audit
- `PATCH /admin/course-assignments/:id` requires `JwtAuthGuard`, `PermissionsGuard`, `@AcademicAccess()`, and `course_assignment:update` re-verified inside `rbac.mutateAcademic()`.
- Writes `AuditLog` with `action: 'COURSE_ASSIGNMENT.UPDATE'`, `resourceType: 'CourseAssignmentRule'`, `auditScope: 'ACADEMIC'`, `organizationId: 'default-academic'`, and `metadataJson: { previousNote, nextNote, previousDueAt, nextDueAt, previousRevision, nextRevision, recalculatedEnrollments }`.

### BC12 — Atomicity, Batch Limits, Idempotency, and Recovery
- All Release 1 source writes (`INSERT ... ON CONFLICT ("enrollmentId", "sourceKey") DO UPDATE`) are idempotent and ordered by enrollment ID within each source batch to reduce deadlock risk.
- `CourseAssignmentRule` updates are atomic within `TenantConfig FOR UPDATE`.
- PATCH has a 3 s transaction budget and 1.5 s statement budget after authorization. Changing an AUTO_ENROLL date, including clearing it, probes at most 501 active enrollments across the covered courses. Above 500, return 422 ASSIGNMENT_DEADLINE_LIMIT and roll back the entire request including revision and note. Unchanged dates and notes skip recalculation. Other policies change the schedule only.
- HR retries only PostgreSQL 55P03 at the initial tenant lock, up to 11 transactions with a 2 s lock wait each. This covers one 20 s administrative transaction with a final attempt. Each attempt has the original 5 s Prisma timeout. No automatic replay after writes. See [recovery](RELEASE-1.md) and [Phase 05A](PHASE-05A.md) for 50,000 pairs.

## 3. Release Boundaries

| Capability | Release 1 | Release 2 / 3 |
| --- | --- | --- |
| `EnrollmentSource` table & idempotent tracking | **Included** | Extended with `MANUAL_RETENTION` / `REVOKED` |
| Conservative backfill (`LEGACY_UNKNOWN` + proven links) | **Included** | — |
| `Enrollment.cancellationReason` & `ADMIN_MANUAL` protection | **Included** (schema + guard in `enroll()`) | Admin cancel & explicit reactivate endpoints |
| `CourseAssignmentRule.revision` & `updatedAt` | **Included** | Used by `409 PREVIEW_STALE` |
| `PATCH /admin/course-assignments/:id` (`note`, `dueAt`, `expectedRevision`) | **Included** | Target & policy editing |
| Deadline recalculation on `dueAt` edit | **Bounded by BC12** | — |
| Diff Preview / `409 PREVIEW_STALE` / Validation | **Excluded** | **Phase 05B Implemented** (read-only) |
| Smart Revoke / Bulk Revoke / Target & Policy Execution | **Excluded** | **Deferred** (Smart Revoke phase) |
| Durable Assignment Operations (`AssignmentOperation`, `AssignmentReconciliationRequest`, 50k batch reconciliation) | **Excluded** | **Phase 05A Implemented & Hardened** |
