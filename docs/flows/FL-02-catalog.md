# FL-02 — Danh mục và chi tiết khóa

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-01](../PROJECT_OVERVIEW.md#s-01), [S-09](../PROJECT_OVERVIEW.md#s-09), [S-10](../PROJECT_OVERVIEW.md#s-10). **Phát hiện** [B-008](../BUGS.md#b-008), [B-013](../BUGS.md#b-013), [B-019](../BUGS.md#b-019), [B-020](../BUGS.md#b-020).

## Điều kiện và kết quả

- **Đầu vào** Có khóa PUBLISHED thuộc workspace mặc định hoặc danh mục rỗng.
- **Đầu ra** Danh mục hiển thị tìm/lọc, chi tiết hiển thị dữ liệu trong scope.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Đổi filter, tìm kiếm và phân trang"]
  S2["Lọc, tính counts và chọn trang trong PostgreSQL"]
  S3["Lấy chi tiết theo ID và điều kiện quyền"]
  S4["SSR phân biệt khóa vắng và lỗi hạ tầng"]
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
| 1 | Đổi filter, tìm kiếm và phân trang | Xem trạng thái tải, lỗi và kết quả rỗng. | `frontend/components/learner/RegistrationCenterView.tsx:40` |
| 2 | Lọc, tính counts và chọn trang trong PostgreSQL | Rà nhánh validation và dữ liệu trống. | `backend/src/learner/catalog-page.ts:8` |
| 3 | Lấy chi tiết theo ID và điều kiện quyền | Course vắng dẫn đến lỗi API và boundary trang. | `backend/src/courses/courses.service.ts:76` |
| 4 | SSR phân biệt khóa vắng và lỗi hạ tầng | 404 hiển thị not-found. Timeout/500 hiển thị error boundary và nút thử lại. | `frontend/app/courses/[id]/page.tsx:12` |

**Dữ liệu biên** Khách, khóa nội bộ, draft/archived, đường dẫn đã cũ.

## Hành vi trên worktree

Danh mục lọc scope, từ khóa, tính counts và chọn ID của trang trong PostgreSQL rồi tải card. Chi tiết khóa dùng 404 cho khóa vắng, chuyển timeout/5xx tới error boundary có thử lại. Tiêu đề tab giữ tên khóa và lấy tên thương hiệu từ cài đặt. [B-008](../BUGS.md#b-008), [B-013](../BUGS.md#b-013), [B-019](../BUGS.md#b-019), [B-020](../BUGS.md#b-020).

## Trạng thái tải ở màn học viên

Từ danh mục công khai hoặc trang đăng ký đã đăng nhập, nhập từ khóa hay đổi bộ lọc. Giao diện giữ kết quả cũ trong lúc tải và giữ thanh công cụ khi lần tải thất bại.

## Checklist QA

- [ ] **B10** — Mở `RegistrationCenterView` trên mạng chậm rồi đổi đầu vào truy vấn hoặc rời màn hình. Trước đây lần đọc được khởi động qua timer 0 ms. Giờ vòng đời đọc khởi động trực tiếp và dọn yêu cầu đang chạy qua AbortSignal. Kiểm tra trong Network rằng yêu cầu cũ bị hủy và phản hồi trễ không cập nhật màn hình mới.

- [ ] Dùng mạng chậm, nhập liên tiếp hai từ khóa rồi cho lần tải cuối trả lỗi. Kiểm tra khung chờ ban đầu, kết quả cũ trong lúc tải, thông báo dưới thanh công cụ và nút thử lại giữ đúng từ khóa.

- [ ] Mở trang chủ khi phiên đăng nhập đang được kiểm tra. CTA tạo tài khoản chỉ hiện với khách sau khi có kết quả. Khi tải khóa học nổi bật bị lỗi, thử lại ngay trong vùng thông báo lỗi. Chuyển sang chi tiết khóa học trên mạng chậm để kiểm tra khung chờ của phần giới thiệu, chương trình học và cột thông tin.

- [ ] **Retry danh mục** — Cho `GET /courses` trả 4xx hoặc hủy yêu cầu qua signal. Kiểm tra helper không gửi lại request. Lỗi tạm thời vẫn dùng giới hạn retry hiện có.

- [ ] **Happy path** — Mở danh mục và chi tiết đúng.
- [ ] **Validation** — ID sai và filter quá dài.
- [ ] **Mất mạng hoặc timeout** — API ngắt giữa tải chi tiết.
- [ ] **Phân quyền** — Khách và tài khoản không được cấp khóa thử nhìn nội dung bị giới hạn bằng fixture kiểm thử.
- [ ] **Thao tác lặp** — Gõ nhanh rồi bấm filter lặp.
- [ ] **Dữ liệu cũ hoặc rỗng** — Danh mục rỗng và URL khóa đã archive.
- [ ] **Ca đặc thù** — Kiểm tra SSR 5xx khác 404.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-008 · Playwright mock upstream 404/500/timeout.
- [x] **PASS** · B-013 · Jest admin-courses.e2e-spec.ts kiểm lọc, counts và trang cuối. Benchmark HTTP 5.000 khóa xác nhận chỉ tải chi tiết 5 mục với pageSize=5.
- [x] **PASS** · B-019 · Playwright đối chiếu title hai khóa.
