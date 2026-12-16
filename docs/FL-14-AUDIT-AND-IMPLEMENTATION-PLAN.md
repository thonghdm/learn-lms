# FL-14 — Báo cáo kiểm toán & triển khai: Người dùng, vai trò, RBAC và chuyển giao Admin

- **Nhánh:** `fix/fl-14-users-roles-rbac`
- **Gốc FL-13 đã xác minh:** `bc87a983ab3ee08bb8a5c4182f06bd3c17c26aff` (`origin/fix/fl-13-notifications-realtime-email`, mới hơn mốc `4b15031` trong đề bài)
- **Tài liệu luồng:** [FL-14-accounts-rbac.md](flows/FL-14-accounts-rbac.md)
- **Thứ tự merge bắt buộc:** `FL-02 → FL-03 → FL-04 → FL-05 → FL-06 → FL-07 → FL-08 → FL-09 → FL-10 → FL-11 → FL-12 → FL-13 → FL-14`

---

## 1. Bảng phát hiện và trạng thái xử lý

| ID | Mức độ | Trạng thái | Mục RBAC | Tệp & dòng tham chiếu | Nguyên nhân gốc & xử lý |
| --- | --- | --- | --- | --- | --- |
| F14-01 | Cao | CONFIRMED · Đã sửa | RBAC-04, 10, 11 | `backend/src/rbac/rbac.service.ts` (`assertCanGrant`, `assertCanControl`, `assignableRoles`), `backend/src/admin/roles/roles.service.ts` (`create`, `update`, `reorder`, `setDefault`), `backend/src/admin/enterprise-users/enterprise-users.service.ts` (`update`, `remove`) | Trước đây chỉ kiểm cấp bậc (`assertBelow`). Nay áp dụng quy tắc tập con quyền (`assertCanGrant`) đồng nhất cho tạo/sửa role, tạo người dùng, gán/thay thế role, import CSV và default role; chặn tự sửa/tác động lên role hoặc tài khoản ngang/cao cấp, chặn sửa role đang gán cho chính mình hoặc tài khoản cấp cao hơn (`RolesService.update`), bảo vệ thao tác kiểm soát thông tin đăng nhập (`password`, `email`, `username`, `active`, `canAccessConsole`, `leaveDate`) bằng `assertCanControl`, và giới hạn `reorder` / `set-default` chỉ dành cho System Admin (`D14-02`). |
| F14-02 | Cao | CONFIRMED · Đã sửa | RBAC-14, 15 | `backend/src/admin/enterprise-users/enterprise-users.service.ts` (`transferAdmin`), `frontend/components/admin/users/TransferAdminCard.tsx`, `frontend/lib/i18n/locales/{vi,en,zh-TW}.ts` | `transferAdmin` trước đây không kiểm tra membership học thuật active cho cả hai phía, không thu hồi `AuthSession`, không đồng bộ `Membership.role` và không ghi `AuditLog`. Nay khóa `TenantConfig FOR UPDATE`, kiểm tra cả nguồn & đích active + membership `default-academic` active, chuyển `Role.isSystemAdmin`, cập nhật `User.role` & `Membership.role`, giữ các role hợp lệ khác, giữ ít nhất 1 admin hợp lệ, thu hồi toàn bộ `AuthSession` của **cả nguồn và đích**, ghi `AuditLog` `ADMIN_TRANSFER` trong cùng transaction, và chỉ gọi `realtime.invalidateUser` sau commit (`D14-03`). |
| F14-03 | Trung bình | CONFIRMED · Đã sửa | RBAC-05, 09 | `backend/src/rbac/rbac.service.ts` (`eligibleAdminWhere`, `quotaWhere`), `backend/src/admin/enterprise-users/enterprise-users.service.ts` (`protectLastAdmin`), `backend/src/admin/enterprise-users/leave-date.service.ts` (`suspendDeparted`) | Trước đây đếm `User.role === 'admin'` không có `Role.isSystemAdmin` hoặc thiếu `canAccessConsole` / membership học thuật active. Nay dùng chuẩn `eligibleAdminWhere` (`active = true`, `canAccessConsole = true`, có `Role.isSystemAdmin`, có `Membership(default-academic).active = true`) cho cả `protectLastAdmin`, `transferAdmin` và `LeaveDateService`. |
| F14-04 | Cao | CONFIRMED · Đã sửa | RBAC-01, 02, 04 | `backend/src/rbac/rbac.service.ts` (`isAdmin`), `backend/src/auth/jwt.strategy.ts`, `backend/src/courses/courses.service.ts`, `backend/src/lessons/lessons.service.ts`, `backend/src/team-center/team-scope.service.ts`, `backend/src/organizations/{legacy-access.interceptor.ts,organization-access.service.ts,organizations.service.ts}`, `frontend/components/admin/users/TransferAdminCard.tsx` | Trước đây `User.role === 'admin'` có thể vượt quyền học thuật (`isAdmin`, `LegacyAccessInterceptor`, `courses/lessons` draft access, `TeamScopeService`, `OrganizationsService.create`, `OrganizationAccess` trên `default-academic`). Nay chuẩn hóa quyền System Admin học thuật dựa trên `Role.isSystemAdmin` (`D14-04`), đồng thời giữ nguyên cơ chế tổ chức riêng. |
| F14-05 | Thấp | CONFIRMED · Đã sửa | RBAC-13 | `backend/src/admin/admin.controller.ts` | Bổ sung `Cache-Control: private, no-store` cho danh sách người dùng, chi tiết người dùng và xuất CSV. |
| F14-06 | — | APPROVED AS-IS (D14-01) | RBAC-06 | `backend/src/admin/enterprise-users/enterprise-users.service.ts` | Quyết định `D14-01`: `employee.view/create/update/delete` giữ phạm vi quản trị nhân sự **toàn cục** trong `default-academic` (ngoại lệ có chủ đích so với phạm vi cây `OrgUnit` của FL-03/FL-07), không mở rộng sang tổ chức riêng và không cấp quyền duyệt ghi danh, bài tập, bài thi, chứng chỉ, khảo sát ẩn danh, thông báo, email log hay Team Center. |
| F14-07 | — | VERIFIED AS-IS | RBAC-03 | `backend/src/rbac/permissions.guard.ts` | Từ chối mặc định khi thiếu `@RequirePermission` (trừ System Admin); chặn tài khoản `active = false`; ma trận `course_homework` đủ 4 action `view/update/review/delete`. Giữ nguyên B-014, B-022, B-026. |
| F14-08 | — | VERIFIED AS-IS | RBAC-07, 12, 13 | `backend/src/admin/enterprise-users/enterprise-users.service.ts`, `backend/src/admin/import.dto.ts` | `bcrypt` hash mật khẩu; `safeProfile` loại bỏ `password`; import CSV từng dòng một transaction (partial success) dùng chung `createInTransaction`; export CSV dùng danh sách cột tường minh và `csvCell` chống formula injection. |

