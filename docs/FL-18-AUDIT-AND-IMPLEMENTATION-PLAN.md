# FL-18 · Kiểm toán toàn diện Media, Tệp & Thu gom (MED-01..MED-19)

[Luồng Media & thu gom](flows/FL-18-media.md) · [Tổng quan](PROJECT_OVERVIEW.md) · [Chứng chỉ bên ngoài FL-11](flows/FL-11-external-certs.md)

> **Trạng thái giao hàng:** **BLOCKED — DATABASE VERIFICATION REQUIRED** (đã hoàn tất và kiểm chứng đơn vị cho P18-01..P18-04, MED-01..MED-19, build/tsc; **chưa kiểm chứng** các ca đồng thời PostgreSQL 16 cô lập Cases A–E và E2E liên quan do Docker Desktop / PostgreSQL ngoài cổng 5432 không khả dụng trong môi trường hiện tại; đồng thời vẫn giữ D18-01 lưu giữ tệp tạm 7 ngày chờ phê duyệt nghiệp vụ và D18-02 không di chuyển vật lý legacy).

---

## 1. Bối cảnh, Git Baseline & Môi trường kiểm chứng

- **FL-17 baseline commit:** `91c17e69781caf5bfd2de48e6d27a5e056abb6bd` (đã xác minh `git merge-base --is-ancestor`).
- **Nhánh FL-18:** `fix/fl-18-media-storage-cleanup`.
- **Thay đổi Prisma schema:** **Không có** (`git diff backend/prisma/schema.prisma` trống).
- **Môi trường kiểm chứng:** Node `v24.24.0` (khớp `.nvmrc = 24`), pnpm `10.28.2`.

---

## 2. Bảng tổng hợp kiểm toán MED-01..MED-19

