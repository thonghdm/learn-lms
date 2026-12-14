# FL-01 — Audit Report and Implementation Plan (Registration, Login and Logout)

FL-1 implementation is accepted and approved for merge.

- **Flow:** FL-01 — Registration, Login and Logout
- **Baseline Commit:** `1c91e5e` (`origin/main`)
- **Branch:** `fix/fl-01-authentication-lifecycle`
- **Audit Scope:** Full-stack authentication lifecycle across Next.js App Router (`frontend/`), NextAuth Credentials Provider, NestJS (`backend/`), Passport Local & JWT strategies, Prisma ORM, PostgreSQL, RBAC/OrgUnit/Membership, and cross-module consumers.

---

## Executive Summary

| Category                       | Count                | IDs                                                                                                                                                                                                                                              |
| ------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CONFIRMED & IMPLEMENTED        | 22                   | `AUTH-01`, `AUTH-02`, `AUTH-03`, `AUTH-04`, `AUTH-05`, `AUTH-06`, `AUTH-07`, `AUTH-08`, `AUTH-10`, `AUTH-11`, `AUTH-12`, `AUTH-13`, `AUTH-14`, `AUTH-15`, `AUTH-16`, `AUTH-17`, `AUTH-20`, `AUTH-21`, `AUTH-22`, `AUTH-23`, `AUTH-24`, `AUTH-25` |
| ALREADY FIXED / APPROVED AS-IS | 2 (+3 B-series)      | `AUTH-09` (Approved — keep `HQ`), `AUTH-18` (hardened), `B-002`, `B-010`, `B-020`                                                                                                                                                                |
| DEFERRED                       | 1                    | `AUTH-19` (Deferred to separate feature)                                                                                                                                                                                                         |
| **Total Findings**             | **25 (+3 B-series)** | `AUTH-01`–`AUTH-25`, `B-002`, `B-010`, `B-020`                                                                                                                                                                                                   |

---

## Findings

### AUTH-01 — Legacy Token Storage in `localStorage` and Axios Defaults

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `frontend/lib/api.ts:90`, `frontend/lib/api.ts:106-128`, `frontend/lib/api.ts:191-725`
- **Root cause:** `api.ts` persists `authToken` in `localStorage` and mutates `api.defaults.headers.common["Authorization"]` on module load and via `setAuthToken()`.
- **Actual behavior:** Stale tokens in `localStorage` or Axios default headers can be attached to requests even after NextAuth session changes or logout if a code path skips clearing them.
- **Expected behavior:** NextAuth session is the single source of truth for authentication tokens; `localStorage.authToken` and `api.defaults.headers.common["Authorization"]` are never used to persist or restore credentials.
- **Reproduction steps:** Set `localStorage.setItem("authToken", "stale")`, reload app, inspect outgoing Axios headers.
- **Impacted modules:** `frontend/lib/api.ts`, all Axios API consumers.
- **Proposed solution:** Remove `localStorage` persistence and default header mutation; purge any leftover `localStorage.authToken`; keep `setAuthToken` as a safe no-op/cleanup shim for backward compatibility; pass explicit per-request `Authorization` headers when callers supply a token.
- **Required regression tests:** Unit/integration check verifying `setAuthToken` does not write to `localStorage` or `api.defaults.headers.common.Authorization`, and `clearClientAuthState` removes any legacy `authToken`.
- **Business approval required:** No.

### AUTH-02 — Backend JWT Expiration (1d) vs NextAuth Session Expiration (30d)

- **Verification status:** CONFIRMED
- **Severity:** Critical
- **Source file and line:** `backend/src/auth/constants.ts:13`, `frontend/lib/auth.ts:117-120`
- **Root cause:** Backend issues JWTs with `expiresIn: '1d'` while NextAuth `session.maxAge` is `30 * 24 * 60 * 60` (30 days) and the NextAuth `jwt`/`session` callbacks do not inspect the backend JWT `exp` claim.
- **Actual behavior:** After 24 hours, NextAuth still reports `status === "authenticated"`, causing every protected API call to fail with `401` and triggering unexpected redirects or broken UI states.
- **Expected behavior:** NextAuth `session.maxAge` matches the 1-day JWT lifetime, and `jwt` callback decodes `access_token` `exp` and marks the session expired (`error: "TokenExpired"`, clearing `accessToken`) once expired.
- **Reproduction steps:** Sign in, advance clock > 24h (or supply an expired JWT), observe NextAuth still returning `authenticated` without `error`.
- **Impacted modules:** `frontend/lib/auth.ts`, `frontend/types/next-auth.d.ts`, `frontend/components/auth/auth-provider.tsx`.
- **Proposed solution:** Decode `exp` from `access_token` in `frontend/lib/auth.ts`, set `session.maxAge` to `24 * 60 * 60`, expose `accessTokenExpires` and `error` on `Session`, and trigger centralized 401/sign-out handling in `SessionLifecycleSync` when expired.
- **Required regression tests:** Playwright test with expired `accessTokenExpires` / `error: "TokenExpired"` verifying automatic sign-out and redirect to `/auth/signin`.
- **Business approval required:** No.

