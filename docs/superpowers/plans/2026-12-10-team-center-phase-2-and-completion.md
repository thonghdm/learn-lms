# Team Center Phase 2 (Điểm danh lớp trực tiếp) & App Completion Plan

> **For agentic workers:** This plan is executed natively in the current session; no commit is created.

**Date:** 2026-12-10  
**Prerequisite:** Hoàn thành toàn bộ 8 tasks của [2026-12-10-team-center-phase-1.md](./2026-12-10-team-center-phase-1.md).  
**Target Routes:** `/team-center` (Tab 2: *Điểm danh lớp trực tiếp*), `/attendance/scan` (Học viên quét QR & ký tay), `/admin/courses` (Quản lý buổi học `OFFLINE`), `/admin/settings` (Bật/tắt điều hướng `/organizations`).  
**Goal:** Hoàn thiện 100% 3 màn hình **Trung tâm nhóm** bằng việc triển khai toàn bộ module **Điểm danh lớp trực tiếp** (Hình 2: mở/kết thúc điểm danh vào & ra, mã QR động tại chỗ, ký tay học viên, chữ ký người phụ trách, modal danh sách điểm danh), đồng thời hoàn tất các hạng mục **App Completion / Go-Live** (điều hướng Top Nav khớp 2 mục *Trung tâm học tập* / *Trung tâm nhóm*, tùy chọn nối kết quả điểm danh khóa `OFFLINE` vào hoàn thành/chứng chỉ, checklist triển khai production).

**Tech Stack:** NestJS, Prisma ORM, PostgreSQL, `MediaFilesService` (`b2` / `local` dual driver), Next.js App Router, TypeScript, HTML5 Canvas signature pad, QR code generator, Radix UI primitives, `useLocale` (`vi` / `en` / `zh-TW`).

---

## 1. Kết quả Audit thực tế Codebase cho Phase 2

Các điểm thực tế trong codebase liên quan trực tiếp tới Phase 2:

1. **`backend/prisma/schema.prisma`:**
   - Đã có `enum CourseDeliveryMode { ONLINE, OFFLINE }` (lines 354–357) và `enum MediaCategory { MEDIA, VIDEO_TRANSCODE, HOMEWORK_SIGNATURE, EXPORT }` (lines 723–728).
   - Hoàn toàn chưa có model cho buổi học trực tiếp (`OfflineSession`) hay bản ghi điểm danh (`OfflineAttendance`).
2. **`backend/src/admin/media/media-files.service.ts`:**
   - Đã có sẵn abstraction `MediaFilesService` tự chọn driver `'b2'` (Backblaze B2 S3 thông qua `MediaStorageService`) khi đủ `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET_NAME`, `B2_KEY_ID`, `B2_APPLICATION_KEY`, hoặc fallback sang `'local'` (`MEDIA_LOCAL_DIR` / `uploads/`) và trả về `{ storageKey, storageDriver }`.
   - Rất phù hợp để tái sử dụng lưu ảnh chữ ký PNG thay vì lưu chuỗi base64 vào PostgreSQL.
3. **`backend/src/learner/`:**
   - Hiện chỉ có `learner-dashboard.controller.ts` (và các service `learner-catalog`, `learner-work`, `learner-certificates`, `course-survey`).
   - Phase 2 cần bổ sung `learner-attendance.controller.ts` và `learner-attendance.service.ts` vào `LearnerModule` cho luồng học viên đăng ký buổi học offline và quét QR điểm danh vào/ra + ký tay.

---

## 2. Bảng Quyết định Kiến trúc Phase 2 & App Completion

