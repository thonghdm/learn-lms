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

Legacy và admin dùng chung `lockAcademicCourse`, `publicationUpdate`, `assertCourseReadyForPublish`, `assertCourseStructureEditable`, `deleteUnusedAcademicCourse` và `deleteAcademicLessonSafe` trong transaction (`TenantConfig FOR UPDATE` → `Course FOR UPDATE`). Theo `D16-01`, `DRAFT`/`ARCHIVED` luôn có `isPublic = false`, còn `PUBLISHED` mặc định ở chế độ nội bộ (`isPublic = false`) trừ khi chọn công khai tường minh và không tự đổi `enrollmentMode`. Theo `D16-02`, khóa `ONLINE` bắt buộc có ít nhất 1 chương và không chương nào rỗng nội dung/media khi xuất bản. Theo `D16-03`, khóa đã từng xuất bản có lịch sử `Enrollment` (kể cả `CANCELLED`) hoặc có hoạt động học tập thực tế bị khóa chỉnh sửa cấu trúc (`409 COURSE_STRUCTURE_PROTECTED`) trên mọi đường admin, legacy, import, bài tập bắt buộc và liên kết bài kiểm tra (vẫn cho sửa metadata, hiển thị, chính sách ghi danh, khảo sát/chứng chỉ, chấm bài và gia hạn; khóa `DRAFT` chưa từng xuất bản chỉ có phân công trước vẫn sửa được); thiết kế dài hạn tách riêng tại [Course Versioning Design](../superpowers/specs/2026-12-15-course-versioning-design.md). Theo `D16-04`, `duplicateCourse` tạo bản `DRAFT` nội bộ mới, sao chép tệp vật lý cho `MediaAsset` thuộc khóa nguồn, từ chối `409 COURSE_DUPLICATE_MEDIA_RESTRICTED` nếu tham chiếu media riêng khóa khác, và không sao chép bài tập tùy chỉnh, liên kết bài kiểm tra hay dữ liệu học viên. Lưu ý: chứng chỉ `APPROVED` được bảo toàn theo FL-10 (không tự thu hồi), trong khi đóng băng nội dung hiển thị chứng chỉ là thiết kế `Certificate Snapshot` (`D10-05`). Khóa có bất kỳ phụ thuộc học tập/cấu trúc nào (`Enrollment`, `TrainingAssignment`, `CourseAssignmentRule`, `EnrollmentRequest`, `Certificate`, `VideoProgress`, `HomeworkSubmission`/tệp đính kèm, `CourseReview`, `CourseSurveyResponse`, `LearningProgramCourse`, `OfflineAttendance`, `OfflineSession` đã mở/đóng/ký, `TrainingCycle`, hoặc `CourseAssessmentLink` có lịch sử thi của học viên thuộc khóa) trả `409`. (Gate 4 · `M07`/`M08`, `BIZ-05`): Cho phép bật `requireAttendanceForCompletion` trên khóa `OFFLINE` (khóa `ONLINE` tiếp tục trả `400`), bảo vệ thay đổi cờ này theo `D16-03` (`409 COURSE_STRUCTURE_PROTECTED`), và giữ nguyên giá trị cờ khi `duplicateCourse` trên khóa `OFFLINE`. [B-001](../BUGS.md#b-001), [B-006](../BUGS.md#b-006), [B-014](../BUGS.md#b-014), [B-017](../BUGS.md#b-017), [B-027](../BUGS.md#b-027), [Báo cáo kiểm toán FL-16](../FL-16-AUDIT-AND-IMPLEMENTATION-PLAN.md).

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

- [x] **PASS** · B-001/B-006/B-017/B-027 (`admin-courses.e2e-spec.ts`) · **19/19 PASS** trên PostgreSQL 16 cô lập (`fl16pg:55439`, `InternalApiKeyGuard` bật).
- [x] **PASS** · FL-16 (`course-lifecycle-fl16.verify.cjs`) · PostgreSQL 16 cô lập (`fl16pg:55439`) với `InternalApiKeyGuard`: RBAC `/admin/lessons`, quyền tác giả legacy, cô lập tổ chức riêng `404`, `D16-01`..`D16-04` (xuất bản nội bộ mặc định, kiểm sẵn sàng `ONLINE`, bảo vệ cấu trúc `409 COURSE_STRUCTURE_PROTECTED`, nhân bản bảo thủ + cô lập/sao chép media thuộc khóa), safety follow-ups và **7 ca concurrency chồng lấn thật** (Cases A–G).


## Giao diện Phase 4B

Chuyển `/admin/courses*` và `/admin/lessons` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa bảng, builder, bài tập, đánh giá/khảo sát và giữ `Sparkles` riêng cho AI Wizard.

- [ ] Kiểm tra Light/Dark, bảng khóa học, builder chương, bài tập và AI Wizard trên trình duyệt (chưa kiểm chứng).

## Hồi quy [FL-07](FL-07-homework.md)

Khi sửa đề đồng thời với lần nộp đầu, kiểm tra số bài nộp sau khi khóa assignment. Không thay tiêu đề, đề hoặc tệp sau lần nộp đầu.

[FL-17 · D17-07](FL-17-training-rules.md) · Kiểm xuất bản sau giao trước tại cả PATCH khóa và PATCH trạng thái. Nếu cần cấp thêm AUTO_ENROLL mà thiếu course_assignment:create, trả 403 và giữ trạng thái cũ.