### AUTH-03 — Per-Session Revocation (`APPROVED & IMPLEMENTED`)

- **Verification status:** APPROVED & IMPLEMENTED
- **Severity:** High
- **Source file and line:** `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261225100000_auth_sessions/migration.sql`, `backend/src/auth/auth.service.ts`, `backend/src/auth/jwt.strategy.ts`, `backend/src/auth/auth-session-cleanup.service.ts`, `backend/src/users/users.service.ts`, `backend/src/admin/enterprise-users/enterprise-users.service.ts`, `backend/src/admin/enterprise-users/leave-date.service.ts`, `frontend/lib/auth-client.ts`, `frontend/app/profile/profile-account.tsx`
- **Implemented behavior:**
  - `AuthSession` Prisma model & migration (`20261225100000_auth_sessions`) deployed and verified.
  - `AuthService.login` creates an `AuthSession` row and embeds `jti: session.id` in the JWT.
  - `JwtStrategy.validate` rejects legacy JWTs missing `jti`, revoked sessions (`revokedAt IS NOT NULL`), expired sessions (`expiresAt <= NOW()`), and inactive users.
  - `POST /auth/logout` revokes ONLY the current `jti` idempotently (`updateMany` where `revokedAt: null`) and records `AUTH.LOGOUT` audit log.
  - Password change (`UsersService.changePassword`), admin password reset & deactivation (`EnterpriseUsersService.update`, `UsersService.update`), and scheduled departure suspension (`LeaveDateService.suspendDeparted`) revoke all active sessions for the user inside a database transaction.
  - `AuthSessionCleanupService` prunes expired and >7d-old revoked sessions hourly.
- **Verification:** Covered in `auth.service.spec.ts`, `migration.e2e-spec.ts`, `auth-fl01.e2e-spec.ts`, and real multi-device Docker Compose + Playwright E2E.

### AUTH-09 — Public Registration Auto-Assigns `HQ` OrgUnit (`APPROVED — Keep HQ`)

- **Verification status:** APPROVED (Preserved as-is)
- **Severity:** Medium
- **Source file and line:** `backend/src/auth/auth.service.ts`
- **Actual behavior:** Existing `HQ` assignment on self-registration is approved and preserved.

### AUTH-19 — Account Recovery (`DEFERRED`)

- **Verification status:** DEFERRED (Separate Future Feature)
- **Severity:** Medium
- **Actual behavior:** Email verification and self-service password reset remain deferred to a separate feature; admin-assisted reset and authenticated password change remain active.

### AUTH-25 — Next.js BFF & Internal API Key Protection (`X-Internal-API-Key`)

- **Verification status:** CONFIRMED & IMPLEMENTED
- **Severity:** High
- **Source file and line:** `backend/src/auth/internal-api-key.guard.ts`, `backend/src/app.module.ts`, `backend/src/main.ts`, `frontend/lib/bff.ts`, `frontend/app/api/bff/[...path]/route.ts`, `docker-compose.prod.yml`
- **Root cause:** Browser clients previously called NestJS directly via `NEXT_PUBLIC_API_URL`, exposing backend endpoints directly without an authenticated BFF boundary.
- **Actual behavior (after fix):** All browser API/SSE/media/upload calls route through Next.js (`/api/bff/[...path]` and `/api/auth/[...nextauth]`); server-side Next.js attaches `X-Internal-API-Key` (`INTERNAL_API_KEY`, 256-bit in production) and forwards client IP; NestJS `InternalApiKeyGuard` (`APP_GUARD`) rejects missing/invalid keys with `403` (allowing `GET /health` for container healthchecks); `docker-compose.prod.yml` isolates `backend` and `postgres` on an internal Docker network (`backend_net`).
- **Business approval required:** No.

