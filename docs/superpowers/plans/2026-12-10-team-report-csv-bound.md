# Team Report CSV Bound Implementation Plan

> **For agentic workers:** Native execution in this chat. Work through the tasks in order and verify each deliverable.

**Goal:** Bound detailed repeat-views and satisfaction CSV exports at 10,000 rows and clearly tell users to narrow filters when the result is larger.

**Architecture:** `ReportDataService` performs a filtered PostgreSQL count before materializing export rows and throws HTTP 413 above the bound. Admin Overview and Team Center map that status to localized guidance.

**Tech Stack:** NestJS, Prisma/PostgreSQL, Next.js/React, Axios, typed vi/en/zh-TW i18n.

**Spec:** [2026-12-10-team-report-csv-bound-design.md](../specs/2026-12-10-team-report-csv-bound-design.md)

## Global Constraints

- Preserve manager scope and default-academic isolation.
- Keep UUID IDs as strings and use Prisma queries/SQL only against PostgreSQL.
- Do not change report filters, row content, CSV encoding, or sort order.
- Add complete vi/en/zh-TW messages; do not hardcode UI copy.
- Do not commit.

## Review Focus

- 10,000 rows are accepted; 10,001 rows fail before report row materialization.
- Count and export apply the same organization, unit, learner, course, search, and minimum-view filters.
- An out-of-scope manager query remains forbidden and does not leak counts.
- Axios blob error responses still produce localized 413 guidance.

## Tasks

- [x] Add one exported 10,000-row bound and filtered database count methods for repeat-views and satisfaction; reject larger exports with `PayloadTooLargeException` before fetching CSV rows.
- [x] Add report verifier coverage for over-limit requests, in-scope filtering, and preserved existing CSV output.
- [x] Add typed vi/en/zh-TW limit messages and map HTTP 413 to them in Team Center and Admin Overview export controls.
- [x] Update the Team Center audit to mark TC-08 resolved with the export bound and record any remaining scope/verification gaps.
- [x] Run backend build/typecheck, isolated report verification, frontend lint/typecheck/build, and `git diff --check`; report exact results.
