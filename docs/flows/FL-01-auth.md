# FL-01 — Đăng ký, đăng nhập và đăng xuất

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [Báo cáo kiểm toán FL-01](../FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md)

**Màn hình** [S-08](../PROJECT_OVERVIEW.md#s-08), [S-07](../PROJECT_OVERVIEW.md#s-07). **Phát hiện** [B-002](../BUGS.md#b-002), [B-010](../BUGS.md#b-010), [B-020](../BUGS.md#b-020), [AUTH-01..AUTH-24](../FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md).

## Điều kiện và kết quả

- **Đầu vào** Workspace mặc định tồn tại, tài khoản mới cung cấp email/username/password hợp lệ (mật khẩu ≤ 72 byte UTF-8).
- **Đầu ra** Tài khoản được ghi khi hợp lệ, phiên NextAuth có `accessToken` và `accessTokenExpires` khớp hạn 1 ngày của JWT, ghi nhận audit `AUTH.REGISTER` / `AUTH.LOGIN` / `AUTH.PASSWORD_CHANGE`, và điều hướng theo `callbackUrl` hợp lệ.

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant B as Next.js BFF (/api/auth, /api/bff)
  participant G as InternalApiKeyGuard & RateLimit
  participant A as AuthService
  participant D as PostgreSQL
  opt Tạo tài khoản mới
    U->>B: POST /api/bff/auth/register (cùng origin)
    B->>G: Gắn X-Internal-API-Key & IP
    G->>A: Kiểm tra key + giới hạn tần suất
    A->>D: Kiểm tra trùng, giới hạn 72 byte UTF-8 và tạo tài khoản
    A-->>B: Kết quả hoặc 409 / 400 / 429
    B-->>U: Trả kết quả về trình duyệt
  end
  U->>B: Gửi credentials tới NextAuth
  B->>G: POST /auth/login + X-Internal-API-Key (timeout 15s)
  G->>A: Kiểm tra key + giới hạn tần suất theo IP & username
  A->>D: Tìm user active, đối chiếu bcrypt, ghi AuditLog
  alt Credentials hợp lệ
    A-->>B: JWT (1d) và thông tin user (đã lọc password)
    B-->>U: Phiên NextAuth (maxAge 1d), điều hướng theo callbackUrl
    opt Đủ điều kiện FL-29
      U->>B: POST /api/bff/personality/invitation/check
      B->>A: Chuyển tiếp kèm X-Internal-API-Key
      A-->>U: invite=true
      U->>B: POST /api/bff/personality/invitation/shown
    end
  else Credentials lỗi / Rate limit / Lỗi mạng
    A-->>B: 401 / 429 / 5xx hoặc timeout
    B-->>U: Thông báo lỗi phân biệt theo loại, giữ nguyên dữ liệu đã nhập
  end
  opt Hết hạn phiên hoặc Đăng xuất
    U->>B: Phát hiện 401 / TokenExpired hoặc bấm Đăng xuất
    B-->>U: performSignOut(): xóa state, xóa authToken cũ, phát sự kiện storage liên tab
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | `SignUpForm` kiểm tra input (trim, max length, ≤ 72 byte UTF-8) rồi đăng ký | Input sai hiện lỗi form, giữ dữ liệu; timeout/mất mạng báo kết quả chưa xác định (`isCriticalNonIdempotent`). | `frontend/components/auth/sign-up-form.tsx` |
| 2 | `AppController` nhận `RegisterDto` qua `AuthRateLimitGuard` và `ValidationPipe` | Trả 400 với lỗi DTO hoặc 429 kèm `Retry-After`. | `backend/src/app.controller.ts`, `backend/src/auth/auth-rate-limit.guard.ts` |
| 3 | `AuthService.register` trim/lowercase, kiểm tra ≤ 72 byte UTF-8, tạo user và ghi `AUTH.REGISTER` | Bắt trùng trước khi ghi và mã lỗi `P2002` đều trả 409; không ghi mật khẩu vào `AuditLog`. | `backend/src/auth/auth.service.ts` |
| 4 | `NextAuth` gọi `/auth/login`, ánh xạ `username` và `accessTokenExpires` (1d), phân loại lỗi | 401 (`AUTH_INVALID_CREDENTIALS`), 429 (`AUTH_RATE_LIMITED`), 5xx (`AUTH_SERVER_ERROR`), timeout (`AUTH_TIMEOUT`), network (`AUTH_NETWORK_ERROR`). | `frontend/lib/auth.ts`, `frontend/components/auth/sign-in-form.tsx` |
| 5 | `SignInPage` và `SignUpPage` chuyển hướng người dùng đã đăng nhập theo `callbackDestination` | Loại bỏ callbackUrl ngoài origin hoặc trỏ vào `/auth/*`; giữ `callbackUrl` khi chuyển qua lại giữa `/auth/signin` và `/auth/signup`. | `frontend/lib/callback-url.ts`, `frontend/app/auth/signin/page.tsx`, `frontend/app/auth/signup/page.tsx` |
| 6 | `AuthProvider` đồng bộ token vào `auth-client.ts`, theo dõi hết hạn JWT và sự kiện đăng xuất đa tab | Khi 401 từ Axios, `organizationRequest` hoặc SSE, `handleUnauthorizedResponse` đăng xuất thống nhất và giữ `callbackUrl`; 403 không đăng xuất. | `frontend/lib/auth-client.ts`, `frontend/components/auth/auth-provider.tsx`, `frontend/lib/api.ts` |

**Dữ liệu biên** Username/email trùng hoặc có khoảng trắng đầu/cuối, mật khẩu Unicode 72 vs >72 byte UTF-8, callback có query/token (`/organizations/join?token=...`, `/attendance/scan?token=...`), callback ngoài domain (`//evil.com`), tài khoản ngừng hoạt động, đổi mật khẩu/vai trò khi đang có phiên, logout rồi dùng nút Back hoặc đăng xuất đồng thời ở nhiều tab.

## Hành vi đã kiểm chứng trên nhánh `fix/fl-01-authentication-lifecycle`

- **Bảo mật secret và cấu hình proxy (`AUTH-18`, `AUTH-06`, `B-002`):** Production từ chối `JWT_SECRET` và `NEXTAUTH_SECRET` trống, ngắn (< 32 byte), giá trị mẫu (`change-me-in-production`, v.v.) hoặc trùng nhau. `extractClientIp` chỉ đọc `x-forwarded-for` khi `TRUST_PROXY=true`.
- **Rate limiting và Audit logs (`AUTH-06`, `AUTH-17`, `AUTH-23`):** `AuthRateLimitGuard` giới hạn tần suất `/auth/login` và `/auth/register` (trả `429` + `Retry-After`). `AuthService` lọc bỏ hash `password` khỏi `req.user` và ghi `AuditLog` cho `AUTH.LOGIN`, `AUTH.REGISTER`, `AUTH.PASSWORD_CHANGE` (không ghi mật khẩu/token).
- **Đồng bộ vòng đời phiên và đăng xuất (`AUTH-01`, `AUTH-02`, `AUTH-04`, `AUTH-13`, `AUTH-14`, `AUTH-16`, `AUTH-20`):** Loại bỏ lưu `authToken` vào `localStorage` và header mặc định Axios; đồng bộ hạn NextAuth 1 ngày với JWT `exp`; tập trung 401 handler và `performSignOut` cho Axios, `organizationRequest`, SSE, `MainNav`, `AdminTopHeader`, `TransferAdminCard` kèm đồng bộ đa tab.
- **Tích hợp FL-29 (`AUTH-12`):** `POST /personality/invitation/check` không ghi `invitedAt` sớm; frontend chỉ gọi `POST /personality/invitation/shown` sau khi nhận `invite: true` và mở hộp thoại.

- **Kiến trúc BFF & Internal API Key (`AUTH-25`):** Mọi request từ trình duyệt đi qua Next.js BFF (`/api/bff/[...path]` và `/api/auth/[...nextauth]`), kiểm tra whitelist đường dẫn và cùng origin chặt cho mutation (`Origin`/`Referer`/`Sec-Fetch-Site`), chỉ đọc `x-forwarded-for`/`x-real-ip` khi `TRUST_PROXY=true`, tự động gắn `X-Internal-API-Key` ở server; NestJS `InternalApiKeyGuard` từ chối mọi request thiếu hoặc sai key (`403`). Trong `docker-compose.prod.yml`, `postgres` chỉ gắn `backend_net` (`internal: true`), `backend` gắn `backend_net` + `egress_net` (không mở cổng ra host nhưng vẫn gọi được SMTP/OpenRouter/B2), và chỉ `frontend` mở cổng qua `public_net`.
- **AUTH-03 (Đã duyệt & triển khai):** Triển khai `AuthSession` + `jti` trong JWT. `POST /auth/logout` chỉ hủy phiên hiện tại (`AUTH.LOGOUT`); `PUT /users/profile/password`, admin đặt lại mật khẩu (`PATCH /admin/users/:id`) và khóa tài khoản (`active: false` hoặc `LeaveDateService`) hủy toàn bộ phiên đang hoạt động trong transaction. `JwtStrategy` từ chối legacy JWT thiếu `jti`, phiên đã thu hồi hoặc hết hạn; `AuthSessionCleanupService` định kỳ dọn phiên hết hạn/thu hồi cũ.
- **AUTH-09 (Đã duyệt):** Giữ nguyên hành vi gán `OrgUnit` `HQ` khi tự đăng ký công khai.
- **AUTH-19 (Hoãn sang tính năng riêng):** Xác minh email và quên/đặt lại mật khẩu.

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Trang đăng nhập và đăng ký sử dụng `MainNav` và `AuthCard`/`AuthField` dùng chung, không tràn ngang trên `320px`, `390px`, `767px`, `768px` và `1280px`, hỗ trợ Light/Dark và 3 ngôn ngữ `vi`, `en`, `zh-TW`.

## Checklist QA

- [x] Ở `320px`, `390px`, `767px`, `768px`, `1280px`, kiểm tra không tràn ngang trên `/auth/signin` và `/auth/signup`.
- [x] Gửi đăng nhập nhiều lần khi đang pending: nút bị khóa và chỉ gửi 1 yêu cầu.
- [x] Phân biệt lỗi 401, 429, timeout/mạng trên form đăng nhập và giữ nguyên dữ liệu đã nhập.
- [x] Giữ `callbackUrl` (kèm query) khi chuyển qua lại giữa `/auth/signin` và `/auth/signup`, và từ chối open redirect (`//evil.com`).
- [x] Người dùng đã đăng nhập truy cập `/auth/signin` hoặc `/auth/signup` được chuyển hướng ngay.
- [x] Đăng xuất xóa `authToken` cũ và đồng bộ đăng xuất sang các tab khác đang mở.
- [x] **Happy path & Audit** — Đăng ký, đăng nhập, xem hồ sơ, đổi mật khẩu, kiểm tra `AuditLog` không chứa mật khẩu/token.
- [x] **Concurrent & Validation (`B-010`, `AUTH-05`)** — Đăng ký trùng đồng thời trả 201/409; mật khẩu > 72 byte UTF-8 bị từ chối với 400.
- [x] **Phân quyền & Trạng thái tài khoản (`AUTH-14`)** — Tài khoản inactive bị từ chối 401; thay đổi vai trò có hiệu lực ngay trên JWT hiện tại.
- [x] **Rate limiting (`AUTH-06`)** — Vượt ngưỡng trả 429 kèm `Retry-After` và không bị qua mặt bởi `X-Forwarded-For` giả mạo.
- [x] **FL-29 (`AUTH-12`)** — `/personality/invitation/check` không ghi `invitedAt` trước khi gọi `/personality/invitation/shown`.
- [x] **Production secrets (`B-002`, `AUTH-18`)** — Backend production từ chối `JWT_SECRET` trống/khoảng trắng hoặc placeholder `change-me-in-production`.
- [x] **Thu hồi phiên theo từng thiết bị (`AUTH-03`)** — `POST /auth/logout` hủy phiên hiện tại (thiết bị khác giữ phiên), đổi mật khẩu/admin reset/khóa tài khoản hủy toàn bộ phiên, từ chối legacy JWT thiếu `jti`, dọn phiên hết hạn qua `AuthSessionCleanupService` (đã kiểm chứng cả Jest E2E và Docker Compose production + Playwright).
- [x] **Bảo vệ BFF, CSRF, Trusted Proxy & Docker (`AUTH-25`)** — Mutation cross-origin hoặc thiếu header origin trả `403`, request thiếu `X-Internal-API-Key` trả `403`, `backend` gọi được outbound HTTPS qua `egress_net`, `postgres` bị cô lập không có egress.
- [x] **Tắt tự đăng ký công khai (`BIZ-01` / Gate 1)** — `POST /auth/register` trả `403 PUBLIC_REGISTRATION_DISABLED` khi `PUBLIC_REGISTRATION_ENABLED !== 'true'`; `/auth/signup`, `SignInForm` và `MainNav` ẩn luồng tự đăng ký và giữ nguyên cấp tài khoản HR/Admin (`gate1-policies.e2e-spec.ts`).

## Tái cấu trúc Release B · Wave B1 — Xóa vòng phụ thuộc `auth-client.ts` ↔ `team-center.ts`

1. **Vị trí cũ:** `frontend/lib/auth-client.ts` nhập `clearTeamNavScopeCache` từ `frontend/lib/team-center.ts`, tạo chu trình runtime `auth-client.ts -> team-center.ts -> api.ts -> auth-client.ts`.
2. **Vị trí mới:** Module lá không phụ thuộc `frontend/lib/team-nav-scope-cache.ts` (chỉ `import type { TeamScopeSummary }`), được `auth-client.ts` nhập trực tiếp để xóa cache trong `clearClientAuthState()`.
3. **Trách nhiệm di chuyển:** Trạng thái cache `navScope`, TTL `30_000 ms`, `clearTeamNavScopeCache()` và `getOrFetchTeamNavScope()`.
4. **Hằng số dùng chung:** `TEAM_NAV_SCOPE_TTL_MS = 30_000` (chỉ định nghĩa nội bộ trong `team-nav-scope-cache.ts`).
5. **Hành vi runtime bảo toàn:** `clearClientAuthState()`, `performSignOut()`, `handleUnauthorizedResponse()`, `resolveAccessToken()`, đồng bộ đăng xuất đa tab và thu hồi phiên/SSE không thay đổi.
6. **Hợp đồng bảo mật & cô lập:** Xóa cache điều hướng khi đăng xuất/chuyển tài khoản; không rò rỉ scope giữa các tài khoản (`smoke-sysadmin` → `smoke-mgr`); BFF CSRF `403`, thu hồi phiên `401` trên REST và SSE.
7. **Bằng chứng hồi quy:** Quét chu trình runtime `0/746` tệp; `frontend/lib/team-nav-scope-cache.test.ts` (`5/5` PASS); `auth-fl01.e2e-spec.ts` PASS; kiểm tra BFF/CSRF/SSE/account-switch thật (`csrfStatus: 403`, `sseAlice: 200`, `afterLogoutBff: 401`, `revokedSse: 401`).
8. **Hạn chế còn lại:** Hợp nhất `'default-academic'` (`ACADEMIC_ORGANIZATION_ID`) được hoãn sang các wave sau theo phạm vi Wave B1. Xem [Báo cáo Wave B1](../refactoring/release-b/wave-B1.md).
