# Thiết kế Kiến trúc Phiên bản Khóa học Bất biến (`CourseVersion`) — D16-03

- **Ngày lập**: 2026-12-15
- **Phạm vi**: Thiết kế tách riêng (**Design-Only**); **không** tạo Prisma migration, **không** thêm model `CourseVersion` và **không** thực hiện di trú học viên trong FL-16.
- **Trạng thái**: `DESIGN ONLY — FUTURE PHASE` (cho đến khi triển khai, áp dụng chính sách bảo vệ cấu trúc tạm thời `D16-03` ở FL-16).
- **Liên kết thiết kế phối hợp**:
  - [Assessment Versioning (`D08-02`)](2026-12-15-assessment-versioning-design.md)
  - [Certificate Snapshot (`D10-05`)](2026-12-15-certificate-snapshot-design.md)
  - [Survey Template Versioning (`D12-04`)](2026-12-15-survey-template-versioning-design.md)

---

## 1. Mục tiêu và Phi mục tiêu

### Mục tiêu
1. Tách vai trò **container quản trị** (`Course`) khỏi **cấu trúc học tập bất biến** (`CourseVersion`) sau khi xuất bản, cho phép soạn thảo bản nháp kế tiếp (`DRAFT` `CourseVersion`) mà không làm gián đoạn hoặc phá vỡ tiến độ của học viên đang học.
2. Bảo toàn toàn vẹn hợp đồng học tập của từng học viên đã ghi danh: chương/bài học, ngưỡng đọc/video, bài tập bắt buộc, bài kiểm tra bắt buộc và chứng chỉ đều gắn với đúng `courseVersionId` mà học viên đang theo học.
3. Đảm bảo xuất bản một phiên bản mới không bao giờ tự động hủy bỏ hoàn thành khóa học (`COMPLETED`) hay chứng chỉ đã được duyệt (`APPROVED`) của phiên bản trước.

### Phi mục tiêu (trong FL-16)
- Không tạo model Prisma mới hay chạy migration trong FL-16.
- Không tự động di trú học viên đang học sang phiên bản mới.
- Không bịa đặt snapshot cấu trúc lịch sử cho dữ liệu legacy đã thay đổi trước khi có `CourseVersion`.

---

## 2. Kiến trúc Thực thể (`Course` vs `CourseVersion`)

### 2.1 `Course` (Container quản trị)
Giữ thông tin hành chính cấp khóa học và trạng thái danh mục:
- `id`, `code`, `organizationId` (`'default-academic'`), `deliveryMode` (`ONLINE` | `OFFLINE`), `authorId`
- Metadata hiển thị danh mục: `title`, `description`, `imageUrl`, `price`, `primaryLanguage`, `courseTags`
- Chính sách ghi danh & hoàn thành hành chính: `enrollmentMode` (`PUBLIC` | `ASSIGNED_ONLY` | `APPROVAL_REQUIRED`), `certificationEnabled`, `certificateTemplateId`, `surveyTemplateId`
- Con trỏ phiên bản:
  - `currentPublishedVersionId` (nullable FK → `CourseVersion.id`)
  - `latestDraftVersionId` (nullable FK → `CourseVersion.id`)
- Trạng thái vòng đời tổng thể & hiển thị (`status`, `isPublic`, `publishedAt`) đồng bộ nguyên tử với `currentPublishedVersionId`.

### 2.2 `CourseVersion` (Bản chụp cấu trúc bất biến sau xuất bản)
- `id` (UUID, danh tính lịch sử ổn định)
- `courseId` (FK → `Course.id`, `onDelete: Restrict`)
- `versionNumber` (Int tăng đơn điệu theo `courseId`, `@@unique([courseId, versionNumber])`)
- `status`: `DRAFT` | `PUBLISHED` | `ARCHIVED`
- `structureHash` (SHA-256 chuẩn hóa cấu trúc chương, ngưỡng, thứ tự, liên kết bài tập/bài thi bắt buộc)
- `trainingHours` (đối với `OFFLINE`), `completionPolicyJson` (bản chụp quy tắc hoàn thành tại thời điểm xuất bản)
- `publishedAt`, `publishedById`, `archivedAt`, `createdAt`

### 2.3 Chương / Bài học theo phiên bản (`CourseVersionLesson` / `Lesson`)
- Mỗi `CourseVersion` sở hữu tập bài học riêng (`courseVersionId`, `logicalLessonKey` ổn định để đối chiếu giữa các phiên bản khi cần báo cáo, `title`, `description`, `content`, `videoUrl`, `minReadMinutes`, `videoCompletionPercent`, `videoDurationSeconds`, `glossaryJson`, `primaryMediaId`, `attachmentMediaIds`, `order`).
- Khi tạo bản nháp phiên bản mới từ phiên bản hiện hành, các bài học được nhân bản thành bản ghi mới thuộc `draftVersion.id` (UUID mới) nhưng giữ nguyên `logicalLessonKey` để có thể truy vết tương ứng.
- Sau khi `CourseVersion` chuyển sang `PUBLISHED`, mọi thao tác thêm/xóa/sửa nội dung/ngưỡng/thứ tự trên phiên bản đó bị từ chối tuyệt đối (`409`); mọi chỉnh sửa phải thực hiện trên `CourseVersion` ở trạng thái `DRAFT`.

