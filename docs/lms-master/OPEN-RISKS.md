# Gate 6 — Open Risks & Residual Blockers

| ID | Risk / Blocker | Severity | Status & Mitigation |
|---|---|---|---|
| **OR-01** | Isolated Backblaze B2 staging object backup/restore & `MediaCleanupWorker` live B2 verification (`G6-23`). | **P1 (Launch Blocker for B2)** | `BLOCKED` — no isolated B2 staging bucket credentials available (`navi-shop` shared/production bucket forbidden). Keep `MEDIA_STORAGE_DRIVER=local` or verify against an isolated staging B2 bucket before enabling `MEDIA_CLEANUP_WORKER_ENABLED=true`. |
| **OR-02** | Single-instance SSE (`GET /learner/notifications/stream`) without multi-node `pg` `LISTEN/NOTIFY`. | **P2** | `OPEN` — single-instance SSE and cross-account revocation (`401` on revoked session, `0` cross-account leak) verified live; horizontal multi-instance deployment requires sticky sessions or `LISTEN/NOTIFY` fan-out. |
| **OR-03** | Mocked Playwright `fl24-offline-sessions.spec.ts` `Learner S-10` requires `BACKEND_INTERNAL_URL` for `/courses/[id]` SSR. | **P3** | `OPEN` — `164/166` non-live Playwright tests pass (`1` skipped for `BIZ-14` `/organizations/join`); `/courses/[id]` SSR is covered by PG16 E2E (`fl24-offline-sessions`, `gate4-offline-attendance-completion`). |
| **OR-04** | `fl28-support-contact` `5/22` tests require `NEXT_PUBLIC_SUPPORT_EMAIL` at `next build` time. | **P3** | `MITIGATED` — pass `NEXT_PUBLIC_SUPPORT_EMAIL` during `next build` in CI/CD when support email is configured (`22/22` PASS verified). |
| **OR-05** | Physical mobile device browser matrix (`G6-08`). | **P3** | `NOT_RUN` — responsive `320`/`360`/`390`/`767`/`768`/`1023`/`1024`/`1280`/`1440px` viewports verified in headless Chromium. |
