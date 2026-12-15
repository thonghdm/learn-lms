# FL-16 — Vòng đời khóa và builder

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-28](../PROJECT_OVERVIEW.md#s-28), [S-29](../PROJECT_OVERVIEW.md#s-29), [S-31](../PROJECT_OVERVIEW.md#s-31), [S-32](../PROJECT_OVERVIEW.md#s-32). **Phát hiện** [B-001](../BUGS.md#b-001), [B-006](../BUGS.md#b-006), [B-014](../BUGS.md#b-014), [B-017](../BUGS.md#b-017), [B-027](../BUGS.md#b-027).

## Điều kiện và kết quả

- **Đầu vào** Actor đủ quyền, khóa trong phạm vi mặc định cho đường legacy.
- **Đầu ra** Khóa, bài và thứ tự hợp lệ, vòng đời đồng bộ catalogue.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Tạo/sửa/đổi trạng thái hoặc nhân bản khóa"]
  S2["Bảo vệ phạm vi và quyền tác giả trên route legacy"]
  S3["Chỉnh, reorder, import chương - bài"]
  S4["Chỉ hiển thị khóa công khai đã publish ở danh mục legacy"]
  C -->|Có| S1
  C -->|Không| E["Trả trạng thái lỗi hoặc rỗng"]
  S1 --> S2
  S2 --> T{"Xóa khóa?"}
  T -->|Có| V{"Còn dữ liệu học hoặc phụ thuộc?"}
  V -->|Có| E
  V -->|Không| F
  T -->|Đổi trạng thái| P["Ghi status và isPublic trong cùng transaction"]
  P --> F
  S2 --> S3
  S3 --> S4
  S4 --> F["Hiển thị hoặc lưu kết quả"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Tạo/sửa/đổi trạng thái hoặc nhân bản khóa | Xóa khóa có enrollment/assignment hoặc phụ thuộc trả 409. Archive giữ dữ liệu. | `backend/src/admin/admin.controller.ts:127` |
| 2 | Bảo vệ phạm vi và quyền tác giả trên route legacy | Khóa private bị lọc hoặc trả 404. | `backend/src/organizations/legacy-access.interceptor.ts:69` |
| 3 | Chỉnh, reorder, import chương - bài | Kiểm danh sách thứ tự, lỗi CSV và nội dung tệp. | `backend/src/admin/courses/course-builder.controller.ts:72` |
| 4 | Chỉ hiển thị khóa công khai đã publish ở danh mục legacy | Kiểm archived rời danh mục và dữ liệu cũ. | `backend/src/courses/courses.service.ts:44` |

**Dữ liệu biên** Khóa không bài, đổi status, import trùng, route legacy array so với phân trang.

## Hành vi trên worktree

Legacy và admin dùng cùng kiểm tra xóa Course trong transaction và cùng đồng bộ status/isPublic. Khóa có dữ liệu học trả 409 và có thể archive. Admin create/update trả 400 khi bật cờ hoàn thành theo điểm danh. Form bài legacy giữ UUID, tạo bài thêm cuối khóa, sửa nội dung qua content. [B-001](../BUGS.md#b-001), [B-006](../BUGS.md#b-006), [B-014](../BUGS.md#b-014), [B-017](../BUGS.md#b-017), [B-027](../BUGS.md#b-027).

## Trạng thái tải ở màn hình quản trị

Bài học đợi danh sách khóa trước khi chọn hành động cho trạng thái rỗng. Lỗi xóa được trả về hộp xác nhận để hộp thoại giữ nguyên sau khi lỗi. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Làm chậm danh sách khóa rồi mô phỏng xóa bài học thất bại.

- [ ] **Happy path** — Tạo draft, thêm bài rồi publish/archive.
- [ ] **Validation** — Cover sai/rỗng/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout khi import/publish.
- [ ] **Phân quyền** — Actor A không sửa khóa ngoài scope theo fixture.
- [ ] **Thao tác lặp** — Double-submit create/reorder.
- [ ] **Dữ liệu cũ hoặc rỗng** — Mở khóa cũ không có bài hoặc khóa có enrollments.
- [ ] **Ca đặc thù** — Kiểm /admin/courses không query trả array và khi có phân trang trả object.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-001/B-006 · Jest admin-courses.e2e-spec.ts kiểm hai đường xóa 409, giữ enrollment/VideoProgress và archive rời danh mục.
- [x] **PASS** · B-017/B-027 · Jest admin-courses.e2e-spec.ts kiểm true bị từ chối và tạo/sửa bài bằng UUID.


## Giao diện Phase 4B

Chuyển `/admin/courses*` và `/admin/lessons` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa bảng, builder, bài tập, đánh giá/khảo sát và giữ `Sparkles` riêng cho AI Wizard.

- [ ] Kiểm tra Light/Dark, bảng khóa học, builder chương, bài tập và AI Wizard trên trình duyệt (chưa kiểm chứng).

## Hồi quy [FL-07](FL-07-homework.md)

Khi sửa đề đồng thời với lần nộp đầu, kiểm tra số bài nộp sau khi khóa assignment. Không thay tiêu đề, đề hoặc tệp sau lần nộp đầu.