| Mã | Hạng mục kiểm toán | Mức độ | Trạng thái | Bằng chứng mã nguồn & sửa lỗi | Kiểm chứng & giới hạn |
| --- | --- | --- | --- | --- | --- |
| **MED-01** | Phân quyền upload/xem media & danh mục nhạy cảm | High | **Đã sửa** | `dto/media.dto.ts` (`UPLOADABLE_MEDIA_CATEGORIES = ['MEDIA','EXPORT']`), `media.service.ts` (`requireAcademicActor`, `resolveUploadRouting`, `forViewer` chặn khách xem `ATTENDANCE_SIGNATURE`, `HOMEWORK_SIGNATURE`, `EXPORT`, `TEMPORARY`, bìa khóa/lộ trình nội bộ/mẫu chứng chỉ). | `fl18-media-audit.test.cjs` PASS; E2E `admin-tags-media.scenarios.cjs` cập nhật kiểm 404/200. |
| **MED-02** | Kiểm tra tệp & chống active content | High | **Đã xác minh** | `media-file-policy.ts` (`validateMediaFile` kiểm MIME, magic bytes, dung lượng 25 MB, chặn `.svg/.html/.js/.exe/...`), `media-assets.controller.ts` (`X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'`). | `media-storage.test.cjs`, `admin-tags-media.scenarios.cjs`. |
| **MED-03** | Cô lập đường dẫn local & chống symlink | High | **Đã xác minh** | `media-files.service.ts` (`localFile`, `ensureSafeLocalDir` dùng `lstat` + `realpath` + `relative`); `external-certificate-file.policy.ts` (FL-11). | `admin-tags-media.scenarios.cjs` (hostile `../outside.txt` -> 400). |
| **MED-04** | Stream có bảo vệ & Signed URL B2 | Medium | **Đã xác minh** | `media-storage.service.ts` (`signGetObject` TTL `1..21600s`), `media-assets.controller.ts` (`302` + `Cache-Control: private, no-store`), `attendance-signatures.service.ts` & `homework.service.ts` (timeout 30s). | `media-storage.test.cjs` PASS (mocked B2). |
| **MED-05** | Kiểm tra chuyển hướng BFF Proxy (B2) | High | **Đã xác minh** | `frontend/lib/bff.ts` (`validateBffRedirectLocation` giữ nguyên byte-for-byte SigV4, chỉ cho phép origin `B2_ENDPOINT` + `/<B2_BUCKET_NAME>/` trên route media/homework, `Cache-Control: private, no-store`). | `node --test frontend/lib/bff.test.ts` — **PASS (11/11)**. |
| **MED-06** | Toàn vẹn cây thư mục logic | Medium | **Đã xác minh** | `media-folders.service.ts` (`ancestry` chống vòng lặp, `isLocked` chặn sửa/xóa 3 thư mục hệ thống, `remove` chặn xóa thư mục có con/asset). | `storage-routing-med19.test.cjs` (Test 4) PASS; `admin-tags-media.scenarios.cjs`. |
| **MED-07** | Quyền sở hữu asset & sao chép thư viện | Medium | **Đã sửa** | `media.service.ts` (`copy` chặn sao chép `ownerCourseId !== null` hoặc `category` ngoài `MEDIA`/`EXPORT`, giữ `ownerCourseId: null` cho bản sao thư viện). | `storage-routing-med19.test.cjs`. |
| **MED-08** | Danh mục tham chiếu chéo bảng đầy đủ | High | **Đã sửa** | `media.service.ts` (`inUse`, `hasOtherReference`, `usedAssetIds`, `hasPhysicalStorageReference`) kiểm tra `Course`, `Lesson` (`videoUrl`, `content`, `primaryMediaId`, `attachmentMediaIds`), `LearningProgram`, `SiteSettings`, `CertificateTemplate`, `Announcement.contentHtml`, `MediaAsset` cùng khóa vật lý, `HomeworkSubmissionAttempt`, `HomeworkAssignmentAttachment`, `OfflineSession`, `OfflineAttendance`, `Certificate` (local). | `fl18-media-audit.test.cjs`, `storage-routing-med19.test.cjs`. |
| **MED-09** | Xóa an toàn hai pha (không giữ khóa DB qua I/O mạng) | Critical | **Đã sửa** | `media.service.ts` (`remove` khóa hàng `MediaAsset` bằng `FOR UPDATE` / `FOR UPDATE SKIP LOCKED`, kiểm `inUse` + `hasPhysicalStorageReference`, xóa bản ghi DB rồi mới `files.remove` sau commit; bỏ `LOCK TABLE ... IN SHARE MODE`). | `fl18-media-audit.test.cjs` xác minh `files.remove` không chạy bên trong `rbac.mutate`. |
| **MED-10** | Đồng thời worker dọn dẹp | High | **Đã sửa** | `media-cleanup.worker.ts` (`running` guard nội bộ + `MediaService.remove(id, true)` dùng `FOR UPDATE SKIP LOCKED` chống hai worker/instance xóa trùng). | `storage-routing-med19.test.cjs` (Test 7) PASS. |
| **MED-11** | Bù lỗi bảo thủ khi kết quả commit DB bất định | High | **Đã sửa** | `media-rollback.helper.ts` (`safeRollbackStoredFile` kiểm tra lại mọi bảng tham chiếu trước khi xóa bù; nếu truy vấn DB lỗi hoặc còn tham chiếu thì giữ nguyên tệp). Áp dụng ở `MediaService.upload/copy`, `AdminService.duplicateCourse`, `LearnerAttendanceService.submit`, `TeamAttendanceService.sign`. | `fl18-media-audit.test.cjs` (DB timeout khi rollback -> giữ nguyên tệp). |
| **MED-12** | Worker dọn tệp bài tập (`HomeworkFilePurgeWorker`) | Medium | **Đã sửa** | `homework-file-purge.worker.ts` kiểm thêm `Certificate.fileStorageKey` (khi `local`) ngoài `HomeworkSubmissionAttempt`, `HomeworkAssignmentAttachment`, `MediaAsset`, `OfflineSession`, `OfflineAttendance`. | `storage-routing-med19.test.cjs` (Test 7) PASS. |
| **MED-13** | Nhân bản khóa học (`FL-16`) & cô lập media | High | **Đã xác minh & sửa** | `admin.service.ts` (`duplicateCourse` remapping `imageUrl`, `videoUrl`, `content`, `primaryMediaId`, `attachmentMediaIds` cho `ownerCourseId === source.id`, giữ nguyên media dùng chung `ownerCourseId: null`, dùng `safeRollbackStoredFile` khi lỗi). | `storage-routing-med19.test.cjs` (Test 6) PASS. |
| **MED-14** | Tệp bài tập (`FL-07`) | Medium | **Đã xác minh** | `homework.service.ts` định tuyến `HOMEWORK_SUBMISSION` (`homework/{assignmentId}/{submissionId}/...`) và `HOMEWORK_ATTACHMENT` (`homework/{assignmentId}/attachments/...`), ký URL 300s / stream local có kiểm quyền. | Kiểm tra mã nguồn; E2E FL-07 chưa chạy lại trên DB riêng. |
| **MED-15** | Chứng chỉ bên ngoài (`FL-11`) | High | **Đã xác minh** | Giữ nguyên lưu cục bộ tại `uploads/external-certificates`, `commitPending` bảo toàn tệp khi commit bất định, kiểm `lstat` + `realpath`, `StorageKeyFactory` chặn `CERTIFICATE_EXTERNAL` trên `b2`. | `storage-routing-med19.test.cjs` (Test 3, 5) PASS. |
| **MED-16** | Chữ ký điểm danh (`B-022` / `FL-25`) | Medium | **Đã sửa** | `attendance-signatures.service.ts` định tuyến `ATTENDANCE_SIGNATURE` (`attendance/{sessionId}/signatures/...`), `learner-attendance.service.ts` & `team-attendance.service.ts` dùng `safeRollbackStoredFile`. | Kiểm tra mã nguồn + `media-storage.test.cjs`. |
| **MED-17** | Vòng đời upload, progress, khóa gửi lặp trên Frontend | Medium | **Đã sửa** | `CourseCoverInput.tsx`, `CompactMediaPicker.tsx`, `AdminRichTextEditor.tsx`, `MediaBrowser.tsx` có `uploadLock`/`busyLock` (kể cả xóa hàng loạt), tiến độ `ProgressLoading`, dọn `input.value`, giữ Brand v2 & i18n 3 ngôn ngữ. | `frontend` `tsc --noEmit` & `next build` PASS. |
| **MED-18** | Kiểm toán báo cáo & giới hạn hệ thống | Medium | **Đã hoàn thành** | Tài liệu hóa đầy đủ các giới hạn còn lại (xem Mục 9 & 10 bên dưới). | Đọc và đối soát toàn bộ code thực tế. |
| **MED-19** | Tổ chức lưu trữ có cấu trúc (`MED-19A..D`) | High | **Đã sửa** | `StorageKeyFactory`, tích hợp caller frontend (MED-19A), `finalizeTemporaryMediaAssets` (MED-19B), an toàn `StorageInventoryService` (MED-19C), cấu hình production & tương thích legacy (MED-19D). | `media-storage.test.cjs` (10/10), `storage-routing-med19.test.cjs` (9/9), `fl18-media-audit.test.cjs` (7/7) PASS. |

