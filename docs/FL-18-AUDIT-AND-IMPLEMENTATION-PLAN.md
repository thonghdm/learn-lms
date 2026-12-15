# FL-18 · Kiểm toán toàn diện Media, Tệp & Thu gom (MED-01..MED-19)

[Luồng Media & thu gom](flows/FL-18-media.md) · [Tổng quan](PROJECT_OVERVIEW.md) · [Chứng chỉ bên ngoài FL-11](flows/FL-11-external-certs.md)

> **Trạng thái giao hàng:** **NEEDS BUSINESS APPROVAL** (chờ chốt chính sách lưu giữ tệp tạm `TEMPORARY` 7 ngày và phê duyệt tường minh trước bất kỳ kế hoạch di chuyển dữ liệu legacy nào).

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
- **Tương thích ngược khi đổi cấu hình:** `isManagedB2Key` và `isManagedLocalKey` chấp nhận đọc/ký URL/xóa có kiểm soát cả khóa legacy (`lets-learn/YYYY-MM-DD/<uuid>` hoặc `<uuid>` local) lẫn khóa có cấu trúc từ `STORAGE_APP_PREFIX`/`STORAGE_ENV` trước đó (`allowAnyEnv: true, allowAnyAppPrefix: true`). Mọi ghi mới (`isWritableKey`) luôn khóa chặt vào `appPrefix`/`env` hiện hành và từ chối `CERTIFICATE_EXTERNAL` trên `b2`.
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

| Kiểm tra | Lệnh / Phạm vi | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| Backend build & TS | `pnpm --filter lets-learn build` & `npx tsc --noEmit` | **PASS** | Node `v24.24.0`, pnpm `10.28.2` |
| Mocked B2 base tests | `node --test backend/test/media-storage.test.cjs` | **PASS (10/10)** | `S3Client` giả lập |
| MED-19 routing & isolation | `node --test backend/test/storage-routing-med19.test.cjs` | **PASS (9/9)** | Local cô lập + `S3Client` giả lập |
| FL-18 MED-01..19 audit tests | `node --test backend/test/fl18-media-audit.test.cjs` | **PASS (7/7)** | RBAC, finalization, inventory pagination, prod config, `forViewer`, two-phase `remove` & rollback |
| Frontend BFF redirect tests | `node --test frontend/lib/bff.test.ts` | **PASS (11/11)** | SigV4 preserve & host/bucket allowlist |
| Frontend TypeScript & Build | `npx tsc --noEmit` & `pnpm --filter lets-learn-web-frontend build` | **PASS** | `eslint .` trong workspace lỗi thiếu `eslint-plugin-import` ở `node_modules` |
| PostgreSQL 16 E2E (isolated non-5432) | `admin-tags-media.e2e-spec.ts`, Cases A–D đồng thời, FL-06/07/11/16 E2E | **Chưa kiểm chứng** | Không có Docker/PostgreSQL ngoài cổng 5432 trong môi trường hiện tại (tuân thủ quy tắc không dùng DB cổng 5432) |
| Live Backblaze B2 bucket | Upload/sign/list/delete trên bucket thật | **Chưa kiểm chứng** | Không dùng credential production trong kiểm thử |

---

## 9. Hạn chế còn lại & Yêu cầu phê duyệt nghiệp vụ

1. **Chính sách lưu giữ tệp tạm 7 ngày (`TEMP_UPLOAD_TTL_MS`):** Đây là lựa chọn kỹ thuật tạm thời, **cần phê duyệt nghiệp vụ** trước khi áp dụng chính thức hoặc thay đổi thời hạn.
2. **Di chuyển dữ liệu legacy (`proposedMigrations`):** Mọi di chuyển vật lý từ `lets-learn/` hoặc `<uuid>` sang cấu trúc mới chỉ ở chế độ `dry-run` (`requiresApproval: true`), cần kế hoạch và phê duyệt riêng.
3. **Kiểm chứng E2E trên PostgreSQL 16 cô lập & Live B2 Staging:** Cần chạy `admin-tags-media.e2e-spec.ts` và kiểm tra luồng thực tế trên PostgreSQL riêng + bucket staging trước khi release production.
