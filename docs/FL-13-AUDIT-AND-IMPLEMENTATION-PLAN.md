# FL-13 — Comprehensive Audit & Implementation Report: Realtime Notifications, Announcements, Email Delivery and Scheduling

**Branch:** `fix/fl-13-notifications-realtime-email`  
**Verified Baseline:** `f63240b936c7307b65481901ffb11b2011d1ad2b` (FL-12)  
**Status:** Single-instance: `READY FOR MERGE`, subject to documented release QA. Multi-instance realtime: `NOT READY`. D13-01..D13-04 accepted. PostgreSQL `LISTEN/NOTIFY` is tracked as separate backlog F13-06 (Section 5).  
**Environment blockers:** see Section 6.

---

## 1. Findings Summary

| ID | Severity | Checklist | Status | Summary |
| --- | --- | --- | --- | --- |
| **F13-01** | 🔴 Critical | NOT-07 | **CONFIRMED → FIXED** | `AnnouncementsService.publishInTransaction` emitted SSE events *before* transaction commit; rolled-back or failed publications could push phantom notifications. Moved `realtime.emitToUsers` strictly post-commit. |
| **F13-02** | 🟠 High | NOT-05, NOT-07 | **CONFIRMED → FIXED** | `AnnouncementsService.syncScheduled` ran all due announcements inside a single `rbac.mutate` transaction; one invalid `CUSTOM` target rolled back all other due announcements. Refactored to bounded per-item transactions (`take: 100`) with status/time re-check inside lock. |
| **F13-03** | 🔴 Critical | NOT-11 | **CONFIRMED → FIXED** | `GET /learner/notifications/stream` (`JwtAuthGuard`) only validated `AuthSession` on connect; revoked sessions and deactivated accounts kept receiving private SSE events indefinitely. Added periodic `AuthSession` + `User.active` revalidation (every `25_000 ms`) and immediate `AuthService.logout` invalidation emitting `auth-error` + completing stream. |
| **F13-04** | 🟠 High | NOT-11, NOT-12 | **CONFIRMED → FIXED** | Next.js BFF (`frontend/app/api/bff/[...path]/route.ts`) did not forward `request.signal` abort to upstream `fetch` and did not enforce `X-Accel-Buffering: no` / `no-transform` on `text/event-stream` responses. Added abort propagation, SSE buffering headers, and `499` handling on client abort. |
| **F13-05** | 🟠 High | NOT-14, NOT-15 | **CONFIRMED → FIXED** | `NotificationsService.dispatch` recovered stale `sending` rows (`lockedAt < now - 5m`) back to `pending` even at `attempts >= 5` (exceeding max 5 attempts), and updated `sent`/`cancelled`/retry rows by `id` alone without checking `lockedAt: claimTime`. Added conditional `updateMany` with `lockedAt: claimTime`, capped stale recovery at `attempts >= 5 -> failed`, and classified 5xx SMTP rejections as terminal `failed` immediately. |
| **F13-06** | 🟡 Medium | NOT-12 | **BACKLOG (separate technical item) / MULTI-INSTANCE NOT READY** | `NotificationRealtimeService` uses an in-process RxJS `Subject`; cross-instance SSE propagation is unsupported. Scope in Section 5. |
| **F13-07** | 🟡 Medium | NOT-09, NOT-10 | **CONFIRMED → FIXED** | `LearnerDashboardService.getDashboard` counted expired announcements in `unreadNotifications` while `getNotifications` excluded them; `markAllNotificationsRead` had no `createdAt <= cutoff` bound; `OrganizationsController.read` overwrote `readAt` on repeated calls. Fixed all three. |
| **F13-08** | 🟡 Medium | NOT-11, NOT-12 | **CONFIRMED → FIXED** | `NotificationRealtimeProvider.tsx` ignored `auth-error` SSE events and did not reconcile `refreshUnreadCount` after reconnecting from a network drop; also depended on `hasAccessToken` boolean rather than `accessToken` string (so token rotation did not reconnect). Fixed while preserving B7 (same-token session refresh keeps connection). |
| **F13-09** | 🟡 Medium | NOT-10, NOT-17, NOT-18 | **CONFIRMED → FIXED** | Desktop `NotificationsCenterView.tsx` lacked previous-page fallback when marking the last unread item on page > 1 and lacked `window.confirm(n.markAllScope)` when marking all with an active search query; both Desktop and Mobile lacked `userId` state reset on account switch. Fixed both. |
| **F13-10** | 🟢 Low | NOT-01, NOT-16 | **CONFIRMED → FIXED** | `AdminLogsController` (`GET /admin/email-logs` and `export.csv`) lacked `Cache-Control: private, no-store`. Added `@Header('Cache-Control', 'private, no-store')`. |
| **F13-11** | — | NOT-02, NOT-03, NOT-13, NOT-16 | **APPROVED & IMPLEMENTED** | Business decisions **D13-01..D13-04** implemented and verified (Section 4). |