---

## 3. Cấu trúc lưu trữ & Cấu hình (`MED-19D`)

Tiền tố gốc cho workspace học thuật (`default-academic`):
`{STORAGE_APP_PREFIX}/{STORAGE_ENV}/...` (mặc định `STORAGE_APP_PREFIX = lms`; `STORAGE_ENV ∈ {production, staging, development, test}`, hỗ trợ alias `prod`, `stage`, `dev`).

Với workspace riêng (`workspaceId !== 'default-academic'`):
`{STORAGE_APP_PREFIX}/{STORAGE_ENV}/workspaces/{workspaceId}/...`

- **Ràng buộc production:** Khi `NODE_ENV=production`, `StorageKeyFactory` **bắt buộc** `STORAGE_ENV` phải được cấu hình tường minh (tránh rơi ngầm về mặc định).
- **Phân tách quyền đọc / ghi / xóa theo namespace (`P18-03`):** Đã bỏ `allowAnyEnv: true` và `allowAnyAppPrefix: true` khỏi kiểm tra đọc/xóa mặc định:
  - **Ghi mới (`isWritableKey`):** Chỉ cho phép `${STORAGE_APP_PREFIX}/${STORAGE_ENV}/...` (chặn `CERTIFICATE_EXTERNAL` trên `b2`).
  - **Đọc (`isReadableB2Key`, `isReadableLocalKey`):** Cho phép namespace hiện hành, khóa legacy (`lets-learn/YYYY-MM-DD/<uuid>` hoặc `<uuid>` local), và danh sách tường minh `STORAGE_TRUSTED_READ_PREFIXES` (dạng `<appPrefix>/<env>/`, chỉ đọc).
  - **Xóa (`isDeletableB2Key`, `isDeletableLocalKey`):** Chỉ cho phép namespace hiện hành (`${STORAGE_APP_PREFIX}/${STORAGE_ENV}/...`); `lets-learn/` trên B2 chỉ được phép xóa khi `STORAGE_ENV=production` hoặc `STORAGE_ALLOW_LEGACY_DELETE=true` (staging/dev không thể xóa object production); **không bao giờ** xóa qua `STORAGE_TRUSTED_READ_PREFIXES`.
  - **Kiểm kê (`ownedB2Namespaces`):** Chỉ quét `${STORAGE_APP_PREFIX}/${STORAGE_ENV}/`, cộng thêm `lets-learn/` (khi `STORAGE_ENV=production`) và các prefix trong `STORAGE_TRUSTED_READ_PREFIXES` (chỉ đọc).
