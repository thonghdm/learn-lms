# FL-23 — Báo cáo Team Center

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

[S-25](../PROJECT_OVERVIEW.md#s-25) · [Ma trận API, KPI và kiểm thử](../FL-23-AUDIT-AND-IMPLEMENTATION-PLAN.md)

## Điều kiện và kết quả

Phiên hợp lệ, tài khoản và membership Academic đang hoạt động. Quản lý đơn vị active được xem báo cáo và chứng chỉ trong cây hiện tại. Giám thị có buổi chưa hủy được vào điểm danh. Không suy quyền từ cấp bậc hay quyền Console.

```mermaid
flowchart TD
  A[/team-center/] --> B{Phiên hợp lệ?}
  B -->|Không| C[Đăng nhập]
  B -->|Có| D[GET scope theo user ID]
  D --> E{Quyền từng tab}
  E -->|Không có| F[Thông báo không có quyền]
  E -->|Manager| G[Dashboard và filters]
  G --> H[GET units, repeat-views hoặc satisfaction]
  G --> I[CSV khi bộ lọc đã tải thành công]
  I --> J{Tối đa 10000 dòng?}
  J -->|Có| K[Tải tệp]
  J -->|Không| L[413, thu hẹp bộ lọc]
  E -->|Proctor| M[Điểm danh, poll 30 giây khi hiện]
  E -->|Manager| N[Danh sách chứng chỉ]
  N --> O[Preview theo phạm vi hiện tại]
  O --> P{Được duyệt và đang chờ?}
  P -->|Có| Q[POST approve hoặc reject]
  Q --> R[Khóa hàng và kiểm tra lại quyền]
  R -->|200| S[Ghi audit và tải lại danh sách]
  R -->|403| T[Đóng và tải lại danh sách]
  R -->|409| U[Tải lại preview]
  D -->|Thay đổi phạm vi| V[Tạo lại tab và xóa dữ liệu cũ]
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

## Hồi quy FL-23

Khi scope hoặc quyền tab đổi, trang dựng lại nội dung theo tập ID đã sắp xếp. Scope, danh sách chứng chỉ khi không mở preview và preview khi không gửi quyết định được kiểm tra định kỳ 30 giây và khi quay lại theo cooldown. Lỗi 401/403/404 loại snapshot của tài nguyên đó. Lỗi mạng giữ dữ liệu trước. Dữ liệu báo cáo phản ánh lần truy vấn thành công gần nhất, cần tải lại sau điều chuyển.

## Checklist QA

- [ ] Đổi tìm kiếm khi bảng còn cũ, kể cả trong debounce hoặc sau lỗi. Chỉ cho xuất khi kết quả mới thành công. Xuất cây 10.000 dòng thành công, 10.001 trả 413 kể cả dòng trực thuộc.
- [ ] Thu hồi membership khi đang xem, chuyển nhân viên trong lúc mở preview, xác nhận mất dữ liệu bị thu hồi sau truy vấn lại. Gửi hai quyết định đồng thời, kiểm tra một 200, một 409 và một audit.
- [ ] Kiểm tra ngày khảo sát và chứng chỉ lúc 17 giờ UTC ngày 31/12 hiển thị 01/01 năm sau ở cả ba locale. Kiểm tra skeleton cây có tám cột.
- [ ] Kiểm tra search dài 201 ký tự hoặc status=PASS cho units trả 400 cả JSON và CSV.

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

Trang Trung tâm nhóm gắn `key` theo user ID để làm mới token không làm mất bộ lọc hoặc hộp thoại đang mở. Các truy vấn phạm vi, bộ lọc, báo cáo và chứng chỉ dùng `AbortSignal` để hủy phản hồi cũ, giữ snapshot trước khi tải lại hoặc khi lỗi nền. Bảng vẫn hiển thị khi đổi bộ lọc, phân trang (`AdminPagination`) bị vô hiệu trong lúc tải và nút Làm mới chỉ xoay khi đang refresh. Export CSV dùng mutation khóa đồng bộ. Duyệt chứng chỉ theo dõi riêng hành động approve/reject, chặn đóng bằng phím Escape hoặc click ngoài khi đang gửi. Hộp thoại đóng và danh sách được tải lại khi POST trả 403/404, tải lại preview khi gặp 409.

Điều kiện tái hiện lỗi cũ: đổi bộ lọc liên tiếp khi truy vấn trước chưa hoàn tất, nhấn phân trang trong lúc tải hoặc mở lại chứng chỉ khi request cũ còn chạy. Hành vi đúng: chỉ kết quả mới nhất được áp dụng, bảng giữ dữ liệu cũ khi lỗi tải lại và lỗi mạng khi duyệt chỉ kích hoạt đọc lại kết quả. Không tự gửi lại POST.

Checklist hồi quy:
- [ ] thay filter nhanh không cho phản hồi trễ ghi đè và skeleton bảng khớp số cột từng tab;
- [ ] pager bị khóa khi tải và nút Làm mới chỉ xoay khi refresh sau lần tải đầu;
- [ ] export nhấp đúp chỉ gửi một yêu cầu;
- [ ] approve/reject hiển thị lỗi 403/409 đúng thông báo máy chủ, không cho đóng dialog khi đang gửi.

Tổng quan: [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).