| # | Quyết định | Chốt thực thi | Lý do & Chi tiết triển khai |
|---|---|---|---|
| 1 | Người phụ trách buổi học (`proctorUserId`) | Gán trực tiếp `proctorUserId` (FK `User`) trên `OfflineSession`, **không ép cứng** phải là `OrgUnit.managerUserId` | Giảng viên/người đứng lớp có thể không phải trưởng đơn vị. Mở rộng `GET /team-center/scope` trả về capability flags (`hasAccess`, `hasDashboardAccess`, `hasAttendanceAccess`, `hasCertificatesAccess`, `proctoredSessionCount`) để người được gán đứng lớp vẫn vào được `/team-center` ở riêng Tab 2 |
| 2 | Lưu chữ ký tay (học viên & người phụ trách) | Lưu file PNG qua `MediaFilesService` (`storageDriver` + `storageKey`), thêm `MediaCategory.ATTENDANCE_SIGNATURE` | Giới hạn PNG tối đa `512 KB`, kiểm tra PNG magic bytes (`89 50 4E 47 0D 0A 1A 0A`). Không lưu base64 vào DB để tránh phình bảng `OfflineSession`/`OfflineAttendance` |
| 3 | Chống quét QR hộ | Token **HMAC-SHA256 động xoay vòng mỗi 60 giây** | Sinh từ `qrSecret` riêng từng session + `phase` (`IN`/`OUT`) + time bucket 60s (chấp nhận lệch ±1 bucket cho độ trễ mạng); kiểm tra thêm khung giờ `[startsAt, endsAt]` và đúng trạng thái phiên |
| 4 | State machine phiên điểm danh | `SCHEDULED` → `CHECK_IN_OPEN` → `CHECK_OUT_OPEN` → `CLOSED` \| `CANCELLED` | Mở điểm danh vào chỉ cho phép khi `startsAt <= now <= endsAt`; nếu `requireCheckOut = false` cho phép từ `CHECK_IN_OPEN` chuyển thẳng `CLOSED`; khi đóng phiên tự chuyển mọi `REGISTERED` chưa điểm danh thành `ABSENT` |
| 5 | Đăng ký chỗ (`capacity`) | Kiểm tra sĩ số trong transaction với row lock PostgreSQL (`SELECT ... FOR UPDATE` trên `OfflineSession`) | Chống race condition khi nhiều học viên cùng bấm đăng ký slot cuối (hiển thị chính xác `1/41 · Còn 40` như Hình 2) |
| 6 | Nối điểm danh vào hoàn thành khóa `OFFLINE` | Tách thành **Task 6 độc lập**, nhánh riêng cho `deliveryMode = OFFLINE` | Chỉ chạy khi khóa có `deliveryMode = OFFLINE` và `requireAttendanceForCompletion = true`; **tuyệt đối không chạm** luồng xét hoàn thành của khóa `ONLINE` |
| 7 | Ẩn/hiện `/organizations` trên `MainNav` | Thêm `SiteSettings.showLegacyOrganizationsNav` (default `false`) | Giúp top-bar hiển thị đúng 2 mục **Trung tâm học tập** (`/dashboard`) và **Trung tâm nhóm** (`/team-center`) cho mô hình single-enterprise, trong khi vẫn giữ nguyên 100% code & route `/organizations*` |

---

## 3. Thiết kế Prisma Schema (Phase 2 Migration)

Bổ sung các enum, model và trường dưới đây vào `backend/prisma/schema.prisma`:

```prisma
enum OfflineSessionStatus {
  SCHEDULED
  CHECK_IN_OPEN
  CHECK_OUT_OPEN
  CLOSED
  CANCELLED
}

enum AttendanceRecordStatus {
  REGISTERED
  CHECKED_IN
  CHECKED_OUT
  ABSENT
  CANCELLED
}

enum AttendanceMethod {
  QR
  MANUAL
}

// Bổ sung vào enum MediaCategory hiện có:
// ATTENDANCE_SIGNATURE

model OfflineSession {
  id                      String               @id @default(uuid())
  courseId                String
  course                  Course               @relation(fields: [courseId], references: [id], onDelete: Cascade)
  title                   String
  location                String?
  startsAt                DateTime
  endsAt                  DateTime
  capacity                Int?
  proctorUserId           String
  proctor                 User                 @relation("OfflineSessionProctor", fields: [proctorUserId], references: [id], onDelete: Restrict)
  requireLearnerSignature Boolean              @default(true)
  requireCheckOut         Boolean              @default(true)
  status                  OfflineSessionStatus @default(SCHEDULED)
  qrSecret                String
  checkInOpenedAt         DateTime?
  checkOutOpenedAt        DateTime?
  closedAt                DateTime?
  proctorSignatureDriver  String?
  proctorSignatureKey     String?
  proctorSignedAt         DateTime?
  createdById             String?
  attendances             OfflineAttendance[]
  createdAt               DateTime             @default(now())
  updatedAt               DateTime             @updatedAt

  @@index([courseId, startsAt])
  @@index([proctorUserId, status, startsAt])
  @@index([status, startsAt])
}

model OfflineAttendance {
  id                     String                 @id @default(uuid())
  sessionId              String
  session                OfflineSession         @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  userId                 String
  user                   User                   @relation(fields: [userId], references: [id], onDelete: Cascade)
  status                 AttendanceRecordStatus @default(REGISTERED)
  checkedInAt            DateTime?
  checkedOutAt           DateTime?
  checkInMethod          AttendanceMethod?
  checkOutMethod         AttendanceMethod?
  learnerSignatureDriver String?
  learnerSignatureKey    String?
  learnerSignedAt        DateTime?
  note                   String?
  updatedById            String?
  createdAt              DateTime               @default(now())
  updatedAt              DateTime               @updatedAt

  @@unique([sessionId, userId])
  @@index([sessionId, status])
  @@index([userId, status])
}
```

**Cập nhật các model hiện có:**
- `SiteSettings`: thêm `showLegacyOrganizationsNav Boolean @default(false)`
- `Course`: thêm `requireAttendanceForCompletion Boolean @default(false)` và relation `offlineSessions OfflineSession[]`
- `User`: thêm `proctoredOfflineSessions OfflineSession[] @relation("OfflineSessionProctor")` và `offlineAttendances OfflineAttendance[]`

---

## 4. Chi tiết từng Task (Phase 2 & App Completion)

### Task 1: Prisma Schema & Migration + Mở rộng `TeamScopeService`