---

## 3. Ghi danh, Tiến độ và Đánh giá Hoàn thành theo Phiên bản

1. **Gắn kết `Enrollment` với `CourseVersion`**:
   - `Enrollment` bổ sung `courseVersionId` (FK → `CourseVersion.id`, `onDelete: Restrict`).
   - Khi ghi danh mới (`POST /enrollments`, `AUTO_ENROLL`, duyệt `EnrollmentRequest`), hệ thống gán `enrollment.courseVersionId = course.currentPublishedVersionId` (hoặc phiên bản được khóa trước cho gói `AUTO_ENROLL` nếu khóa đang `DRAFT` và có bản nháp hợp lệ, chỉ mở học khi phiên bản đó `PUBLISHED`).
2. **Tiến độ & Gate theo phiên bản**:
   - `VideoProgress` gắn `courseVersionId` và `lessonId` thuộc đúng phiên bản đó.
   - `getCourseLessonLockChecker` và `CourseCompletionService.evaluateCourseCompletion` chỉ đọc danh sách bài học, bài tập bắt buộc và bài kiểm tra bắt buộc của `enrollment.courseVersionId`, **không** đọc từ `currentPublishedVersionId` của học viên khác.
   - Khi khóa học xuất bản `v2`, học viên đang ở `v1` vẫn thấy cấu trúc `v1`, tính `%` và gate dựa trên `v1`.

---

## 4. Quan hệ với Bài tập (`Homework`) và Bài kiểm tra (`Assessment`)

1. **Bài tập (`HomeworkAssignment`)**:
   - Gắn `courseVersionId` và `lessonId` thuộc phiên bản đó.
   - Bản chụp `v1` giữ nguyên bộ `HomeworkAssignment` của `v1` (kể cả `requiredForCompletion`, đề bài, hạn nộp, lịch sử nộp `HomeworkSubmission`).
   - Tạo `v2` sao chép cấu hình đề bài tập sang `HomeworkAssignment` mới thuộc `v2` (không sao chép `HomeworkSubmission` của học viên).
2. **Bài kiểm tra (`CourseAssessmentLink`) — Phối hợp với `Assessment Versioning` (`D08-02`)**:
   - `CourseAssessmentLink` gắn với `courseVersionId` (và `chapterId` của phiên bản đó).
   - Khi `CourseVersion` xuất bản, liên kết bài kiểm tra có thể ghim `assessmentVersionId` (theo thiết kế `D08-02`) hoặc `assessmentId` bất biến cấu trúc nếu đề đã có lượt thi, đảm bảo việc sửa đề cho `v2` không làm thay đổi thang điểm đạt (`passScore`) hay câu hỏi của học viên đang học `v1`.

---

## 5. Cấp Chứng chỉ theo Phiên bản (`Certificate Snapshot` — `D10-05`)

- `Certificate` lưu `courseVersionId` (nullable cho bản ghi legacy) cùng `courseTitle` và snapshot hiển thị tại thời điểm duyệt (`D10-05`).
- `CourseCompletionService` kiểm tra điều kiện cấp/duyệt chứng chỉ dựa trên **đúng `enrollment.courseVersionId`** mà học viên đã hoàn thành.
- Xuất bản `v2` **không** thu hồi hay làm mất hiệu lực chứng chỉ `APPROVED` đã cấp ở `v1`, và **không** chặn duyệt chứng chỉ `PENDING` mà học viên đã hoàn thành hợp lệ trên `v1`.

---

## 6. Chương trình đào tạo (`LearningProgram`) và Phân công (`CourseAssignmentRule`)

- `LearningProgramCourse` tham chiếu `Course.id` (container quản trị).
- Khi học viên được ghi danh vào khóa thuộc chương trình (qua tự đăng ký hoặc `AUTO_ENROLL`), `Enrollment` mới luôn gắn với `course.currentPublishedVersionId` tại thời điểm kích hoạt/xuất bản.
- Phân công `AUTO_ENROLL` đang tồn tại cho học viên đã có `Enrollment` trên `v1` **không** tự động đẩy học viên sang `v2`.

---

## 7. Xuất bản, Lưu trữ và Chọn Phiên bản Hiện hành

1. **Xuất bản nguyên tử**:
   - Trong transaction dưới khóa `TenantConfig FOR UPDATE` → `Course FOR UPDATE`:
     - Kiểm tra tính sẵn sàng (`D16-02`: `ONLINE` phải có ít nhất 1 chương và không chương nào rỗng nội dung/tài liệu).
     - Chốt `draftVersion` thành `PUBLISHED` (`versionNumber`, `publishedAt`, `structureHash`).
     - Nếu trước đó có `previousPublishedVersion`, giữ nguyên trạng thái `PUBLISHED` (vẫn phục vụ học viên đang ở `v1`) hoặc đánh dấu `SUPERSEDED`/`ARCHIVED_FOR_NEW_ENROLLMENT` nhưng **không** chặn học viên đã ghi danh `v1`.
     - Cập nhật `Course.currentPublishedVersionId = draftVersion.id`, `Course.latestDraftVersionId = null`, đồng bộ `Course.status = 'PUBLISHED'`, giữ nguyên `isPublic` theo lựa chọn tường minh (`D16-01`).
