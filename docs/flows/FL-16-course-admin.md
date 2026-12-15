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

Legacy và admin dùng chung `lockAcademicCourse`, `publicationUpdate`, `deleteUnusedAcademicCourse` và `deleteAcademicLessonSafe` trong transaction (`TenantConfig FOR UPDATE` → `Course FOR UPDATE`). Khóa có bất kỳ phụ thuộc học tập/cấu trúc nào (`Enrollment`, `TrainingAssignment`, `CourseAssignmentRule`, `EnrollmentRequest(PENDING)`, `Certificate`, `VideoProgress`, `HomeworkSubmission`/tệp đính kèm, `CourseReview`, `CourseSurveyResponse`, `LearningProgramCourse`, `OfflineAttendance`, hoặc `CourseAssessmentLink` có attempt/timer) trả `409`; bài học có `VideoProgress`, `HomeworkSubmission` hoặc assessment link có lịch sử cũng trả `409`. Route `/admin/lessons*` áp RBAC (`course:view`/`course:update`); route legacy `/courses/:id` giữ `isPublic` khi sửa metadata và chỉ cho author hoặc System Admin sửa khóa `default-academic`. `duplicateCourse` sao chép đủ cấu hình khóa (chỉ giữ mẫu `ACTIVE`), tags và toàn bộ trường chương ở trạng thái `DRAFT`, `isPublic: false`, không sao chép dữ liệu học viên. `ChapterImportService.preview` chỉ đọc (không tạo `MediaFolder`) và từ chối cột trùng; `AiCourseWizardService.finalize` lọc `MediaAsset.category = 'MEDIA'` và đòi quyền `course:update` nếu xuất bản `PUBLISHED`. [B-001](../BUGS.md#b-001), [B-006](../BUGS.md#b-006), [B-014](../BUGS.md#b-014), [B-017](../BUGS.md#b-017), [B-027](../BUGS.md#b-027), [Báo cáo kiểm toán FL-16](../FL-16-AUDIT-AND-IMPLEMENTATION-PLAN.md).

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
- [x] **PASS** · FL-16 (`course-lifecycle-fl16.verify.cjs`) · PostgreSQL 16 thật (`fl08pg:55438`) với `InternalApiKeyGuard`: RBAC `/admin/lessons`, quyền tác giả legacy, cô lập tổ chức riêng `404`, giữ `isPublic: false` khi sửa metadata, kiểm tra mẫu chứng chỉ/khảo sát `ACTIVE` & `MediaAsset.category='MEDIA'` & URL an toàn, chặn xóa `409` Course/Lesson có lịch sử, nhân bản `DRAFT`, reorder, import preview chỉ đọc + commit, AI Wizard (mock OpenRouter), và 4 ca concurrency chồng lấn thật (A: xóa khóa vs enroll, B: xóa bài vs `updateVideoProgress`, C: reorder vs tạo chương, D: thu hồi quyền đồng thời).


## Giao diện Phase 4B

Chuyển `/admin/courses*` và `/admin/lessons` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa bảng, builder, bài tập, đánh giá/khảo sát và giữ `Sparkles` riêng cho AI Wizard.

- [ ] Kiểm tra Light/Dark, bảng khóa học, builder chương, bài tập và AI Wizard trên trình duyệt (chưa kiểm chứng).

## Hồi quy [FL-07](FL-07-homework.md)

Khi sửa đề đồng thời với lần nộp đầu, kiểm tra số bài nộp sau khi khóa assignment. Không thay tiêu đề, đề hoặc tệp sau lần nộp đầu.
