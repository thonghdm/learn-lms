# FL-15 — Cây đơn vị và chuyển nhân sự

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-41](../PROJECT_OVERVIEW.md#s-41), [S-47](../PROJECT_OVERVIEW.md#s-47). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Actor được phép quản lý OrgUnit, có actor và đơn vị hợp lệ.
- **Đầu ra** Cây nhất quán, chuyển nhân sự được tạo và áp dụng đúng lịch.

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
| 1 | CRUD/reorder/import và xem thành viên | Xử lý đơn vị không tồn tại hoặc quyền thiếu. | `backend/src/admin/org-units/org-units.controller.ts:26` |
| 2 | Tạo lịch chuyển theo input | Kiểm parent/child, hiệu lực, cặp đơn vị và điều kiện hiện tại. | `backend/src/admin/org-units/org-units.controller.ts:31` |
| 3 | Worker kiểm tra chuyển đến hạn | Chạy theo cờ môi trường, kiểm khoảng giữa hai tick. | `backend/src/admin/org-units/org-unit-transfer.service.ts:33` |
| 4 | Các báo cáo xử lý theo cây đơn vị hiện tại | Kiểm cây trống và thay đổi scope sau khi chuyển. | `backend/src/team-center/team-scope.service.ts:56` |

**Dữ liệu biên** Đơn vị con nhiều tầng, chuyển sớm/trễ, trạng thái cũ, múi giờ.

## Trạng thái tải ở màn hình quản trị

Cây giữ dữ liệu đã tải khi tìm kiếm. Nhập CSV và biểu mẫu chuyển nhân sự khóa thao tác trong lúc ghi. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi từ khóa tìm kiếm khi mạng chậm, bấm đúp và thử đóng biểu mẫu chuyển nhân sự khi đang lưu.

- [ ] **Happy path** — Tạo cây rồi chuyển tương lai và ngay.
- [ ] **Validation** — Mã rỗng/sai/quá dài và vòng lặp parent.
- [ ] **Mất mạng hoặc timeout** — Timeout import/submit transfer.
- [ ] **Phân quyền** — Actor không đúng scope.
- [ ] **Thao tác lặp** — Hai transfer cùng user.
- [ ] **Dữ liệu cũ hoặc rỗng** — Cây rỗng hoặc đơn vị archive.
- [ ] **Ca đặc thù** — Kiểm thời điểm hiệu lực và scope sau tick.


## Giao diện Phase 4B

Chuyển `/admin/org-units` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, dọn literal màu ở cây đơn vị (`OrgUnitTree`), danh sách thành viên (`OrgUnitMembers`) và hộp thoại điều chuyển (`TransferEmployeeModal`).

- [ ] Kiểm tra Light/Dark, cây đơn vị, danh sách thành viên và điều chuyển trên trình duyệt (chưa kiểm chứng).