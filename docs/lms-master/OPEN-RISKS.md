# Gate 6 — Open Risks & Residual Blockers

| ID | Risk / Blocker | Severity | Status & Mitigation |
|---|---|---|---|
| **OR-01** | Isolated Backblaze B2 staging object backup/restore & `MediaCleanupWorker` live B2 verification (`G6-23`). | **P1 (Launch Blocker for B2)** | `BLOCKED` — no isolated B2 staging bucket credentials available (`navi-shop` shared/production bucket forbidden). Keep `MEDIA_STORAGE_DRIVER=local` or verify against an isolated staging B2 bucket before enabling `MEDIA_CLEANUP_WORKER_ENABLED=true`. |
| **OR-02** | Single-instance SSE (`GET /learner/notifications/stream`) without multi-node `pg` `LISTEN/NOTIFY`. | **P2** | `OPEN` — single-instance SSE verified (`25s` `AuthSession` re-validation); horizontal multi-instance deployment requires sticky sessions or `LISTEN/NOTIFY` fan-out. |
| **OR-03** | Legacy pre-Gate-1–5 E2E fixtures (`7/40` suites) & `8` outdated mocked Playwright specs (`fl04-program`, `fl15-org-units`, `fl24-offline-sessions`). | **P3** | `OPEN` — all Gate 1–5 security/integrity suites pass `100%`; legacy test fixtures should be reconciled in a follow-up cleanup PR. |
| **OR-04** | `fl28-support-contact` `5/22` tests require `NEXT_PUBLIC_SUPPORT_EMAIL` at `next build` time. | **P3** | `MITIGATED` — pass `NEXT_PUBLIC_SUPPORT_EMAIL` during `next build` in CI/CD when support email is configured. |
| **OR-05** | Physical mobile device browser matrix (`G6-08`). | **P3** | `NOT_RUN` — responsive `320`/`390`/`767`/`768`/`1440px` viewports verified in Chromium. |