---

## 2. Chính sách phạm vi quản trị nhân sự (D14-01)

- **Phạm vi được phép:** Quyền `employee.view` cho phép xem danh sách, chi tiết, tìm kiếm, đếm quota/MBTI và xuất `users.csv` trên toàn bộ `default-academic`, không phụ thuộc `OrgUnitManager`. `employee.create/update/delete` áp dụng cho nhân sự học thuật kèm ràng buộc cấp bậc (`assertBelow`), tập con quyền (`assertCanGrant`), kiểm soát tài khoản nhạy cảm (`assertCanControl`) và bảo vệ System Admin cuối cùng.
- **Giới hạn cách ly:** Không dùng tên role (`hr`, `admin`...) để phân quyền; không áp dụng cho tổ chức riêng (`/organizations/*`); không để lộ membership/role của tổ chức riêng; không cấp quyền toàn cục cho duyệt đăng ký (FL-03), chấm bài tập (FL-07), kết quả thi (FL-08), chứng chỉ (FL-10), báo cáo khảo sát ẩn danh (FL-12), nhắm mục tiêu thông báo/email log (FL-13) hoặc Team Center.
- **Tác động liên workspace:** Các thao tác cấp tài khoản như `active = false` hoặc đổi `password` trên bảng `User` dùng chung toàn hệ thống (bảo vệ bởi `AuthSession` revocation); tài liệu hóa rõ ràng là hành vi tài khoản ở mức nền tảng, không thay đổi membership của tổ chức riêng.

---

## 3. Quy tắc System Admin chuẩn hóa & tương thích dữ liệu cũ (D14-04)

