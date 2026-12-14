# FL-01 — Đăng ký, đăng nhập và đăng xuất

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-08](../PROJECT_OVERVIEW.md#s-08), [S-07](../PROJECT_OVERVIEW.md#s-07). **Phát hiện** [B-002](../BUGS.md#b-002), [B-010](../BUGS.md#b-010), [B-020](../BUGS.md#b-020).

## Điều kiện và kết quả

- **Đầu vào** Workspace mặc định tồn tại, tài khoản mới cung cấp email/username/password.
- **Đầu ra** Tài khoản được ghi khi hợp lệ, phiên có accessToken khi credentials đúng và điều hướng theo callback.

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant W as Next.js
  participant A as AuthService
  participant D as PostgreSQL
  opt Tạo tài khoản mới
    U->>W: Gửi form đăng ký
    W->>A: POST /auth/register
    A->>D: Kiểm tra trùng và tạo tài khoản
    A-->>W: Kết quả đăng ký hoặc lỗi
  end
  U->>W: Gửi credentials
  W->>A: POST /auth/login
  A->>D: Tìm user active
  alt Credentials hợp lệ
    A-->>W: JWT và thông tin user
    W-->>U: Phiên và điều hướng
  else Credentials lỗi
    A-->>W: Lỗi xác thực
    W-->>U: Lỗi form
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Form kiểm tra input rồi đăng ký | Input sai hiện lỗi form, lỗi API vào nhánh báo lỗi, kiểm thử lại khi mất phản hồi. | `frontend/components/auth/sign-up-form.tsx:37` |
| 2 | AppController nhận DTO và chuyển AuthService | ValidationPipe trả 400 với lỗi DTO. | `backend/src/app.controller.ts:28` |
| 3 | Kiểm tra username/email, hash và tạo dữ liệu đăng ký | Kiểm tra trùng và race hai đăng ký đồng thời. | `backend/src/auth/auth.service.ts:44` |
| 4 | NextAuth gọi login và ánh xạ token vào phiên | Lỗi credentials không tạo phiên. | `frontend/lib/auth.ts:33` |
| 5 | Chuyển về callback hoặc trang mặc định | Kiểm tra URL callback không hợp lệ. | `frontend/app/auth/signin/page.tsx:24` |

**Dữ liệu biên** Username/email trùng, callback có query, tài khoản ngừng hoạt động, logout rồi dùng nút Back.

## Hành vi trên worktree

Production yêu cầu JWT_SECRET và NEXTAUTH_SECRET riêng, tối thiểu 32 byte. Nest kiểm JWT_SECRET trước khi chạy migration. NextAuth kiểm NEXTAUTH_SECRET tại auth. Khi đăng ký trùng đồng thời, request đến sau nhận 409 như nhánh trùng phát hiện trước khi ghi. Client Axios legacy giữ export và ID dạng string. [B-002](../BUGS.md#b-002), [B-010](../BUGS.md#b-010), [B-020](../BUGS.md#b-020).

## Phase 2.5 · Bố cục mobile và nhãn dùng chung

Bố cục mobile từng ảnh hưởng cả desktop. Thử các bước dưới đây ở 767px. Tại 768px và 1280px, so sánh bố cục và thao tác với e6a2505. Trên cả hai phiên bản, kiểm tra [nhãn](../../DESIGN.md) đậm vừa, không bị cắt hoặc lẫn với mô tả. Từ 48rem giữ bố cục cũ.

Trang đăng nhập dùng nhận diện của MainNav. Form đăng nhập và đăng ký căn trên ở màn hình hẹp, nhãn đậm hơn trên cả web và mobile. Kiểm tra sáu nhãn đăng ký sau khi tải phông chữ ở 320, 390, 767, 768 và 1280px. Mỗi nhãn có độ đậm 600, phần ghi chú tùy chọn nhẹ hơn, trang không tràn ngang.

## Checklist QA

- [ ] Ở 320px mở bàn phím, nhập sai và cuộn đến trường báo lỗi, nút gửi và liên kết chuyển form.

- [ ] Dùng mạng chậm rồi gửi đăng nhập, đăng ký hoặc đăng xuất hai lần. Mỗi thao tác chỉ gửi một yêu cầu trong lúc nút bị khóa. Đăng nhập và đăng ký giữ trạng thái đang xử lý đến khi chuyển trang. Khi có lỗi, nút mở lại và dữ liệu đã nhập vẫn còn.

- [ ] **Lỗi đăng ký** — Cho `POST /auth/register` trả 409 hoặc ngắt mạng. Kiểm tra biểu mẫu xử lý lỗi ngay khi request kết thúc và Network không có `GET /health` phát sinh.
- [ ] **Giới hạn đăng nhập** — Giữ API đăng nhập không phản hồi. Kiểm tra yêu cầu từ NextAuth tới API kết thúc sau khoảng 15 giây.

Sau khi phiên đăng nhập có hiệu lực, LMS có thể hiện lời mời khảo sát cho tài khoản mới đủ điều kiện. Lời mời giữ nguyên trang đích sau đăng nhập. Khi API khảo sát lỗi, người dùng vẫn tiếp tục dùng LMS. [FL-29](FL-29-personality-assessment.md)

- [ ] **Happy path** — Hoàn thành đăng ký và đăng nhập rồi đăng xuất.
- [ ] **Validation** — Email sai, password rỗng/quá dài.
- [ ] **Mất mạng hoặc timeout** — Ngắt mạng ở submit signup và login.
- [ ] **Phân quyền** — Login tài khoản inactive, API với token hết hạn.
- [ ] **Thao tác lặp** — Hai yêu cầu đăng ký cùng username.
- [ ] **Dữ liệu cũ hoặc rỗng** — Khởi tạo trên schema rỗng có migration.
- [ ] **Ca đặc thù** — Callback về link mời có token và về attendance.
- [ ] **Ca đặc thù** — Kiểm tra chế độ cấu hình secret khi chạy deployment.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-002 · fixture production Node và NextAuth qua Playwright.
- [x] **PASS** · B-010 · Jest admin-courses.e2e-spec.ts gửi đăng ký đồng thời, 201/409.
- [x] **PASS** · B-020 · git grep module và TypeScript frontend.
