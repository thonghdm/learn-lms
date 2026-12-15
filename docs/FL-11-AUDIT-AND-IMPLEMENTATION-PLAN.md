# FL-11 — Comprehensive Audit & Implementation Report: External Certificate Upload, Access and Deletion

**Baseline verified**: `bc1f0333d3c1d5acf65179db64ab6c9cded9abcd` (`origin/fix/fl-10-certificate-issuance-approval`)  
**Branch**: `fix/fl-11-external-certificates`  
**Status**: `COMPLETED — READY FOR MERGE` (`D11-01` & `D11-02` approved, implemented, and verified)

---

## 1. Findings Summary

| ID | Severity | EXT | Location | Classification | Summary & Resolution |
| --- | --- | --- | --- | --- | --- |
| `FL11-01` | High | EXT-06, EXT-07 | `backend/src/learner/learner-certificates.service.ts`, `external-certificate-file.policy.ts` | **CONFIRMED (Fixed)** | Upload previously checked only declared `file.mimetype` and `file.size > MAX_FILE_BYTES`, without rejecting 0-byte files, checking extension-vs-MIME consistency, verifying magic-byte signatures (`%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`), or bounding multipart fields (`files: 1`, `fields: 20`, `fieldSize: 32 KiB`). Fixed in `validateExternalCertificateFile` + `EXTERNAL_CERT_MULTIPART_LIMITS`. |
| `FL11-02` | High | EXT-07, EXT-11 | `backend/src/learner/learner-dashboard.controller.ts`, `frontend/app/api/bff/[...path]/route.ts` | **CONFIRMED (Fixed)** | File download lacked `X-Content-Type-Options: nosniff`, safe ASCII+UTF-8 RFC 5987 `Content-Disposition` escaping, and inline MIME allowlist enforcement (`application/pdf`, `image/jpeg`, `image/png`); BFF did not forward `x-content-type-options`. Fixed in controller, `buildContentDisposition`, `getFile`, and BFF header forwarding. |
| `FL11-03` | High | EXT-13, EXT-14 | `backend/src/learner/learner-certificates.service.ts` (`removeExternal`) | **CONFIRMED (Fixed)** | Owner deletion previously ran outside `rbac.mutate` without `TenantConfig -> Certificate FOR UPDATE` lock ordering, allowing race conditions with concurrent `review(APPROVED)` and lacking `AuditLog` + conditional `deleteMany`. Fixed to use `rbac.mutate` + `Certificate FOR UPDATE` + conditional `deleteMany` (`PENDING`/`REJECTED`) + `AuditLog`, followed by post-commit reference-checked file cleanup. |
| `FL11-04` | Medium | EXT-01, EXT-08 | `backend/src/learner/learner-certificates.service.ts` | **CONFIRMED (Fixed)** | Learner mutations/reads did not revalidate live `AuthSession` (`revokedAt: null`, `expiresAt > now`) or active `default-academic` membership inside transactions, and file read/cleanup did not enforce `resolve()` containment + `lstat()` non-symlink check + `fileStorageKey` reference count. Fixed via `assertActiveAcademicLearner`, `resolveSafeExternalCertPath`, and fail-closed `removeUnreferencedFile`. |
| `FL11-05` | Medium | EXT-09 | `backend/src/learner/learner-certificates.service.ts` (`createExternal`) | **CONFIRMED (Fixed)** | Storage write (`writeFile` with `{ flag: 'wx' }`) preceded DB transaction without `commitPending` tracking or rollback cleanup. Fixed with `commitPending` guard: confirmed rollback removes unreferenced file; ambiguous commit outcome preserves file to prevent data loss. |
| `FL11-06` | Medium | EXT-04, EXT-05 | `backend/src/learner/learner-certificates.dto.ts`, `external-certificate-file.policy.ts` | **CONFIRMED (Fixed)** | Whitespace-only `title`/`issuerName` passed `@IsNotEmpty()`, and `new Date('2025-02-30')` silently rolled over in JS `Date`. Fixed via `@Transform(trim)` in DTO and `parseStrictCalendarDate`. |
| `FL11-07` | Medium | EXT-13, EXT-15, EXT-16, EXT-17 | `frontend/components/learner/CertificatesCenterView.tsx`, `mobile/CertificatesCenterView.tsx`, `frontend/lib/blob-utils.ts` | **CONFIRMED (Fixed)** | Deletion had no `ConfirmDialog`; uncertain upload timeouts did not refresh list/dashboard; `DialogContent` lacked `onEscapeKeyDown`/`onInteractOutside` lock; account switch did not reset modal/state (`key={sessionUserId}`); `EXTERNAL` dates shifted by local timezone; `openBlobInNewTab` did not immediately revoke on `window.open` throw. All fixed across desktop and mobile views. |
| `FL11-08` | Low | EXT-01, EXT-02, EXT-03, EXT-12 | `backend/src/learner/learner-certificates.service.ts`, `backend/src/admin/certificates/certificates-admin.service.ts` | **VERIFIED AS-IS** | FL-10 D10-01..D10-04 invariants preserved: server-derived `userId`, `organizationId = 'default-academic'`, `source = 'EXTERNAL'`, `approvalStatus = 'PENDING'`, non-self-review, OrgUnit subtree scope, and original `issuedAt` preserved on approval. |
| `D11-01` | Medium | EXT-05 | `external-certificate-file.policy.ts`, `learner-certificates.service.ts`, `certificates-admin.service.ts`, `CertificatesCenterView.tsx` | **CONFIRMED (Approved & Fixed)** | Server-authoritative UTC calendar-date guard (`isFutureUtcCalendarDate`) rejects future `issuedAt` on new `EXTERNAL` uploads (`400 Bad Request`), aligns frontend `max={todayUtc}` + validation, blocks `PENDING -> APPROVED` for legacy future-dated external records (`409 Conflict`, preserving `PENDING`), allows authorized rejection, and preserves historical `APPROVED` records. |
| `D11-02` | Medium | EXT-12 | `external-certificate-file.policy.ts`, `learner-certificates.service.ts`, `certificates-admin.service.ts`, `CertificatesCenterView.tsx`, `CertificateApprovalsPanel.tsx`, `team-certificate-dialog.tsx` | **CONFIRMED (Approved & Fixed)** | When `Organization.modules` on `default-academic` excludes `'certifications'`, blocks new `EXTERNAL` uploads (`409 Conflict` pre-write & in-tx, zero orphan files) and `PENDING -> APPROVED` (`409 Conflict` in-tx after lock), while preserving historical records, `GET /learner/certificates/:id/file`, authorized `REJECTED`, and eligible `PENDING`/`REJECTED` owner deletion (`APPROVED` remains `403`). |
| `FL11-09` | Low | EXT-08, EXT-09, EXT-14 | `external-certificate-file.policy.ts`, `learner-certificates.service.ts` | **CONFIRMED (Fixed — Final Safety Review)** | Partial write cleanup skips `EEXIST` collisions; `lstat` + `verifyRealpathContainment` guards ancestor symlinks; non-owner `getFile` checks `rbacActor.active` and preserves FL-10 Admin Console vs Team Center authorization; PostgreSQL integration deterministically verifies both Approval-wins and Deletion-wins serialized outcomes. |