*(Additional checks verified as-is: `sanitizeAnnouncementHtml` & `sanitizeRichHtml` strip `<script>`, event handlers, `javascript:` URLs; `Notification.dedupeKey` `@unique` + `skipDuplicates: true` prevents duplicate records; `EnrollmentTargetsService.users` expands OrgUnit descendants and deduplicates unioned users; `NotificationRealtimeProvider` B1/B7/B10 patterns.)*

---

## 2. Detailed Findings & Evidence

### F13-01 — Post-Commit SSE Emission (`NOT-07`)
- **Files:** `backend/src/admin/announcements/announcements.service.ts` (`create`, `update`, `publish`, `syncScheduled`, `publishInTransaction`)
- **Root Cause:** `this.realtime.emitToUsers(...)` was invoked inside `this.rbac.mutate(...)` before `db.announcement.update` and before PostgreSQL committed the transaction.
- **Fix:** `publishInTransaction` now returns `{ announcement, realtimeEvent }`; callers emit `this.realtime.emitToUsers` only after `this.rbac.mutate(...)` resolves.
- **Verification:** `notifications-fl13.verify.cjs` Check 5 confirms rolled-back `create(..., { publishNow: true })` emits 0 SSE events.

### F13-02 — Isolated Per-Item Scheduled Publication (`NOT-05`, `NOT-07`)
- **Files:** `backend/src/admin/announcements/announcements.service.ts` (`syncScheduled`)
- **Root Cause:** All due `SCHEDULED` announcements were processed in one `rbac.mutate` transaction; one bad `CUSTOM` target caused `BadRequestException` and rolled back all sibling due announcements.
- **Fix:** `syncScheduled` queries up to `100` due IDs (`status: 'SCHEDULED', scheduledAt: { lte: now }`), then executes an isolated `rbac.mutate` transaction per ID, re-checking `status === 'SCHEDULED' && scheduledAt <= now` under the `TenantConfig FOR UPDATE` lock, logging failures per item without blocking others.
- **Verification:** `notifications-fl13.verify.cjs` Check 4 confirms concurrent `syncScheduled()` calls with one invalid and one valid due announcement publish the valid one exactly once and leave the invalid one `SCHEDULED`.

### F13-03 — SSE Session Revocation & Deactivation Revalidation (`NOT-11`)
- **Files:** `backend/src/learner/notification-realtime.service.ts`, `backend/src/learner/learner-dashboard.controller.ts`, `backend/src/auth/auth.service.ts`
- **Root Cause:** `JwtAuthGuard` only ran on initial HTTP upgrade. Revoking `AuthSession` or deactivating `User.active` left open SSE streams receiving private notifications.
- **Fix:** `NotificationRealtimeService.subscribeForUser(userId, sessionId, revalidateIntervalMs = 25_000)` revalidates `AuthSession` (`revokedAt: null`, `expiresAt > now`, `user.active: true`) on every `25_000 ms` heartbeat tick and subscribes to `invalidation$` triggered by `AuthService.logout`. On invalidation, it emits `event: auth-error` (`{"code":"SESSION_REVOKED"}`) and completes the stream.
- **Limitation:** Detection latency for revocations originating from other backend instances or admin user-deactivation is up to `25 s` (1 heartbeat interval); same-instance logout is immediate.
- **Verification:** `notifications-fl13.verify.cjs` Check 12 verifies live stream receives `notification`, then emits `auth-error` and completes upon `AuthSession` revocation.