### AUTH-04 — Fragmented Logout Across Admin, Learner, and Workspace UIs

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `frontend/hooks/useAuth.ts:36-40`, `frontend/components/admin/AdminTopHeader.tsx:182-188`, `frontend/components/layout/main-nav.tsx:85-95`, `frontend/components/admin/users/TransferAdminCard.tsx:29`, `frontend/lib/api.ts:89-93`
- **Root cause:** Multiple independent logout implementations exist. `useAuth.ts` does not `await signOut({ redirect: false })` before `router.push('/auth/signin')`, has no double-submit lock, and does not clear client caches (`navScope`, `localStorage.authToken`) or broadcast logout across tabs.
- **Actual behavior:** Clicking logout in Admin (`AdminTopHeader`) can race `router.push` before the NextAuth cookie is cleared, leaving the user authenticated on Back navigation or in other open tabs.
- **Expected behavior:** All logout entry points use a single shared `performSignOut()` helper that prevents duplicate calls, clears client state/caches, broadcasts logout to other tabs via `localStorage` storage event, awaits `signOut`, and redirects cleanly.
- **Reproduction steps:** Click Sign Out in Admin header; observe `signOut` not awaited and other tabs remaining active.
- **Impacted modules:** `frontend/lib/auth-client.ts`, `frontend/lib/team-center.ts`, `frontend/hooks/useAuth.ts`, `frontend/components/layout/main-nav.tsx`, `frontend/components/admin/AdminTopHeader.tsx`, `frontend/components/admin/users/TransferAdminCard.tsx`, `frontend/components/auth/auth-provider.tsx`.
- **Proposed solution:** Introduce `performSignOut()` and `clearClientAuthState()` in `frontend/lib/auth-client.ts`, export `clearTeamNavScopeCache()` in `team-center.ts`, and route all sign-out triggers through it.
- **Required regression tests:** Playwright tests for double-click logout, Back navigation after logout, and multi-tab logout synchronization.
- **Business approval required:** No.

### AUTH-05 — Password Policy Inconsistency & Bcrypt 72-Byte UTF-8 Limit

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `backend/src/auth/register.dto.ts:5`, `backend/src/users/dto/change-password.dto.ts:10-11`, `backend/src/users/dto/create-user.dto.ts:15-16`, `backend/src/users/dto/update-user.dto.ts:41-42`, `backend/src/users/users.service.ts:61-63`, `frontend/components/auth/sign-up-form.tsx:26`
- **Root cause:** `RegisterDto` allows `@MaxLength(200)` while `bcrypt` silently truncates inputs beyond 72 UTF-8 bytes. `SignUpForm` has no max-length/byte-length check. `EnterpriseUsersService` lacks the `Buffer.byteLength(password, 'utf8') > 72` check that `UsersService.changePassword` has.
- **Actual behavior:** Registering with a 73+ byte Unicode password (e.g. 25 Vietnamese/CJK/emoji characters or 80 ASCII chars) succeeds and silently truncates at 72 bytes during `bcrypt.hash`.
- **Expected behavior:** Reject passwords exceeding 72 UTF-8 bytes with `400 Bad Request` (`PASSWORD_TOO_LONG`) on registration, password change, and admin user creation/update, and validate UTF-8 byte length <= 72 in `SignUpForm`, without altering existing accounts or minimum length compatibility.
- **Reproduction steps:** `POST /auth/register` with an 80-char password or 25-char 3-byte UTF-8 password -> currently returns 201 instead of 400.
- **Impacted modules:** `backend/src/auth/register.dto.ts`, `backend/src/auth/auth.service.ts`, `backend/src/admin/enterprise-users/enterprise-users.service.ts`, `frontend/components/auth/sign-up-form.tsx`.
- **Proposed solution:** Align `RegisterDto` to `@MaxLength(72)` and enforce `assertPasswordByteLimit()` in `AuthService.register` and `EnterpriseUsersService`, plus `TextEncoder` UTF-8 byte check in `SignUpForm`.
- **Required regression tests:** E2E test verifying <= 72 UTF-8 bytes succeeds and > 72 UTF-8 bytes returns `400` (`PASSWORD_TOO_LONG`) across register, change-password, and admin create-user.
- **Business approval required:** No.

### AUTH-06 — Missing Rate Limiting on Login/Registration & Untrusted IP Header Extraction

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `backend/src/app.controller.ts:22-31`, `backend/src/audit/audit.service.ts:25-38`
- **Root cause:** `POST /auth/login` and `POST /auth/register` have no rate limiting guard. `extractClientIp` unconditionally trusts `req.headers['x-forwarded-for']`.
- **Actual behavior:** Attackers can brute-force passwords or spam registrations without throttling, and can spoof `X-Forwarded-For` to forge audit log IPs or bypass IP-based limits.
- **Expected behavior:** Application-level sliding-window rate limiting on `/auth/login` and `/auth/register` returning `429` with `Retry-After`, and `extractClientIp` only trusting `x-forwarded-for` when `TRUST_PROXY=true`.
- **Reproduction steps:** Send > 20 `POST /auth/login` requests with invalid credentials -> all return 401 without 429.
- **Impacted modules:** `backend/src/auth/auth-rate-limit.guard.ts`, `backend/src/app.controller.ts`, `backend/src/auth/auth.module.ts`, `backend/src/audit/audit.service.ts`, `backend/src/main.ts`.
- **Proposed solution:** Implement zero-dependency in-memory `AuthRateLimitGuard` (bounded map, configurable via env vars) and gate `x-forwarded-for` behind `TRUST_PROXY=true`.
- **Required regression tests:** Unit tests for `AuthRateLimitGuard` and `extractClientIp`; E2E test verifying 429 + `Retry-After` and resistance to spoofed `X-Forwarded-For`.
- **Business approval required:** No.