- **Tệp tạm theo mục đích (`P18-04`):** Upload thiếu ID thực thể được định tuyến về `temporary/course-covers/`, `temporary/lesson-videos/`, `temporary/lesson-images/`, `temporary/lesson-attachments/`, `temporary/program-covers/` (thay vì dồn chung vào `temporary/`). Khi chốt sở hữu (`finalizeTemporaryMediaAssets`), hệ thống xóa `scheduledDeleteAt = null` và **không** di chuyển vật lý object; các khóa đã chốt vẫn giữ tiền tố `temporary/...` là giới hạn tổ chức lưu trữ đã ghi nhận.
- **Tên tệp Unicode trong S3/B2:** Lưu trong `MediaAsset.originalName` và `Metadata['original-name']` qua `encodeURIComponent(safeOriginalName)` (giới hạn 240 ký tự, lọc ký tự điều khiển).
- **FL-11:** Chứng chỉ bên ngoài tiếp tục lưu cục bộ tại `uploads/external-certificates`, không chuyển sang B2.

---

## 4. Định tuyến mục đích upload (`MED-19A`)

### Phía Frontend
Đã tích hợp `MediaUploadContext` (`frontend/lib/admin-media.ts` -> `appendUploadContext`) vào toàn bộ call-site upload:
- `CourseCoverInput.tsx` (dùng tại `BasicSettingsTab.tsx`, `CourseSettingsFields.tsx`, `FinalizeStep.tsx`): gửi `purpose: 'COURSE_COVER'` + `courseId` (khi đã lưu).
- `CompactMediaPicker.tsx`:
  - `BrandingSettings.tsx`: `logoUrl` -> `SITE_LOGO`; `defaultCourseCoverUrl`, `defaultProgramCoverUrl` -> `SITE_BANNER`.
  - `ProtectionSettings.tsx`: `watermarkImageUrl` -> `SITE_LOGO`.
  - `CertificateStudio.tsx`: `backgroundUrl` -> `CERTIFICATE_TEMPLATE`.
  - `ProgramForm.tsx`: `coverUrl` -> `PROGRAM_COVER` + `programId` (khi đã lưu).
