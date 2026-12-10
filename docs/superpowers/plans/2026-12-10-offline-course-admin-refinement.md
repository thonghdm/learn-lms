# Offline course administration refinement

Scope confirmed by the user: OFFLINE courses based on three screenshots. Implement in the current workspace, preserve pending Phase 2 changes, do not commit.

## Grounded design

- Reuse BasicSettingsTab, CourseSettingsFields, CourseCoverInput, existing Radix dialogs/tabs, semantic tokens and typed vi/en/zh-TW dictionaries. Preserve ONLINE chapters, course lifecycle, RBAC and academic isolation.
- Screenshot 1: group cover/title/description, delivery/hours/language, enrollment/publication, certificates/attendance, survey and tags. Add nullable Course.trainingHours Float? (0.01–10,000, two decimals), DTO/service/interceptor/frontend persistence and certificate preview value. Other fields already exist.
- Screenshot 2: extract a small session form and searchable/scrollable proctor picker grouped by unit. Keep proctor required for current access semantics. Add nullable OfflineSession.note String? (max 5,000). Session options include unit hierarchy, active academic users and their enrollment flags.
- Screenshot 3: reuse the roster/state machine within administration using separate permission-checked admin routes. Preserve assigned-proctor restrictions on Team Center routes. Add a full sheet endpoint and A4 preview with authenticated signature images; label the browser action accurately as Print / save PDF.

## Execution plan

1. Migration 20261218100000_offline_course_admin_refinement adds the two nullable fields. Extend DTOs, service persistence, interceptor whitelist, contracts and certificate preview. Validate bounds and reject hours for ONLINE courses.
2. Add an operator access seam: default Team access requires the assigned proctor; admin context checks matching academic course and RBAC course.view/course.update inside the service as well as controller. Provide/export the shared attendance service through AttendanceModule with ProgressModule, removing its duplicate Team provider.
3. Extend admin session routes for transitions, QR, roster GET/PATCH, proctor signature POST (assigned signer only), learner signature GET and full attendance sheet GET. Preserve roster assignment POST. List/sheet responses never expose QR secrets or storage keys; counters use batch data.
4. Refine OFFLINE settings/header/session cards; extract form, group picker, session cards and skill tags; retain the existing roster assignment pickers. Search matches name/account/employee code/unit; groups expand and scroll. Assignment choices include enrolled learners only.
5. Generalize attendance dialogs with an optional admin base path. Printable sheet includes all non-cancelled registrations regardless of roster filters, repeated table headers and row break control. Add complete locale labels/hints/errors.
6. Verify backend typecheck/build and isolated PostgreSQL HTTP persistence, validation, RBAC, private/mismatched course isolation, lifecycle, roster, sheet and signatures. Run Phase 2 regressions. Verify frontend typecheck/lint/build and browser OFFLINE settings/form/groups/QR/roster/print, locales/mobile/dark and ONLINE regression. Generate and inspect a browser print PDF.

## Limits

No deployment or real-user fixture edits. No changes to ONLINE completion or Team Center scope. Browser printing lets the user select a printer or Save as PDF. Source screenshots guide the workflow; the existing application design system determines styling.


## Implementation and verification — 2026-12-10

Implemented the OFFLINE settings groups, hours and language persistence, session notes, grouped proctor search/scroll, searchable session cards, admin QR/state/roster operations, protected signature preview, and a complete A4 attendance sheet. Create/update/delete controls follow server-returned course permissions; read-only users can view the roster/sheet but cannot mutate attendance. Only the assigned proctor can sign; admin access does not permit signing for another person. The same dialogs retain their original Team Center paths by default.

Final verification commands and observed results:

| Working directory | Command | Result |
| --- | --- | --- |
| `backend` | `npx prisma generate` | PASS; generated client includes both nullable fields |
| repository root | `pnpm --filter lets-learn build` | PASS |
| `backend` | `npx tsc --noEmit --incremental false` | PASS |
| `backend` | `node scripts/verify-team-center-phase2.cjs` | PASS; includes `verify-offline-course-admin.cjs` against real HTTP/PostgreSQL |
| `backend` | `node scripts/verify-team-center-phase1.cjs` | PASS; scope, report roll-ups, certificates and isolated migration regressions |
| repository root | `pnpm --filter lets-learn-web-frontend build` | PASS |
| `frontend` | `npx tsc --noEmit --incremental false` | PASS |
| `frontend` | `pnpm --filter lets-learn-web-frontend lint` | PASS; 0 errors, 23 existing warnings |
| `frontend` | `node scripts/verify-offline-course-admin-ui.mjs` | PASS |
| `frontend` | `node scripts/verify-team-attendance-ui.mjs` | PASS |
| `backend` | `npx prisma migrate status` | PASS; local PostgreSQL reports all 25 migrations applied |
| repository root | `git diff --check` | PASS |

The new backend scenarios verify create/update/clear/validation of training hours, certificate preview hours, OFFLINE-only hours, session notes/limits, enrollment flags, read-only permissions, private/mismatched-course 404s, assigned-proctor signatures, authenticated PNG streams, admin manual attendance audit and lifecycle, and a sheet containing all 105 registrations rather than one pagination window. Temporary PostgreSQL schemas and signature files are removed by the harness.

The browser scenarios use the built application with mocked API/NextAuth fixtures. They verify settings payloads, search by unit/employee code, scrolling and selection across 30 units, no-match state, date validation, session notes, mobile dialog scrolling, admin QR/manual roster paths, read-only controls, vi/en/zh-TW copy, and preservation of the ONLINE layout. The separate HTTP suite covers actual API authorization and persistence.

Artifacts under ignored `frontend/test-results/offline-course-admin/`:

- `sessions-dark.png`, `basic-desktop.png`, `form-mobile-dark.png`, `attendance-preview.png`.
- `attendance-sheet.pdf`: 40 learners over three A4 landscape pages. All pages rendered with `pdftoppm -scale-to 1100 -png frontend/test-results/offline-course-admin/attendance-sheet.pdf frontend/test-results/offline-course-admin/attendance-sheet-final` and inspected. Text extraction with pypdf confirmed Vietnamese/Chinese text, learner 40, repeated table headings and both learner/proctor signature images. Print CSS explicitly overrides the theme's inline dark color-scheme so page margins stay white.

Runtime limitation: this machine uses Node 22.16, while the repo requires Node 24; live CJS HTTP/PostgreSQL suites were used instead of Jest's Node 24 ESM path. Real phone/HTTPS, native printer dialogs and production sign-in remain outside this local verification. Local frontend responds on port 3000 and the protected backend returns 401 without credentials on port 3001. No commit or production deployment was performed.