### AUTH-07 — Callback URL Preservation & Open Redirect Prevention

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `frontend/components/auth/sign-in-form.tsx:60`, `frontend/components/auth/sign-up-form.tsx:47-51,69`, `frontend/lib/api.ts:92`
- **Root cause:** `SignInForm`'s link to `/auth/signup` and `SignUpForm`'s link to `/auth/signin` drop `callbackUrl`. `SignUpForm` uses ad-hoc `startsWith("/") && !startsWith("//")` instead of `callback-url.ts`. `api.ts` 401 redirect hardcodes `/auth/signin` without preserving the current path.
- **Actual behavior:** Switching between Sign In and Sign Up or experiencing session expiration loses the user's intended destination (e.g. `/organizations/join?token=...` or `/attendance/scan?token=...`).
- **Expected behavior:** `callbackUrl` is validated via `safeCallbackUrl()` (preventing open redirects like `//evil.com` or `/\evil.com`) and preserved across form switches, registration, and 401 session expiration.
- **Reproduction steps:** Visit `/auth/signin?callbackUrl=/courses/123?tab=1`, click "Create account" -> `callbackUrl` is lost.
- **Impacted modules:** `frontend/lib/callback-url.ts`, `frontend/components/auth/sign-in-form.tsx`, `frontend/components/auth/sign-up-form.tsx`, `frontend/lib/auth-client.ts`.
- **Proposed solution:** Add `safeCallbackUrl` and `buildAuthHref` to `frontend/lib/callback-url.ts` and use them in `SignInForm`, `SignUpForm`, and `handleUnauthorizedResponse`.
- **Required regression tests:** Playwright tests for valid callbackUrl preservation across signin <-> signup, query params, invitation/attendance URLs, and open-redirect rejection (`//evil.com`, `https://evil.com`).
- **Business approval required:** No.

### AUTH-08 — Error Differentiation on Sign-In & Rate-Limit Error Localization

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `frontend/components/auth/sign-in-form.tsx:35-42`, `frontend/lib/auth.ts:58-75`, `frontend/lib/api-error.ts:44-59`
- **Root cause:** `SignInForm` treats any `response?.error` from `signIn("credentials")` as `d.credentialsInvalid`. `api-error.ts` classifies HTTP 429 as `"unknown"`.
- **Actual behavior:** When backend is down, times out (15s), or returns 429/500, `SignInForm` tells the user "Invalid username or password".
- **Expected behavior:** Distinct localized messages for invalid credentials (401), rate limiting (429), timeout, network failure, and server errors (5xx), while avoiding account enumeration and preserving form input.
- **Reproduction steps:** Mock `POST /auth/login` to return 500 or 429 or timeout -> UI displays "Invalid username or password".
- **Impacted modules:** `frontend/lib/auth.ts`, `frontend/components/auth/sign-in-form.tsx`, `frontend/lib/api-error.ts`, `frontend/lib/i18n/*`.
- **Proposed solution:** Return sentinel error codes from `authorize()` (`AUTH_INVALID_CREDENTIALS`, `AUTH_RATE_LIMITED`, `AUTH_TIMEOUT`, `AUTH_NETWORK_ERROR`, `AUTH_SERVER_ERROR`), map them in `SignInForm` to localized messages, and add `"rate_limited"` to `api-error.ts`.
- **Required regression tests:** Playwright tests for 401, 429, 500, network failure, and timeout on Sign In and Sign Up, verifying distinct messages and preserved form values.
- **Business approval required:** No.

### AUTH-09 — Public Registration Auto-Assigns `HQ` OrgUnit

- **Verification status:** NEEDS BUSINESS DECISION
- **Severity:** Medium
- **Source file and line:** `backend/src/auth/auth.service.ts:80-99`
- **Root cause:** `AuthService.register` looks up `OrgUnit` with `code: 'HQ'` and assigns `orgUnitId: hq?.id` to every self-registered user, alongside `defaultRole` and `default-academic` learner membership.
- **Actual behavior:** Public self-registered users are placed in `HQ`, making them visible in HQ Team Center reports, subject to mandatory HQ training assignments, and eligible for Personality Assessment HQ targeting.
- **Expected behavior:** Business decision required on whether public self-registrants belong in `HQ`, a separate `PUBLIC`/`EXTERNAL` OrgUnit, or `orgUnitId: null`.
- **Reproduction steps:** Call `POST /auth/register`, inspect created `User.orgUnitId` -> matches `HQ`.
- **Impacted modules:** `backend/src/auth/auth.service.ts`, Team Center, Training Rules, Personality Assessment.
- **Proposed solution:** Preserve existing `HQ` assignment now; document options (keep `HQ`, assign dedicated `EXTERNAL` OrgUnit, or leave `orgUnitId: null`) for business sign-off.
- **Required regression tests:** Covered by registration E2E verifying current behavior until decision changes.
- **Business approval required:** Yes (business rule).