- **Chuẩn quyền học thuật:** `isAdmin(actor)` chỉ kiểm tra `actor.userRoles.some(link => link.role.isSystemAdmin)`. `JwtStrategy` tính `isSystemAdmin` trực tiếp từ `User.userRoles` trên mỗi phiên hợp lệ.
- **Khả năng hợp lệ làm admin cuối (`eligibleAdminWhere`):** `active: true`, `canAccessConsole: true`, có `Role.isSystemAdmin = true`, và có `Membership(organizationId = 'default-academic', active = true)`.
- **Cô lập legacy `User.role === 'admin'`:**
  - `CoursesService` và `LessonsService` kiểm tra `viewer?.isSystemAdmin === true` thay vì `viewer?.role === 'admin'`.
  - `LegacyAccessInterceptor` dùng `req.user?.isSystemAdmin === true`; không cho phép tài khoản `role='admin'` giả mạo vượt quyền `/users/*` hoặc khóa nháp.
  - `TeamScopeService` tính `canAccessConsole` từ `actor.canAccessConsole` hoặc `Role.isSystemAdmin`.
  - `OrganizationAccess.context` hạ `membership.role` trên `'default-academic'` nếu `membership.role === 'admin'` nhưng user không có `Role.isSystemAdmin`; `OrganizationsService.updateMember` chặn sửa membership `'default-academic'` qua route `/organizations`.
  - `OrganizationsService.create` yêu cầu `user.isSystemAdmin === true`.
- **Tương thích ngược & kế hoạch đối soát:** Migration `20261207130000_enterprise_org_rbac_users` đã backfill `UserRole` (`system_admin` cho các `User` có `role = 'admin'`, `employee` cho phần còn lại). Do đó, mọi tài khoản admin hợp lệ sinh ra từ seed/migration chuẩn đều đã có `Role.isSystemAdmin`. Bất kỳ bản ghi legacy nào chỉ đặt `User.role = 'admin'` mà thiếu `UserRole` (`system_admin`) sẽ không còn quyền System Admin học thuật và cần được đối soát/gán role qua System Admin hợp lệ (không tự động nâng quyền).

---

## 4. Ma trận leo thang đặc quyền & ủy quyền (D14-02)

| Actor hiện tại | Mục tiêu | Thao tác yêu cầu | Quyền/trạng thái sau | Kết quả |
| --- | --- | --- | --- | --- |
| Non-System-Admin có `role.create` (cấp 3) | Role mới (cấp 8) | Tạo role bật quyền actor **không có** (vd `site_settings.update`) | Có quyền vượt actor | **403 Forbidden** |
| Non-System-Admin có `role.create` (cấp 3) | Role mới (cấp 8) | Tạo role chỉ gồm quyền actor **đang có** | Tập con quyền actor | **201 Created** |
| Non-System-Admin có `role.update` (cấp 3) | Role cấp 8 | Bật thêm quyền actor **không có** | Có quyền vượt actor | **403 Forbidden** |
| Non-System-Admin có `role.update` (cấp 3) | Role cấp 8 | Giữ nguyên hoặc gỡ bớt quyền | Không tăng quyền | **200 OK** |
| Non-System-Admin có `role.update` | Role gán cho **chính mình** hoặc cho tài khoản cấp cao/ngang hàng | Sửa metadata hoặc quyền role | Tự sửa / tác động cấp cao | **403 Forbidden** |
| Non-System-Admin có `role.update` | Hệ thống role | `PATCH /admin/roles/reorder` hoặc `PATCH /admin/roles/:id/set-default` | Đổi thứ bậc / role mặc định | **403 Forbidden** |
| Non-System-Admin có `employee.create` | Tài khoản mới | Tạo user hoặc **CSV import** gán role cấp thấp nhưng chứa quyền actor không có | User có quyền vượt actor | **403 / Dòng import lỗi** |
| Non-System-Admin có `employee.create` | Tài khoản mới (không truyền `roleIds`) | Khi role mặc định có quyền vượt actor | Tự động gán role vượt quyền | **403 Forbidden** |
| Non-System-Admin có `employee.update` (cấp 3) | Tài khoản ngang cấp (cấp 3) hoặc cao hơn / System Admin / **chính mình** | Bất kỳ cập nhật hoặc xóa | Sửa ngang/cao cấp/tự sửa | **403 Forbidden** |
| Non-System-Admin có `employee.update` (cấp 3) | Tài khoản cấp 8 đang giữ quyền actor không có (vd `course.create`) | Đổi `password`, `email`, `username`, `active`, `canAccessConsole`, `leaveDate`, hoặc `roleIds` | Chiếm quyền kiểm soát credential | **403 Forbidden** (`assertCanControl`) |
| Non-System-Admin có `employee.update` (cấp 3) | Tài khoản cấp 8 đang giữ quyền actor không có | Sửa thông tin hành chính thông thường (vd `jobTitle`) | Không đổi credential/quyền | **200 OK** |
| Bất kỳ non-System-Admin | Tài khoản bất kỳ | Gán role `isSystemAdmin` hoặc đặt `isSystemAdmin: true` | Nâng lên System Admin | **403 / 400** |
| System Admin | Role `isSystemAdmin` | Sửa, xóa hoặc đặt làm mặc định | Phá vỡ role bảo vệ | **403 / 409 / 400** |