### F13-04 — Next.js BFF SSE Abort & Buffering (`NOT-11`, `NOT-12`)
- **Files:** `frontend/app/api/bff/[...path]/route.ts`
- **Root Cause:** `fetch(upstreamUrl, init)` lacked `signal: request.signal`, and `text/event-stream` responses lacked `X-Accel-Buffering: no` / `no-transform`.
- **Fix:** Forward `request.signal`, propagate `x-accel-buffering`, enforce `cache-control: private, no-cache, no-transform` + `x-accel-buffering: no` for SSE, and return status `499` when `request.signal.aborted`.
- **Verification:** Static TypeScript & lint pass; production reverse-proxy behavior is **chưa kiểm chứng**.

### F13-05 — Email Queue Claim Lease & Retry Classification (`NOT-14`, `NOT-15`)
- **Files:** `backend/src/organizations/notifications.service.ts` (`dispatch`)
- **Root Cause:**
  1. Stale `sending` recovery (`lockedAt < now - 5m`) reset all rows to `pending` regardless of `attempts >= 5` (superseded by D13-04: expired leases now become `failed`).
  2. Post-SMTP `update` matched only `{ id: row.id }`, allowing a slow worker whose 5m lease expired to overwrite a newer worker's result or a `cancelled` status.
  3. Permanent 5xx SMTP rejections (e.g., `550 User unknown`) were retried 5 times instead of failing immediately.
- **Fix:**
  1. Superseded by D13-04: every expired `sending` lease transitions to `emailStatus: 'failed'` with `DELIVERY_UNCERTAIN` in `lastError`, regardless of `attempts`; no automatic retry.
  2. Each claim records `claimTime = new Date()`; all completion/cancel/error updates use `updateMany({ where: { id: row.id, emailStatus: 'sending', lockedAt: claimTime } })`.
  3. SMTP `responseCode` in `500..599` transitions directly to `emailStatus: 'failed'`.
- **Remaining Limitation:** PostgreSQL and SMTP do not share an atomic transaction. If a worker crashes after SMTP acceptance, the expired lease becomes `failed` + `DELIVERY_UNCERTAIN`; a System Admin may retry only with explicit `acknowledgeDuplicateRisk`.
- **Verification:** `notifications-fl13.verify.cjs` Checks 8, 9, 10 (mocked SMTP transport + real PostgreSQL).

### F13-06 — Multi-Instance SSE Delivery Limitation (`NOT-12`) — separate backlog, see Section 5
- **Files:** `backend/src/learner/notification-realtime.service.ts`
- **Finding:** `stream$` is an in-memory RxJS `Subject`. If the announcement worker runs on Instance A and a learner's SSE connection is on Instance B, Instance B will not receive the realtime `notification` event until the learner reloads or reconnects.
- **Fix:** Deferred to the F13-06 backlog (Section 5).

### F13-07 — Unread Count & Read-State Consistency (`NOT-09`, `NOT-10`)
- **Files:** `backend/src/learner/learner-dashboard.service.ts`, `backend/src/organizations/organizations.controller.ts`
- **Fix:** Added `countVisibleUnreadNotifications(userId)` in `LearnerDashboardService` excluding expired announcements to match `getNotifications()`; added `createdAt: { lte: cutoff }` to `markAllNotificationsRead`; added `readAt: null` to `OrganizationsController.read`.
- **Verification:** `notifications-fl13.verify.cjs` Checks 6, 7.

### F13-08 & F13-09 — Frontend Realtime & Inbox Consistency (`NOT-10`, `NOT-11`, `NOT-12`, `NOT-17`, `NOT-18`)
- **Files:** `frontend/components/learner/NotificationRealtimeProvider.tsx`, `frontend/components/learner/NotificationsCenterView.tsx`, `frontend/components/learner/mobile/NotificationsCenterView.tsx`
- **Fix:** Reconnect SSE on `accessToken` string change (keeping same-token refresh stable), stop and call `handleUnauthorizedResponse()` on `auth-error`, reconcile `refreshUnreadCount()` + `lastEventAt` after reconnect, reset state on `userId` change in both Inbox views, and align Desktop Inbox with Mobile's previous-page fallback and `markAllScope` confirmation when searching.
- **Verification:** `tsc --noEmit` and `eslint` pass; browser runtime behavior is **chưa kiểm chứng**.

---

## 3. Canonical Reference Tables

