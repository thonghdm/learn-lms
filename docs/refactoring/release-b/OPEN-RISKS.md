# Release B — Open Risks & Outstanding Acceptance Findings

---

## 1. Carried-Forward Outstanding Findings (Classified, Not Fixed in B0)

| Item | Classification | Evidence & Context | Bounded Follow-Up Proposal |
|---|---|---|---|
| **FL-17 Phase 07 live `Cancel (Admin)` button visibility** (`G6-04`) | **Confirmed UI/Fixture Defect** (`PARTIAL`) | `fl17-v2-phase07-live.spec.ts:72` fails on `Cancel (Admin)` visibility on `Enrollments` tab; policy edit + worker completion PASS. | Inspect `EnrollmentsTab.tsx` visibility condition & `fl17-v2-phase07-live.spec.ts` fixture in a bounded non-refactoring fix PR before/after B7. |
| **FL-24 `Learner S-10` mocked Playwright** (`G6-05`, `OR-03`) | **Test Infrastructure Defect** (`PARTIAL`) | `/courses/[id]` is a Next.js Server Component requiring `BACKEND_INTERNAL_URL`; PG16 E2E `fl24-offline-sessions` & `gate4` PASS 100%. | Provide local SSR mock or run `Learner S-10` in live full-stack suite (`fl24-fullstack-smoke`). |
| **FL-28 build-time `NEXT_PUBLIC_SUPPORT_EMAIL` mismatch** (`OR-04`) | **Test Infrastructure / Build Config** (`PARTIAL`) | `fl28-support-contact.spec.ts` `draft` tests expect `qa+support@example.test` baked into `next build`; passes `22/22` when built with that env var. | Standardize CI/test build env (`NEXT_PUBLIC_SUPPORT_EMAIL=qa+support@example.test` for `playwright.fl28.config.ts`). |
| **4 Wave 4 changed-line `prettier/prettier` findings** | **1 Resolved in B1-C / 3 Remaining** (Release A-Introduced) | `homework.service.ts:144-145` (1 line / 2 msgs) resolved in B1-C (`10 -> 8` findings); `gate3-learning-data-integrity.e2e-spec.ts:743, 745, 815` (`3` findings in Wave 4 hunk) remain in `HEAD`. | Keep untouched during frontend waves; address via separate formatting-only cleanup if approved. |
| **Remaining baseline ESLint findings** (`221` prettier, `5` `no-unused-vars`, `4` FE warnings) | **Pre-existing Lint Debt** | Observed in `backend` changed-file ESLint (`221` prettier, `5` `no-unused-vars`) and `frontend` (`4` warnings). | Keep out of logic waves; address via separate formatting-only cleanup if approved. |
| **Historical Wave 5 synthetic PDF disappearance** (`W5-AC29`) | **Pre-existing Test/Env Observation** (`PARTIAL`) | `backend/uploads/` had `COUNT=0` before & after Wave 7; Wave 5 synthetic PDF disappearance was not reproduced in Wave 7. | Maintain `COUNT=0` storage isolation check before/after every wave. |
| **Live Backblaze B2 staging (`G6-23`, `OR-01`)** | **Environmental Blocker** (`BLOCKED`) | No isolated staging B2 bucket credentials; shared `navi-shop` bucket prohibited. | Remains `BLOCKED` until owner provisions an isolated staging B2 bucket. |
| **Physical mobile device verification (`G6-08`, `OR-05`)** | **Environmental Blocker** (`NOT_RUN`) | Headless Chromium `320`–`1440px` PASS; physical iOS/Android devices not attached. | Schedule manual physical-device QA pass at Release B sign-off. |
| **BFF `Idempotency-Key` header forwarding (`B4-LIVE`)** | **Resolved (`PASS`)** | Added `"idempotency-key"` to `FORWARDED_REQUEST_HEADERS` in `frontend/app/api/bff/[...path]/route.ts`. Reproduced missing-header behavior (`201` instead of `409`) before fix, then verified `9/9` live BFF assertions PASS and retained `bff.test.ts` (`12/12`) assertion. | Closed in `8bbf19a` + `5bf7a53`. |
| **`StreamableFile` JSON serialization on `snapshot-assets` (`B6-SNAP`)** | **Resolved (`PASS`)** | `LegacyAccessInterceptor.redact` converted `StreamableFile` to JSON via `Object.entries(...)`. Added `StreamableFile`/`Buffer` bypass in `legacy-access.interceptor.ts` and verified binary PNG + SHA-256 + `Cache-Control: private, no-store` in `gate3-learning-data-integrity.e2e-spec.ts` (`5/5`). | Closed in `4e59b02`. |
| **`team-reports.verify.cjs:206` privacy expectation (`B5-TEAM`)** | **Resolved (`PASS`)** | Aligned `team-reports.verify.cjs` scoped manager (`mgrN`) expectation with `D12-01`/`D12-02` (`anonymousSuppressed === true`), `RepeatableRead` prototype hook, and `sat.pagination.total === 2`. Unrelated line `358` (`ONLINE` course attendance fixture) remains outside scope. | Closed in `5bf7a53`. |

---

## 2. Distinguished Evidence Gaps (Must Be Explicitly Tested in B7D / B8)

1. **`SIGTERM` exit vs active worker draining:** A NestJS process exiting `0` after `SIGTERM` does not by itself prove active worker draining; verification must assert in-flight batch completion (`20 -> 40` items), `leaseOwner` release (`null`), and clean resumption to `COMPLETED`.
2. **Attendance recovery vs assignment-operation fencing:** Two-OS-process `recoverPendingAttendanceCompletions` fencing does not prove `AssignmentOperation` lease fencing; both `AssignmentOperation` (`fenceToken` increment + `staleFenced`) and `recoverPendingAttendanceCompletions` must be tested independently in B7D/B8.
3. **Partial backlog drain vs starvation-freedom:** Issuing 50 certificates from a 70-enrollment backlog does not by itself prove eventual completion or absence of head-of-line starvation; verification must assert all eligible healthy rows complete despite persistently failing head rows (`failedCourses` skip/cursor).