- `AdminRichTextEditor.tsx`:
  - `ChapterEditor.tsx`: `purpose: 'LESSON_IMAGE'` + `courseId` + `lessonId`.
  - `CourseSettingsFields.tsx` / `AnnouncementModal.tsx` / `AssignmentEditorBody.tsx`: `LIBRARY_IMAGE` (hoặc mặc định thư viện theo MIME).
- `MediaBrowser.tsx`: giữ upload thư viện dùng chung (`LIBRARY_*`), chỉ gửi `category` khi thuộc `MEDIA | EXPORT`, không tạo bản sao thừa khi chọn từ `MediaPickerModal`.

### Phía Backend
`MediaService.resolveUploadRouting` kiểm tra đồng thời:
1. `actorId` phải `active === true` và có `Membership` `'default-academic'` `active === true`, kèm quyền `media:create`.
2. `category` chỉ cho phép `MEDIA` hoặc `EXPORT` trên `/admin/media/upload` (chặn tạo `ATTENDANCE_SIGNATURE`, `HOMEWORK_SIGNATURE`, `VIDEO_TRANSCODE`).
3. Tính tương thích MIME với `purpose` (`IMAGE_PURPOSES`, `VIDEO_PURPOSES`).
4. Quyền và sở hữu theo từng mục đích: `COURSE_COVER`/`LESSON_*` (`course:update` hoặc `course:create` cho draft; kiểm `Course` thuộc `default-academic` và `Lesson.courseId === courseId`), `PROGRAM_COVER` (`course:update`/`create`; kiểm `LearningProgram` thuộc `default-academic`), `CERTIFICATE_TEMPLATE` (`certificate:create` hoặc `site_settings:update`), `SITE_LOGO`/`SITE_BANNER` (`site_settings:update`), `USER_AVATAR` (`userId === actorId` hoặc `employee:update` + `rbac.assertCanControl`).

---

## 5. Vòng đời tệp tạm `TEMPORARY` (`MED-19B`)

1. **Tạo tệp tạm:** Upload `COURSE_COVER` (chưa có `courseId`), `LESSON_*` (chưa có `lessonId`), `PROGRAM_COVER` (chưa có `programId`), hoặc `purpose: 'TEMPORARY'` được lưu tại `temporary/{uuid}.{ext}` với `scheduledDeleteAt = now + 7 ngày` và `createdById = actorId`.
2. **Chốt sở hữu khi lưu thực thể (`finalizeTemporaryMediaAssets`):**
   - Tích hợp trong cùng giao dịch DB của `CoursesService.create/update`, `AdminService.createCourse/updateCourse`, `CourseBuilderService.create/update`, `ProgramsService.save`, `AiCourseWizardService.finalize`, `TemplatesService.create/update`, `SiteSettingsService.update`, `AnnouncementsService.create/update`.
   - Khóa hàng `MediaAsset` theo thứ tự ID (`FOR UPDATE`), xác minh `category === 'MEDIA'` và `createdById === actorId` (chặn user khác chiếm đoạt với `403 Forbidden`), rồi đặt `scheduledDeleteAt = null`.
   - **Không di chuyển vật lý object** khi chốt để tránh split-brain giữa DB và B2.
3. **Tệp bỏ rơi & dọn dẹp:** Nếu không được gắn vào thực thể trước `scheduledDeleteAt`, `MediaCleanupWorker` gọi `MediaService.remove(id, true)` kiểm tra tham chiếu chéo bảng rồi xóa DB + file.
4. **Quyền xem tệp tạm:** `MediaService.forViewer` chặn truy cập ẩn danh đối với asset có `scheduledDeleteAt !== null`; chỉ cho phép `createdById === actor.id` hoặc actor có `media:view`.