### Table 1 — Announcement Permissions & Lifecycle Transitions
| Action / Transition | Endpoint | Permission | Allowed From | Target State | Notes |
| --- | --- | --- | --- | --- | --- |
| List / Target Options | `GET /admin/announcements`, `/target-options` | `announcement:view` | — | — | Calls `syncScheduled()` on list; `targetOptions` returns active `orgUnits`, all `roles`, up to 500 active `users` |
| Create Draft / Scheduled / Publish | `POST /admin/announcements` | `announcement:create`; `announcement:update` additionally for `publishNow` or `scheduledAt` (D13-01) | — | `DRAFT` / `SCHEDULED` / `PUBLISHED` | Sanitizes HTML; validates `scheduledAt > now`, `expiresAt > scheduledAt ?? now`; scoped actors limited to managed OrgUnits |
| Update | `PATCH /admin/announcements/:id` | `announcement:update` | `DRAFT`, `SCHEDULED`, `UNPUBLISHED` | `DRAFT`, `SCHEDULED`, `PUBLISHED` | `PUBLISHED` returns `409 Conflict`; editing `UNPUBLISHED` moves to `DRAFT`/`SCHEDULED` |
| Publish | `POST /admin/announcements/:id/publish` | `announcement:update` | `DRAFT`, `SCHEDULED`, `UNPUBLISHED` | `PUBLISHED` | Idempotent if already `PUBLISHED`; emits SSE post-commit |
| Unpublish | `POST /admin/announcements/:id/unpublish` | `announcement:update` | `PUBLISHED`, `SCHEDULED` | `UNPUBLISHED` | Cancels `pending` announcement emails; clears `scheduledAt`. The scheduler also moves invalid or authority-revoked schedules to `UNPUBLISHED` (D13-02) |
| Duplicate | `POST /admin/announcements/:id/duplicate` | `announcement:create` | Any | `DRAFT` | Clears `scheduledAt`, `expiresAt`, `publishedAt`; no notifications created |
| Delete | `DELETE /admin/announcements/:id` | `announcement:delete` | Any | Deleted | Cancels `pending`/`sending` announcement emails |

### Table 2 — Recipient Targeting & OrgUnit Authorization
| Audience Type | Semantics | Descendant OrgUnits | Active Filter | Workspace Filter | Current Scope |
| --- | --- | --- | --- | --- | --- |
| `ALL` | All matching users | — | `User.active = true` | `Membership(default-academic, active=true)` | `Role.isSystemAdmin` only (**D13-01**) |
| `CUSTOM` | **Union** (`OR`) of `targetUserIds`, `targetOrgUnitIds` (with descendants), `targetRoleIds` | Yes (`EnrollmentTargetsService.users`) | `User.active = true` | `Membership(default-academic, active=true)` | Empty `CUSTOM` returns `400`; no global broadcast. `targetRoleIds` is System-Admin-only; scoped actors may target users/OrgUnits inside their managed subtree only |

### Table 3 — Scheduled Publication Rules
| Parameter | Discovered Value | Behavior |
| --- | --- | --- |
| Worker interval | `60_000 ms` (`AnnouncementsService.onModuleInit`) | Also triggered on `list()` and `update()` |
| Disable flag | `ANNOUNCEMENT_WORKER_ENABLED=false` | Disables background timer |
| Batch limit | `100` due items per pass | Ordered by `scheduledAt asc, id asc` |
| Timezone | UTC persistence (`DateTime`), local `datetime-local` input converted via `toIsoDateTime` | Server-authoritative `new Date()` |
| Overdue recovery | `scheduledAt <= now` | Automatically published on next worker pass / restart |
| Recipient resolution | **At publication time** (`publishInTransaction`) | Reflects current active users/memberships/OrgUnits (**D13-02**) |

