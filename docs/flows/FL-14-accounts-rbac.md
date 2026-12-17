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

## Kiểm toán FL-14 (15/12/2026)

Chi tiết đầy đủ: [FL-14-AUDIT-AND-IMPLEMENTATION-PLAN.md](../FL-14-AUDIT-AND-IMPLEMENTATION-PLAN.md).

- **Phạm vi nhân sự (`D14-01`):** `employee.*` giữ phạm vi toàn cục trong `default-academic` (không áp dụng cho tổ chức riêng, không cấp quyền cho FL-03/07/08/10/12/13/Team Center).
- **Ủy quyền & chống leo thang (`D14-02`):** Ngoài kiểm cấp bậc `assertBelow`, mọi tạo/sửa role, tạo/sửa user, import CSV và default role đều kiểm tập con quyền (`RbacService.assertCanGrant`). Chặn sửa role gán cho chính mình hoặc tài khoản ngang/cao cấp; bảo vệ thao tác kiểm soát credential bằng `assertCanControl`; `reorder` và `set-default` chỉ dành cho System Admin.
- **Chuyển giao Admin (`D14-03`):** Thực thi nguyên tử trong `RbacService.mutate` (`TenantConfig FOR UPDATE`), kiểm tra membership học thuật active cả hai phía, đồng bộ `Membership.role`, thu hồi toàn bộ `AuthSession` của **cả nguồn và đích**, ghi `AuditLog` `ADMIN_TRANSFER` và ngắt SSE sau commit. `TransferAdminCard` thông báo rõ cả hai tài khoản phải đăng nhập lại.
- **System Admin chuẩn (`D14-04`):** Quyền System Admin học thuật chỉ dựa trên `Role.isSystemAdmin` (kèm tài khoản active và membership `default-academic` active); loại bỏ bỏ qua kiểm tra bằng `User.role === 'admin'`.
- **Dữ liệu cá nhân & bảo vệ admin cuối:** Danh sách, chi tiết và CSV người dùng trả `Cache-Control: private, no-store`; bảo vệ admin cuối dùng chung `eligibleAdminWhere` cho update, status, delete và `LeaveDateService`.

### Kết quả kiểm chứng (15/12/2026)

Node `v24.24.0`, `pnpm 10.28.2`, PostgreSQL cô lập (`127.0.0.1:55514`, schema `e2e_*`, bật `InternalApiKeyGuard`): `fl14-rbac-security.e2e-spec.ts` (4/4 PASS, gồm Case A/B/C chồng lấn thực sự), `admin-org-rbac.e2e-spec.ts` (2/2 PASS), `org-unit-transfers.e2e-spec.ts` (1/1 PASS), `backend tsc --noEmit` + `build` PASS, `frontend tsc --noEmit` PASS. `eslint` frontend gặp lỗi thiếu `eslint-plugin-import` trong môi trường; kiểm thử trình duyệt/Playwright chưa chạy (dời QA phát hành).

### Đối chiếu [FL-17](FL-17-training-rules.md)

Giao khóa tập trung cần course_assignment:create, độc lập quyền duyệt và phạm vi quản lý. Kiểm lại phiên, membership và quyền sau khóa TenantConfig. Tạo hoặc kích hoạt lại nhân viên, đổi vai trò và chuyển quyền quản trị chạy đồng bộ sau commit. Thử thu hồi quyền khi thao tác đang chờ khóa.

### Hardening Gate 1 (`BIZ-02`, `BIZ-04`)

- **Chuyển đổi quyền vai trò (`backend/scripts/transition-gate1-role-permissions.cjs`):** Hỗ trợ `--dry-run` (mặc định) và `--apply` idempotent dưới khóa `TenantConfig FOR UPDATE` + ghi `AuditLog`; chuyển `course_assignment` -> `enrollment_management` cho vai trò quản lý cửa hàng/khu vực/nhượng quyền, giữ nguyên `system_admin`, `hq_manager`/L&D trung tâm, và gắn cờ `AMBIGUOUS_REQUIRES_APPROVAL` cho vai trò tùy chỉnh mơ hồ.
- **Hiển thị & tái kích hoạt `leaveDate`:** `userDraft` (`frontend/components/admin/users/user-form.ts`) quy đổi `leaveDate` sang múi giờ `Asia/Ho_Chi_Minh` (`UTC+7`) để tránh lệch lùi 1 ngày khi lưu lại; `EnterpriseUsersService.update` xóa `leaveDate` quá hạn về `null` khi tái kích hoạt tài khoản không truyền `leaveDate` mới, giữ nguyên `ADMIN_MANUAL` và `OrgUnitTransfer` đã hủy.
- **Kiểm chứng:** `gate1-policies.e2e-spec.ts` (PG 16 cô lập) và `frontend/tests/gate1-roles-and-policies.spec.ts` (Playwright).
