# FL-14 — Người dùng, vai trò và phân quyền

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-46](../PROJECT_OVERVIEW.md#s-46), [S-47](../PROJECT_OVERVIEW.md#s-47), [S-42](../PROJECT_OVERVIEW.md#s-42), [S-43](../PROJECT_OVERVIEW.md#s-43). **Phát hiện** [B-014](../BUGS.md#b-014), [B-022](../BUGS.md#b-022), [B-026](../BUGS.md#b-026).

## Điều kiện và kết quả

- **Đầu vào** Có actor quản trị với quyền theo module/action.
- **Đầu ra** Tài khoản và quyền cập nhật, giới hạn ghi giữa các vai trò.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Admin list/export, create, import và đổi trạng thái"]
  S2["Quản lý role, quyền, role mặc định và sắp xếp"]
  S3["Đọc metadata và quyền thực tế"]
  S4["Chuyển admin qua đường xử lý riêng"]
  C -->|Có| S1
  C -->|Không| E["Trả trạng thái lỗi hoặc rỗng"]
  S1 --> S2
  S2 --> S3
  S3 --> S4
  S4 --> F["Hiển thị hoặc lưu kết quả"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Admin list/export, create, import và đổi trạng thái | Rà filter, CSV dài, lỗi input và quyền từng action. | `backend/src/admin/admin.controller.ts:71` |
| 2 | Quản lý role, quyền, role mặc định và sắp xếp | Kiểm vai trò bảo vệ và thay đổi thứ bậc. | `backend/src/admin/roles/roles.controller.ts:17` |
| 3 | Đọc metadata và quyền thực tế | JWT và quyền thiếu bị từ chối hoặc kiểm nội bộ theo route. | `backend/src/rbac/permissions.guard.ts:17` |
| 4 | Chuyển admin qua đường xử lý riêng | Kiểm tác vụ lặp, nguồn/đích và audit. | `backend/src/admin/admin.controller.ts:97` |

**Dữ liệu biên** Vai trò mặc định, user inactive, chuyển admin lặp, CSV trùng/dòng sai.

## Hành vi trên worktree

Màn hình admin hiển thị quyền bị từ chối với 403/404, lỗi hạ tầng có thử lại, thiếu phiên hoặc 401 đi tới đăng nhập. Ma trận course_homework có view/update/review/delete. Fixture MBTI parse JSON trong cùng realm trước khi so sánh. [B-014](../BUGS.md#b-014), [B-022](../BUGS.md#b-022), [B-026](../BUGS.md#b-026).

## Trạng thái tải ở màn hình quản trị

Xuất người dùng và lưu biểu mẫu có khóa đồng bộ. Nhập CSV và chuyển quyền quản trị khóa giao diện khi gửi và báo kết quả chưa xác định nếu mất phản hồi. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] **B11** — Mở menu quản trị trên viewport nhỏ rồi đi sang đường dẫn khác. Trước đây effect đóng menu sau khi pathname đổi. Giờ `app/admin/layout.tsx` tính trạng thái mở từ `openPath === pathname`. Kiểm tra đích mới hiển thị với menu đóng ngay.

- [ ] Bấm đúp, thử đóng bằng Escape hoặc nhấp bên ngoài, rồi mô phỏng timeout trong lúc nhập hoặc chuyển quyền.

- [ ] **Happy path** — Tạo tài khoản và cấp role đúng.
- [ ] **Validation** — Email trống/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout import và đổi role.
- [ ] **Phân quyền** — Grant thấp không sửa quyền cao trong fixture.
- [ ] **Thao tác lặp** — Gửi tạo/transfer hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Tài khoản cũ và danh sách rỗng.
- [ ] **Ca đặc thù** — Kiểm password không nằm trong DTO response và session ngừng hiệu lực sau suspend.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-014 · Playwright mock probe 503 và retry 200.
- [x] **PASS** · B-022/B-026 · Jest admin-org-rbac.e2e-spec.ts và org-unit-transfers.e2e-spec.ts.


## Giao diện Phase 4B

Chuyển `/admin/users`, `/admin/users/[id]`, `/admin/roles` và `/admin/roles/[id]` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, dọn literal màu ở `PermissionMatrix`, `AccountStats`, `EnterpriseUserTable` và `TransferAdminCard`.

- [ ] Kiểm tra Light/Dark, ma trận phân quyền RBAC và thao tác tài khoản trên trình duyệt (chưa kiểm chứng).

### Đối chiếu đăng ký và duyệt

Quyền duyệt toàn cục dựa vào Role.isSystemAdmin. Người duyệt theo đơn vị cần quyền course_assignment theo thao tác và cây đơn vị quản lý. Thử đổi User.orgUnitId và kiểm lại danh sách, đếm và duyệt bằng phiên hiện có. Xem [FL-03](FL-03-enrollment.md).

## Hồi quy [FL-07](FL-07-homework.md)

Gỡ đơn vị quản lý cuối cùng phải chặn dữ liệu bài nộp, kể cả với người được gán chấm. Chỉ Role.isSystemAdmin có phạm vi toàn cục.

## Ki?m to�n FL-14 (15/12/2026)

Chi ti?t: [FL-14-AUDIT-AND-IMPLEMENTATION-PLAN.md](../FL-14-AUDIT-AND-IMPLEMENTATION-PLAN.md).

- **?y quy?n quy?n h?n (F14-01):** t?o/s?a role b?i t�i kho?n kh�ng ph?i System Admin kh�ng du?c b?t quy?n m� ch�nh h? kh�ng c� hi?u l?c (RbacService.assertCanGrant), ngo�i ki?m c?p b?c. G? quy?n v?n du?c ph�p. H?i quy: HR (kh�ng c� site_settings.update) t?o ho?c s?a role c?p th?p v?i quy?n n�y nh?n 403.
- **Chuy?n admin (F14-02):** d�ch ph?i c� membership default-academic active; transaction ghi AuditLog ADMIN_TRANSFER (ngu?n, d�ch, actor). H?i quy: audit c� ctorId ngu?n v� esourceId d�ch.
- **Admin cu?i c�ng (F14-03):** d?m admin h?p l? (active, c� role admin, membership h?c thu?t active), d�ng cho update/status/delete v� LeaveDateService.
- **D? li?u c� nh�n (F14-04):** list, chi ti?t v� CSV ngu?i d�ng tr? Cache-Control: private, no-store.
- **Ch? duy?t:** ph?m vi OrgUnit cho danh s�ch ngu?i d�ng, ch�nh s�ch role ngang c?p v� t? s?a, thu h?i phi�n khi chuy?n admin (F14-05..07).

### K?t qu? ki?m ch?ng

Node v24.24.0. PostgreSQL c� l?p (container t?m, schema e2e_*): dmin-org-rbac.e2e-spec.ts v� org-unit-transfers.e2e-spec.ts; 	sc --noEmit backend. Chua ch?y tr�nh duy?t v� Playwright (chua ki?m ch?ng).
