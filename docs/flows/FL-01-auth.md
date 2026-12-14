# FL-01 — Đăng ký, đăng nhập và đăng xuất

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [Báo cáo kiểm toán FL-01](../FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md)

**Màn hình** [S-08](../PROJECT_OVERVIEW.md#s-08), [S-07](../PROJECT_OVERVIEW.md#s-07). **Phát hiện** [B-002](../BUGS.md#b-002), [B-010](../BUGS.md#b-010), [B-020](../BUGS.md#b-020), [AUTH-01..AUTH-24](../FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md).

## Điều kiện và kết quả

- **Đầu vào** Workspace mặc định tồn tại, tài khoản mới cung cấp email/username/password hợp lệ (mật khẩu ≤ 72 byte UTF-8).
- **Đầu ra** Tài khoản được ghi khi hợp lệ, phiên NextAuth có `accessToken` và `accessTokenExpires` khớp hạn 1 ngày của JWT, ghi nhận audit `AUTH.REGISTER` / `AUTH.LOGIN` / `AUTH.PASSWORD_CHANGE`, và điều hướng theo `callbackUrl` hợp lệ.

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant W as Next.js & NextAuth
  participant R as AuthRateLimitGuard
  participant A as AuthService
  participant D as PostgreSQL
  opt Tạo tài khoản mới
    U->>W: Gửi form đăng ký (giữ callbackUrl)
    W->>R: POST /auth/register
    R->>A: Kiểm tra giới hạn tần suất
    A->>D: Kiểm tra trùng, giới hạn 72 byte UTF-8 và tạo tài khoản
    A-->>W: Kết quả hoặc 409 / 400 / 429
  end
  U->>W: Gửi credentials
  W->>R: POST /auth/login (timeout 15s)
  R->>A: Kiểm tra giới hạn tần suất theo IP & username
  A->>D: Tìm user active, đối chiếu bcrypt, ghi AuditLog
  alt Credentials hợp lệ
    A-->>W: JWT (1d) và thông tin user (đã lọc password)
    W-->>U: Phiên NextAuth (maxAge 1d), đồng bộ token vào auth-client và điều hướng
    opt Đủ điều kiện FL-29
      W->>A: POST /personality/invitation/check (chỉ đọc)
      A-->>W: invite=true
      W->>A: POST /personality/invitation/shown (sau khi mở hộp thoại)
    end
  else Credentials lỗi / Rate limit / Lỗi mạng
    A-->>W: 401 / 429 / 5xx hoặc timeout
    W-->>U: Thông báo lỗi phân biệt theo loại, giữ nguyên dữ liệu đã nhập
  end
  opt Hết hạn phiên hoặc Đăng xuất
    W->>W: Phát hiện 401 / TokenExpired hoặc bấm Đăng xuất
    W->>W: performSignOut(): xóa state, xóa authToken cũ, phát sự kiện storage liên tab
    W-->>U: Điều hướng về /auth/signin (giữ callbackUrl khi 401)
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

## Quyết định nghiệp vụ còn mở

- **AUTH-03:** Thu hồi JWT ngay sau đăng xuất, đổi mật khẩu hoặc thu hồi phiên từ quản trị (đề xuất thêm `User.tokenVersion` và `POST /auth/logout`).
- **AUTH-09:** Tự đăng ký công khai hiện tự gán `OrgUnit` `HQ` (cần chốt giữ nguyên hay tách đơn vị `PUBLIC`/`EXTERNAL`).
- **AUTH-19:** Quy trình xác minh email và quên/đặt lại mật khẩu tự phục vụ.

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