---

## 6. Ma trận phân quyền Media & Kiểm kê (`MED-01`, `MED-19C`)

| Endpoint / Thao tác | Yêu cầu quyền | Cô lập dữ liệu |
| --- | --- | --- |
| `GET /admin/media`, `POST /folders`, `PATCH/DELETE /folders/:id` | `media:view/create/update/delete` + active academic user | Chỉ quản lý thư mục/asset hệ thống academic |
| `POST /admin/media/upload` | `media:create` + quyền theo `purpose` + `category ∈ {MEDIA, EXPORT}` | Kiểm tra `Course`/`Lesson`/`Program`/`User` thuộc `default-academic` |
| `POST /admin/media/assets/copy` | `media:create` | Chặn sao chép `ownerCourseId !== null` và `category ∉ {MEDIA, EXPORT}` |
| `GET /admin/media/storage/inventory` | `media:view` **VÀ** `Role.isSystemAdmin` + active academic membership | Chỉ đọc; lọc `Course`/`Lesson`/`LearningProgram`/`Certificate` theo `default-academic`; không lộ signed URL hay credential |
| `GET /media/assets/:id` | Công khai cho asset thư viện không gắn khóa/nội dung riêng hoặc bìa khóa/chương trình `PUBLISHED` công khai / `SiteSettings`; yêu cầu đăng nhập + quyền/enrollment cho khóa nội bộ, bài học mở khóa, `TEMPORARY`, `EXPORT`, `ATTENDANCE_SIGNATURE`, `HOMEWORK_SIGNATURE` | Cô lập `default-academic`, trả `404` khi không đủ quyền |

---

## 7. An toàn kiểm kê, xóa hai pha & đồng thời (`MED-08..MED-12`, `MED-19C`)

- **Kiểm kê `StorageInventoryService`:**
  - Dùng `MediaStorageService.listObjectsPage` có giới hạn (`maxKeys <= 1000`, `maxPages = 5` mặc định, tối đa 50 trang) trên `ownedB2Namespaces()`.
  - Tách biệt `missingPhysicalObjects` (chỉ báo cho B2 khi `incompleteScan === false`), `inaccessibleObjects` (lỗi quyền `EACCES`/symlink/timeout), `recentUncommittedObjects` (cửa sổ 15 phút mặc định cho giao dịch đang chạy), và `potentialOrphanObjects` (gắn `legacyNamespace: true, safeToDelete: false` cho `lets-learn/`).
- **Xóa hai pha (`MediaService.remove`):**
  - Pha 1 (trong `rbac.mutate`): khóa hàng `MediaAsset` (`FOR UPDATE` hoặc `FOR UPDATE SKIP LOCKED` khi `expiredOnly`), kiểm tra `inUse` + `hasPhysicalStorageReference` (gồm cả `MediaAsset` dùng chung `storageKey`), xóa bản ghi DB.
  - Pha 2 (sau commit DB): gọi `files.remove` ngoài mọi khóa DB (`TenantConfig` không bị giữ qua I/O mạng).
- **Xóa bù bảo thủ (`safeRollbackStoredFile`):** Kiểm tra 6 bảng tham chiếu trước khi xóa tệp khi upload/copy/duplicate/signature gặp lỗi; nếu truy vấn DB thất bại (commit bất định), giữ nguyên tệp vật lý.

---

## 8. Kết quả kiểm chứng

