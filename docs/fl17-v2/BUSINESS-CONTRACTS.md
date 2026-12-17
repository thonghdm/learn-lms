# FL-17 V2 — Business Contracts and Architecture

> **Scope:** Release 1 establishes the data foundation, business contracts, safe migration, and basic metadata editing (`note`, `dueAt`, `revision`) for `CourseAssignmentRule`. Destructive execution (Smart Revoke, Diff Preview UI, target/policy editing, rule deletion revoke) is **deferred to Release 2/3**.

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
  - `SELF_ENROLLMENT`: Learner self-enrolled on a `PUBLIC` course (directly or via `PUBLIC`/`APPROVED` program registration). `sourceKey = "SELF_ENROLLMENT"`.
  - `APPROVAL_REQUEST`: Granted by an approved `EnrollmentRequest`. `sourceKey = "APPROVAL_REQUEST:<requestId>"`.
  - `ADMIN_MANUAL`: Explicit administrative enrollment (reserved for future explicit admin enroll/reactivate). `sourceKey = "ADMIN_MANUAL:<actorId|system>"`.
  - `MANUAL_RETENTION`: Explicitly retained access when the last assignment source is removed (reserved for Release 2 Smart Revoke). `sourceKey = "MANUAL_RETENTION:<ruleId|operationId>"`.
  - `LEGACY_UNKNOWN`: Conservative backfill for pre-V2 `ACTIVE` enrollments whose origin cannot be proven from existing records. `sourceKey = "LEGACY_UNKNOWN"`.
- **Uniqueness:** `@@unique([enrollmentId, sourceKey])` guarantees idempotency across repeated syncs, HR reconciliations, overlapping OrgUnits/roles, and retries.
- **Referential Integrity:** `assignmentRuleId`, `programId`, and `enrollmentRequestId` on `EnrollmentSource` use `onDelete: SetNull` so deleting a rule never erases historical provenance.

### BC02 — Mandatory Training Obligations and Deadlines
- Assignment rules determine **training applicability**; `EnrollmentSource` records **granted access**.
- Effective deadline for `(userId, courseId)` is `MIN(rule.dueAt)` across all currently applicable `AUTO_ENROLL` rules (`dueAt IS NOT NULL`) for that user and course.
- When a rule's `dueAt` is edited in Release 1 (`PATCH /admin/course-assignments/:id`):
  1. Only `CourseAssignmentRule.dueAt` (and `revision`, `updatedAt`) is updated.
  2. For all existing `ACTIVE` enrollments in `courseIds` of that rule (if `policy = AUTO_ENROLL`), `Enrollment.dueAt` is recalculated from all currently applicable `AUTO_ENROLL` rules (`mandatoryDeadlines` / SQL equivalent), preserving unrelated deadline sources and never setting `dueAt = null` if another rule supplies a deadline.
  3. No enrollments are created, activated, or revoked; progress and certificates are untouched.

### BC03 — Enrollment States and Cancellation Reasons
- `Enrollment.status`: `ACTIVE` | `CANCELLED`.
- `Enrollment.cancellationReason` (`EnrollmentCancellationReason?`):
  - `LEARNER_SELF`: Learner cancelled via `DELETE /enrollments/:courseId`.
  - `ADMIN_MANUAL`: Explicitly cancelled by an administrator (protected from auto-reactivation).
  - `SMART_REVOKE`: Revoked by Release 2 Smart Revoke (reserved).
  - `LEGACY_UNKNOWN`: Pre-V2 `CANCELLED` enrollment whose cancellation reason is unknown.
- **Protection Rule (Decision 5.5):** `EnrollmentTargetsService.enroll()` MUST NOT reactivate an enrollment where `status = 'CANCELLED'` AND `cancellationReason = 'ADMIN_MANUAL'`. (Pre-V2 `LEARNER_SELF` and `LEGACY_UNKNOWN` preserve existing `FL-17` reactivation behavior for `AUTO_ENROLL`, while `ADMIN_MANUAL` requires explicit authorized reactivation).

