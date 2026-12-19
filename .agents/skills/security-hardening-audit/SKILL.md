---
name: security-hardening-audit
description: Use for Gate 6 security hardening verification across auth/session revocation, BFF CSRF/origin, SSRF/file containment, privacy suppression, secrets, and feature-flag boundaries. Complements permission-and-leak-audit without duplicating IDOR/OrgUnit checks.
---

# Security Hardening Audit

**Reuse first:** Always run `permission-and-leak-audit` alongside this skill for IDOR, `OrgUnit` tree scope, `Manager`/`Proctor` boundaries, CSV/print scope, and approval race checks. Do not duplicate those checks here.

## Mandatory Checks

1. **IDOR & Scope Delegation:** Confirm `permission-and-leak-audit` checks pass across all Gate 1–5 endpoints (`fl14-rbac-security`, `fl15-org-units-security`, `admin-org-rbac`, `fl20-*`, `fl23-*`, `gate1-policies`, `gate3-*`, `gate4-*`).
2. **Auth, Session & `jti` Revocation (`FL-01`, `BIZ-01`):**
   - `PUBLIC_REGISTRATION_DISABLED` (`403` when `PUBLIC_REGISTRATION_ENABLED` is not `'true'`).
   - `AuthSession` + `jti` enforced: legacy JWT without `jti` rejected; logout, password change, admin reset, and user deactivation (`offboardUserInTx`) revoke active sessions and terminate SSE streams (`event: auth-error`) immediately.
   - Inactive user (`User.active=false`) or inactive academic `Membership` fails closed (`401`/`403`) on REST, SSE, and `FrozenAsset` endpoints.
3. **BFF CSRF, Origin & Internal API Key:**
   - Next.js BFF enforces `isSameOriginMutation` on state-changing routes and forwards `Vary: Cookie, Authorization` + `Cache-Control: private, no-store` on sensitive responses.
   - `InternalApiKeyGuard` rejects missing/mismatched `x-internal-api-key` where required; `TRUST_PROXY` governs `x-forwarded-for`/`x-real-ip` trust.
4. **File Upload, Download Containment & SSRF (`FL-11`, `M13`):**
   - Uploads enforce size limits (`10 MB`), non-zero bytes, extension + MIME + magic-bytes validation.
   - Downloads (`/learner/certificates/:id/file`, `/learner/certificates/:id/snapshot-assets/:assetHash`, homework attachments) enforce `lstat` + `realpath` path containment, `Cache-Control: private, no-store`, and `X-Content-Type-Options: nosniff`.
   - `CertificateSnapshot` asset fetching blocks SSRF (private/loopback/link-local IPs) and fails closed if frozen asset is missing/corrupt.
5. **Privacy Cohort Suppression (`BIZ-12`, `D12-01`):**
   - Anonymous review/survey cohorts with `1..4` distinct anonymous learners suppress individual rows, distributions, `pagination.total`, badges, and CSV cells (`null`, never `0`), even for `Role.isSystemAdmin`.
   - `search` never matches PII on anonymous records.
6. **Secrets, Logs & AI Exclusion:**
   - No hardcoded secrets, JWTs, or PII in source/logs/artifacts; `JWT_SECRET`, `NEXTAUTH_SECRET`, and `INTERNAL_API_KEY` are distinct and `>= 32` bytes.
   - `/organizations*` disabled by default (`PRIVATE_ORGANIZATIONS_ENABLED` / `NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED` off); AI features (`FL-26`, `M26`) excluded/disabled.

## Practical Test Procedures

1. Run security-focused backend E2E suites on isolated PostgreSQL 16 (never port 5432):
   ```powershell
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/auth-fl01.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl14-rbac-security.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl15-org-units-security.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/gate1-policies.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/gate3-learning-data-integrity.e2e-spec.ts
   pnpm --filter lets-learn exec jest --config ./test/jest-e2e.json test/fl20-final-remediation.e2e-spec.ts
   ```
2. Verify BFF live security headers (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, cross-origin mutation rejection) in live full-stack Playwright/integration tests (`fl17-v2-phase07-live.spec.ts`, `fl20-fullstack-smoke.spec.ts`, `fl29-live-bff.spec.ts`).
3. Scan diff for hardcoded secrets, `dangerouslySetInnerHTML`, raw SQL string interpolation (`$queryRawUnsafe`), or missing `@AcademicAccess()` / `@RequirePermissions()` on new/modified controllers.

## Evidence Requirements

- Fresh E2E pass logs for `auth-fl01`, `fl14-rbac-security`, `fl15-org-units-security`, `gate1-policies`, `gate3-learning-data-integrity`, and `fl20-final-remediation` plus `permission-and-leak-audit` checklist results.
- Verified response headers (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`) and SSRF/path-traversal rejection assertions.
- Static audit confirmation of zero `$queryRawUnsafe` injection vectors, zero leaked secrets, and disabled `/organizations` + AI boundaries.

## Failure Criteria

- Any cross-tenant (`default-academic` vs private org), cross-OrgUnit, or cross-user data leak (including via CSV, `pagination.total`, or `search`).
- Any missing `jti` / active-session / active-membership check on protected REST, SSE, or file-download routes.
- Any path traversal, SSRF bypass, magic-byte bypass, or missing `private, no-store` header on sensitive downloads/reports.
- Any hardcoded credential/token in code, tests, or generated evidence reports.

## Safety Boundaries

- **Never** test exploits or credential brute-forcing against production, staging, or external services.
- **Never** log real user credentials, JWTs, or `.env` secret values in test output or Gate 6 markdown reports.
- **Stop immediately** if an unmitigated P0/P1 security or data-leak defect is discovered; record it as `FAIL` and block release.