### AUTH-10 — Validation & Account Identity Alignment

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `backend/src/auth/register.dto.ts:3-7`, `backend/src/auth/auth.service.ts:67-99`, `frontend/components/auth/sign-up-form.tsx:23-29`
- **Root cause:** `SignUpForm` and `RegisterDto` do not trim `username`, `email`, `firstName`, or `lastName`, and `SignUpForm` lacks max-length checks (`username` 80, `email` 254, `firstName`/`lastName` 100).
- **Actual behavior:** Leading/trailing spaces in `username` or `email` pass frontend validation and can cause unexpected duplicates or login failures.
- **Expected behavior:** Consistent trimming and max-length validation on both frontend (`SignUpForm`, `SignInForm`) and backend (`RegisterDto`, `AuthService`).
- **Reproduction steps:** Submit `" alice "` in `SignUpForm` -> sent untrimmed to backend.
- **Impacted modules:** `backend/src/auth/register.dto.ts`, `backend/src/auth/auth.service.ts`, `frontend/components/auth/sign-up-form.tsx`, `frontend/components/auth/sign-in-form.tsx`.
- **Proposed solution:** Add `@Transform` trim in `RegisterDto`, trim in `AuthService`, and add `.trim()` + `.max(...)` in `SignUpForm` / `SignInForm`.
- **Required regression tests:** Unit/E2E test for whitespace trimming and max-length validation.
- **Business approval required:** No.

### AUTH-11 — Loading Lifecycle & Lost-Response Recovery

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `frontend/components/auth/sign-in-form.tsx:33-44`, `frontend/components/auth/sign-up-form.tsx:43-58`
- **Root cause:** `SignInForm` omits `{ keepPendingOnSuccess: true }`, allowing the submit button to re-enable briefly between `signIn()` resolving and `SignInPage` redirecting. `SignUpForm` does not pass `isCriticalNonIdempotent: true` to `getLocalizedApiError`, so timeout/network errors during registration do not warn the user that the account may already have been created.
- **Actual behavior:** Double-submit window after sign-in success; ambiguous error not surfaced on registration timeout.
- **Expected behavior:** `SignInForm` keeps pending state until redirect; `SignUpForm` displays `ambiguousOutcome` on timeout/network failure so user knows to check/try signing in.
- **Reproduction steps:** Timeout `POST /auth/register` -> generic timeout shown without ambiguous outcome warning.
- **Impacted modules:** `frontend/components/auth/sign-in-form.tsx`, `frontend/components/auth/sign-up-form.tsx`.
- **Proposed solution:** Add `{ keepPendingOnSuccess: true }` to `SignInForm` and `{ isCriticalNonIdempotent: true }` to `SignUpForm`'s `getLocalizedApiError`.
- **Required regression tests:** Playwright test for double-submit prevention and registration timeout/network recovery.
- **Business approval required:** No.

### AUTH-12 — FL-29 Personality Invitation Recorded Before Frontend Displays It

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `backend/src/personality/personality-preferences.service.ts:67-82`, `frontend/components/auth/personality-invitation.tsx:42-55`
- **Root cause:** `POST /personality/invitation/check` calls `overview(userId, true)`, which immediately upserts `PersonalityPreference.invitedAt = NOW()` before returning the response.
- **Actual behavior:** If the response times out (4s client timeout), is aborted by navigation, or fails in transit, `invitedAt` is already recorded on the backend, permanently consuming the user's first invitation without the modal ever appearing.
- **Expected behavior:** `POST /personality/invitation/check` is read-only; `invitedAt` is recorded via `POST /personality/invitation/shown` only after the frontend receives `invite: true` and opens the modal.
- **Reproduction steps:** Delay `POST /personality/invitation/check` > 4s -> client aborts, but DB has `invitedAt` set, so next login has `invite: false`.
- **Impacted modules:** `backend/src/personality/personality-preferences.service.ts`, `backend/src/personality/personality.controller.ts`, `frontend/components/auth/personality-invitation.tsx`.
- **Proposed solution:** Remove `invitedAt` upsert from `overview()`, add `POST /personality/invitation/shown` endpoint, and call it from `PersonalityInvitation` after `setOpen(true)`.
- **Required regression tests:** E2E test verifying `POST /personality/invitation/check` does not set `invitedAt` until `POST /personality/invitation/shown` is called; Playwright test verifying timeout/abort preserves invitation on retry.
- **Business approval required:** No.