### BC04 — Explicit Reactivation
- Reactivating an `ADMIN_MANUAL`-cancelled enrollment requires an explicit authorized action (future Release 2 endpoint) and preserves the same canonical `Enrollment.id` and historical `VideoProgress` / `AssessmentAttempt` / `HomeworkSubmission` / `Certificate`.
- Learner self-enrollment (`EnrollmentsService.enroll`) on a `PUBLIC` course continues to reactivate `LEARNER_SELF` / `LEGACY_UNKNOWN` `CANCELLED` enrollments, and rejects `ADMIN_MANUAL`? Wait: Decision 5.5 states *"An enrollment cancelled explicitly by an administrator must not be automatically reactivated by: Background synchronization, Manual Sync button, Organization transfer, Role or position changes, Creating another assignment rule, Editing an existing assignment rule."* Self-enrollment is learner-initiated, while automatic assignment/HR/sync paths are strictly blocked from reactivating `ADMIN_MANUAL`.

### BC05 — Assignment Rule Lifecycle (Release 1)
- **Immutable identity:** `courseId`, `programId`, `organizationId` (`default-academic`), `targetType`, `orgUnitIds`, `roleIds`, `userIds`, `policy` CANNOT be changed via `PATCH /admin/course-assignments/:id`.
- **Release 1 editable fields:** `note` (trimmed string or `null`, max 10,000 chars), `dueAt` (ISO-8601 datetime with timezone or `null`), accompanied by required `revision: number` (`>= 1`).
- **Concurrency:** Atomic `UPDATE "CourseAssignmentRule" SET ..., "revision" = "revision" + 1 WHERE "id" = $1 AND "revision" = $2`. Mismatch returns `409 Conflict` (`ASSIGNMENT_REVISION_CONFLICT`).

### BC06 — Preview Revision and Stale Detection (Design for Release 2)
- Future Diff Preview responses will bind `{ actorId, organizationId, ruleId, ruleRevision, requestedPatchHash, affectedPairs, sourceGrants, protectionCategories, effectiveDeadlines }`.
- Confirmation endpoints in Release 2 will re-evaluate state inside `rbac.mutateAcademic()` and return `409 PREVIEW_STALE` if `ruleRevision` or computed outcome diverges.

### BC07 — Smart Revoke Protection Categories (Design for Release 2)
- **Deferred execution.** Categories designed for Release 2 evaluation:
  - `COMPLETED_OR_CERTIFIED` (protected)
  - `IN_PROGRESS_LEARNING` (`VideoProgress`, `HomeworkSubmission`, `AssessmentAttempt`, `AssessmentTimer`)
  - `OFFLINE_REGISTERED_SEAT` (requires separate explicit confirmation per D17-V2-04; `CHECKED_IN`/`CHECKED_OUT`/signatures never deleted)
  - `OTHER_ACTIVE_SOURCE` (another `ACTIVE` `EnrollmentSource` exists)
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
- All Release 1 source writes (`INSERT ... ON CONFLICT ("enrollmentId", "sourceKey") DO UPDATE`) are idempotent and ordered deterministically (`ORDER BY enrollmentId, sourceType, sourceKey`) to prevent deadlocks.
- `CourseAssignmentRule` updates are atomic within `TenantConfig FOR UPDATE`.
- Target design scale: 1,000 employees × 50 courses = 50,000 pairs. Batch SQL (`unnest` + `INSERT ... ON CONFLICT`) avoids N+1 queries; full 50,000-pair Smart Revoke benchmarking is deferred to Release 2.

## 3. Release Boundaries

| Capability | Release 1 | Release 2 / 3 |
| --- | --- | --- |
| `EnrollmentSource` table & idempotent tracking | **Included** | Extended with `MANUAL_RETENTION` / `REVOKED` |
| Conservative backfill (`LEGACY_UNKNOWN` + proven links) | **Included** | — |
| `Enrollment.cancellationReason` & `ADMIN_MANUAL` protection | **Included** (schema + guard in `enroll()`) | Admin cancel & explicit reactivate endpoints |
| `CourseAssignmentRule.revision` & `updatedAt` | **Included** | Used by `409 PREVIEW_STALE` |
| `PATCH /admin/course-assignments/:id` (`note`, `dueAt`, `revision`) | **Included** | Target & policy editing |
| Deadline recalculation on `dueAt` edit | **Included** | — |
| Diff Preview / Smart Revoke / Bulk Revoke | **Excluded** | **Deferred** |