| **CHECK / BUILD** | Lệnh / Phạm vi | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| Backend build & TS | `pnpm --filter lets-learn build` & `pnpm --filter lets-learn exec tsc --noEmit` | **PASS** | Node `v24.24.0`, pnpm `10.28.2` |
| Mocked B2 base tests | `node --test backend/test/media-storage.test.cjs` | **PASS (10/10)** | `S3Client` giả lập; kiểm chặn xóa `lets-learn/` ở `development` |
| MED-19 routing & isolation | `node --test backend/test/storage-routing-med19.test.cjs` | **PASS (9/9)** | Local cô lập + `S3Client` giả lập + `temporary/course-covers/` + `STORAGE_TRUSTED_READ_PREFIXES` |
| FL-18 MED-01..19 & P18-01..04 tests | `node --test backend/test/fl18-media-audit.test.cjs` | **PASS (8/8)** | RBAC, finalization `ConflictException`, `COMMIT_OUTCOME_UNCERTAIN`, `EEXIST`, `EXPORT`/temp auth, two-phase `remove` |
| Homework rollback & purge unit tests | `pnpm --filter lets-learn test --runInBand homework-file-safety` | **PASS (5/5)** | `COMMIT_OUTCOME_UNCERTAIN`, shared key protection, fail-closed retries |
| Frontend BFF redirect tests | `node --test frontend/lib/bff.test.ts` | **PASS (11/11)** | SigV4 preserve & host/bucket allowlist |
| Frontend TypeScript | `pnpm --filter lets-learn-web-frontend exec tsc --noEmit` | **PASS** | `eslint` workspace vẫn thiếu `eslint-plugin-import` trong `node_modules` |
| PostgreSQL 16 E2E (isolated non-5432) | `backend/test/fl18-concurrency.e2e-spec.ts` (Cases A–E với `pg_blocking_pids`), `admin-tags-media`, FL-06/07/11/16 E2E | **Chưa kiểm chứng** | Docker Desktop & WSL/PostgreSQL ngoài cổng 5432 không chạy trong môi trường hiện tại (tuân thủ quy tắc không dùng cổng 5432) |
| Browser upload & preview check | Upload theo `purpose`, khóa gửi lặp, preview | **Chưa kiểm chứng** | Phụ thuộc backend + PostgreSQL cô lập |
| Live Backblaze B2 bucket | Upload/sign/list/delete trên bucket thật | **Chưa kiểm chứng** | Không dùng credential production trong kiểm thử |

---

## 9. Kết quả xử lý P18-01..P18-04 & Giới hạn còn lại

### 9.1 Tóm tắt khắc phục P18-01..P18-04
1. **P18-01 — Đồng thời xóa & ghi tham chiếu (`MediaAsset`):**
   - `finalizeTemporaryMediaAssets` khóa hàng `MediaAsset` theo `ORDER BY id FOR UPDATE` và **ném `409 ConflictException`** nếu thiếu bất kỳ ID nào (ngăn writer tạo tham chiếu gãy sau khi cleanup thắng race).
   - Mọi luồng ghi tham chiếu media đều tham gia khóa `MediaAsset FOR UPDATE` trước khi ghi (`CoursesService.create/update`, `AdminService.createCourse/updateCourse/duplicateCourse`, `CourseBuilderService`, `LessonsService.create/update`, `ChapterImportService.commit`, `AiCourseWizardService.finalize`, `ProgramsService.save`, `TemplatesService.create/update`, `SiteSettingsService.update`, `AnnouncementsService.create/update`, `HomeworkService.createAssignment/updateAssignment`).
   - Danh mục kiểm tra tham chiếu (`inUse`, `usedAssetIds`, `StorageInventoryService`) bao phủ đủ `Course` (`imageUrl`, `description`), `Lesson` (`videoUrl`, `content`, `description`, `primaryMediaId`, `attachmentMediaIds`), `LearningProgram.coverUrl`, `SiteSettings`, `CertificateTemplate` (`backgroundUrl`, `configJson`), `Announcement.contentHtml`, `HomeworkAssignment.prompt`, `Question` (`prompt`, `explanation`, `optionsJson`), `HomeworkSubmissionAttempt`, `HomeworkAssignmentAttachment`, `OfflineSession`, `OfflineAttendance`, `Certificate` (local), và `MediaAsset` dùng chung `storageKey`.