**Mục tiêu:** Tạo schema cho buổi học trực tiếp & điểm danh, bổ sung cờ cấu hình `SiteSettings` và capability flags cho `/team-center/scope`.

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_team_center_offline_attendance/migration.sql`
- Modify: `backend/src/team-center/team-scope.service.ts`
- Modify: `backend/src/team-center/team-manager.guard.ts` (hoặc thêm `TeamAttendanceGuard` riêng cho Tab 2)

**Interfaces (`TeamScopeSummary` mở rộng):**
```ts
export interface TeamScopeSummary {
  hasAccess: boolean;
  hasDashboardAccess: boolean;
  hasAttendanceAccess: boolean;
  hasCertificatesAccess: boolean;
  proctoredSessionCount: number;
  managedRootUnits: { ... }[];
  managedUnitIds: string[];
  totalUnits: number;
  totalEmployees: number;
}
```
- `hasDashboardAccess` = `managedUnitIds.length > 0`
- `hasCertificatesAccess` = `managedUnitIds.length > 0`
- `proctoredSessionCount` = số `OfflineSession` có `proctorUserId = userId` và `status != 'CANCELLED'`
- `hasAttendanceAccess` = `proctoredSessionCount > 0`
- `hasAccess` = `hasDashboardAccess || hasAttendanceAccess`

**Steps:**
- [x] Cập nhật `schema.prisma` và tạo migration SQL an toàn cho PostgreSQL.
- [x] Cập nhật `TeamScopeService.getScopeSummary()` trả về đủ capability flags.
- [x] Tách guard rõ ràng: `TeamManagerGuard` cho Tab 1 & Tab 3 (`managedUnitIds.length > 0`), và `TeamProctorGuard` cho Tab 2 (cho phép khi `proctoredSessionCount > 0` hoặc kiểm tra trực tiếp `session.proctorUserId === user.id`).

**Tiêu chí PASS/FAIL:**
- `PASS` nếu migration chạy sạch; một giảng viên không quản lý `OrgUnit` nhưng được gán `proctorUserId` nhận `{ hasAccess: true, hasDashboardAccess: false, hasAttendanceAccess: true }` và bị chặn `403` nếu cố gọi API Tab 1/Tab 3.
- `FAIL` nếu giảng viên đứng lớp bị chặn truy cập Tab 2 hoặc xem được báo cáo đơn vị của Manager.

---

### Task 2: Admin Quản lý Buổi học trực tiếp (`OFFLINE`) & Học viên đăng ký chỗ

**Mục tiêu:** Cho phép Admin tạo lịch buổi học trực tiếp cho khóa `OFFLINE`, gán người phụ trách (`proctorUserId`), gán sẵn học viên hoặc cho học viên tự đăng ký theo giới hạn chỗ (`capacity`).

**Files:**
- Create: `backend/src/admin/courses/offline-sessions-admin.controller.ts`
- Create: `backend/src/admin/courses/offline-sessions-admin.service.ts`
- Create: `backend/src/admin/courses/offline-session.dto.ts`
- Modify: `backend/src/admin/admin.module.ts`
- Create/Modify: `backend/src/learner/learner-attendance.controller.ts` (route đăng ký/hủy chỗ)
- Create/Modify: `backend/src/learner/learner-attendance.service.ts`
- Modify: `backend/src/learner/learner.module.ts`
- Modify: Frontend Admin course detail/editor UI (`frontend/components/admin/courses/...`) thêm tab/section quản lý buổi học khi `deliveryMode === 'OFFLINE'` + i18n keys.

**Endpoints:**
- **Admin (`@UseGuards(JwtAuthGuard, PermissionsGuard)`):**
  - `GET /admin/courses/:courseId/sessions`
  - `POST /admin/courses/:courseId/sessions` (sinh `qrSecret = randomBytes(32).toString('hex')`, validate `course.deliveryMode === 'OFFLINE'`, `startsAt < endsAt`, `proctorUserId` tồn tại & active)
  - `PATCH /admin/courses/:courseId/sessions/:sessionId`
  - `DELETE /admin/courses/:courseId/sessions/:sessionId` (chỉ xóa cứng nếu chưa có bản ghi đã điểm danh; ngược lại chuyển `CANCELLED`)
  - `POST /admin/courses/:courseId/sessions/:sessionId/roster` (thêm danh sách `userIds` hoặc `orgUnitIds` vào trạng thái `REGISTERED`, tôn trọng `capacity`)
- **Learner (`@UseGuards(JwtAuthGuard)`):**
  - `GET /learner/courses/:courseId/sessions` (xem các buổi học còn mở & trạng thái đăng ký của bản thân)
  - `POST /learner/offline-sessions/:sessionId/register` (kiểm tra enrollment active trong `default-academic`, khóa row `SELECT id, capacity, status FROM "OfflineSession" WHERE id = $1 FOR UPDATE` để đếm bản ghi `status != 'CANCELLED'` và từ chối `409 Conflict` nếu đủ chỗ)
  - `DELETE /learner/offline-sessions/:sessionId/register` (hủy đăng ký trước khi buổi học kết thúc hoặc chưa điểm danh)

**Tiêu chí PASS/FAIL:**
- `PASS` nếu gửi 5 request đăng ký song song vào buổi học còn 1 chỗ chỉ có đúng 1 request thành công (`201`) và 4 request nhận `409 Conflict`; tạo buổi học cho khóa `ONLINE` bị từ chối `400`.
- `FAIL` nếu vượt quá `capacity` khi đăng ký đồng thời hoặc xóa mất lịch sử buổi học đã điểm danh.

---

### Task 3: Proctor Attendance Lifecycle API, Rotating QR & Chữ ký người phụ trách

**Mục tiêu:** Cung cấp đầy đủ API vận hành điểm danh tại lớp khớp 100% Hình 2.

**Files:**
- Create: `backend/src/team-center/team-attendance.service.ts`
- Create: `backend/src/team-center/team-attendance.dto.ts`
- Modify: `backend/src/team-center/team-center.controller.ts`
- Modify: `backend/src/team-center/team-center.module.ts` (import `MediaFilesModule`)

**Endpoints (`JwtAuthGuard`, kiểm tra chặt `session.proctorUserId === req.user.id`):**
1. `GET /team-center/attendance/sessions`
   - Trả danh sách buổi học thuộc `proctorUserId = req.user.id`, kèm thông tin khóa học, `status`, `requireLearnerSignature`, `requireCheckOut`, `proctorSigned: Boolean(proctorSignatureKey)`, `registeredCount`, `remainingSeats`, `presentCount` (`CHECKED_IN` + `CHECKED_OUT`), `checkedInCount`, `checkedOutCount`, `absentCount`, `canStartCheckIn` (`status === 'SCHEDULED' && startsAt <= now && now <= endsAt`).
2. `POST /team-center/attendance/sessions/:sessionId/start-checkin`
   - Yêu cầu `status === 'SCHEDULED'` và `startsAt <= now <= endsAt` (ngoài khung giờ ném `400 BadRequestException('Can only start attendance within session hours')` khớp thông báo *"Chỉ có thể bắt đầu điểm danh trong thời gian buổi học"* ở Hình 2).
3. `POST /team-center/attendance/sessions/:sessionId/start-checkout`
   - Yêu cầu `requireCheckOut === true` và `status === 'CHECK_IN_OPEN'`.
4. `POST /team-center/attendance/sessions/:sessionId/close`
   - Chuyển phiên (`CHECK_IN_OPEN` hoặc `CHECK_OUT_OPEN`) sang `CLOSED`; đồng thời trong transaction cập nhật mọi `OfflineAttendance` vẫn đang `REGISTERED` thành `ABSENT`.
5. `GET /team-center/attendance/sessions/:sessionId/qr`
   - Chỉ sinh QR khi `status` là `CHECK_IN_OPEN` hoặc `CHECK_OUT_OPEN`.
   - Tính `bucket = Math.floor(Date.now() / 60000)` và chữ ký HMAC-SHA256 trên `${sessionId}:${phase}:${bucket}`, trả về `{ token, phase, expiresAt, refreshAfterSeconds: 45, scanUrl: "${FRONTEND_URL}/attendance/scan?token=..." }`.
6. `POST /team-center/attendance/sessions/:sessionId/proctor-signature` & `GET .../proctor-signature`
   - Nhận file PNG (`multipart/form-data`, max `512 KB`, kiểm tra PNG magic bytes `89 50 4E 47 0D 0A 1A 0A`), upload qua `MediaFilesService.saveBuffer(...)` (hoặc `upload`), lưu `{ proctorSignatureDriver, proctorSignatureKey, proctorSignedAt }`. `GET` stream ảnh chữ ký về cho người phụ trách / admin xem lại.
7. `GET /team-center/attendance/sessions/:sessionId/roster`
   - Query: `filter` (`ALL | PRESENT | ABSENT | CHECKED_OUT`), `search` (tên, `employeeCode`, tên đơn vị `OrgUnit.nameI18n`), `page`, `pageSize`.
   - Trả về `summary` (`expected`, `present`, `absent`, `checkedOut`) + `sessionMeta` + danh sách học viên kèm `learnerSigned: Boolean(learnerSignatureKey)`.
8. `PATCH /team-center/attendance/sessions/:sessionId/roster/:userId`
   - Cho phép người phụ trách đánh dấu thủ công (`CHECKED_IN` / `CHECKED_OUT` / `ABSENT`) với `method = MANUAL` + `note`, đồng thời ghi `AuditLog`.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu:
  - Không thể mở điểm danh trước `startsAt` hoặc sau `endsAt` (`400`).
  - Proctor A không truy cập/thay đổi được session của Proctor B (`403`).
  - Upload file không phải PNG (ví dụ `.txt` đổi đuôi `.png`) bị từ chối `400`.
  - Đóng phiên tự động chuyển học viên chưa check-in sang `ABSENT`.
- `FAIL` nếu QR endpoint trả token khi phiên đang `CLOSED`/`SCHEDULED` hoặc lộ `qrSecret` ra response.

---

### Task 4: Learner QR Check-in/Check-out & Ký tay (`/attendance/scan`)

**Mục tiêu:** Hoàn thiện trải nghiệm học viên quét mã QR tại lớp bằng điện thoại/trình duyệt, ký tay xác nhận và cập nhật trạng thái ngay lập tức.

**Files:**
- Modify: `backend/src/learner/learner-attendance.controller.ts`
- Modify: `backend/src/learner/learner-attendance.service.ts`
- Create: `frontend/components/ui/signature-canvas.tsx`
- Create: `frontend/app/attendance/scan/page.tsx`
- Modify: `frontend/lib/i18n/types.ts`, `vi.ts`, `en.ts`, `zh-TW.ts`

**Backend (`LearnerAttendanceController`, `@UseGuards(JwtAuthGuard)`):**
- `GET /learner/attendance/resolve?token=...`:
  - Giải mã & verify HMAC token (`bucket` hiện tại hoặc `bucket - 1` để tránh rớt đúng giây giao thời), kiểm tra session đang mở đúng phase (`CHECK_IN_OPEN` với `IN`, `CHECK_OUT_OPEN` với `OUT`).
  - Kiểm tra user thuộc `default-academic`, active, đã đăng ký session (`OfflineAttendance` tồn tại và `status != 'CANCELLED'`; hoặc nếu session cấu hình mở theo khóa học `Enrollment`, có thể báo rõ *"Bạn chưa đăng ký buổi học này"*).
  - Trả thông tin buổi học, phase (`IN`/`OUT`), `requireLearnerSignature`, trạng thái hiện tại của học viên.
- `POST /learner/attendance/submit`:
  - Nhận `token` + tùy chọn file chữ ký PNG (`signature`).
  - **Phase `IN`:** Nếu `requireLearnerSignature === true` và học viên chưa ký, bắt buộc có PNG hợp lệ (`<= 512 KB`, magic bytes PNG) → lưu qua `MediaFilesService`, cập nhật `status = CHECKED_IN`, `checkedInAt = now`, `checkInMethod = QR`. Nếu đã `CHECKED_IN` → trả kết quả idempotent kèm thông báo đã điểm danh vào.
  - **Phase `OUT`:** Yêu cầu đã `CHECKED_IN` (hoặc hỗ trợ rule cấu hình) → cập nhật `status = CHECKED_OUT`, `checkedOutAt = now`, `checkOutMethod = QR`.

**Frontend (`/attendance/scan` + `SignatureCanvas`):**
- `SignatureCanvas`: canvas HTML5 hỗ trợ pointer/touch (`touch-action: none`), nền tương thích Light/Dark, nút *Xóa chữ ký*, xuất PNG Blob tối ưu dung lượng, báo lỗi nếu chưa vẽ nét nào.
- Trang `/attendance/scan`: tự kiểm tra session đăng nhập (nếu chưa đăng nhập chuyển `/auth/signin?callbackUrl=/attendance/scan?token=...`), hiển thị thông tin buổi học, khung ký tay nếu cần, nút *Xác nhận điểm danh vào* / *Xác nhận điểm danh ra*, màn hình thành công/lỗi rõ ràng.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu token giả mạo/hết hạn (> 2 phút) bị từ chối `400`; quét đúng phase `IN` kèm chữ ký tay lưu file vào `MediaFilesService` và chuyển trạng thái `CHECKED_IN`; quét đúng phase `OUT` chuyển `CHECKED_OUT`.
- `FAIL` nếu học viên quét QR pha `IN` khi phiên đã chuyển `CHECK_OUT_OPEN` vẫn ghi nhận vào lớp, hoặc chữ ký trống được gửi lên thành công.

---

### Task 5: Frontend UI Tab 2 — Điểm danh lớp trực tiếp (`/team-center`)

**Mục tiêu:** Thêm Tab **Điểm danh lớp trực tiếp** vào `TeamCenterShell` với đầy đủ thao tác và modal giống Hình 2.

**Files:**
- Modify: `frontend/types/team-center.ts`
- Modify: `frontend/lib/team-center.ts`
- Modify: `frontend/components/team-center/team-center-shell.tsx` (hiển thị tab theo `scope.hasDashboardAccess`, `scope.hasAttendanceAccess`, `scope.hasCertificatesAccess`, đúng thứ tự 3 tab)
- Create: `frontend/components/team-center/team-attendance-panel.tsx`
- Create: `frontend/components/team-center/attendance-qr-modal.tsx`
- Create: `frontend/components/team-center/attendance-signature-modal.tsx`
- Create: `frontend/components/team-center/attendance-roster-modal.tsx`
- Modify: `frontend/lib/i18n/types.ts`, `vi.ts`, `en.ts`, `zh-TW.ts`

**UI Details (khớp Hình 2):**
1. **`TeamAttendancePanel`:**
   - Header *"Điểm danh lớp trực tiếp"* + phụ đề *"Các buổi học trực tiếp do bạn phụ trách; mở mã QR tại chỗ để học viên quét điểm danh"* + nút *Tải lại*.
   - Danh sách card buổi học:
     - Nhãn loại khóa, tên khóa học, badges trạng thái (*Ký tay*, *Đang điểm danh vào* / *Đang điểm danh ra* / *Chưa mở* / *Đã kết thúc*), tiêu đề buổi học + khung giờ (`yyyy/MM/dd HH:mm - yyyy/MM/dd HH:mm`), tên người phụ trách điểm danh + badge *Người phụ trách chưa ký* / *Đã ký*.
     - Thống kê nhanh: `Đã vào X · Đã ra Y` và chips `Đã đăng ký A/B` · `Còn C`.
     - Các nút hành động theo state machine:
       - *Bắt đầu điểm danh* (disabled kèm tooltip/chú thích *"Chỉ có thể bắt đầu điểm danh trong thời gian buổi học"* khi ngoài khung giờ)
       - *Hiển thị mã QR* (mở `AttendanceQrModal`)
       - *Kết thúc điểm danh vào / Mở điểm danh ra* & *Kết thúc điểm danh ra* (kèm xác nhận trước khi đóng hẳn)
       - *Danh sách điểm danh* (mở `AttendanceRosterModal`)
       - *Chữ ký người phụ trách* (mở `AttendanceSignatureModal`)
2. **`AttendanceQrModal`:** Hiển thị QR code kích thước lớn, đồng hồ đếm ngược, tự gọi `GET .../qr` làm mới mỗi 45 giây.
3. **`AttendanceSignatureModal`:** Hiển thị `SignatureCanvas` để người phụ trách ký trực tiếp hoặc xem lại chữ ký đã lưu.
4. **`AttendanceRosterModal` (khớp modal trong Hình 2):**
   - Header tên khóa học + buổi học + thời gian.
   - 4 pill đếm: *Dự kiến*, *Có mặt*, *Vắng*, *Đã ra* + badges *Ký tay*, trạng thái phiên, trạng thái chữ ký phụ trách.
   - Bộ lọc nhanh: *Tất cả*, *Có mặt*, *Vắng*, *Đã ra* + ô tìm kiếm *"Tìm tên / mã NV / đơn vị..."*.
   - Danh sách học viên với tên, đơn vị, mã NV, trạng thái (*Chưa điểm danh* / *Có mặt* / *Đã ra* / *Vắng*), biểu tượng đã ký tay, và thao tác điểm danh thủ công khi cần.
   - Footer nút *Làm mới* và *Đóng*.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu mọi nút thao tác cập nhật đúng state mà không cần F5, QR tự xoay vòng mỗi 45s, modal danh sách điểm danh lọc/tìm kiếm chính xác, i18n đủ 3 ngôn ngữ và hoạt động tốt trên Light/Dark mode.
- `FAIL` nếu nút action vẫn bấm được sai trạng thái hoặc có chuỗi tiếng Việt/Anh hardcode trong `.tsx`.

---

### Task 6: Liên kết Hoàn thành Khóa học `OFFLINE` & Ứng viên Chứng chỉ (Isolated Branch)

**Mục tiêu:** Cho phép khóa học `OFFLINE` đánh dấu hoàn thành và sinh ứng viên chứng chỉ (xuất hiện ở Tab 3) dựa trên kết quả điểm danh, nhưng tách biệt hoàn toàn với logic khóa `ONLINE`.

**Files:**
- Modify: `backend/src/progress/course-completion.service.ts`
- Modify: `backend/src/admin/courses/course-builder.dto.ts` / `course-builder.service.ts` (cho phép bật/tắt `requireAttendanceForCompletion` khi `deliveryMode === 'OFFLINE'`)
- Modify: `backend/src/team-center/team-attendance.service.ts` & `backend/src/learner/learner-attendance.service.ts` (gọi `reconcileOfflineEnrollment` khi học viên đạt trạng thái hoàn thành điểm danh)
- Modify: `backend/src/admin/overview/course-progress-batch.service.ts` & `backend/src/learner/learning-progress.util.ts` (nếu khóa `OFFLINE` + `requireAttendanceForCompletion = true`, xét thêm trạng thái điểm danh đạt chuẩn)

**Logic cô lập cho khóa `OFFLINE`:**
- Với khóa `ONLINE`: **giữ nguyên 100%** hành vi hiện tại (không kiểm tra `OfflineSession` / `OfflineAttendance`).
- Với khóa `OFFLINE` có `requireAttendanceForCompletion = true`:
  - Học viên đạt điều kiện điểm danh khi có ít nhất 1 `OfflineAttendance` thuộc khóa học đạt `CHECKED_OUT` (nếu session `requireCheckOut = true`) hoặc `CHECKED_IN` (nếu `requireCheckOut = false`).
  - Khi thỏa mãn cả điều kiện điểm danh (và homework/assessment bắt buộc nếu khóa có bật), `CourseCompletionService` tạo `Certificate` (`PENDING` nếu `SiteSettings.autoIssueCertificates = false`, hoặc `APPROVED` nếu `true`).

**Tiêu chí PASS/FAIL:**
- `PASS` nếu học viên hoàn thành điểm danh khóa `OFFLINE` (có `requireAttendanceForCompletion = true`) tự động xuất hiện trong danh sách ứng viên Tab 3 *Chứng chỉ nhân viên* và làm tăng KPI *Đã hoàn thành* ở Tab 1; toàn bộ test hồi quy khóa `ONLINE` vẫn pass 100%.
- `FAIL` nếu logic khóa `ONLINE` bị ảnh hưởng hoặc học viên mới `CHECKED_IN` ở buổi học yêu cầu check-out đã được cấp chứng chỉ sớm.

---

### Task 7: App Completion — Điều hướng `/organizations`, `SiteSettings` & Hoàn thiện UX toàn app

**Mục tiêu:** Đóng các điểm nối UX toàn ứng dụng để sẵn sàng bàn giao như một LMS doanh nghiệp hoàn chỉnh.

**Files:**
- Modify: `backend/src/admin/settings/settings.dto.ts` & `site-settings.service.ts` (trả và cập nhật `showLegacyOrganizationsNav`)
- Modify: `frontend/app/admin/settings/page.tsx` (hoặc component settings tương ứng) + i18n
- Modify: `frontend/components/layout/main-nav.tsx` (đọc public/authenticated site settings `showLegacyOrganizationsNav` để ẩn mục `/organizations` khi `false`, giữ mặc định Top Nav chỉ có *Trung tâm học tập* `/dashboard` và *Trung tâm nhóm* `/team-center` nếu user có quyền)

**Checklist hoàn thiện UX toàn app:**
- [ ] Kiểm tra điều hướng chéo: Learner vào `/dashboard` → nút qua `/team-center` (nếu có quyền) → nút vào `/admin` (nếu `canAccessConsole = true`).
- [x] Rà soát 100% i18n `vi` / `en` / `zh-TW` cho tất cả trang mới (`/team-center`, `/attendance/scan`, admin offline sessions).
- [x] Xác nhận lại ghi chú kiến trúc về `OrgUnitTransfer`: Phase 1 & 2 thống kê theo `User.orgUnitId` hiện tại (nhất quán toàn bộ báo cáo); báo cáo theo lịch sử chuyển đơn vị (`OrgUnitTransfer` theo khoảng thời gian) được tách riêng thành nâng cấp tương lai nếu doanh nghiệp cần audit lịch sử cũ.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu ở cấu hình mặc định (`showLegacyOrganizationsNav = false`), thanh điều hướng trên cùng chỉ hiển thị *Trung tâm học tập* và *Trung tâm nhóm* (cho manager/proctor), đúng cấu trúc 3 ảnh thiết kế; bật lại cờ trong Admin Settings là link `/organizations` hiện lại bình thường.
- `FAIL` nếu xóa mất route `/organizations` hoặc làm gãy người dùng đang dùng link trực tiếp `/organizations`.

---

### Task 8: Verification Suite Phase 2 & Go-Live Production Checklist

**Mục tiêu:** Kiểm chứng toàn trình Phase 2 trên schema PostgreSQL cô lập và rà soát điều kiện vận hành thực tế.

**Files:**
- Create: `backend/scripts/verify-team-center-phase2.cjs`

**Kịch bản kiểm thử bắt buộc trong `verify-team-center-phase2.cjs` (isolated schema `?schema=e2e_<random>`):**
1. Capacity lock: 5 request đăng ký đồng thời vào buổi học 1 chỗ → đúng 1 thành công, 4 nhận `409`.
2. Khung giờ: gọi `start-checkin` trước `startsAt` hoặc sau `endsAt` → nhận `400`.
3. QR động: verify token hợp lệ theo phase; token của phase `IN` gửi lên khi đang `CHECK_OUT_OPEN` bị từ chối; token sai chữ ký / hết hạn bị từ chối.
4. Chữ ký tay: upload PNG hợp lệ thành công và tải lại được stream; file giả mạo magic bytes hoặc vượt `512 KB` nhận `400`.
5. Phân quyền Proctor: giảng viên chỉ được quản lý đúng session gán `proctorUserId = mình`, nhận `403` khi gọi session người khác hoặc gọi API Tab 1/Tab 3 nếu không quản lý `OrgUnit`.
6. Đóng phiên: bản ghi `REGISTERED` tự chuyển thành `ABSENT`.
7. Hoàn thành khóa `OFFLINE`: học viên hoàn thành check-out ở khóa `OFFLINE` (`requireAttendanceForCompletion = true`) tạo chứng chỉ và cập nhật số liệu báo cáo Tab 1 & Tab 3; khóa `ONLINE` không bị ảnh hưởng.

**Go-Live Production Checklist:**
- [ ] Chạy đủ lệnh build/lint/typecheck theo `AGENTS.md`:
  - `cd backend; npx prisma generate; npx prisma migrate deploy`
  - `cd backend; npx tsc --noEmit` & `pnpm --filter lets-learn build`
  - `pnpm --filter lets-learn-web-frontend lint`, `cd frontend; npx tsc --noEmit`, `pnpm --filter lets-learn-web-frontend build`
- [ ] Backup PostgreSQL trước khi chạy migration (`AUTO_MIGRATE=true` trong `backend/src/prisma/auto-migrate.ts`).
- [ ] Kiểm tra lưu trữ file chữ ký: cấu hình đầy đủ `B2_*` env vars hoặc mount persistent volume cho `MEDIA_LOCAL_DIR` nếu chạy `local` driver.
- [ ] Bắt buộc **HTTPS** trên production để camera quét QR trên điện thoại và NextAuth cookie hoạt động ổn định; kiểm tra khớp `FRONTEND_URL` (link trong QR) và `NEXTAUTH_SECRET`.
- [ ] Kiểm tra cấu hình SMTP nếu bật gửi mail nhắc hạn / lời mời.

---

## 5. Lộ trình tổng thể & Tiến độ hoàn thiện App

| Giai đoạn | Phạm vi đạt được | Mức độ đáp ứng 3 hình | Trạng thái |
|---|---|---|---|
| **Hiện tại** | `/organizations` cũ + nền `/admin` & `/dashboard` | ~20% (`/organizations`) / ~45% (tính cả `/admin`) | Đã audit |
| **Sau Phase 1** ([Plan Phase 1](./2026-12-10-team-center-phase-1.md)) | Hoàn chỉnh `/team-center` Tab 1 (3 sub-tab báo cáo cây) + Tab 3 (Chứng chỉ nhân viên) + Migration nền `Enrollment` + `satisfaction` thật | **~70%** (xong trọn vẹn Hình 1 & Hình 3) | Sẵn sàng triển khai |
| **Sau Phase 2 + App Completion** (Plan này) | Thêm Tab 2 (Điểm danh lớp trực tiếp + QR động + Ký tay) + `/attendance/scan` + Nối hoàn thành khóa `OFFLINE` + Gọn Top Nav & Checklist Go-Live | **100%** (trọn vẹn cả 3 hình & sẵn sàng Go-Live) | Đã lên plan |

## 6. Kết quả thực thi tại workspace (2026-12-10)

- Đã triển khai chức năng Task 1–7 và suite kiểm chứng Task 8. Không tạo commit theo yêu cầu của plan.
- Phân quyền Tab 2 kiểm tra trực tiếp người phụ trách trong service; Tab 1/3 vẫn dùng `TeamManagerGuard`.
- QR chấp nhận bucket hiện tại và bucket trước; người học luôn bị kiểm tra khung giờ, trạng thái phiên, membership và enrollment.
- Lịch sử `ABSENT` cũng được bảo toàn khi xóa buổi học. Người phụ trách có thể kết thúc phiên bị bỏ mở sau giờ học, nhưng QR ngoài giờ vẫn bị từ chối.
- Chữ ký sử dụng `MediaFilesService` local/B2; kiểm chứng thực tế lần này dùng local driver. Không đổi logic chuyển đơn vị: báo cáo vẫn theo `User.orgUnitId` hiện tại.

### Kết quả kiểm tra

| Lệnh | Kết quả |
|---|---|
| `cd backend; npx tsc --noEmit --incremental false` | PASS |
| `pnpm --filter lets-learn build` | PASS |
| `cd frontend; npx tsc --noEmit` | PASS |
| `pnpm --filter lets-learn-web-frontend lint` | PASS, 0 lỗi / 23 cảnh báo hiện hữu; lint tập trung trên các component/trang mới không có cảnh báo |
| `pnpm --filter lets-learn-web-frontend build` | PASS |
| `node backend/scripts/verify-team-center-phase1.cjs` | PASS, gồm hồi quy ONLINE, scope, reports, certificates và Prisma generate ra output cô lập |
| `node backend/scripts/verify-team-center-phase2.cjs` | PASS, migrate deploy trên schema PostgreSQL cô lập, capacity race, giờ học, HMAC, PNG, quyền, vòng đời, hoàn thành OFFLINE, audit và giữ lịch sử |
| `node frontend/scripts/verify-team-center-ui.mjs` | PASS, hồi quy giao diện Phase 1 |
| `node frontend/scripts/verify-team-attendance-ui.mjs` | PASS, ba locale, QR rotation, canvas, roster/manual, admin tạo buổi học, nav flag, mobile/light/dark; API giả lập |
| `$env:TEAM_CENTER_BROWSER_VERIFY='true'; node backend/scripts/verify-team-center-phase2.cjs` | PASS, thêm luồng trình duyệt tới API/PostgreSQL thật; chỉ giả lập transport session NextAuth, JWT/backend/storage thật |
| `cd backend; npx prisma generate` | Đã PASS khi tạo schema mới; lần chạy cuối gặp Windows EPERM do DLL đang bị khóa. Generate cùng schema ra output cô lập đã PASS trong suite Phase 1. |

Schema test và file chữ ký test được dọn sau khi chạy. Môi trường hiện tại dùng Node 22 nên kiểm tra HTTP/DB bằng script CJS, không chạy Jest 30/Nest ESM.

### Cổng Go-Live còn chờ môi trường triển khai

Chưa đánh dấu ứng dụng sẵn sàng production hoặc thực hiện deployment. Cần kiểm chứng trên đích triển khai:

- Backup PostgreSQL và kiểm tra restore trước migration; kiểm tra migration bằng Node 24 theo `.nvmrc`.
- B2 upload/download thật, hoặc persistent volume cho `MEDIA_LOCAL_DIR` (không dùng ổ đĩa tạm của container).
- HTTPS, `FRONTEND_URL`, `NEXTAUTH_URL`, `JWT_SECRET`, `NEXTAUTH_SECRET`, cookie đăng nhập và camera điện thoại thực tế.
- SMTP khi bật email: kiểm tra kết nối và gửi thử có chủ đích trong môi trường phù hợp.
- Đăng nhập bằng tài khoản thực để nghiệm thu end-to-end; suite trình duyệt hiện tại giả lập session NextAuth.