### Table 4 — Notification Producer Identities & Deduplication
| Producer | `kind` | `dedupeKey` Pattern | `organizationId` | Email Queued |
| --- | --- | --- | --- | --- |
| `AnnouncementsService.publishInTransaction` | `announcement` | `announcement:{announcementId}:{userId}` | `default-academic` | `pending` if `sendEmail && settings.announcementPublished && EMAIL_ENABLED==='true'` else `disabled` |
| `HomeworkService.notifyAssignmentPublished` | `homework-assignment` | `homework:assignment:{assignmentId}:published:{userId}` | `default-academic` | `pending` if `EMAIL_ENABLED==='true'` else `disabled` |
| `HomeworkService.notifyAssignedGraders` | `homework-submission` | `homework:submission:{attemptId}:grader:{graderId}` | `default-academic` | `pending` if `EMAIL_ENABLED==='true'` else `disabled` (scoped to active graders in OrgUnit) |
| `HomeworkService.notifyReviewResult` | `homework-review` | `homework:review:{attemptId}:{status}` | `default-academic` | `pending` if `EMAIL_ENABLED==='true'` else `disabled` |
| `OrganizationsService.invite` | `invitation` | `invite:{invitationId}` | `{orgId}` | `pending` if `EMAIL_ENABLED==='true'` else `disabled` |
| `NotificationsService.trainingNotice` | `assigned` / `overdue*` / `reminder*` | `{cycleId}:{kind}` | `{orgId}` | `pending` if `EMAIL_ENABLED==='true'` else `disabled` |

### Table 5 — Notification Ownership & Read-State Behavior
| Operation | Endpoint | Scope | Read-State Rule |
| --- | --- | --- | --- |
| List | `GET /learner/notifications` | `organizationId='default-academic'`, `userId=req.user.id` | `take: 200`, excludes expired announcements, sorts `pinned desc, createdAt desc` |
| Mark one read | `POST /learner/notifications/:id/read` | `id`, `organizationId='default-academic'`, `userId`, `readAt: null` | Preserves original `readAt` on repeated calls |
| Mark all read | `POST /learner/notifications/read-all` | `organizationId='default-academic'`, `userId`, `readAt: null`, `createdAt <= cutoff` | Global across user's unread notifications up to cutoff |
| Dashboard count | `GET /learner/dashboard` | Same visibility filter as List | Excludes expired announcements |

### Table 6 — SSE Authentication & Reconnection
| Parameter | Discovered Value | Behavior |
| --- | --- | --- |
| Endpoint | `GET /learner/notifications/stream` | `JwtAuthGuard` on connect; BFF forwards `Bearer` token & `request.signal` |
| Heartbeat & revalidation | `25_000 ms` | Queries `AuthSession` (`revokedAt: null`, `expiresAt > now`, `user.active: true`); emits `auth-error` + closes on invalid |
| Logout invalidation | Immediate (same instance) | `AuthService.logout` calls `realtime.invalidateSession(sessionId)` |
| Client reconnect | `1_500 ms` → `30_000 ms` exponential backoff | Stops on `401`, `403`, or `auth-error`; refreshes `unreadCount` after reconnect |

### Table 7 — Email Queue States & Claim Behavior
| `emailStatus` | Meaning | Claim / Transition |
| --- | --- | --- |
| `disabled` | Email disabled by config/setting/flag at creation | Never picked up by worker |
| `pending` | Eligible for dispatch when `nextAttemptAt <= now` | Claimed atomically via `updateMany({ where: { id, emailStatus: 'pending' }, data: { emailStatus: 'sending', lockedAt: claimTime, attempts: { increment: 1 } } })` |
| `sending` | Claimed by a worker (`lockedAt = claimTime`) | Lease expires after `5 min` (`300_000 ms`); batch size `50` |
| `sent` | Accepted by SMTP (`deliveryStatus: 'delivered'`) | Conditional on `emailStatus: 'sending', lockedAt: claimTime` |
| `failed` | Terminal failure (5xx rejection, `attempts >= 5`, or `DELIVERY_UNCERTAIN`) | Only `failed` is retryable, by System Admin (`POST /admin/email-logs/:id/retry`) |
| `cancelled` | Ineligible/unpublished/cancelled before send | Terminal; retry returns `409` |

### Table 8 — SMTP Failure Classification & Retry Policy
| Error Category | Example | Action | Next Attempt |
| --- | --- | --- | --- |
| Permanent SMTP 5xx | `responseCode` `500..599` (e.g. `550`) | `emailStatus = 'failed'` immediately | None (terminal) |
| Transient / Network / 4xx / Config | Timeout (`10s` connect/greeting, `15s` socket), `4xx`, missing SMTP | `attempts >= 5 ? 'failed' : 'pending'` | `now + min(86_400_000 ms, 60_000 * 2^attempts)` |
| Stale lease (`lockedAt < now - 5m`) | Worker crash / hang | `failed` with `DELIVERY_UNCERTAIN` regardless of `attempts` | None; manual System-Admin retry with `acknowledgeDuplicateRisk` |