2. **Lưu trữ (`ARCHIVED`)**:
   - Lưu trữ khóa học ẩn khóa khỏi danh mục mới (`isPublic = false`) nhưng bảo toàn toàn bộ `CourseVersion` lịch sử, tiến độ và chứng chỉ `APPROVED`.

---

## 8. Chính sách Di trú Học viên (Mặc định Bảo thủ)

- **Mặc định bắt buộc**:
  1. Học viên hiện hữu **tiếp tục ở lại phiên bản đã gán** (`v1`).
  2. Học viên ghi danh mới sử dụng `currentPublishedVersionId` (`v2`).
  3. Xuất bản phiên bản mới **không** tự động vô hiệu hóa hoàn thành hoặc chứng chỉ trước đó.
- **Chuyển phiên bản tường minh (Chính sách riêng trong tương lai)**:
  - Nếu về sau tổ chức phê duyệt tính năng chuyển học viên từ `v1` sang `v2`, thao tác phải chạy qua một chính sách/endpoint riêng có kiểm toán (`AuditLog`), chỉ áp dụng cho học viên chưa `COMPLETED` (hoặc có quy tắc ánh xạ theo `logicalLessonKey` được phê duyệt), không bao giờ ghi đè âm thầm lúc xuất bản.

---

## 9. Đồng thời giữa Xuất bản và Ghi danh

- Thứ tự khóa chuẩn:
  - Luồng xuất bản phiên bản: `TenantConfig FOR UPDATE` → `Course FOR UPDATE`.
  - Luồng ghi danh (`POST /enrollments` / `AUTO_ENROLL`): `requireAcademicLearner` → `Course FOR SHARE` (đọc `status`, `isPublic`, `enrollmentMode`, `currentPublishedVersionId`) → khóa `enrollment-request` / `Enrollment`.
- Nhờ khóa `Course FOR UPDATE` ở phía xuất bản và `Course FOR SHARE` ở phía ghi danh, một học viên ghi danh đồng thời với lúc xuất bản `v2` sẽ nhận trọn vẹn hoặc `v1` (trước khi xuất bản commit) hoặc `v2` (sau khi xuất bản commit), không bao giờ ghi danh vào `v2` khi `v2` chưa sẵn sàng hoặc gắn nhầm bài học của `v1`.

---

## 10. Di trú Dữ liệu Legacy An toàn (Safe Legacy Migration)

1. Mỗi `Course` hiện có trong DB trước ngày bật `CourseVersion` được tạo **01** `CourseVersion` khởi tạo (`versionNumber = 1`, `legacyBaseline = true`), gắn toàn bộ `Lesson`, `HomeworkAssignment`, `CourseAssessmentLink`, `Enrollment` và `VideoProgress` hiện có vào `v1`.
2. **Không bịa đặt snapshot lịch sử**: Nếu một khóa học legacy từng bị chỉnh sửa trước khi có `CourseVersion`, `v1` phản ánh cấu trúc thực tế tại thời điểm di trú và được đánh dấu `legacyBaseline = true` (hoặc `historicalSnapshotExact = false` nếu `publishedAt != null` và `updatedAt > publishedAt`) để báo cáo kiểm toán không suy diễn sai lệch.

---

## 11. Sở hữu Media, Lưu giữ và Dùng chung Đa phiên bản

- Tài nguyên dùng chung thư viện (`MediaAsset.ownerCourseId = null`) giữ nguyên tham chiếu qua các phiên bản.
- Tài nguyên thuộc khóa học (`ownerCourseId = course.id`) thuộc về **container `Course`** (hoặc danh sách `CourseVersion` tham chiếu), không gắn cứng vào một `CourseVersion` đơn lẻ để tránh xóa nhầm tệp khi một phiên bản cũ bị lưu trữ.
- `MediaService.remove` và dọn dẹp tệp (dự kiến hoàn thiện ở FL-18) chỉ được xóa vật lý khi **không còn bất kỳ `CourseVersion` nào** (kể cả phiên bản cũ đang có học viên) tham chiếu tới `MediaAsset` đó.

---

## 12. Tương thích Khảo sát & Ẩn danh FL-12 (`D12-01`..`D12-04`)

- `Course.surveyTemplateId` ở cấp container tiếp tục phối hợp với `SurveyTemplateVersion` (`D12-04`): phản hồi đã nộp giữ nguyên khóa chỉ đọc theo phiên bản mẫu khảo sát lúc nộp.
- Ngưỡng ẩn danh tối thiểu **5 học viên ẩn danh riêng biệt** (`D12-01`) áp dụng cho từng lát cắt `courseVersionId` cũng như tổng hợp cấp khóa học; không hiển thị hiệu số giữa `v1` và `v2` nếu phần chênh lệch rơi vào nhóm nhỏ `1..4` học viên ẩn danh.
