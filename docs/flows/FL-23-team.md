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

## Giao diện Phase 4A

Trên `/team-center`, hai cấp tab dùng phím mũi tên. Các chỉ số nằm trong thẻ riêng. Bảng báo cáo, cây đơn vị và danh sách chứng chỉ cuộn ngang trong khung. Khi rê chuột, hàng đổi nền tại chỗ.

## Checklist QA

- [ ] Dùng phím mũi tên đổi tab, mở và thu gọn đơn vị. Kiểm tra số liệu, cột và thứ tự trên màn hình hẹp và rộng.

- [ ] **B9** — Mở tab điểm danh trong Trung tâm nhóm rồi ẩn tab trình duyệt hoặc gây lỗi khi poll. Trước đây poll vẫn chạy ở tab ẩn và có thể thay danh sách bằng trạng thái chờ/lỗi. Giờ chu kỳ 30 giây tạm dừng khi ẩn, tiếp tục khi tab hiển thị lại và lỗi nền giữ danh sách. Theo dõi Network qua một chu kỳ và mô phỏng lỗi sau khi có dữ liệu.

- [ ] **Đọc dữ liệu và xuất báo cáo** — Helper có thể nhận signal tùy chọn. Mở Trung tâm nhóm, kiểm tra tải phạm vi và bộ lọc, rồi xuất CSV với tên báo cáo như trước.

- [ ] **Happy path** — So sánh unit/repeat/satisfaction với fixture.
- [ ] **Validation** — Query rỗng/sai/quá dài hoặc giới hạn export.
- [ ] **Mất mạng hoặc timeout** — Timeout khi lọc/xuất.
- [ ] **Phân quyền** — Manager con và actor ngoài scope.
- [ ] **Thao tác lặp** — Nhấp export/filter liên tục.
- [ ] **Dữ liệu cũ hoặc rỗng** — Đơn vị rỗng hoặc user mới chuyển.
- [ ] **Ca đặc thù** — Đối soát list, summary và CSV cho từng scope.

### Tải lại và thao tác Team Center

Trang Trung tâm nhóm gắn `key` theo user ID để làm mới token không làm mất bộ lọc hoặc hộp thoại đang mở. Các truy vấn phạm vi, bộ lọc, báo cáo và chứng chỉ dùng `AbortSignal` để hủy phản hồi cũ, giữ snapshot trước khi tải lại hoặc khi lỗi nền. Bảng vẫn hiển thị khi đổi bộ lọc, phân trang (`AdminPagination`) bị vô hiệu trong lúc tải và nút Làm mới chỉ xoay khi đang refresh. Export CSV dùng mutation khóa đồng bộ. Duyệt chứng chỉ theo dõi riêng hành động approve/reject, chặn đóng bằng phím Escape hoặc click ngoài khi đang gửi, và tải lại preview khi gặp lỗi 403/409.

Điều kiện tái hiện lỗi cũ: đổi bộ lọc liên tiếp khi truy vấn trước chưa hoàn tất, nhấn phân trang trong lúc tải hoặc mở lại chứng chỉ khi request cũ còn chạy. Hành vi đúng: chỉ kết quả mới nhất được áp dụng, bảng giữ dữ liệu cũ khi lỗi tải lại và hộp thoại duyệt giữ nguyên trạng thái khi lỗi.

Checklist hồi quy:
- [ ] thay filter nhanh không cho phản hồi trễ ghi đè và skeleton bảng khớp số cột từng tab;
- [ ] pager bị khóa khi tải và nút Làm mới chỉ xoay khi refresh sau lần tải đầu;
- [ ] export nhấp đúp chỉ gửi một yêu cầu;
- [ ] approve/reject hiển thị lỗi 403/409 đúng thông báo máy chủ, không cho đóng dialog khi đang gửi.

Tổng quan: [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).
