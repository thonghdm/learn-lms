# FL-16 — Audit & Implementation Report: Course Lifecycle, Course Builder & Content Integrity

[Quay về tổng quan](PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [Tài liệu luồng FL-16](flows/FL-16-course-admin.md)

- **Branch:** `fix/fl-16-course-lifecycle-builder`
- **Verified FL-15 Baseline:** `06fbc3f418e666947f56bc2cc6f6a13d453eb73f` (`fix/fl-15-org-units-transfers`)
- **Required Merge Order:** `FL-02 → FL-03 → FL-04 → FL-05 → FL-06 → FL-07 → FL-08 → FL-09 → FL-10 → FL-11 → FL-12 → FL-13 → FL-14 → FL-15 → FL-16`
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`
- **Status:** `NEEDS BUSINESS APPROVAL` (`D16-01`..`D16-04`)

---

## 1. Executive Summary

Kiểm toán toàn diện FL-16 (`CRS-01`..`CRS-18`) đã xác nhận và khắc phục **9 nhóm lỗi backend** (`F16-01`..`F16-09`, gồm 1 Critical, 4 High, 4 Medium) và **5 nhóm lỗi frontend** (`FE-01`..`FE-05`), đồng thời bảo toàn toàn bộ quy tắc FL-01..FL-15 và giữ nguyên Prisma schema (không thêm `CourseVersion` hay bảng phiên bản mới).

Các lỗ hổng trọng yếu đã được vá gồm:
1. Thiếu `@RequirePermission` trên `/admin/lessons*` và nhánh `LegacyAccessInterceptor` chặn nhầm instructor sửa khóa `DRAFT`/`isPublic: false` của chính mình trên route legacy.
2. `CoursesService.update` ghi đè `isPublic = (status === 'PUBLISHED')` ngay cả khi chỉ sửa metadata, làm lộ khóa nội bộ (`isPublic: false`) nếu sửa qua route legacy.
3. `deleteUnusedAcademicCourse` chỉ kiểm 6 quan hệ, bỏ sót `Certificate`, `VideoProgress`, `HomeworkSubmission`, `CourseReview`, `CourseSurveyResponse`, `LearningProgramCourse`, `OfflineAttendance`, `CourseAssessmentLink` có attempt/timer; và xóa bài học (`CourseBuilderService.remove`, `AdminService.deleteLesson`, `LessonsService.remove`) xóa thẳng `Lesson` làm `ON DELETE CASCADE` bay mất `VideoProgress`.
4. `ProgressService.updateVideoProgress` đọc `Lesson` trước khi giữ `lockLearningEnrollment` (`Course FOR SHARE`), tạo race với xóa bài học đồng thời (`400` thay vì `404`).
5. `AdminService.duplicateCourse` bỏ sót cấu hình khóa (`deliveryMode`, `enrollmentMode`, `primaryLanguage`, `trainingHours`, `certificationEnabled`, `certificateTemplateId`, `surveyTemplateId`, `courseTags`) và metadata chương (`description`, `minReadMinutes`, `videoCompletionPercent`, `videoDurationSeconds`, `glossaryJson`, `primaryMediaId`, `attachmentMediaIds`, `contentHash`).
6. `ChapterImportService.preview` ghi `MediaFolder` vào DB ở bước xem trước và bỏ qua cột trùng lặp; `AiCourseWizardService.finalize` thiếu kiểm tra `course:update` khi xuất bản thẳng và thiếu lọc `MediaAsset.category = 'MEDIA'`.
7. Frontend thiếu `useRef` lock chống double-submit, rò rỉ state `ChaptersTab` khi đổi khóa, nuốt lỗi thật trong `ConfirmDialog` khi xóa thất bại, chưa có nút lên/xuống cho touch + `aria-live` khi reorder, và chuỗi cứng tiếng Anh trong `LessonTable`.

---

## 2. Classified Findings

| ID | Severity | Status | CRS IDs | Source & Line | Root Cause | Implemented Fix | Verification |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **F16-01** | 🔴 Critical | **CONFIRMED & FIXED** | CRS-06, CRS-08, CRS-16 | `backend/src/courses/academic-course-lifecycle.ts:80-235`, `backend/src/admin/courses/course-builder.service.ts:185-195`, `backend/src/admin/admin.service.ts:690-750`, `backend/src/lessons/lessons.service.ts:240-255` | `deleteUnusedAcademicCourse` thiếu kiểm `Certificate`, `VideoProgress`, `HomeworkSubmission`, `CourseReview`, `CourseSurveyResponse`, `LearningProgramCourse`, `OfflineAttendance`, `CourseAssessmentLink` có lịch sử; 3 đường xóa `Lesson` gọi `lesson.delete` trực tiếp làm cascade mất `VideoProgress`. | Mở rộng `deleteUnusedAcademicCourse` dưới `lockAcademicCourse` (`FOR UPDATE`); thêm `deleteAcademicLessonSafe` dùng chung cho 3 đường xóa bài học (trả `409` khi có lịch sử). | `course-lifecycle-fl16.verify.cjs` (PostgreSQL thật: 409 với `VideoProgress`, `Certificate`, xóa thành công khóa/bài rỗng). |
| **F16-02** | 🟠 High | **CONFIRMED & FIXED** | CRS-01, CRS-02, CRS-16 | `backend/src/admin/admin.controller.ts:151-170`, `backend/src/organizations/legacy-access.interceptor.ts:80-116`, `backend/src/courses/academic-course-lifecycle.ts:10-33` | `/admin/lessons*` thiếu `@RequirePermission` và bị chặn bởi `!path.startsWith('/admin/courses')`; route `/courses/:id` chặn instructor sửa khóa `DRAFT`/`isPublic:false` của chính mình; các mutation không tái kiểm tra quyền sau khóa giao dịch. | Thêm `@RequirePermission('course', 'view'/'update')` trên `/admin/lessons*`, mở ngoại lệ interceptor cho `/admin/lessons`, cho phép author sửa khóa `default-academic` của mình, thêm `requireAcademicCourseActor` sau `TenantConfig FOR UPDATE`. | `course-lifecycle-fl16.verify.cjs` (RBAC 200/403, legacy author 200/403, private org 404, Case D thu hồi quyền đồng thời 403). |
| **F16-03** | 🟠 High | **CONFIRMED & FIXED** | CRS-05 | `backend/src/courses/courses.service.ts:343-350` | `CoursesService.update` gán `{ isPublic: course.status === 'PUBLISHED' }` khi không gửi `status`/`isPublished`, vô tình công khai khóa `PUBLISHED` nội bộ (`isPublic: false`). | Chỉ cập nhật `isPublic` khi `status` hoặc `isPublished` được gửi tường minh; giữ nguyên `isPublic` khi sửa metadata. | `course-lifecycle-fl16.verify.cjs` (`isPublic` giữ nguyên `false` sau `PATCH /courses/:id`). |
| **F16-04** | 🟠 High | **CONFIRMED & FIXED** | CRS-08, CRS-16 | `backend/src/progress/progress.service.ts:76-96` | `updateVideoProgress` đọc `Lesson` trước khi gọi `lockLearningEnrollment` (`Course FOR SHARE`), dẫn đến dùng bản ghi `Lesson` cũ khi bài bị xóa đồng thời. | Gọi `lockLearningEnrollment` trước `tx.lesson.findUnique`. | `course-lifecycle-fl16.verify.cjs` Case B (xóa bài đồng thời với ghi tiến độ -> `404`, không tạo `VideoProgress` mồ côi). |
| **F16-05** | 🟠 High | **CONFIRMED & FIXED** | CRS-03, CRS-08, CRS-12, CRS-14 | `backend/src/admin/admin.service.ts:185-230,275-460`, `backend/src/admin/courses/course-builder.dto.ts:60-78`, `backend/src/admin/courses/course-builder.service.ts:105-120`, `backend/src/lessons/lessons.service.ts:18-100` | Không kiểm `certificateTemplateId` `ACTIVE`, không lọc `MediaAsset.category = 'MEDIA'`, `LessonsService`/`AdminService.updateLesson` cho phép đổi `courseId` chéo khóa và thiếu kiểm `javascript:` URL; `AdminService.createCourse` không kiểm membership active của `instructorId`. | Thêm `validateActiveCertificateTemplate`, `validateActiveAcademicUser`, `assertSafeCourseUrl`, lọc `category: 'MEDIA'`, chặn đổi `courseId` trên lesson update. | `course-lifecycle-fl16.verify.cjs` (từ chối mẫu chứng chỉ archived, `ATTENDANCE_SIGNATURE`, `javascript:`, đổi `courseId`). |
| **F16-06** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-07 | `backend/src/admin/admin.service.ts:465-545` | `duplicateCourse` không sao chép cấu hình khóa (`deliveryMode`, `enrollmentMode`, `primaryLanguage`, `trainingHours`, `certificationEnabled`, `certificateTemplateId`, `surveyTemplateId`, `courseTags`) và bỏ sót các trường chi tiết của chương. | Sao chép đầy đủ cấu hình khóa (chỉ giữ template nếu còn `ACTIVE`), tags và toàn bộ nội dung/media/ngưỡng chương; khóa `DRAFT`, `isPublic: false`, `publishedAt: null`, không sao chép dữ liệu học viên. | `course-lifecycle-fl16.verify.cjs` (đối chiếu đủ field sau nhân bản). |
| **F16-07** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-09, CRS-16 | `backend/src/admin/courses/course-builder.service.ts:196-215` | `reorder` không kiểm `new Set(ids).size === ids.length` và thiếu `lockAcademicCourse`. | Thêm `lockAcademicCourse` và kiểm tra duy nhất `Set` + đủ phần tử. | `course-lifecycle-fl16.verify.cjs` (400 trùng ID, Case C reorder vs create song song). |
| **F16-08** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-11 | `backend/src/admin/courses/chapter-import.service.ts:210-650` | `preview()` tạo thư mục `MediaFolder` vào DB; `mapHeaders()` bỏ qua cột trùng thay vì từ chối; không lọc `category: 'MEDIA'`; `commit()` chưa khóa `Course` và chưa tái kiểm tra actor. | Thêm `findExistingFolders` chỉ đọc cho `preview()`, từ chối cột trùng, lọc `category: 'MEDIA'`, thêm `requireAcademicCourseActor` + `lockAcademicCourse` trong `commit()`. | `course-lifecycle-fl16.verify.cjs` (`preview` 0 `MediaFolder` mới, từ chối cột trùng, `commit` thành công). |
| **F16-09** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-15 | `backend/src/ai/ai-course-wizard.service.ts:37-235`, `backend/src/admin/courses/ai-wizard.dto.ts:95-110` | `outline()` đọc cả `MediaAsset` không phải `MEDIA`; `finalize()` cho phép xuất bản `PUBLISHED` chỉ với quyền `course:create` (thiếu `course:update`), không kiểm trùng `code`, không giới hạn `title <= 200` khi lưu, không kiểm `instructorId` active academic. | Lọc `category: 'MEDIA'`, giới hạn `title <= 200`, kiểm `course:update` + nội dung chương khác rỗng khi `PUBLISHED`, kiểm trùng `code` và `assertSafeCourseUrl`. | `course-lifecycle-fl16.verify.cjs` (mock OpenRouter `fetch`: từ chối `ATTENDANCE_SIGNATURE`, 403 khi thiếu `course:update` lúc `PUBLISHED`, 201 khi `DRAFT`). |
| **FE-01** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-17 | `frontend/components/admin/courses/CourseListTab.tsx`, `frontend/app/admin/courses/new/page.tsx`, `frontend/components/admin/CreateLessonModal.tsx`, `EditLessonModal.tsx` | Thiếu khóa đồng bộ `useRef` chống double-submit; `CreateLessonModal` rò `submitError` cũ khi mở lại; `new/page.tsx` và `AiCourseWizard` sinh mã mới mỗi lần bấm lại sau timeout. | Thêm `useRef` lock, xóa `submitError` khi mở/đóng modal, giữ `stableAutoCodeRef` cố định giữa các lần thử lại. | `frontend tsc --noEmit` + `next build` PASS (runtime trình duyệt chưa kiểm chứng). |
| **FE-02** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-17 | `frontend/app/admin/courses/[id]/page.tsx`, `BatchChaptersModal.tsx`, `AiCourseWizard.tsx` | Đổi `id` khóa không reset state `ChaptersTab`; `BatchChaptersModal` và `AiCourseWizard` thiếu `AbortController` khi đóng/unmount; đóng modal trong lúc tải thư viện vẫn bật `MediaPickerModal`. | Gắn `key={course.id}` + reset state theo `id`; thêm `AbortController` + `openRef` + khóa đóng khi đang tải thư viện. | `frontend tsc --noEmit` + `next build` PASS (runtime trình duyệt chưa kiểm chứng). |
| **FE-03** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-17 | `frontend/components/admin/courses/builder/ChaptersTab.tsx`, `frontend/app/admin/lessons/page.tsx`, `frontend/components/admin/CourseTable.tsx` | Lỗi xóa chương/bài bị bọc `new Error()` làm `ConfirmDialog` hiện thông báo chung thay vì lỗi từ API; `CourseTable` chỉ hiện toast khi xóa lỗi; `lessons/page.tsx` nháy bảng rỗng khi refresh danh sách rỗng. | Ném lại lỗi gốc từ `ChaptersTab`/`lessons/page.tsx`, thêm `<FormAlert>` trong `AlertDialog` của `CourseTable`, hiển thị `<EmptyState>` khi `lessons.length === 0`. | `frontend tsc --noEmit` + `next build` PASS (runtime trình duyệt chưa kiểm chứng). |
| **FE-04** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-17 | `frontend/components/admin/courses/builder/ChapterEditor.tsx`, `BatchChaptersModal.tsx`, `AiCourseWizard.tsx` | Chèn chương thất bại ở bước reorder sau khi `POST` đã tạo chương khiến thử lại tạo trùng; `BatchChaptersModal` và `AiCourseWizard` chưa có banner khôi phục khi timeout/lỗi kết nối. | Báo `onSaved` + cảnh báo khi reorder sau chèn lỗi; thêm banner `role="alert"` trạng thái chưa xác định kèm nút làm mới/kiểm tra danh sách khóa. | `frontend tsc --noEmit` + `next build` PASS (runtime trình duyệt chưa kiểm chứng). |
| **FE-05** | 🟡 Medium | **CONFIRMED & FIXED** | CRS-18 | `frontend/components/admin/LessonTable.tsx`, `CourseTable.tsx`, `ChaptersTab.tsx`, `CreateLessonModal.tsx`, `EditLessonModal.tsx`, `frontend/lib/i18n/*` | `LessonTable` dùng chuỗi tiếng Anh cố định; thiếu nút lên/xuống cho touch và `aria-live` khi reorder chương; `CourseTable` có literal `rgba(...)` ở cột hành động; thiếu `closeLabel` i18n ở modal bài học. | Đưa toàn bộ text `LessonTable` vào `vi.ts`/`zh-TW.ts`/`en.ts`, thêm cột responsive, thêm nút lên/xuống + `aria-live` ở `ChaptersTab`, thay shadow token, truyền `closeLabel`. | `frontend tsc --noEmit` + `next build` PASS (runtime trình duyệt chưa kiểm chứng). |
| **F16-10** | 🟡 Medium | **NEEDS BUSINESS DECISION** | CRS-04, CRS-05, CRS-07, CRS-10 | `academic-course-lifecycle.ts:36-46`, `admin.service.ts:357-500` | Chưa chốt 4 chính sách nghiệp vụ: khóa nội bộ `PUBLISHED`, xuất bản khóa 0 bài `ONLINE`, sửa cấu trúc khóa đang có người học (`CourseVersion` tách riêng), và ngữ nghĩa deep-copy vs shared-reference khi nhân bản. | Giữ hành vi hiện hành an toàn, ghi rõ `D16-01`..`D16-04` chờ PO phê duyệt. | N/A |

---

## 3. Canonical Reference Tables

### Table 1 — Course Authoring Permissions & Legacy Ownership
| Surface / Route | Guard / Auth | Service-Level Re-check | Scope |
| --- | --- | --- | --- |
| `GET /admin/courses`, `GET /admin/courses/:id` | `JwtAuthGuard`, `PermissionsGuard` (`course:view`) | `organizationId: 'default-academic'` | Toàn cục `default-academic` |
| `POST /admin/courses`, `POST /admin/courses/:id/duplicate` | `PermissionsGuard` (`course:create`) | `requireAcademicCourseActor(db, actorId, 'course', 'create')` | Toàn cục `default-academic` |
| `PATCH /admin/courses/:id`, `PATCH /admin/courses/:id/status`, `POST/PATCH/DELETE /admin/courses/:id/chapters*`, `import/*` | `PermissionsGuard` (`course:update`) | `requireAcademicCourseActor(db, actorId, 'course', 'update')` | Toàn cục `default-academic` |
| `DELETE /admin/courses/:id` | `PermissionsGuard` (`course:delete`) | `requireAcademicCourseActor(db, actorId, 'course', 'delete')` | Toàn cục `default-academic` |
| `PUT /admin/courses/learner-order` | `PermissionsGuard` (no `@RequirePermission` → System Admin only) | `isAdmin(actor)` + active academic membership | Toàn cục `default-academic` |
| `GET /admin/lessons` / `POST,PATCH,DELETE /admin/lessons*` | `PermissionsGuard` (`course:view` / `course:update`) | `requireAcademicCourseActor` (cho ghi) | Toàn cục `default-academic` |
| `POST /admin/courses/ai-wizard/*` | `PermissionsGuard` (`course:create`) | `finalize`: `course:create` (+ `course:update` nếu `PUBLISHED`) | Toàn cục `default-academic` |
| `GET /admin/courses/:id/reviews`, `survey-responses` | `PermissionsGuard` (`course:view`) | `feedbackScope(db, userId, 'course')` (FL-12 `OrgUnit` + ngưỡng ẩn danh 5) | System Admin toàn cục / Manager theo cây `OrgUnit` |
| `POST/PATCH/DELETE /courses*`, `/lessons*` (Legacy) | `JwtAuthGuard` + `LegacyAccessInterceptor` | `isSystemAdmin` hoặc `member.role === 'instructor' && course.authorId === user.id` | Khóa `default-academic` của chính tác giả hoặc System Admin |

### Table 2 — Course Lifecycle Transitions
| From → To | Allowed? | Side Effects & Guards |
| --- | --- | --- |
| `→ DRAFT` (Create / Duplicate / AI) | Yes | `isPublic = false`, `publishedAt = null`, tạo `legacy-default` homework assignment. |
| `DRAFT → PUBLISHED` | Yes | `ONLINE` kiểm tra không có chương rỗng (`assertNoEmptyChaptersForPublish`); `isPublic = true`, gán `publishedAt` nếu chưa có. |
| `PUBLISHED → DRAFT` (Unpublish) | Yes | `isPublic = false`, giữ nguyên `publishedAt`, giữ nguyên enrollment/progress/chứng chỉ lịch sử. |
| `PUBLISHED / DRAFT → ARCHIVED` | Yes | `isPublic = false`, ẩn khỏi catalog công khai; giữ nguyên dữ liệu học và chứng chỉ `APPROVED` lịch sử. |
| `ARCHIVED → PUBLISHED / DRAFT` | Yes | Nếu sang `PUBLISHED`, áp lại `assertNoEmptyChaptersForPublish` và đồng bộ `isPublic = true`. |
| `Any → Hard Delete` | Conditional | Chỉ cho phép khi không có bất kỳ phụ thuộc học tập/cấu trúc nào (Bảng 4); ngược lại trả `409 Conflict`. |

### Table 3 — Status, Public Visibility & Enrollment Policy
| `status` | `isPublic` | `enrollmentMode` | Public Catalog (`GET /courses`) | Guest Detail (`GET /courses/:id`) | Learner Access |
| --- | --- | --- | --- | --- | --- |
| `DRAFT` / `ARCHIVED` | `false` | Any | Excluded | `404` | Chặn học mới; giữ lịch sử chứng chỉ `APPROVED` (FL-10). |
| `PUBLISHED` | `true` | `PUBLIC` | Listed | Visible (redacted if locked) | Tự đăng ký (`POST /enrollments`). |
| `PUBLISHED` | `true` | `APPROVAL_REQUIRED` | Listed | Visible (redacted if locked) | Gửi yêu cầu duyệt (`PENDING`). |
| `PUBLISHED` | `true` | `ASSIGNED_ONLY` | Listed | Visible (redacted if locked) | Chỉ vào học khi được phân công (`AUTO_ENROLL` / duyệt). |
| `PUBLISHED` | `false` (Internal) | Any | Excluded | `404` (nếu chưa ghi danh `ACTIVE`) | Học được nếu đã có `Enrollment` `ACTIVE` (giữ nguyên khi sửa metadata qua legacy `PATCH /courses/:id`). |

### Table 4 — Hard-Deletion Dependencies & Historical Protection
- **Khóa học (`deleteUnusedAcademicCourse` dưới `lockAcademicCourse` `FOR UPDATE`):** Chặn `409` nếu có `Enrollment > 0`, `TrainingAssignment > 0`, `CourseAssignmentRule > 0`, `EnrollmentRequest(PENDING) > 0`, `HomeworkAssignmentAttachment > 0`, `HomeworkSubmissionAttempt > 0`, `Certificate > 0`, `VideoProgress > 0`, `HomeworkSubmission > 0`, `CourseReview > 0`, `CourseSurveyResponse > 0`, `LearningProgramCourse > 0`, `OfflineAttendance > 0`, hoặc `CourseAssessmentLink` gắn với đề có `AssessmentAttempt` / `AssessmentTimer` còn hạn.
- **Chương / Bài học (`deleteAcademicLessonSafe` dưới `lockAcademicCourse` `FOR UPDATE`):** Chặn `409` nếu có `VideoProgress > 0`, `HomeworkSubmission > 0`, hoặc `CourseAssessmentLink` cấp chương gắn với đề có `AssessmentAttempt` / `AssessmentTimer` còn hạn.

### Table 5 — Course Duplication Copied vs Excluded Relationships
| Copied | Excluded (Never Copied) |
| --- | --- |
| `title` (+ ` (Copy)`), `description`, `imageUrl`, `price`, `authorId`, `deliveryMode`, `enrollmentMode`, `primaryLanguage`, `trainingHours`, `certificationEnabled`, `certificateTemplateId` (nếu `ACTIVE`), `surveyTemplateId` (nếu `ACTIVE`), `courseTags`, toàn bộ `Lesson` (tạo UUID mới, giữ nội dung, media IDs, ngưỡng đọc/video, `glossaryJson`, `order`, `contentHash`), tạo mới `legacy-default` homework assignment. | `Enrollment`, `EnrollmentRequest`, `VideoProgress`, `HomeworkAssignment` tùy chỉnh & `HomeworkSubmission`, `CourseAssessmentLink` & `AssessmentAttempt`/`AssessmentTimer`, `Certificate`, `CourseReview`, `CourseSurveyResponse`, `CourseAssignmentRule`, `TrainingAssignment`, `OfflineSession`, `AiUsageLog`. |

### Table 6 — Chapter & Lesson Validation & Ordering
- `title`: bắt buộc khác rỗng sau `trim()`, tối đa 200 ký tự.
- `videoUrl`: chỉ nhận `http(s)://...` hoặc `/media/...`.
- `primaryMediaId` / `attachmentMediaIds`: chỉ nhận `MediaAsset` có `category = 'MEDIA'` thuộc `default-academic` hoặc dùng chung (`ownerCourseId: null`).
- Không cho phép chuyển `courseId` chéo khóa khi sửa bài học (`400`/`404`).
- `reorder`: khóa `TenantConfig FOR UPDATE` → `lockAcademicCourse`, bắt buộc danh sách ID duy nhất, không trùng và khớp 100% số chương hiện có của khóa (`400` nếu thiếu/thừa/trùng).

### Table 7 — Published-Course Material-Edit Impact Matrix
| Material Change | Not Started | Studying (`ACTIVE`) | Completed (`COMPLETED`) | Pending Cert | Approved Cert |
| --- | --- | --- | --- | --- | --- |
| Metadata vô hại (`title`, `description`, `imageUrl`, `tags`) | Hiển thị mới | Hiển thị mới, giữ tiến độ | Giữ hoàn thành | Giữ trạng thái chờ | Bất biến (giữ nguyên tên/thông tin lúc cấp) |
| Thêm bài học mới / tăng yêu cầu bắt buộc (BT/KT) | Áp dụng đủ bài mới | Tỷ lệ `%` giảm, cần học/đạt thêm để đủ 100% | Nếu tính lại theo `CourseCompletionService` hiện hành có thể không còn đạt 100% cho điều kiện mới (`D16-03`) | Duyệt chứng chỉ (`CourseCompletionService`) sẽ trả `409` nếu chưa đạt yêu cầu mới | Bất biến (FL-10: không tự thu hồi) |
| Xóa bài học chưa có lịch sử / đổi thứ tự | Theo thứ tự mới | Theo thứ tự & gate mới (FL-06) | Giữ lịch sử hoàn thành nếu không xóa bài đã học | Kiểm tra lại theo cấu trúc hiện hành khi duyệt | Bất biến |
| Đổi `surveyTemplateId` | Dùng mẫu mới | Dùng mẫu mới nếu chưa nộp; bản đã nộp khóa chỉ đọc (`D12-04`) | Dùng mẫu mới nếu chưa nộp | Độc lập với khảo sát | Độc lập với khảo sát |

### Table 8 — Homework, Assessment, Survey & Certificate Integration
- **Homework (FL-07):** `CourseBuilderService` không sửa thẳng đề bài tập đã có bài nộp; `deleteUnusedAcademicCourse` và `deleteAcademicLessonSafe` khóa `Course` và chặn xóa nếu còn bài nộp/tệp đính kèm.
- **Assessment (FL-08/09):** `CourseBuilderService.reorderAssessmentLinks` / `updateAssessmentLink` tái kiểm tra quyền `quiz:update` và khóa `Course`; không cho phép xóa khóa/chương nếu đề liên kết đã có attempt hoặc timer còn hạn.
- **Survey & Certificate (FL-10/12):** Chỉ gắn `SurveyTemplate` và `CertificateTemplate` đang `ACTIVE`; giữ lịch sử `CourseSurveyResponse` và `Certificate` `APPROVED` khi đổi cấu hình hoặc lưu trữ khóa.

### Table 9 — Chapter Import & AI Wizard Contracts
- **Import (`ChapterImportService`):** Hỗ trợ `.csv` (UTF-8, BOM, `,`/`;`) và `.xlsx` (tối đa 10 MB, 500 dòng); từ chối tiêu đề cột trùng (`400`); `preview()` chỉ đọc (không tạo `MediaFolder`); `commit()` khóa `TenantConfig` + `Course` và tái kiểm tra `course:update` trước khi ghi nguyên tử.
- **AI Wizard (`AiCourseWizardService`):** Lọc `MediaAsset.category = 'MEDIA'` khi sinh dàn ý; khóa `title <= 200`, `code` chuẩn hóa duy nhất, `imageUrl` hợp lệ; `finalize()` yêu cầu thêm quyền `course:update` và kiểm tra mọi chương có nội dung khác rỗng nếu `status = 'PUBLISHED'`.

### Table 10 — Transaction Locking, Concurrency & Rollback
- Thứ tự khóa chuẩn: `TenantConfig FOR UPDATE` (`RbacService.mutate`) → `lockAcademicCourse` (`Course FOR UPDATE`) / `lockLearningEnrollment` (`Enrollment FOR UPDATE OF e FOR SHARE OF c, u, m`).
- `ProgressService.updateVideoProgress` đã chỉnh thứ tự khóa `lockLearningEnrollment` trước khi đọc `Lesson`, triệt tiêu race với `deleteAcademicLessonSafe`.

### Table 11 — API Compatibility & Frontend Mutation Recovery
- `GET /admin/courses`: không có param phân trang trả về mảng; có `paginated=true` hoặc `page`/`pageSize` trả `{ items, pagination, counts }`.
- Tất cả form/action quản trị dùng `useRef` lock đồng bộ, `AbortController` cho tải/AI/import preview, giữ hộp thoại xác nhận mở kèm lỗi thật khi xóa thất bại, và hiển thị banner khôi phục (không tự retry) khi commit import hoặc AI finalize gặp timeout/lỗi mạng.

---

## 4. Business Decisions Requiring Approval (`D16-01`..`D16-04`)

1. **`D16-01` — Khóa `PUBLISHED` nội bộ (`isPublic = false`):** Hiện tại `publicationUpdate` luôn đặt `isPublic = (status === 'PUBLISHED')` khi đổi trạng thái, trong khi `CoursesService.update` giờ giữ nguyên `isPublic` nếu chỉ sửa metadata. Cần chốt: Course Builder admin có cho phép tách nút "Xuất bản nội bộ (`PUBLISHED`, `isPublic: false`)" khỏi "Công khai danh mục (`isPublic: true`)" hay không.
2. **`D16-02` — Xuất bản khóa `ONLINE` có 0 chương:** Hiện tại `assertNoEmptyChaptersForPublish` chỉ kiểm các chương hiện có không bị rỗng nội dung, vẫn cho phép `PUBLISHED` khóa có `0` chương (FL-06 không tính hoàn thành 0/0). Cần chốt: có chặn xuất bản khóa `ONLINE` có `0` chương hay giữ nguyên.
3. **`D16-03` — Sửa cấu trúc khóa `PUBLISHED` đang có người học:** Chưa có `CourseVersion`; sửa đổi trọng yếu (thêm chương mới, bật thêm bài tập/bài thi bắt buộc) ảnh hưởng trực tiếp học viên đang học và chứng chỉ `PENDING`. Cần chốt chính sách tạm thời (cảnh báo trước khi lưu, chặn sửa trọng yếu khi có học viên đang học, hay giữ cơ chế hiện tại cho đến khi làm `CourseVersion`).
4. **`D16-04` — Ngữ nghĩa nhân bản (`duplicateCourse`):** Hiện sao chép metadata/chương và tham chiếu cùng `MediaAsset` (`primaryMediaId`, `attachmentMediaIds`), không sao chép `CourseAssessmentLink` và `HomeworkAssignment` tùy chỉnh. Cần chốt có cần sao chép `CourseAssessmentLink` / `HomeworkAssignment` (tạo bản sao độc lập hay dùng chung đề) trong phạm vi FL-16 mở rộng hay giữ nguyên.

---

## 5. Verification Evidence

| Check | Scope / Environment | Outcome | Notes |
| --- | --- | --- | --- |
| `pnpm --filter lets-learn build` | Backend NestJS build | **PASS** | Chạy sau bản sửa cuối (`ProgressService`). |
| `node node_modules/typescript/bin/tsc --noEmit` (backend) | Backend TypeScript | **PASS** | 0 lỗi. |
| `node node_modules/typescript/bin/tsc --noEmit` (frontend) | Frontend TypeScript | **PASS** | 0 lỗi sau khi sửa `CourseListTab.tsx`. |
| `pnpm --filter lets-learn-web-frontend build` | Next.js production build | **PASS** | 46/46 trang build thành công. |
| `pnpm --filter lets-learn-web-frontend lint` | ESLint | **BLOCKED (ENV)** | Lỗi môi trường sẵn có `Cannot find module 'eslint-plugin-import'` (không sửa rule lint). |
| `backend/test/course-lifecycle-fl16.verify.cjs` | PostgreSQL 16 thật (`fl08pg:55438`, schema cô lập, `InternalApiKeyGuard` bật, AI OpenRouter mock `global.fetch`) | **PASS** | Toàn bộ ca RBAC, legacy ownership, private org 404, `isPublic` nội bộ, validation, hard-delete 409 Course/Lesson, duplication, reorder, import preview/commit, AI wizard, và 4 ca concurrency chồng lấn thật (Cases A, B, C, D). |
| `backend/test/admin-courses.e2e-spec.ts` | Jest E2E trên `fl08pg:55438` (`NODE_ENV=test`, `INTERNAL_API_KEY=' '`) | **16/19 PASS, 3 FAIL (pre-existing)** | 3 ca fail ở assertion fixture FL-04 (`progress: 0` vs `100`), FL-08 (`totalAttempts: 2` vs `1`) và `counts.all` (`8` vs `2` do dữ liệu các test trước trong cùng suite); ca FL-16 CRUD/delete/archive chạy qua tới bước đếm `counts`. |
| Browser UI / Playwright | Trình duyệt thật cho màn hình `/admin/courses*`, `/admin/lessons` | **Chưa kiểm chứng** | Chưa chạy Playwright runtime cho các sửa đổi UI FL-16. |
