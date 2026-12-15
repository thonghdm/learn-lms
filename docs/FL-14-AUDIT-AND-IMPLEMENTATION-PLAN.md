# FL-14 — Audit và kế hoạch triển khai: người dùng, vai trò, RBAC, chuyển admin

Nhánh `fix/fl-14-users-roles-rbac`, tách từ FL-13 `bc87a983ab3ee08bb8a5c4182f06bd3c17c26aff` (đã xác minh bằng `git fetch` trùng `origin/fix/fl-13-notifications-realtime-email`; mới hơn mốc `4b15031` trong đề bài). Luồng: [FL-14](flows/FL-14-accounts-rbac.md). Thứ tự merge: FL-02 → … → FL-13 → FL-14.

## 1. Phát hiện

| ID | Mức | Trạng thái | Checklist | Mô tả |
| --- | --- | --- | --- | --- |
| F14-01 | Cao | CONFIRMED, đã sửa | RBAC-04, 10, 11 | `RolesService.create/update` chỉ kiểm cấp bậc (`assertBelow`). Actor không phải System Admin có `role.create/update` tạo hoặc sửa role cấp thấp với quyền mình không có (ví dụ `site_settings.update`) rồi gán cho tài khoản dưới quyền. Sửa: `RbacService.assertCanGrant` (`rbac.service.ts`) — quyền được bật mới phải là quyền actor đang có hiệu lực; chỉ ràng buộc phần quyền thêm so với role hiện tại, gỡ quyền không bị chặn. System Admin không bị ràng buộc. |
| F14-02 | Cao | CONFIRMED, đã sửa | RBAC-14, 15 | `transferAdmin` không ghi AuditLog trong transaction và không kiểm tra membership học thuật active của đích. Sửa: kiểm `Membership(default-academic).active` và ghi `AuditLog` `ADMIN_TRANSFER` (actorId, resourceId đích, metadata nguồn/đích, không bí mật) trong cùng `RbacService.mutate`. |
| F14-03 | Trung bình | CONFIRMED, đã sửa | RBAC-05, 09 | Bảo vệ System Admin cuối cùng (`protectLastAdmin`, `LeaveDateService`) đếm mọi admin active, kể cả tài khoản không có membership học thuật active. Sửa: dùng chung `eligibleAdminWhere` (active + `role='admin'` hoặc `Role.isSystemAdmin` + membership `default-academic` active); `protectLastAdmin` đếm các admin hợp lệ *khác* đích. |
| F14-04 | Thấp | CONFIRMED, đã sửa | RBAC-13 | Danh sách, chi tiết và CSV người dùng thiếu `Cache-Control`. Sửa: `private, no-store`. |
| F14-05 | Cao | NEEDS BUSINESS DECISION | RBAC-06 | `GET /admin/users`, `/users/:id`, export và số liệu chỉ cần `employee.view`, không lọc theo OrgUnit quản lý; update/delete dựa trên cấp bậc vai trò. Chưa có chính sách đã duyệt cho phạm vi người dùng. Phương án: A) giữ toàn cục theo `employee.view` (hiện tại); B) giới hạn theo cây OrgUnit quản lý như FL-03/FL-07; C) A cho list nhưng B cho ghi. Không tự áp dụng vì sẽ phá vỡ các vai trò HR hiện có. |
| F14-06 | Trung bình | NEEDS BUSINESS DECISION | RBAC-04, 08 | Chưa có chính sách cho: role ngang cấp/peer, tự sửa (hiện bị chặn với non-admin vì `assertBelow`), đổi `orgUnitId` của người dùng khi không có phạm vi, và gán role đã có sẵn quyền vượt actor (mô hình hiện tại chỉ so cấp bậc). |
| F14-07 | Thấp | NEEDS BUSINESS DECISION | RBAC-14 | Chuyển admin không thu hồi phiên của nguồn/đích; quyền sống theo DB nên mất hiệu lực ngay. Cho phép nhiều System Admin đồng thời (chuyển tới admin sẵn có vẫn được). |
| F14-08 | — | VERIFIED AS-IS | RBAC-03 | `PermissionsGuard` từ chối mặc định khi thiếu metadata (non-admin), từ chối tài khoản inactive; `/admin/lessons*` và dashboard chỉ System Admin. `course_homework` có đủ view/update/review/delete. B-022, B-026, B-014 giữ nguyên. |
| F14-09 | — | VERIFIED AS-IS | RBAC-05, 10, 11 | `isSystemAdmin` bất biến qua API; role System Admin, role mặc định và role đang gán không xóa được (409); `setDefault` chỉ ảnh hưởng tài khoản mới; mọi mutation role/user chạy trong `RbacService.mutate` (khóa `TenantConfig FOR UPDATE`) nên các race role/gán/xóa/chuyển admin/suspend được tuần tự hóa. |
| F14-10 | — | VERIFIED AS-IS | RBAC-07, 12, 13 | Mật khẩu hash bcrypt, `safeProfile` loại `password`; import kiểm quyền gán role từng dòng qua `createInTransaction`, từng dòng một transaction (partial success, báo lỗi theo dòng); export dùng danh sách cột tường minh và `csvCell` chống formula injection. |
| F14-11 | — | VERIFIED AS-IS | RBAC-09 | Suspend/đổi mật khẩu thu hồi `AuthSession` trong transaction rồi gọi `invalidateUser` sau commit; kích hoạt lại không khôi phục phiên đã thu hồi. |

