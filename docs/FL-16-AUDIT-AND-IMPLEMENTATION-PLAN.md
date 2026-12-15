# FL-16 — Audit & Implementation Report: Course Lifecycle, Course Builder & Content Integrity

[Quay về tổng quan](PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [Tài liệu luồng FL-16](flows/FL-16-course-admin.md)

- **Branch:** `fix/fl-16-course-lifecycle-builder`
- **Verified FL-15 Baseline:** `06fbc3f418e666947f56bc2cc6f6a13d453eb73f` (`fix/fl-15-org-units-transfers`)
- **Required Merge Order:** `FL-02 → FL-03 → FL-04 → FL-05 → FL-06 → FL-07 → FL-08 → FL-09 → FL-10 → FL-11 → FL-12 → FL-13 → FL-14 → FL-15 → FL-16`
- **Runtime:** Node `v24.24.0` (matches `.nvmrc` `24`), pnpm `10.28.2`
- **Status:** `COMPLETED — READY FOR MERGE` (`D16-01`..`D16-04`)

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
| **F16-10** | 🟡 Medium | **FIXED (`D16-01`..`D16-04`)** | CRS-04, CRS-05, CRS-07, CRS-10 | `academic-course-lifecycle.ts`, `admin.service.ts`, `course-builder.service.ts`, `homework.service.ts`, `assessments.service.ts`, `ai-course-wizard.service.ts`, `media.service.ts` | Chốt và triển khai 4 quyết định nghiệp vụ: tách `status` / `isPublic` / `enrollmentMode` (`D16-01`), chặn xuất bản khóa `ONLINE` 0 chương hoặc chương rỗng (`D16-02`), bảo vệ cấu trúc khóa đã có người học/lịch sử học tập (`D16-03` + thiết kế `CourseVersion`), và nhân bản bảo thủ kèm cô lập/sao chép media thuộc khóa (`D16-04`). | Triển khai đồng bộ BE + FE + i18n (`vi`/`zh-TW`/`en`), mở rộng guard xóa cho `EnrollmentRequest` đã xử lý / `OfflineSession` / `TrainingCycle`, và tách thiết kế `CourseVersion`. | `course-lifecycle-fl16.verify.cjs` (Cases A–G + D16-01..04) & `admin-courses.e2e-spec.ts` (19/19 PASS). |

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
| `→ DRAFT` (Create / Duplicate / AI) | Yes | `isPublic = false`, `publishedAt = null`, tạo `legacy-default` homework assignment; tạo trực tiếp `PUBLISHED` (`ONLINE`) bị chặn `400 COURSE_PUBLISH_NO_CHAPTERS` nếu 0 chương. |
| `DRAFT → PUBLISHED` | Yes | `ONLINE` kiểm tra `>= 1` chương và không chương nào rỗng (`assertCourseReadyForPublish`); mặc định `isPublic = false` (nội bộ) trừ khi gửi tường minh `isPublic: true`; gán `publishedAt` nếu chưa có; không đổi `enrollmentMode`. |
| `PUBLISHED → PUBLISHED` | Yes | Giữ nguyên `isPublic` hiện có nếu không gửi `isPublic`; gửi `isPublic: true/false` chỉ đổi hiển thị danh mục, không đổi `enrollmentMode`. |
| `PUBLISHED → DRAFT` (Unpublish) | Yes | `isPublic = false`, giữ nguyên `publishedAt`, giữ nguyên enrollment/progress/chứng chỉ và bảo toàn khóa bảo vệ cấu trúc (`D16-03`). |
| `PUBLISHED / DRAFT → ARCHIVED` | Yes | `isPublic = false`, ẩn khỏi catalog công khai; giữ nguyên dữ liệu học, chứng chỉ `APPROVED` lịch sử và khóa bảo vệ cấu trúc (`D16-03`). |
| `ARCHIVED → PUBLISHED / DRAFT` | Yes | Nếu sang `PUBLISHED`, áp lại `assertCourseReadyForPublish`; mặc định `isPublic = false` trừ khi gửi `isPublic: true`. |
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
- **Khóa học (`deleteUnusedAcademicCourse` dưới `lockAcademicCourse` `FOR UPDATE`):** Chặn `409` nếu có `Enrollment > 0`, `TrainingAssignment > 0`, `CourseAssignmentRule > 0`, `EnrollmentRequest > 0` (mọi trạng thái kể cả `APPROVED`/`REJECTED`), `HomeworkAssignmentAttachment > 0`, `HomeworkSubmissionAttempt > 0`, `Certificate > 0`, `VideoProgress > 0`, `HomeworkSubmission > 0`, `CourseReview > 0`, `CourseSurveyResponse > 0`, `LearningProgramCourse > 0`, `OfflineAttendance > 0`, `OfflineSession` đã mở/đóng/ký, `TrainingCycle > 0`, hoặc `CourseAssessmentLink` gắn với đề có `AssessmentAttempt` / `AssessmentTimer` của học viên thuộc khóa.
- **Chương / Bài học (`deleteAcademicLessonSafe` dưới `lockAcademicCourse` `FOR UPDATE`):** Kiểm tra `assertCourseStructureEditable` (`409 COURSE_STRUCTURE_PROTECTED` nếu khóa đang được bảo vệ) và chặn `409` nếu có `VideoProgress > 0`, `HomeworkSubmission > 0`, `HomeworkAssignmentAttachment > 0`, `HomeworkSubmissionAttempt > 0`, hoặc `CourseAssessmentLink` cấp chương gắn với đề có lịch sử thi của học viên thuộc khóa.

### Table 5 — Course Duplication Copied vs Excluded Relationships
| Copied | Excluded (Never Copied) |
| --- | --- |
| `title` (+ ` (Copy)`), `description`, `imageUrl`, `price`, `authorId` (fallback về `actorId` nếu tác giả cũ không còn active), `deliveryMode`, `enrollmentMode`, `primaryLanguage`, `trainingHours`, `certificationEnabled`, `certificateTemplateId` (nếu `ACTIVE`), `surveyTemplateId` (nếu `ACTIVE`), `courseTags`, toàn bộ `Lesson` (tạo UUID mới, giữ nội dung, ngưỡng đọc/video, `glossaryJson`, `order`, `contentHash`), tạo mới `legacy-default` homework assignment. Media dùng chung (`ownerCourseId: null`, `category: 'MEDIA'`) giữ nguyên tham chiếu; media thuộc khóa nguồn (`ownerCourseId = source.id`) được sao chép sang `MediaAsset` mới với `ownerCourseId = duplicate.id`; từ chối `409 COURSE_DUPLICATE_MEDIA_RESTRICTED` nếu tham chiếu media riêng của khóa khác. | `Enrollment`, `EnrollmentRequest`, `VideoProgress`, `HomeworkAssignment` tùy chỉnh & `HomeworkSubmission`, `CourseAssessmentLink` & `AssessmentAttempt`/`AssessmentTimer`, `Certificate`, `CourseReview`, `CourseSurveyResponse`, `CourseAssignmentRule`, `TrainingAssignment`, `OfflineSession`, `AiUsageLog`. |

### Table 6 — Chapter & Lesson Validation & Ordering
- `title`: bắt buộc khác rỗng sau `trim()`, tối đa 200 ký tự.
- `videoUrl`: chỉ nhận `http(s)://...` hoặc `/media/...`.
- `primaryMediaId` / `attachmentMediaIds`: chỉ nhận `MediaAsset` có `category = 'MEDIA'` thuộc `default-academic` hoặc dùng chung (`ownerCourseId: null`).
- Không cho phép chuyển `courseId` chéo khóa khi sửa bài học (`400`/`404`).
- `reorder`: khóa `TenantConfig FOR UPDATE` → `lockAcademicCourse`, bắt buộc danh sách ID duy nhất, không trùng và khớp 100% số chương hiện có của khóa (`400` nếu thiếu/thừa/trùng).

### Table 7 — Protected-Course Material-Edit Policy & Historical Preservation
| Operation / Change | Protected Course (`structureProtected = true`) | Never-Published `DRAFT` (even with preassigned `Enrollment` and 0 activity) | Approved Cert (`APPROVED`) |
| --- | --- | --- | --- |
| Metadata vô hại (`title`, `description`, `imageUrl`, `tags`) | **Cho phép** | **Cho phép** | Bảo toàn bản ghi chứng chỉ đã duyệt theo FL-10 (chưa đóng băng nội dung hiển thị bất biến — thiết kế `Certificate Snapshot` `D10-05` tách riêng) |
| Trạng thái xuất bản / hiển thị / `enrollmentMode` / `surveyTemplateId` / `certificateTemplateId` | **Cho phép** (tuân thủ `D16-01` & `D16-02`) | **Cho phép** | Không tự thu hồi; không tự cấp lại |
| Chấm bài tập, mở lại, cấp lượt, gia hạn `dueAt`, học tập & khảo sát | **Cho phép** | **Cho phép** | Độc lập, không bị chặn |
| Thêm/xóa/sắp xếp/import chương, sửa nội dung/media/ngưỡng, bật/tắt bắt buộc BT/KT, gắn/gỡ bài kiểm tra | **Từ chối `409 COURSE_STRUCTURE_PROTECTED`** (kể cả khi unpublish/archive/legacy/import); hướng dẫn nhân bản khóa học | **Cho phép** (giữ tương thích phân công trước `FL-04`) | Bảo toàn toàn vẹn hợp đồng học tập cho tới khi có `CourseVersion` |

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

## 4. Finalized Business Decisions (`D16-01`..`D16-04`) & API Changes

1. **`D16-01` — Tách độc lập `status`, `isPublic` và `enrollmentMode`:** `DRAFT`/`ARCHIVED` luôn có `isPublic = false`; `PUBLISHED` mặc định `isPublic = false` (nội bộ) trừ khi gửi tường minh `isPublic: true`. Sửa metadata hoặc lặp `PUBLISHED` không làm lộ khóa nội bộ; đổi `isPublic` không tự động đổi `enrollmentMode`. Áp dụng trên Admin create/update/status, legacy `/courses*`, AI Wizard finalize và UI (`CourseSettingsFields`, `CourseStatusBadge`, `FinalizeStep`).
2. **`D16-02` — Điều kiện sẵn sàng xuất bản `ONLINE`:** Chặn `400` (`COURSE_PUBLISH_NO_CHAPTERS` / `COURSE_PUBLISH_EMPTY_CHAPTERS`) mọi đường xuất bản mới/xuất bản lại khóa `ONLINE` có `0` chương hoặc chương rỗng nội dung/media, thực hiện dưới khóa `Course FOR UPDATE`. Giữ nguyên khóa `DRAFT` rỗng và các khóa `PUBLISHED` lịch sử có `0` bài.
3. **`D16-03` — Bảo vệ cấu trúc tạm thời & Thiết kế `CourseVersion`:** Khóa có (`publishedAt != null || status == 'PUBLISHED'`) kèm lịch sử `Enrollment` (kể cả `CANCELLED`), hoặc có bất kỳ hoạt động học tập thực tế nào (`VideoProgress`, `HomeworkSubmission`, `Certificate`, `CourseReview`, `CourseSurveyResponse`, `OfflineAttendance`, `TrainingCycle`, hoặc lượt thi/timer của học viên thuộc khóa) bị khóa chỉnh sửa cấu trúc (`409 COURSE_STRUCTURE_PROTECTED`) trên mọi đường admin, legacy, import, bài tập bắt buộc và liên kết bài kiểm tra (không thể lách bằng unpublish/archive). Khóa `DRAFT` chưa từng xuất bản chỉ có phân công trước (`Enrollment`) và 0 hoạt động học tập vẫn sửa được (`FL-04`). Thứ tự khóa chuẩn: `TenantConfig FOR UPDATE` → `Course FOR UPDATE` → `HomeworkAssignment FOR UPDATE` / `assessment-structure`. Thiết kế tương lai tách riêng tại [Course Versioning Design](superpowers/specs/2026-12-15-course-versioning-design.md) (Design-Only, chưa thêm migration).
4. **`D16-04` — Nhân bản bảo thủ & toàn vẹn media:** Tạo bản `DRAFT` (`isPublic = false`, `publishedAt = null`, UUID mới, mã duy nhất), giữ tham chiếu media dùng chung (`ownerCourseId: null`), sao chép tệp vật lý sang `MediaAsset` mới cho media thuộc khóa nguồn (`ownerCourseId = duplicate.id`), từ chối `409 COURSE_DUPLICATE_MEDIA_RESTRICTED` nếu tham chiếu media riêng khóa khác; không sao chép `HomeworkAssignment` tùy chỉnh, `CourseAssessmentLink` hay bất kỳ dữ liệu học viên nào; hiển thị cảnh báo nhân bản trên UI.
5. **Thay đổi hợp đồng API (yêu cầu triển khai phối hợp BE + FE):**
   - `POST /admin/courses`, `PATCH /admin/courses/:id`, `PATCH /admin/courses/:id/status`, `POST /admin/courses/ai-wizard/finalize`, `POST/PATCH /courses*` nhận thêm `isPublic?: boolean`; mặc định xuất bản mới trả `isPublic: false` (trước đây trả `true`).
   - `GET /admin/courses/:id` trả thêm cờ chỉ đọc `structureProtected: boolean`.
   - Bổ sung mã lỗi chuẩn hóa: `COURSE_STRUCTURE_PROTECTED` (`409`), `COURSE_DUPLICATE_MEDIA_RESTRICTED` (`409`), `COURSE_PUBLISH_NO_CHAPTERS` (`400`), `COURSE_PUBLISH_EMPTY_CHAPTERS` (`400`), `COURSE_PUBLIC_REQUIRES_PUBLISHED` (`400`).

---

## 5. Verification Evidence

| Check | Scope / Environment | Outcome | Notes |
| --- | --- | --- | --- |
| `pnpm --filter lets-learn build` & `tsc --noEmit` (backend) | Backend NestJS + TypeScript | **PASS** | Chạy sau bản sửa cuối backend (`0` lỗi). |
| `node node_modules/typescript/bin/tsc --noEmit` (frontend) | Frontend TypeScript | **PASS** | Chạy sau bản sửa cuối frontend + i18n (`0` lỗi). |
| `backend/test/course-lifecycle-fl16.verify.cjs` | PostgreSQL 16 cô lập (`fl16pg:55439`, schema tạm, `InternalApiKeyGuard` bật, mock OpenRouter `fetch`) | **PASS** | Đủ ca RBAC, legacy ownership, private org `404`, `D16-01`..`D16-04`, safety follow-up (`EnrollmentRequest` kết thúc, AI wizard media riêng) và **7 ca concurrency chồng lấn thật** (Cases A–G). |
| `backend/test/admin-courses.e2e-spec.ts` | Jest E2E trên PostgreSQL 16 cô lập (`fl16pg:55439`, `INTERNAL_API_KEY` riêng cho test, `InternalApiKeyGuard` bật) | **19/19 PASS** | Đã xử lý triệt để 3 ca fail cũ: sửa fixture FL-04 (thêm 1 bài học + `VideoProgress` để thỏa `D06-02`), thêm `try/finally` dọn 4 test FL-03 bị rò dữ liệu sang FL-08 (`totalAttempts: 1`) và `counts.all` (`2`), và đồng bộ kỳ vọng `D16-01`/`D16-03`. |
| `pnpm --filter lets-learn-web-frontend lint` | ESLint | **BLOCKED (ENV)** | Thiếu module môi trường `eslint-plugin-import` (không sửa rule lint theo yêu cầu). |
| Browser UI / Playwright | Trình duyệt thật cho `/admin/courses*` | **Chưa kiểm chứng** | Không có sẵn Playwright test harness trong repo. |
