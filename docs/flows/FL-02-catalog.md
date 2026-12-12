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

## Thử bảng màu danh mục

Khách và học viên đã đăng nhập xem nội dung `/courses` theo theme hiện tại. Light dùng đỏ trên nền xám lạnh sáng. Dark dùng đỏ trên nền than, với hồng sáng cho chữ nhấn và focus. Bộ lọc đang chọn, menu sắp xếp, menu số mục mỗi trang, đường dẫn và viền focus dùng màu của danh mục. Nhãn đăng ký dùng chung nền trung tính. Chữ, chấm và viền lấy màu từ trạng thái tương ứng: xanh khi đã đăng ký, vàng khi chờ duyệt, đỏ khi bị từ chối và xám khi chưa đăng ký.

### Chỉnh bảng màu

Sửa [registration-center-theme.module.css](../../frontend/components/learner/registration-center-theme.module.css). Khối đầu là Light, khối có `.dark` là Dark. Danh mục và các menu của danh mục nhận class theme. Chi tiết khóa và dashboard học viên nhận cùng bảng màu qua [LearnerThemeScope](../../frontend/components/layout/LearnerThemeScope.tsx), gồm cả menu ngôn ngữ và hộp thoại qua portal.

| Muốn đổi | Biến màu |
| --- | --- |
| Nền trang, thẻ và chữ chính | `--background`, `--card`, `--foreground` |
| Nút chính và chữ trên nút | `--primary`, `--primary-foreground` |
| Nền nhấn nhẹ và chữ trên nền nhấn | `--accent`, `--accent-foreground` |
| Nút phụ và nội dung ít nổi bật | `--secondary`, `--secondary-foreground`, `--muted`, `--muted-foreground` |
| Trạng thái thành công, cảnh báo, lỗi và thông tin | `--success`, `--warning`, `--destructive`, `--info` và các cặp `-soft`, `-foreground` tương ứng |
| Lớp phủ và chữ trên ảnh bìa | `--catalog-cover-overlay`, `--catalog-cover-foreground` |
| Nền và biểu tượng bìa trống | `--catalog-cover-placeholder`, `--catalog-cover-icon` |
| Nền và biểu tượng nút bố cục đang chọn | `--catalog-selected-layout`, `--catalog-selected-layout-foreground` |
| Viền ô nhập và focus bàn phím | `--input`, `--ring` |

Màu hover được tính từ các biến trên. Khi chỉnh thời gian hay cách hover, dùng [registration-center.module.css](../../frontend/components/learner/registration-center.module.css). Xem lại cả Light và Dark, gồm menu sắp xếp, phân trang và focus.

Khi dùng bảng màu này ở trang tiếp theo, các component chung tiếp tục đọc các biến theo vai trò, chẳng hạn `bg-warning-soft text-warning` cho trạng thái chờ duyệt. Cặp `--warning` và `--warning-foreground` dùng cho nhãn có nền cảnh báo đậm.

## Checklist QA

- [ ] Trên chi tiết khóa, thử tab chưa chọn, nút ghi danh hoặc tiếp tục học, hàng bài có liên kết và menu ngôn ngữ. Kiểm tra trạng thái hover, focus bằng Tab và thẻ hành động khi bật hoặc tắt giảm chuyển động.

- [ ] Mở khóa và lộ trình có hoặc thiếu ảnh bìa ở Light và Dark. Kiểm tra bìa trống, biểu tượng đang chọn khi chuyển giữa danh sách và lưới, viền và bóng khi rê qua thẻ, và thẻ chỉ dịch lên 2 px khi cho phép chuyển động.

- [ ] Trong cả Light và Dark, mở danh mục có khóa đã đăng ký, chờ duyệt và bị từ chối. Kiểm tra nhãn ở lưới và danh sách có cùng nền trung tính, viền và chữ cùng tông với chấm trạng thái. Kiểm tra lớp phủ và chữ trên ảnh bìa, cùng màu menu sắp xếp và phân trang.

- [ ] Khi bộ lọc **Tất cả** đang chọn, rê qua bộ lọc bên cạnh ở light và dark mode. Mục đang chọn giữ màu nhấn. Mục đang hover lên nền xám nhẹ, đổ bóng phớt màu và nhấc 1 px. Rê sát mép dưới để kiểm tra nút không nhấp nháy. Bật giảm chuyển động để kiểm tra nút còn đổi nền và bóng nhưng không nhấc lên.

- [ ] Trên `/courses`, rê chuột qua bộ lọc, nút đổi bố cục, phân trang và liên kết. Kiểm tra con trỏ, màu hover, phản hồi khi nhấn, viền và bóng thẻ lưới, nền hàng danh sách và viền focus bằng Tab. Bật giảm chuyển động để kiểm tra nút và hình thẻ không phóng hoặc thu nhỏ.

- [ ] Mở `/courses` ở light và dark mode, thử dạng lưới và danh sách. Kiểm tra bộ lọc đang chọn, menu sắp xếp, phân trang, hover thẻ và viền focus khi dùng Tab. Mở chi tiết một khóa để xác nhận bảng màu thử chỉ áp dụng trong danh mục.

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