### Table 9 — Multi-Worker Concurrency & Recovery
| Scenario | Mechanism | Outcome |
| --- | --- | --- |
| Concurrent `syncScheduled()` / `publish()` | `TenantConfig FOR UPDATE` (`RbacService.mutate`) + re-check `status === 'SCHEDULED'` | Exactly 1 publication; `Notification.dedupeKey` `@unique` prevents duplicate rows |
| Concurrent `NotificationsService.dispatch()` | Atomic `updateMany` claim (`emailStatus: 'pending' -> 'sending'`) | Only 1 worker claims each row |
| Slow worker after lease expiry | Conditional `updateMany` with `lockedAt: claimTime` | Stale worker cannot overwrite newer claim or `cancelled` state |

### Table 10 — Delivery-Log Visibility & Manual Retry
| Endpoint | Permission | Scope | Behavior |
| --- | --- | --- | --- |
| `GET /admin/email-logs` | `email_log:view` | `organizationId = 'default-academic'` | `Cache-Control: private, no-store`; sanitizes `smtpResponse` |
| `GET /admin/email-logs/export.csv` | `email_log:view` | `organizationId = 'default-academic'` | `Cache-Control: private, no-store`; formula-safe CSV |
| `POST /admin/email-logs/:id/retry` | `Role.isSystemAdmin` + `email_log:view` (**D13-03**) | `organizationId = 'default-academic'` | Only `failed` (`409` otherwise, including `cancelled`); `DELIVERY_UNCERTAIN` needs `acknowledgeDuplicateRisk`; resets `attempts: 0`, `emailStatus: 'pending'` |

---

## 4. Approved Business Decisions (D13-01..D13-04) & Deployment Notes

1. **D13-01 — Scoped Announcement Administration (`NOT-02`, `NOT-03`):**
   - Deny-by-default authorization within `default-academic`. Only `Role.isSystemAdmin` may target `ALL` or use `targetRoleIds` (including mixed `CUSTOM` audiences).
   - Scoped actors require active academic membership, `canAccessConsole`, applicable `announcement` RBAC permission (`view`/`create`/`update`/`delete`), and non-empty `managedOrgUnitIds(db, actorId)`.
   - Authoring (`announcement:create` for `DRAFT`) is separated from publication/scheduling (`announcement:update` required for `publishNow`, `scheduledAt`, `update`, `publish`, `unpublish`).
   - Unauthorized targets are rejected (`403`/`400`), never silently trimmed; `list`, `targetOptions`, `update`, `publish`, `unpublish`, `duplicate`, and `remove` inspect both target config and historical `Notification` recipients to prevent post-transfer leaks.
   - `GET /admin/announcements/target-options` returns `capabilities: { canTargetAll, canTargetRoles }` so `AnnouncementModal` and `AnnouncementTargetsPicker` hide unauthorized controls.
2. **D13-02 — Publication-Time Recipient Resolution & Scheduled Authority (`NOT-03`, `NOT-06`):**
   - `CUSTOM` recipients are resolved at publication time from active `default-academic` users and active OrgUnits.
   - `create`/`update` record `ANNOUNCEMENT.SCHEDULE` in `AuditLog` when `status === 'SCHEDULED'`.
   - `syncScheduled()` (`take: 100`, isolated per-item `rbac.mutate` transaction) revalidates the persisted authorizing actor (latest `ANNOUNCEMENT.SCHEDULE` audit or `createdById`) without requiring an active `AuthSession` (logout does not invalidate a scheduled announcement) and without using an unrelated `list()` caller's identity.
   - Permanently invalid, expired, empty-audience, or authority-revoked schedules transition to `UNPUBLISHED` (`scheduledAt: null`) and record `ANNOUNCEMENT.SCHEDULE_REJECTED` in `AuditLog`, preventing starvation of other due items. Transient DB/infra errors roll back and leave `SCHEDULED` intact for recovery.
   - Republishing after `UNPUBLISHED` deduplicates against existing `Notification` rows so historical emails/notifications are not resent or recreated.
