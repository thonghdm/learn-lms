# FL-15 — Cây đơn vị và chuyển nhân sự

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-41](../PROJECT_OVERVIEW.md#s-41), [S-47](../PROJECT_OVERVIEW.md#s-47). **Phát hiện** [Báo cáo kiểm toán FL-15](../FL-15-AUDIT-AND-IMPLEMENTATION-PLAN.md).

## Điều kiện và kết quả

- **Đầu vào** Actor đang hoạt động, có membership `'default-academic'` `active`, quyền `org_unit` tương ứng (gán quản lý cần thêm `employee:update` và phạm vi `managedOrgUnitIds` với non-System Admin; điều chuyển cần đồng thời `org_unit:update` + `employee:update`, `assertBelow` và `assertCanControl`).
- **Đầu ra** Cây đơn vị không vòng lặp, giữ lịch sử điều chuyển và dữ liệu học tập lịch sử, phạm vi quản lý (`TeamScopeService`) cập nhật tức thời theo cây và `User.orgUnitId` hiện tại.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["CRUD/reorder/import và xem thành viên"]
  S2["Tạo lịch chuyển theo input"]
  S3["Worker kiểm tra chuyển đến hạn"]
  S4["Các báo cáo xử lý theo cây đơn vị hiện tại"]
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
| 1 | CRUD/reorder/import (`per-row` transaction) và xem thành viên (`private, no-store`) | Khóa `TenantConfig FOR UPDATE`; chỉ System Admin được đổi `parentId` (kể cả `null`), lưu trữ (`active: false`) và kích hoạt lại (`active: true`); chặn lưu trữ `409` khi còn đơn vị con/nhân sự/lịch chuyển chờ hoặc tạm thời; chặn xóa `409` khi còn cây con, nhân viên, lịch sử chuyển, giao bài, thông báo hoặc cấu hình MBTI; kích hoạt lại kiểm tra đủ chuỗi cha active và người phụ trách hợp lệ. | `backend/src/admin/org-units/org-units.controller.ts` |
| 2 | Tạo và hủy lịch chuyển (`POST .../transfers`, `POST .../transfers/:id/cancel`) | Kiểm tra `org_unit:update` + `employee:update`, membership học thuật active, `assertBelow` + `assertCanControl`, ngày lịch UTC hợp lệ và trùng lịch. Hủy lịch chỉ cho phép khi `SCHEDULED` và `startDate > today` (UTC), không cần đích còn active, bảo toàn dữ liệu gốc và ghi `ORG_UNIT_TRANSFER_CANCEL`. | `backend/src/admin/org-units/org-unit-transfer.service.ts` |
| 3 | Worker kiểm tra chuyển đến hạn (`60s`, UTC calendar day: `00:00 UTC = 07:00 VN`) | Tái kiểm tra đích `active`, nhân viên `active`, `STALE_SOURCE_UNIT`, `ACTOR_UNAUTHORIZED`, hủy lịch tạm thời quá hạn chưa áp dụng (`TRANSFER_WINDOW_EXPIRED`), và kiểm tra đủ chuỗi đơn vị gốc `active` khi hoàn trả tạm thời. Chỉ gỡ `managerUserId` của đúng đơn vị rời đi (`moveUserOrgUnit`), sau commit đồng bộ `AUTO_ENROLL` (không đụng `SELF_ENROLL`, giữ nguyên lịch sử học tập). | `backend/src/admin/org-units/org-unit-transfer.service.ts` |
| 4 | Các báo cáo xử lý theo cây đơn vị hiện tại | Cây trống từ chối mặc định (`403`), duyệt cây không giới hạn độ sâu nhân tạo (an toàn vòng lặp), cập nhật tức thời sau chuyển nhân sự, đổi cây hoặc gỡ quản lý. | `backend/src/team-center/team-scope.service.ts` |

**Dữ liệu biên** Đơn vị con nhiều tầng, chuyển sớm/trễ, trạng thái cũ, múi giờ.

## Trạng thái tải ở màn hình quản trị

Cây giữ dữ liệu đã tải khi tìm kiếm. Nhập CSV và biểu mẫu chuyển nhân sự khóa thao tác trong lúc ghi. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi từ khóa tìm kiếm khi mạng chậm, bấm đúp và thử đóng biểu mẫu chuyển nhân sự khi đang lưu.

- [x] **Happy path** — Tạo cây rồi chuyển tương lai và ngay (`org-unit-transfers.e2e-spec.ts`, `fl15-org-units-security.e2e-spec.ts`).
- [x] **Validation** — Mã rỗng/sai/quá dài, cha ngừng hoạt động và vòng lặp parent (`fl15-org-units-security.e2e-spec.ts`).
- [ ] **Mất mạng hoặc timeout** — Timeout import/submit transfer (đã có `fl15-org-units.spec.ts` mock BFF; chưa chạy trình duyệt live trong phiên này).
- [x] **Phân quyền** — Actor không đúng scope, tự gán quản lý và thu hồi quyền khi chờ khóa (`fl15-org-units-security.e2e-spec.ts`).
- [x] **Thao tác lặp** — Hai transfer cùng user và đồng bộ song song (`org-unit-transfers.e2e-spec.ts`, `fl15-org-units-security.e2e-spec.ts`).
- [x] **Dữ liệu cũ hoặc rỗng** — Cây rỗng, đơn vị archive, `STALE_SOURCE_UNIT` và xóa đơn vị có lịch sử chuyển (`fl15-org-units-security.e2e-spec.ts`).
- [x] **Ca đặc thù** — Kiểm thời điểm hiệu lực UTC, hoàn trả khi đơn vị gốc ngừng hoạt động và scope Team Center sau chuyển (`fl15-org-units-security.e2e-spec.ts`).


## Giao diện Phase 4B

Chuyển `/admin/org-units` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, dọn literal màu ở cây đơn vị (`OrgUnitTree`), danh sách thành viên (`OrgUnitMembers`) và hộp thoại điều chuyển (`TransferEmployeeModal`).

- [ ] Kiểm tra Light/Dark, cây đơn vị, danh sách thành viên và điều chuyển trên trình duyệt (chưa kiểm chứng).

### Đối chiếu [FL-17](FL-17-training-rules.md)

Đồng bộ sau commit đọc lại tài khoản, membership, cây và vai trò trong giao dịch FOR SHARE trên TenantConfig theo từng người. Kiểm trường hợp mất đơn vị trong lúc chờ, nhóm theo vai trò còn khớp và tạo tài khoản quản lý cùng đơn vị. Giữ giới hạn 100 người cho cây chuyển vị trí.

[FL-17 · D17-07](FL-17-training-rules.md) · Sau chuyển cây vượt 100 người hoặc lỗi sau commit, dùng Đồng bộ trên quy tắc AUTO_ENROLL đến hết trang. Kiểm người đã rời nhóm giữa hai trang.