### AUTH-13 — User Identity Mapping (`username` vs `name` vs `role`)

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `frontend/lib/auth.ts:48-54,82-110`, `frontend/hooks/useAuth.ts:19-25`, `frontend/types/next-auth.d.ts`
- **Root cause:** `authorize()` does not include `username` in the returned user object, so `useAuth()` sets `username: session.user.name || ''` (which is `firstName + lastName`) and types `role` as `'user' | 'admin'` instead of `string`.
- **Actual behavior:** `AdminTopHeader` displays full name in the `user.username` slot when `firstName`/`lastName` are set, and `username` is unavailable on `session.user`.
- **Expected behavior:** `username` is preserved distinctly on `JWT` and `Session["user"]`, and `useAuth` maps `username` and `name` accurately without breaking existing consumers.
- **Reproduction steps:** Sign in as user with `firstName`/`lastName`, inspect `session.user.username` -> undefined.
- **Impacted modules:** `frontend/types/next-auth.d.ts`, `frontend/lib/auth.ts`, `frontend/hooks/useAuth.ts`, `frontend/components/admin/AdminTopHeader.tsx`.
- **Proposed solution:** Persist `username` through `authorize -> jwt -> session` and map `username` and `name` properly in `useAuth`.
- **Required regression tests:** TypeScript check + Playwright session inspection.
- **Business approval required:** No.

### AUTH-14 — Permission & Account State Changes During Active Sessions

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `backend/src/auth/jwt.strategy.ts:17-33`, `frontend/lib/auth.ts:89-99`
- **Root cause:** Backend `JwtStrategy.validate` queries `User` live on every request (rejecting `active: false` with 401 and loading current `role`), and `PermissionsGuard` queries `RbacService` live. However, NextAuth `jwt` callback on `trigger === "update"` only refreshes `token.name` and ignores `401` errors.
- **Actual behavior:** While backend authorization is authoritative, frontend session refresh (`update()`) does not sync `role`, `email`, or `username`, and silently keeps an invalidated session when `/users/profile` returns 401.
- **Expected behavior:** Backend remains authoritative; `trigger === "update"` refreshes `name`, `username`, `email`, and `role`, and marks `token.error = "TokenExpired"` if `/users/profile` returns 401.
- **Reproduction steps:** Deactivate user or change role, trigger `update()` -> session keeps old role/token.
- **Impacted modules:** `frontend/lib/auth.ts`.
- **Proposed solution:** Update `jwt` callback `trigger === "update"` branch to sync `username`, `email`, `role`, `name` and handle 401.
- **Required regression tests:** E2E test verifying inactive user JWT gets 401 and role change is enforced immediately on backend.
- **Business approval required:** No.

### AUTH-15 — Authenticated User Visiting `/auth/signup`

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `frontend/app/auth/signup/page.tsx:1-13`
- **Root cause:** `/auth/signin/page.tsx` checks `useSession()` and redirects authenticated users to `callbackDestination(...)`, whereas `/auth/signup/page.tsx` renders `<SignUpForm />` unconditionally.
- **Actual behavior:** Authenticated users visiting `/auth/signup` see the registration form instead of being redirected.
- **Expected behavior:** `/auth/signup` redirects authenticated users to `callbackDestination(...)` and shows a loading skeleton while checking session, matching `/auth/signin`.
- **Reproduction steps:** Sign in, navigate to `/auth/signup` -> registration form is shown.
- **Impacted modules:** `frontend/app/auth/signup/page.tsx`.
- **Proposed solution:** Add `"use client"`, `useSession()` redirect, and `LoadingRegion` skeleton to `/auth/signup/page.tsx`.
- **Required regression tests:** Playwright test verifying authenticated user visiting `/auth/signin` and `/auth/signup` is redirected.
- **Business approval required:** No.

### AUTH-16 — Duplicate `getSession()` Calls on Every Axios Request

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `frontend/lib/api.ts:42-50`
- **Root cause:** The Axios request interceptor calls `await getSession()` on every outgoing request, triggering a `/api/auth/session` HTTP round-trip to Next.js per API call.
- **Actual behavior:** Pages making multiple API calls generate redundant `/api/auth/session` requests and waterfall latency.
- **Expected behavior:** `SessionLifecycleSync` in `AuthProvider` keeps an in-memory synced token from `useSession()`, and `resolveAccessToken()` returns it synchronously without hitting `/api/auth/session` (with a single deduplicated `getSession()` fallback only before initial mount sync).
- **Reproduction steps:** Open `/dashboard`, inspect Network tab -> multiple `GET /api/auth/session` calls.
- **Impacted modules:** `frontend/lib/auth-client.ts`, `frontend/lib/api.ts`, `frontend/components/auth/auth-provider.tsx`.
- **Proposed solution:** Sync `session.accessToken` into `auth-client.ts` via `AuthProvider` and deduplicate any pre-sync `getSession()`.
- **Required regression tests:** Playwright network assertion verifying no repeated `/api/auth/session` calls during API bursts.
- **Business approval required:** No.