---

## 5. Hợp đồng chuyển giao Administrator & thu hồi phiên (D14-03)

- **Điều kiện:** Chỉ System Admin hợp lệ (`isAdmin && active && membership('default-academic').active`) được khởi tạo; nguồn ≠ đích; đích phải `active` và có `membership('default-academic').active`; hỗ trợ nhiều System Admin đồng thời.
- **Trình tự nguyên tử trong `RbacService.mutate` (`TenantConfig FOR UPDATE`):**
  1. Tái kiểm tra nguồn, đích và membership học thuật active sau khi giữ khóa.
  2. Gỡ `UserRole` `isSystemAdmin` của nguồn, upsert `system_admin` cho đích; giữ nguyên các role hợp lệ khác. Nếu nguồn không còn role nào, gán role mặc định (`isDefault: true, isSystemAdmin: false`).
  3. Cập nhật `User.role` (`student` nếu nguồn từng là `'admin'`, giữ `canAccessConsole` nếu còn role khác) và `Membership.role` (`learner` cho nguồn, `admin` cho đích).
  4. Kiểm tra quota người dùng (`quotaWhere`) và đảm bảo số lượng `eligibleAdminWhere >= 1`.
  5. Thu hồi **toàn bộ `AuthSession`** đang hoạt động (`revokedAt = now`) của **cả nguồn và đích** (buộc cả hai đăng nhập lại trên mọi thiết bị).
  6. Ghi `AuditLog` (`action: 'ADMIN_TRANSFER'`, `actorId`, `resourceType: 'User'`, `resourceId: targetId`, `metadataJson: { sourceUserId, targetUserId }`).
- **Sau commit:** Gọi `realtime.invalidateUser` cho cả hai tài khoản để đóng SSE ngay. Nếu mất phản hồi HTTP sau commit, giao diện (`TransferAdminCard`) không tự gửi lại yêu cầu mà hiển thị trạng thái kết quả chưa xác định và yêu cầu đăng nhập lại/đối soát trạng thái.

---

## 6. Bảng khóa giao dịch và kiểm chứng đồng thời thực tế

Tất cả các ghi nhạy cảm đều chạy qua `RbacService.mutate` (PostgreSQL `SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`) và đọc lại dữ liệu hiện hành sau khi giữ khóa:

| Kịch bản | Cơ chế khóa & thứ tự | Bằng chứng thực nghiệm PostgreSQL (giao dịch chồng lấn thực sự) |
| --- | --- | --- |
| **Case A:** Hai thao tác cùng tạm khóa 2 System Admin hợp lệ cuối cùng | `TenantConfig FOR UPDATE` → đếm `eligibleAdminWhere` khác đích (`protectLastAdmin`) | Tx1 giữ khóa và tạm khóa Admin1 trong khi Tx2 (`EnterpriseUsersService.update` trên Admin2) bị chặn >= 150ms; sau khi Tx1 commit, Tx2 ném `409 Conflict`, còn đúng 1 System Admin hợp lệ. |
| **Case B:** Chuyển giao Admin đua với tạm khóa tài khoản đích | `TenantConfig FOR UPDATE` → đọc lại trạng thái `target.active` trong transaction | Tx1 giữ khóa và tạm khóa đích trong khi Tx2 (`transferAdmin`) bị chặn >= 150ms; sau khi Tx1 commit, Tx2 ném `400 BadRequestException`, nguồn giữ nguyên quyền admin, không phát sinh `ADMIN_TRANSFER` AuditLog. |
| **Case C:** Thu hồi quyền của actor đua với thao tác sửa role có bảo vệ | `TenantConfig FOR UPDATE` → đọc lại `actor` và `userRoles` sau khóa | Tx1 giữ khóa và xóa `userRoles` của actor trong khi Tx2 (`RolesService.update`) bị chặn >= 150ms; sau khi Tx1 commit, Tx2 đọc thấy actor mất quyền và từ chối `403 Forbidden`. |
| **LeaveDateService** | Cùng dùng `RbacService.mutate` + `eligibleAdminWhere` | Tự động bỏ qua nếu tài khoản là System Admin hợp lệ cuối cùng; thu hồi `AuthSession` trong transaction và gọi `invalidateUser` sau commit. |

---

## 7. Thay đổi quyền trực tiếp trên phiên đang hoạt động (Cross-Flow)

Server đọc quyền và phạm vi trực tiếp từ DB trên mỗi request (qua `JwtStrategy` + `PermissionsGuard` + service scope), không tin vào claim cũ của frontend/JWT:

- **FL-03 (Ghi danh):** Khi quản lý mất `OrgUnitManager` trên JWT hiện tại, `POST /admin/enrollment-requests/:id/approve` cho học viên thuộc đơn vị cũ bị chặn ngay (`403`/`404`).
- **FL-07 (Bài tập):** Khi gỡ đơn vị quản lý cuối cùng, `GET /admin/courses/:id/homework/submissions` trả `403` ngay trên JWT hiện tại, kể cả khi tài khoản nằm trong `graderIds`.
- **FL-10 / FL-12 (Chứng chỉ & Khảo sát):** Tài khoản chỉ có `User.role = 'admin'` nhưng không có `Role.isSystemAdmin` bị từ chối `403` trên route quản trị; quy tắc ẩn danh khảo sát FL-12 giữ nguyên cho cả System Admin.
- **FL-13 (Thông báo & Email Log):** Tài khoản mất `Role.isSystemAdmin` bị từ chối `403` ngay khi gọi `POST /admin/email-logs/:id/retry` trên JWT hiện tại.
- **FL-14 (Phiên sau chuyển giao / tạm khóa):** Mọi `AuthSession` bị thu hồi trả `401` ngay ở request kế tiếp (không thể khôi phục khi kích hoạt lại tài khoản).

---

## 8. Kết quả kiểm chứng và hạn chế còn lại

- **Môi trường:** Node `v24.24.0` (khớp `.nvmrc`), `pnpm 10.28.2`, PostgreSQL cô lập trên Docker container tạm (`127.0.0.1:55514`, schema `e2e_*`, không dùng cổng 5432), `INTERNAL_API_KEY` test bật đầy đủ (`InternalApiKeyGuard` hoạt động).
- **Đã chạy · PASS:**
  - `backend`: `npx tsc --noEmit` (0 lỗi), `pnpm --filter lets-learn build` (PASS).
  - `backend` E2E PostgreSQL: `fl14-rbac-security.e2e-spec.ts` (4/4 test PASS — bao gồm `InternalApiKeyGuard`, D14-01..04, Case A/B/C chồng lấn thực sự, FL-03/07/13 live), `admin-org-rbac.e2e-spec.ts` (2/2 test PASS), `org-unit-transfers.e2e-spec.ts` (1/1 test PASS).
  - `frontend`: `npx tsc --noEmit` (0 lỗi).
- **Lỗi môi trường / Chưa kiểm chứng:**
  - `pnpm --filter lets-learn-web-frontend lint` thất bại do thiếu module trong `node_modules` hiện tại (`Cannot find module 'eslint-plugin-import'` từ `eslint-config-next`).
  - Kiểm thử giao diện trình duyệt / Playwright (chuyển giao admin UI, thông báo i18n, responsive menu B11) chưa chạy trong đợt này — chuyển cho QA phát hành.
- **Schema & Migration:** Không thay đổi `schema.prisma`, không tạo migration mới.
