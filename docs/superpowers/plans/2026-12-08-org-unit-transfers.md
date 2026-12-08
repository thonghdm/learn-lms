# Organization unit transfers implementation plan

> **For agentic workers:** Execute task by task in the current session. The user explicitly requested immediate implementation without another approval round.

**Goal:** Expand organization rows into member lists and support immediate, scheduled and temporary employee transfers.

**Architecture:** Retain the existing organization tree and sibling reorder API. Serialize transfer creation and synchronization through `RbacService.mutate`, with lazy member reads and a lifecycle worker. Store date-only values at UTC midnight and compare UTC calendar days consistently across hosts.

**Tech Stack:** PostgreSQL, Prisma Migrate, NestJS, Next.js, React, Radix, typed vi/en/zh-TW translations.

**Spec:** User attachment `Pasted text.txt`, with the approved addition: reject overlapping ACTIVE/SCHEDULED intervals with HTTP 409 and a clear error code/message.

## Global constraints

- Preserve workspace isolation, course publication rules and all learning records.
- UUID string identifiers; schema changes through Prisma Migrate only.
- No hardcoded UI copy; semantic theme tokens; retain keyboard and drag reorder.
- Exercise live endpoints on an isolated `e2e_...` PostgreSQL schema and drop it in teardown.
- User authorized implementation in this chat; do not commit or publish unrelated work.

## Review focus

- Concurrent overlapping submissions must produce one success and one 409.
- Inclusive end dates: a transfer ends only on the following day; a shared endpoint is overlap.
- A delayed worker must replay starts and returns chronologically, including adjacent transfers.
- Missing origins, disabled destinations and manual employee moves must not cause stale automatic overwrites.
- Member refresh must preserve the main table and expanded rows; searchable destination UI must be translated.

### Task 1: Persistence and transfer lifecycle

**Files:** `backend/prisma/schema.prisma`, new migration, `backend/src/admin/org-units/org-unit-transfer.service.ts`, transfer DTO, `backend/src/admin/admin.module.ts`.

**Interfaces:** `create(actorId, dto)`, `sync(today?)`, `syncInTransaction(db, today)`; named User/OrgUnit relations.

- [ ] Add the specified model, enum, indexes and foreign keys with non-destructive SQL migration.
- [ ] Validate UUIDs, strict date-only values, optional empty dates and 500-character notes.
- [ ] Enforce employee update permission and existing role hierarchy in addition to org_unit update.
- [ ] Reject inclusive interval overlaps under the tenant lock, treating no end as unbounded.
- [ ] Apply immediate moves, clear old managers, record audit metadata; replay lifecycle events chronologically and audit automatic transitions.

### Task 2: Member API and PostgreSQL integration checks

**Files:** `org-units.controller.ts`, `org-units.service.ts`, `backend/test/org-unit-transfers.e2e-spec.ts`.

**Interfaces:** `GET /admin/org-units/:id/members`, `POST /admin/org-units/transfers`, member fields and MBTI summary exactly as specified.

- [ ] Sync on organization list/member reads; select only public employee profile fields and the active transfer.
- [ ] Verify counts, MBTI toggle, authorization, validation, immediate/scheduled moves, manager clearing, overlap boundaries/concurrency, delayed replay and missing-origin return.
- [ ] Use `createIsolatedPostgresTestDb` and teardown even on failed assertions.

### Task 3: Expandable organization UI

**Files:** organization page/tree, new member panel and transfer modal, `frontend/types/admin-org-rbac.ts`, typed locale files; localized searchable-select copy.

**Interfaces:** member response types, `onTransfer(member, unit)`, refresh revision after successful save.

- [ ] Compact five-column tree table, member expansion independent of hierarchy, lazy cached member data and localized loading/error/empty states.
- [ ] Paginate visible tree rows without losing full sibling indices for reorder; keep all destination units available.
- [ ] Render MBTI summary and employee cards; transfer modal with searchable hierarchical active destinations, date validation and localized API error codes.
- [ ] Refresh counts and open panels without replacing the table with a loading spinner.

### Task 4: Required verification

- [ ] `pnpm --filter lets-learn build` and backend `npx tsc --noEmit`.
- [ ] Run isolated PostgreSQL HTTP integration suite and confirm schema cleanup.
- [ ] `pnpm --filter lets-learn-web-frontend lint` and frontend `npx tsc --noEmit`.
- [ ] Build frontend with `NEXT_BUILD_DIR=.next-verify`; remove only verified workspace build output and restore the original tsconfig bytes.
- [ ] Review diff and report exact commands and unresolved gaps.
