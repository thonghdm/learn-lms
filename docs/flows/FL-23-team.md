# FL-23 — Báo cáo Team Center

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-25](../PROJECT_OVERVIEW.md#s-25). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Manager quản ít nhất một OrgUnit hoặc tổ hợp quyền phù hợp theo tab.
- **Đầu ra** Dữ liệu chỉ nằm trong cây scope áp dụng, có CSV theo quyền.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Xác định scope và tab hiển thị"]
  S2["Mở rộng đơn vị con và lấy phạm vi hiện tại"]
  S3["Guard áp cho từng API report"]
  S4["Render báo cáo theo tab, bộ lọc, CSV"]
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
| 1 | Xác định scope và tab hiển thị | Không có phiên hiển thị signin, thiếu scope có empty state. | `frontend/app/team-center/page.tsx:18` |
| 2 | Mở rộng đơn vị con và lấy phạm vi hiện tại | Cây rỗng hoặc đơn vị ngoài scope bị xử lý. | `backend/src/team-center/team-scope.service.ts:56` |
| 3 | Guard áp cho từng API report | Rà filter và path export. | `backend/src/team-center/team-center.controller.ts:67` |
| 4 | Render báo cáo theo tab, bộ lọc, CSV | Phản hồi tải/lỗi/rỗng, export giới hạn theo API. | `frontend/components/team-center/team-dashboard-panel.tsx:38` |

**Dữ liệu biên** Manager nhiều gốc, ancestor vs sibling, không quản đơn vị, dữ liệu sau transfer.

## Checklist QA

- [ ] Ẩn tab Trung tâm nhóm khi đang mở điểm danh. Kiểm tra yêu cầu làm mới mỗi 30 giây tạm dừng khi ẩn và tiếp tục trong tab đang hiển thị.

- [ ] **Đọc dữ liệu và xuất báo cáo** — Helper có thể nhận signal tùy chọn. Mở Trung tâm nhóm, kiểm tra tải phạm vi và bộ lọc, rồi xuất CSV với tên báo cáo như trước.

- [ ] **Happy path** — So sánh unit/repeat/satisfaction với fixture.
- [ ] **Validation** — Query rỗng/sai/quá dài hoặc giới hạn export.
- [ ] **Mất mạng hoặc timeout** — Timeout khi lọc/xuất.
- [ ] **Phân quyền** — Manager con và actor ngoài scope.
- [ ] **Thao tác lặp** — Nhấp export/filter liên tục.
- [ ] **Dữ liệu cũ hoặc rỗng** — Đơn vị rỗng hoặc user mới chuyển.
- [ ] **Ca đặc thù** — Đối soát list, summary và CSV cho từng scope.
