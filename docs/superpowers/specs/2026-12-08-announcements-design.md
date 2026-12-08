# Announcement management design

## Intent

Improve `/admin/announcements` for administrators by reducing list and target-option API cost, adding lifecycle controls (draft, scheduled, published, unpublished), and making audience, expiration, email, and pinning settings understandable. Learners should not see expired announcement notifications.

## Goals

- Preserve existing admin permissions, transaction helpers, HTML sanitization, and notification settings behavior.
- Keep announcement status and scheduling decisions in the backend.
- Replace per-row target-label queries with three batch label lookups and return search-scoped status counts.
- Provide one small, lazy-loaded target-options request for custom audiences.
- Support schedule processing, unpublish, duplicate, preview, and expiration.
- Deliver a responsive, localized admin list and editor in Vietnamese, English, and Traditional Chinese.

## Non-goals

- No new general-purpose scheduler framework or announcement data model.
- No modification to organization/workspace isolation or unrelated notification delivery behavior.
- No changes to the existing safe-HTML policy.

## Constraints

- PostgreSQL/Prisma is the source of truth; add a forward-only migration.
- Use the existing `AnnouncementsService`, RBAC/transaction patterns, admin hooks, Radix UI primitives, and locale typing.
- Keep notification records for in-app delivery; `sendEmail` controls whether their email status is pending, subject to the event setting and `EMAIL_ENABLED`.
- Keep all user-facing `.tsx` strings in the locale dictionaries.
- Scheduled publishing must be safe when invoked by both the periodic worker and list requests.

## Approaches

1. **Extend the existing service and admin surfaces (selected).** Add fields/migration, batched queries, idempotent scheduled publishing, target-options route, and lifecycle endpoints in the current controller/service. Build the target selector and preview into the current announcement admin UI. This reuses existing transactions, permissions, hooks, and locale patterns while meeting the requested behavior.
2. **Create a dedicated scheduler/module and generic target service.** This separates responsibilities but adds module wiring and cross-service coordination without a current announcement workload or requirement that justifies it.
3. **Reuse the assignment picker and existing target APIs.** This avoids custom UI but performs multiple general-purpose requests and does not provide the requested minimal payload, lazy single-fetch behavior, or compact pill selector.

The specified scope already fixes the desired behavior and integrations; approach 1 is the smallest coherent implementation.

## Design

### Persistence and API

- Expand `AnnouncementStatus` to `DRAFT`, `SCHEDULED`, `PUBLISHED`, and `UNPUBLISHED`; add nullable schedule/expiry timestamps, pin/email booleans, and status/schedule plus pin/publication indexes.
- Validate new schedule timestamps are in the future and expiry is later than the effective schedule/publication time. `publishNow` takes precedence; otherwise, a schedule timestamp means `SCHEDULED`, and no schedule means `DRAFT`.
- Permit edits in all non-published states. Publishing validates custom targets and creates in-app notifications; email is pending only if the announcement flag, event setting, and `EMAIL_ENABLED` are all enabled.
- Add an idempotent scheduled-sync operation, invoked on a 60-second unref'd timer unless `ANNOUNCEMENT_WORKER_ENABLED=false`, and at the beginning of list reads. Process due announcements through the existing publish transaction path.
- Add unpublish with `announcement:update` permission, allowing transitions from `PUBLISHED` or `SCHEDULED` to `UNPUBLISHED` and cancelling pending emails.
- Add duplicate with `announcement:create` permission. Preserve title, HTML content, audience type and IDs, `pinned`, and `sendEmail`; reset status to `DRAFT`, clear schedule/expiry/publication timestamps, and set the requesting admin as creator.
- Custom targets may combine org units, roles, and users, but at least one ID across those groups is required.
- Add target-options returning only active org units and users plus roles. Search users when requested and cap the result at 500. Avoid the transfer synchronization and unrelated joins.
- List ordering is pinned-first, then newest creation time, then ID. Resolve distinct page target IDs with three batch queries. Return `counts` containing all four status counts plus `counts.total` across title-search matches; keep `pagination.total` scoped to the selected status and search.
- In the learner notification-list path, omit announcement notifications whose announcement has expired. Use the existing announcement id encoded in the notification dedupe key; do not broaden changes to other notification kinds.

### Admin interface

- Show a compact header, status-count cards that toggle the status filter, a search/status toolbar, and a table with concise audience chips and status-specific actions.
- Add an admin preview that renders the backend-sanitized HTML and displays pin, audience, and relevant dates.
- Update the editor to use a fixed header/footer and scrollable body. Fetch target options only after selecting a custom audience and share the resolved request/cache across modal openings.
- Add a searchable pill picker for org units, roles, and users; schedule/expiry inputs; pin/email controls; and draft/schedule/publish actions with validation feedback.
- Use typed localized messages in all three locale files; keep semantic colors usable in light and dark themes.

## Open implementation calls

- The backend will persist timestamps as ISO-compatible database dates; the browser's `datetime-local` values will be converted consistently to/from local time.
- If an item is published immediately, its schedule timestamp will be cleared so the record does not retain a misleading pending schedule.
- Expired notification filtering will apply to the existing learner notification list, since the current codebase does not expose a separate learner announcement-feed endpoint.

## Verification

- Run backend and frontend TypeScript checks and the frontend lint/build commands requested.
- Validate scheduling, lifecycle endpoints, target-options, list counts, and target labels against an isolated PostgreSQL schema when the repository's live test prerequisites are available; always drop the isolated schema during teardown.