---

## 2. Canonical Reference Tables

### Table 1: External Certificate Metadata & Validation
| Field | DTO / Source | Validation Rule | Normalization |
| --- | --- | --- | --- |
| `title` (`courseTitle`) | `CreateExternalCertificateDto.title` | Required non-empty string, `1..200` chars after trim | `trim()`, Unicode preserved |
| `issuerName` | `CreateExternalCertificateDto.issuerName` | Required non-empty string, `1..160` chars after trim | `trim()`, Unicode preserved |
| `issuedAt` | `CreateExternalCertificateDto.issuedAt` | Required strict calendar date (`YYYY-MM-DD` or ISO-8601), must be `<= today` (server UTC calendar date) | UTC midnight for date-only |
| `expiresAt` | `CreateExternalCertificateDto.expiresAt` | Optional strict calendar date; must be `>= issuedAt` | `null` if omitted/blank |
| Server-derived fields | Server only | `organizationId = 'default-academic'`, `userId = actor.id`, `source = 'EXTERNAL'`, `approvalStatus = 'PENDING'`, `courseId = null`, `approvedById = null`, `reviewedAt = null`, `reviewNote = null` | Multipart overrides stripped by `ValidationPipe({ whitelist: true })` and ignored |

### Table 2: Supported File Types & Exact Limits
| Extension | Allowed Incoming MIME | Canonical MIME | Magic-Byte Signature | Max Size |
| --- | --- | --- | --- | --- |
| `.pdf` | `application/pdf` | `application/pdf` | `%PDF-` | `10 MB` (`10 * 1024 * 1024` bytes) |
| `.jpg`, `.jpeg` | `image/jpeg`, `image/jpg` | `image/jpeg` | `FF D8 FF` | `10 MB` |
| `.png` | `image/png` | `image/png` | `89 50 4E 47 0D 0A 1A 0A` | `10 MB` |

Multipart limits: `files: 1`, `fields: 20`, `fieldSize: 32 KiB`, `fileSize: 10 MB`. Empty (0-byte) files rejected (`400`).

### Table 3: Ownership, Admin & Team Center Authorization
| Actor | `POST /learner/certificates/external` | `GET /learner/certificates/:id/file` | `DELETE /learner/certificates/:id` | `POST /admin/certificates/approvals/:id/(approve\|reject)` |
| --- | --- | --- | --- | --- |
| Owner (active academic learner + valid session) | Allowed (creates own `PENDING`) | Allowed | Allowed if `PENDING` or `REJECTED`; `403` if `APPROVED` | `403` (non-self-review) |
| Other Learner | N/A | `403` | `404` | `403` |
| System Admin (`Role.isSystemAdmin`) | Own only | Allowed (academic `EXTERNAL`) | Own non-approved only | Allowed (except self) |
| Scoped Admin / Team Center Manager | Own only | Allowed if `cert.user.orgUnitId` in `managedOrgUnitIds` | Own non-approved only | Allowed in `managedOrgUnitIds` (except self; Team Center requires active academic target) |
| Admin / Manager with empty scope | Own only | `403` | Own non-approved only | `403` |
| Non-academic / Private org user | `403` | `403` / `404` | `403` | `403` |