### AUTH-17 — Authentication Audit Logs

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `backend/src/audit/audit.interceptor.ts:87-89`, `backend/src/auth/auth.service.ts`, `backend/src/users/users.service.ts`
- **Root cause:** `AuditInterceptor` only records paths starting with `/admin/`. Public `/auth/login`, `/auth/register`, and `/users/profile/password` produce no audit records.
- **Actual behavior:** Security-critical auth events (login success/failure, registration success/conflict, password changes, rate-limit blocks) are absent from `AuditLog`.
- **Expected behavior:** Record `AUTH.LOGIN`, `AUTH.REGISTER`, and `AUTH.PASSWORD_CHANGE` (`SUCCESS`/`FAILED`) in `AuditLog` without ever logging passwords, tokens, or secrets.
- **Reproduction steps:** Log in, register, change password, query `/admin/audit-logs` -> no auth events recorded.
- **Impacted modules:** `backend/src/auth/auth.service.ts`, `backend/src/auth/local.strategy.ts`, `backend/src/auth/auth-rate-limit.guard.ts`, `backend/src/app.controller.ts`, `backend/src/users/users.service.ts`, `backend/src/users/users.controller.ts`.
- **Proposed solution:** Inject `AuditService` into `AuthService`, `AuthRateLimitGuard`, and `UsersService` and record sanitized audit events.
- **Required regression tests:** E2E test verifying `AuditLog` entries for `AUTH.LOGIN`, `AUTH.REGISTER`, and `AUTH.PASSWORD_CHANGE` contain no passwords or tokens.
- **Business approval required:** No.

### AUTH-18 — Production Secrets Validation (Revalidation of B-002)

- **Verification status:** ALREADY FIXED (Hardened)
- **Severity:** Low (hardening)
- **Source file and line:** `backend/src/auth/constants.ts:1-14`, `frontend/lib/auth.ts:11-23`
- **Root cause:** `B-002` implemented 32-byte production secret checks, but `backend/src/auth/constants.ts` did not reject `.env.example` placeholder `change-me-in-production` (if padded) or check `JWT_SECRET !== NEXTAUTH_SECRET`, and `frontend/lib/auth.ts` did not reject `change-me-in-production` or `NEXTAUTH_SECRET === JWT_SECRET`.
- **Actual behavior:** Production startup/auth already fails fast on empty/short/known-default secrets.
- **Expected behavior:** Also reject `change-me-in-production` and identical `JWT_SECRET`/`NEXTAUTH_SECRET` in production.
- **Reproduction steps:** Start production build with `JWT_SECRET=""` or `JWT_SECRET="change-me-in-production"` -> exits with error.
- **Impacted modules:** `backend/src/auth/constants.ts`, `frontend/lib/auth.ts`.
- **Proposed solution:** Add placeholder and independence checks.
- **Required regression tests:** Production startup test + unit test.
- **Business approval required:** No.

### AUTH-19 — Account Recovery (Email Verification, Forgot Password, Password Reset)

- **Verification status:** NEEDS BUSINESS DECISION
- **Severity:** Medium
- **Source file and line:** `backend/src/app.controller.ts`, `frontend/components/auth/sign-in-form.tsx`
- **Root cause:** No email verification, forgot-password, or self-service password-reset flow exists in the codebase. Currently only admin user password reset (`PUT /admin/users/:id`) and authenticated `PUT /users/profile/password` exist.
- **Actual behavior:** Users who forget their password must contact an administrator.
- **Expected behavior:** Product/business decision required before designing token storage, SMTP templates, and reset endpoints.
- **Reproduction steps:** Inspect `/auth/signin` -> no "Forgot password" link or backend reset route.
- **Impacted modules:** `backend/prisma/schema.prisma`, `backend/src/auth/*`, `frontend/app/auth/*`.
- **Proposed solution:** Document options (SMTP-backed time-limited reset token vs admin-assisted reset) and mark pending approval.
- **Required regression tests:** N/A until approved.
- **Business approval required:** Yes (new product feature & schema change).

### AUTH-20 — Centralized 401 & 403 Handling Across All API Clients