2. **P18-02 — Bảo vệ commit bất định & sở hữu tệp `wx`:**
   - `media-rollback.helper.ts` phân biệt rõ `STORAGE_FAILURE_BEFORE_DB`, `CONFIRMED_ROLLBACK`, `COMMIT_OUTCOME_UNCERTAIN`, và `UNKNOWN_OUTCOME` qua `classifyTransactionFailure(error, callbackCompleted)`; bỏ qua xóa bù ngay lập tức khi outcome là `COMMIT_OUTCOME_UNCERTAIN` hoặc `UNKNOWN_OUTCOME`, áp dụng đồng bộ trên `MediaService.upload/copy`, `AdminService.duplicateCourse`, `HomeworkService.submit/addAttachment`, `LearnerAttendanceService.submit`, và `TeamAttendanceService.sign`.
   - `MediaFilesService.upload/copy` (local) dùng `open(targetPath, 'wx')` với biến `createdByUs` để không bao giờ xóa tệp sẵn có khi gặp `EEXIST` hoặc lỗi trước khi tạo tệp.
3. **P18-03 — Ranh giới namespace tường minh:**
   - Bỏ `allowAnyEnv`/`allowAnyAppPrefix`; tách `isReadableB2Key`/`isDeletableB2Key`/`isWritableKey`, cấu hình `STORAGE_TRUSTED_READ_PREFIXES` (chỉ đọc) và `STORAGE_ALLOW_LEGACY_DELETE` (mặc định chỉ `true` ở `production`).
4. **P18-04 — Tổ chức tệp tạm theo mục đích & giới hạn:**
   - Dùng `temporary/{course-covers,lesson-videos,lesson-images,lesson-attachments,program-covers}/` khi chưa có ID thực thể; **giới hạn đã biết:** tệp tạm sau khi `finalizeTemporaryMediaAssets` giữ nguyên khóa `temporary/...` để tránh split-brain DB/B2.
5. **Phân quyền & kiểm kê (`forViewer`, `StorageInventoryService`):**
   - `EXPORT` chỉ cho phép `Role.isSystemAdmin` hoặc chính `createdById` có `media:view`; tệp tạm (`scheduledDeleteAt !== null`) chỉ cho phép `createdById` hoặc `Role.isSystemAdmin`.
   - `StorageInventoryService.inspectLocalPresence` phân loại chính xác symlink/không đủ quyền (`EACCES`) thành `INACCESSIBLE` thay vì `MISSING`.

### 9.2 Yêu cầu cấu hình triển khai & phê duyệt còn lại
1. **Biến môi trường triển khai:** `NODE_ENV=production` bắt buộc cấu hình `STORAGE_ENV` (`production` | `staging` | `development` | `test`), `STORAGE_APP_PREFIX` (mặc định `lms`), tùy chọn `STORAGE_TRUSTED_READ_PREFIXES` (chỉ đọc, phân tách bằng dấu phẩy), `STORAGE_ALLOW_LEGACY_DELETE`, `MEDIA_CLEANUP_WORKER_ENABLED`.
2. **Chính sách lưu giữ tệp tạm 7 ngày (`TEMP_UPLOAD_TTL_MS`):** Cần phê duyệt nghiệp vụ trước khi bật dọn dẹp phá hủy tự động ở production.
3. **Kiểm chứng bắt buộc trước merge (`BLOCKED`):** Chạy `pnpm --filter lets-learn test:e2e --runInBand fl18-concurrency` (Cases A–E với `pg_blocking_pids`), các ca E2E `admin-tags-media`, FL-06, FL-07, FL-11, FL-16 trên PostgreSQL 16 cô lập ngoài cổng 5432, kiểm tra upload trên trình duyệt và đối soát trên B2 staging bucket.