### Table 4: Approval States & Permitted Actions
| Status | Owner View File | Owner Delete | Admin/Manager Approve or Reject | Appears in Learner List |
| --- | --- | --- | --- | --- |
| `PENDING` | Yes (`inline` PDF/IMG) | Yes (`200`) | Yes (within scope, non-self) | Yes (`PENDING` badge) |
| `REJECTED` | Yes (`inline` PDF/IMG) | Yes (`200`) | No (`409 Conflict`) | Yes (`REJECTED` badge + `reviewNote`) |
| `APPROVED` | Yes (`inline` PDF/IMG) | No (`403 Forbidden`) | No (`409 Conflict`) | Yes (`APPROVED` badge; preserves original `issuedAt`) |

### Table 5: Upload & Database Transaction Failure Handling
| Failure Point | `commitPending` | DB State | File State | Client Outcome |
| --- | --- | --- | --- | --- |
| Validation / auth pre-check fails | N/A | Unchanged | Not written | `400` / `401` / `403` |
| Disk write fails (`!EEXIST`) | N/A | Unchanged | Partial file removed if unreferenced | Error returned |
| Disk write fails (`EEXIST`) | N/A | Unchanged | Pre-existing file preserved | Error returned |
| Transaction rolls back before commit | `false` | Rolled back | Removed if `fileStorageKey` unreferenced (`count === 0`) | Error returned |
| Commit ACK lost / uncertain outcome | `true` | **Unknown** (may have committed or rolled back) | **Preserved** (never deleted when `commitPending === true`) | Frontend shows `ambiguousOutcome` + refreshes list & dashboard without auto-retry |

### Table 6: Safe Deletion & Storage Cleanup
1. Acquire `TenantConfig` lock (`rbac.mutate`), then `Certificate FOR UPDATE` (no `Enrollment` lock).
2. Revalidate active `AuthSession` & academic membership.
3. Verify `source = 'EXTERNAL'`, `userId = actor.id`, `approvalStatus IN ('PENDING', 'REJECTED')`.
4. Conditional `deleteMany` + `AuditLog` (`CERTIFICATE_EXTERNAL_DELETE`) commit.
5. Post-commit `removeUnreferencedFile(storageKey)`: verifies `resolveSafeExternalCertPath`, fails closed if `certificate.count` errors or `> 0`, checks `lstat` is regular non-symlink file, and unlinks. Cleanup failure logs warning without rolling back logical deletion.
6. Remaining limitation: process crash between post-commit and unlink leaves an orphan file on disk until FL-18 orphan reconciliation is implemented.

### Table 7: Review-vs-Deletion Concurrency Outcomes (`TenantConfig -> Certificate FOR UPDATE`)
| Race Scenario | Winner | Loser Result | DB & File State | AuditLog |
| --- | --- | --- | --- | --- |
| `review(APPROVED)` vs `removeExternal` | Approval wins | Deletion returns `403 Forbidden` | `APPROVED`, original `issuedAt` & file intact | 1 `CERTIFICATE_APPROVE` |
| `removeExternal` vs `review(APPROVED)` | Deletion wins | Approval returns `404 Not Found` | Record deleted, file unlinked | 1 `CERTIFICATE_EXTERNAL_DELETE` |
| Simultaneous `removeExternal` x2 | First delete (`200`) | Second delete returns `404 Not Found` | Deleted once, file unlinked once | 1 `CERTIFICATE_EXTERNAL_DELETE` |

### Table 8: Frontend Progress, Request Lifecycle & Error Recovery
| Aspect | Implemented Behavior |
| --- | --- |
| Upload progress | `uploadProgress` reports `Math.round(loaded * 100 / total)` only when `total > 0`; otherwise `null` (indeterminate `ProgressLoading`). |
| Submit & dialog lock | Synchronous `submitLock` ref blocks double-submit, `onOpenChange`, `onEscapeKeyDown`, and `onInteractOutside` until settled. |
| Uncertain outcome | `classifyApiError(error).isUncertainOutcome` displays `ambiguousOutcome`, preserves form values, and triggers `reload()` + `reloadDashboard()` without auto-retry. |
| Delete confirmation | `ConfirmDialog` (`destructive`) prevents accidental deletion; `APPROVED` external cards render no delete button. |
| PDF preview & Blob lifecycle | `openBlobInNewTab` opens with `noopener,noreferrer` and revokes after 60s (or immediately if `window.open` throws); image lightbox revokes on close/unmount; `AbortController` cancels in-flight file fetches on unmount. |
| Account switch & search | `key={sessionUserId ?? 'anonymous'}` resets all state on account switch; `useAsyncResource` aborts stale list reads via `AbortSignal`; search/filter changes do not reload dashboard. |