- **Verification status:** CONFIRMED
- **Severity:** High
- **Source file and line:** `frontend/lib/api.ts:83-93`, `frontend/lib/organizations.ts:168-184`, `frontend/components/learner/NotificationRealtimeProvider.tsx:240`
- **Root cause:** `api.ts` sets `signingOutOn401 = true` and never resets it, fires even when anonymous users hit a 401, drops `callbackUrl`, and is not shared with `organizationRequest` (`fetch`) or `NotificationRealtimeProvider` (SSE).
- **Actual behavior:** `organizationRequest` and SSE do not trigger unified sign-out on 401; `api.ts` can get permanently stuck with `signingOutOn401 = true` if `signOut` rejects.
- **Expected behavior:** Centralize 401 handling in `handleUnauthorizedResponse()` (guarded by `hasActiveAuthSession()`, preserving `callbackUrl`, never treating 403 as session expiration, resetting lock in `finally`), and invoke it from Axios, `organizationRequest`, and SSE.
- **Reproduction steps:** Trigger 401 from `/organizations/*` or SSE -> user stays on page with broken state instead of being signed out cleanly.
- **Impacted modules:** `frontend/lib/auth-client.ts`, `frontend/lib/api.ts`, `frontend/lib/organizations.ts`, `frontend/components/learner/NotificationRealtimeProvider.tsx`.
- **Proposed solution:** Wire `handleUnauthorizedResponse()` into all three clients; keep 403 distinct (permission error, no logout).
- **Required regression tests:** Playwright tests for 401 vs 403 behavior.
- **Business approval required:** No.

### AUTH-21 — Dead NextAuth v5 Shim (`frontend/auth.ts`)

- **Verification status:** CONFIRMED
- **Severity:** Low
- **Source file and line:** `frontend/auth.ts:1-4`
- **Root cause:** Unused NextAuth v5-style export (`NextAuth(authOptions)` destructuring `{ handlers, auth, signIn, signOut }`) in a `next-auth@4.24.15` project.
- **Actual behavior:** Dead file with zero imports anywhere in `frontend/`.
- **Expected behavior:** Remove dead file to avoid confusion.
- **Impacted modules:** `frontend/auth.ts`.
- **Proposed solution:** Delete `frontend/auth.ts`.
- **Business approval required:** No.

### AUTH-22 — Dead Unvalidated `AuthController` (`backend/src/auth/auth.controller.ts`)

- **Verification status:** CONFIRMED
- **Severity:** Low
- **Source file and line:** `backend/src/auth/auth.controller.ts:1-37`
- **Root cause:** `AuthController` is not registered in `AuthModule.controllers` and lacks `RegisterDto` validation, duplicating `AppController`'s `/auth/login` and `/auth/register`.
- **Actual behavior:** Dead code not mounted in NestJS, but misleading during audits.
- **Expected behavior:** Remove dead controller.
- **Impacted modules:** `backend/src/auth/auth.controller.ts`.
- **Proposed solution:** Delete `backend/src/auth/auth.controller.ts`.
- **Business approval required:** No.

### AUTH-23 — `AuthService.validateUser` Leaves Bcrypt Password Hash on `req.user`

- **Verification status:** CONFIRMED
- **Severity:** Medium
- **Source file and line:** `backend/src/auth/auth.service.ts:16-19`
- **Root cause:** `const { ...result } = user;` copies all fields including `password` hash onto `req.user` during `LocalStrategy.validate`.
- **Actual behavior:** `req.user.password` (bcrypt hash) is present in memory throughout the login request lifecycle.
- **Expected behavior:** Explicitly destructure `const { password: _password, ...result } = user;` before returning.
- **Impacted modules:** `backend/src/auth/auth.service.ts`.
- **Proposed solution:** Strip `password` in `validateUser`.
- **Required regression tests:** Unit test asserting `validateUser` result does not have `password` property.
- **Business approval required:** No.

### AUTH-24 — Missing `/auth/error` Route Configured in NextAuth

- **Verification status:** CONFIRMED
- **Severity:** Low
- **Source file and line:** `frontend/lib/auth.ts:115`
- **Root cause:** `authOptions.pages.error` points to `"/auth/error"`, which does not exist in `frontend/app/auth/`.
- **Actual behavior:** Any NextAuth error redirect lands on a 404 page.
- **Expected behavior:** Point `pages.error` to `"/auth/signin"`.
- **Impacted modules:** `frontend/lib/auth.ts`.
- **Proposed solution:** Update `pages.error` to `"/auth/signin"`.
- **Business approval required:** No.

---

## Revalidation of Previous Fixes

- **B-002 (Production Secrets):** CONFIRMED ALREADY FIXED in `backend/src/auth/constants.ts` and `frontend/lib/auth.ts`; hardened further in `AUTH-18`.
- **B-010 (Concurrent Registration `P2002 -> 409`):** CONFIRMED ALREADY FIXED in `backend/src/auth/auth.service.ts:104-105`; revalidated in `auth-fl01.e2e-spec.ts` and `admin-courses.e2e-spec.ts`.
- **B-020 (Legacy `api-client.ts`):** CONFIRMED ALREADY FIXED (`frontend/lib/api-client.ts` no longer exists).