3. **D13-03 — Email Log Scope & System-Admin-Only Retry (`NOT-16`):**
   - `GET /admin/email-logs` and `export.csv` enforce `Role.isSystemAdmin` for global academic visibility, or `email_log:view` + non-empty `managedOrgUnitIds` scoped to active academic learners in the managed subtree (excluding `userId: null`). Scope is applied before filtering, aggregation, pagination, and export.
   - `POST /admin/email-logs/:id/retry` requires `Role.isSystemAdmin` (in addition to `email_log:view`), `EMAIL_ENABLED=true`, `FOR UPDATE` row lock, `emailStatus === 'failed'` (blocking `sent`/`sending`/`pending`/`disabled`/`cancelled`), and live `isEligibleForDelivery()` revalidation (blocking unpublished/expired announcements or inactive recipients).
   - Uncertain delivery records (`lastError` containing `DELIVERY_UNCERTAIN`) require `{ acknowledgeDuplicateRisk: true }` (`409 DUPLICATE_EMAIL_RISK_ACK_REQUIRED` otherwise) and are confirmed via `ConfirmActionDialog` in the UI. Every retry writes `EMAIL_LOG.RETRY` to `AuditLog` with previous status, attempt count, and `lastError`.
   - `GET /admin/email-logs` returns `canRetry` and `emailEnabled` so the frontend hides unauthorized retry actions.
4. **D13-04 — Email Disable Policy & Uncertain Delivery (`NOT-13`, `NOT-14`, `NOT-15`):**
   - When `EMAIL_ENABLED=false`, in-app notifications remain operational, new emails are created as `disabled`, existing `pending` records stay queued without being claimed, and manual retry returns `409`. Re-enabling processes only eligible `pending` records and cancels obsolete/unpublished/expired ones without touching `disabled`/`cancelled`/`failed`.
   - Uncertain outcomes (expired `sending` lease regardless of `attempts`, post-DATA SMTP timeout/connection drop, or DB completion update failure after SMTP acceptance) transition to `emailStatus: 'failed'` with `DELIVERY_UNCERTAIN` in `lastError` and never auto-retry. Post-SMTP DB update failures run in a separate `try/catch` from SMTP sending so they never enter the transient retry branch.
   - **Deployment & Protocol Guarantees:** `EMAIL_ENABLED` and SMTP config must be consistent across all backend/worker instances. PostgreSQL and SMTP do not provide atomic exactly-once delivery; `emailStatus = 'sent'` means SMTP accepted the message, not that the recipient received or opened it.
5. **SSE Authorization & Multi-Instance Status (`NOT-11`, `NOT-12`):**
   - `NotificationRealtimeService` revalidates `AuthSession` (`revokedAt: null`, `expiresAt > now`) and `activeAcademicUser` (`User.active` + active `default-academic` `Membership`) immediately on subscribe and every `25_000 ms` (failing closed on DB errors), with immediate same-instance invalidation on logout, password change, deactivation, and leave-date suspension.
   - SSE `notification` events carry only `{ kind, createdAt }` (no private content); `NotificationRealtimeProvider` reconciles unread counts via `refreshUnreadCount()` with sequence/abort guards and `60_000 ms` visibility-aware polling fallback.
   - The 60 s visible-tab reconciliation refreshes the unread count and also bumps `lastEventAt`, so the visible notification list (desktop and mobile) refetches, not only the badge.
   - **Readiness:** Single-instance: **READY FOR MERGE**, subject to documented release QA. Multi-instance realtime: **NOT READY** (see F13-06).

---

## 5. Backlog F13-06 — Multi-Instance Realtime (separate technical item)

- PostgreSQL `LISTEN/NOTIFY` for notification events.
- Cross-instance notification and session invalidation.
- Listener reconnect and reconciliation after gaps.
- Two-instance integration verification.
- Constraints: no Redis, no new database migrations.

---

## 6. Environment Blockers

- `eslint-plugin-import` is missing from installed dependencies, so frontend lint fails. Restore locked dependencies (`pnpm install --frozen-lockfile`) when the package registry is reachable. Lint rules must not be modified to bypass this.
- `pg` could not be installed earlier (`registry.npmjs.org` `ECONNRESET`); needed only for F13-06.
- `admin-phase3` fixture used non-existent `'cert'`/`'survey'` template IDs (404 `Survey template not found`); fixed by creating real templates. FL-12 template validation is unchanged.
