# Gate 6 — Core Domain Data Dictionary

Summarizes the canonical PostgreSQL schema (`backend/prisma/schema.prisma`, `45` migrations) and cross-flow invariants (`MC01`–`MC16`).

| Entity / Model | Key Columns & Constraints | Ownership & Invariants |
|---|---|---|
| `Organization` | `id` (`'default-academic'`), `mode`, `modules` (JSON string) | Public/academic catalog isolated to `'default-academic'`; private orgs gated by `PRIVATE_ORGANIZATIONS_ENABLED`. |
| `OrgUnit` / `OrgUnitTransfer` | `id` (UUID), `code` (`@unique`), `parentId`, `managerUserId`, `active` | Hierarchy scoped by `TeamScopeService` (cycle-safe, unbounded depth); mutations serialized under `TenantConfig FOR UPDATE`. |
| `Role` / `UserRole` / `AuthSession` | `isSystemAdmin`, `level`, `permissions` (Json), `jti` | `Role.isSystemAdmin` is the sole academic global authority (`D14-04`); `AuthSession` + `jti` enforced on REST/SSE/downloads. |
| `Course` / `Lesson` / `OfflineSession` | `status` (`DRAFT` \| `PUBLISHED` \| `ARCHIVED`), `isPublic`, `deliveryMode`, `requireAttendanceForCompletion` | `isPublic` synced for public catalog; structure edits blocked (`409 COURSE_STRUCTURE_PROTECTED`) once learning history exists (`D16-03`). |
| `Enrollment` / `EnrollmentSource` | `(userId, courseId)` canonical pair, `status` (`ACTIVE` \| `CANCELLED`), `sourceType` (`COURSE_ASSIGNMENT`, `PROGRAM_ASSIGNMENT`, `SELF_ENROLLMENT`, `APPROVAL_REQUEST`, `ADMIN_MANUAL`, `MANUAL_RETENTION`, `LEGACY_UNKNOWN`) | Single canonical enrollment per `(userId, courseId)`; independent sources preserved; `ADMIN_MANUAL` not resurrected without explicit action. |
| `AssignmentOperation` / `AssignmentOperationItem` | `type`, `status`, `fenceToken`, `leaseOwner`, `leaseExpiresAt`, `payloadHash` | Durable bulk assignment execution with DB wall-clock lease fencing (`clock_timestamp()`) and per-item idempotency. |
| `AssessmentVersion` / `AssessmentTimer` | `Decimal(12,4)` scoring, `mode` (`TIMED` \| `UNTIMED`), `versionId` | Active/completed attempts remain bound to immutable `AssessmentVersion`; review uses stricter `answerRevealRule` intersection. |
| `Certificate` / `CertificateSnapshot` / `FrozenAsset` | `(organizationId, userId, courseId)` / `EXTERNAL`, `approvalStatus`, `assetHash` | Issued certificates immutable & idempotent; `FrozenAsset` served fail-closed with `Cache-Control: private, no-store`. |
| `DailyLearningActivity` | `(organizationId, businessDay, userId, category, orgUnitId)` (`Asia/Ho_Chi_Minh`) | Populated atomically by PostgreSQL triggers on `VideoProgress`, `HomeworkSubmissionAttempt`, and `AssessmentAttempt`. |