## 2. Bảng chuẩn

**Quyền hiệu lực.** `isAdmin` = `User.role='admin'` hoặc có role `isSystemAdmin`. Quyền non-admin = `active && canAccessConsole && ∃ role.permissions[module][action]===true`. Cấp bậc `highestLevel` = min `Role.level` (admin = 1). Không dùng tên role.

**Endpoint quản trị người dùng/role.** Quyền theo `RequirePermission`: users list/detail/export `employee.view`; create/import `employee.create`; update/status/transfer-admin `employee.update` (transfer thêm yêu cầu System Admin trong service); delete `employee.delete`; roles view/create/update(reorder, set-default, patch)/delete `role.*`. Thiếu metadata → non-admin bị 403.

**Ủy quyền.** Gán/sửa/xóa mục tiêu yêu cầu `assertBelow` (cấp actor nhỏ hơn cấp mục tiêu). Role System Admin chỉ do System Admin gán. **Mới (F14-01):** tạo/sửa role không được bật quyền actor không có.

| Actor | Mục tiêu | Thao tác | Kết quả |
| --- | --- | --- | --- |
| Non-admin `role.create`, cấp 3 | — | Tạo role cấp 9 với quyền họ không có | 403 (mới) |
| Non-admin `role.create` | — | Tạo role cấp 9 chỉ với quyền họ có | 201 |
| Non-admin `role.update` | Role cấp thấp | Thêm quyền họ không có | 403 (mới) |
| Non-admin `role.update` | Role cấp thấp | Gỡ quyền | cho phép |
| Non-admin | Role cùng/cao cấp | Sửa, reorder, set default | 403 |
| Non-admin | Bất kỳ | Gán/tạo role System Admin | 403 |
| Non-admin | Chính mình | Đổi role | 403 (`assertBelow`) |
| Bất kỳ | Role System Admin | Sửa/xóa/đặt mặc định | 403/409/400 |

**System Admin.** Bất biến `Role.isSystemAdmin`. Không tắt/xóa/hạ quyền admin hợp lệ cuối (409), cả ở update, status, delete và `LeaveDateService`. Chuyển admin: transaction; nguồn mất role admin, nhận role mặc định nếu không còn role, đích nhận role admin; cả hai trong một commit.

**Vòng đời tài khoản.** Suspend/đổi mật khẩu thu hồi `AuthSession` và đóng SSE; leave-date tự động theo cùng quy tắc admin cuối; membership/OrgUnit không bị xóa lịch sử.

**CSV.** Import chấp nhận `csv` hoặc `rows`; từng dòng một transaction (partial success đã duyệt, không đổi). Export: cột cố định, BOM UTF-8, chống `= + - @`, `no-store`. Không có preview endpoint.

**Khóa.** Mọi ghi nhạy cảm qua `RbacService.mutate`; tải lại actor/target/role sau khóa; unique (username/email/code) → 409 (P2002).

## 3. Kiểm chứng

Xem phần kết quả trong [FL-14](flows/FL-14-accounts-rbac.md#kiểm-toán-fl-14-15122026).

## 4. Hạn chế

- Không có preview CSV, không idempotency; không tự retry mutation không chắc chắn (giao diện báo kết quả chưa xác định).
- Chưa chạy lại Playwright; kiểm chứng trình duyệt dời QA phát hành.
- Quyết định chờ duyệt: F14-05, F14-06, F14-07.
- Không đổi Prisma schema hay migration.
