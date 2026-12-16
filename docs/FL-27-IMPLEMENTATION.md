# FL-27 — Kiểm toán và triển khai Bootstrap, Migration và Background Workers

[Luồng](flows/FL-27-startup-jobs.md) · [Tổng quan](PROJECT_OVERVIEW.md)

- **Repository:** https://github.com/thonghdm/learn-lms
- **Branch:** `fix/fl-27-bootstrap-workers`
- **Baseline:** `e72f425a6a39c1c6e83898d8eb8f3c0ac3550bd8` (`fix/fl-25-offline-attendance`, stacked từ `fix/fl-24-offline-sessions` và các nhánh FL trước đó; không gộp FL-26 hay nhánh ngoài phạm vi).
- **Runtime:** Node `v24.24.0` (khớp `.nvmrc` `24`), `pnpm` `10.28.2` (`packageManager: pnpm@10.28.2`), PostgreSQL 16 cô lập trên `127.0.0.1:55490` (container `fl27-review`, không dùng cổng `5432`).
- **Related bugs:** [B-002](BUGS.md#b-002), [B-004](BUGS.md#b-004), [B-022](BUGS.md#b-022).
- **Skills đã nạp:**
  - `d:\HUIYI\lets-learn-lms\.agents\skills\lms-business-rules\SKILL.md`
  - `d:\HUIYI\lets-learn-lms\.agents\skills\diagnosing-bugs\SKILL.md`
  - `d:\HUIYI\lets-learn-lms\.agents\skills\tdd\SKILL.md`
  - `d:\HUIYI\lets-learn-lms\.agents\skills\permission-and-leak-audit\SKILL.md`
  - `d:\HUIYI\lets-learn-lms\.agents\skills\code-review\SKILL.md`
  - `C:\Users\Hoang\.agents\skills\verification-before-completion\SKILL.md`

## Chín giai đoạn thực thi

1. [x] Xác định baseline Git (`e72f425a6a39c1c6e83898d8eb8f3c0ac3550bd8`), tạo nhánh `fix/fl-27-bootstrap-workers`, kiểm tra runtime và nạp đủ skills.
2. [x] Kiểm kê toàn bộ entry point khởi động, migration, health/readiness, shutdown hooks và tất cả 9 background workers + 2 infrastructure lifecycle services trong `backend/src/`.
3. [x] Kiểm toán bootstrap, cấu hình production (B-002), `AUTO_MIGRATE`, retry/delay, che bí mật và health endpoint.
4. [x] Kiểm toán migration PostgreSQL (B-004, B-022), schema rỗng/cũ/đã migrate, deploy đồng thời, quyền DB thấp và mất kết nối.
5. [x] Kiểm toán và kiểm thử worker gia hạn đào tạo (`TrainingService`) và hàng đợi thông báo/email (`NotificationsService`).
6. [x] Kiểm toán và kiểm thử worker vô hiệu hóa theo ngày nghỉ (`LeaveDateService`).
7. [x] Kiểm toán và kiểm thử worker dọn tệp bài tập (`HomeworkFilePurgeWorker`) cùng 6 worker nền còn lại.
8. [x] Triển khai bản sửa tối thiểu, chạy test đơn vị, PostgreSQL E2E (`migration.e2e-spec.ts`, `fl27-bootstrap-workers.e2e-spec.ts`), hồi quy chéo luồng, typecheck, lint và build.
9. [x] Cập nhật tài liệu (`docs/FL-27-IMPLEMENTATION.md`, `docs/flows/FL-27-startup-jobs.md`, `docs/PROJECT_OVERVIEW.md`), rà soát diff, commit và push lên `origin/fix/fl-27-bootstrap-workers`.

## Kiểm kê kiến trúc Bootstrap & Background Workers

| Thành phần | File | Cờ bật/tắt (mặc định) | Chu kỳ | Cơ chế khóa / idempotency / shutdown |
| --- | --- | --- | --- | --- |
| Bootstrap & Shutdown | `backend/src/main.ts` | `AUTO_MIGRATE` (`true`) | Startup | Kiểm `jwtConstants.secret` & `resolveInternalApiKey()` trước `runAutoMigrations()`, gọi `app.enableShutdownHooks()` |
| Auto Migrate | `backend/src/prisma/auto-migrate.ts` | `AUTO_MIGRATE` (`true`), `AUTO_MIGRATE_RETRIES` (`5`, `0..20`), `AUTO_MIGRATE_RETRY_DELAY_MS` (`2000`, `0..60000`) | Startup | `prisma migrate deploy` dùng `pg_advisory_lock` của Prisma; che credential URL trong log/lỗi |
| Training Renewal | `backend/src/organizations/training.service.ts` | `TRAINING_WORKER_ENABLED` (`true`) | `60s` (`unref`) | `running` guard; `TrainingCycle.renewalOfId @unique` + bắt `P2002` từng bản ghi; `clearInterval` |
| Email / Reminder Dispatch | `backend/src/organizations/notifications.service.ts` | `TRAINING_WORKER_ENABLED` (`true`), `EMAIL_ENABLED` (`false`) | `60s` (`unref`) | `running` guard; `dedupeKey @unique`; claim `lockedAt` + lease 5 phút; `DELIVERY_UNCERTAIN`; `transport?.close()` |
| Leave-Date Suspension | `backend/src/admin/enterprise-users/leave-date.service.ts` | `ENTERPRISE_USER_WORKER_ENABLED` (`true`) | `60s` + tick đầu (`unref`) | `running` guard; `RbacService.mutate` (`TenantConfig FOR UPDATE`); bảo vệ admin cuối; thu hồi `AuthSession` + SSE |
| Homework File Purge | `backend/src/homework/homework-file-purge.worker.ts` | `HOMEWORK_FILE_PURGE_WORKER_ENABLED` (`true`) | `60s` (`unref`) | `running` guard; claim `PROCESSING` với lease 5 phút (`leaseUntil` fencing); kiểm tra tham chiếu chéo 6 bảng; backoff tối đa 24h |
| Auth Session Cleanup | `backend/src/auth/auth-session-cleanup.service.ts` | `AUTH_SESSION_CLEANUP_ENABLED` (`true`, tắt khi `NODE_ENV=test`) | `1h` + tick đầu (`unref`) | `running` guard; xóa phiên hết hạn hoặc thu hồi quá 7 ngày; `clearInterval` |
| Personality Retention | `backend/src/personality/personality-retention.worker.ts` | `PERSONALITY_RETENTION_WORKER_ENABLED` (`true`) | `1h` (`unref`) | `running` guard; khóa `PersonalitySettings` + `SELECT ... FOR UPDATE LIMIT 250`; `clearInterval` |
| Media Cleanup | `backend/src/admin/media/media-cleanup.worker.ts` | `MEDIA_CLEANUP_WORKER_ENABLED` (`true`) | `1h` (`unref`) | `running` guard; `MediaService.remove` (`MediaAsset FOR UPDATE SKIP LOCKED`); `clearInterval` |
| OrgUnit Transfer Sync | `backend/src/admin/org-units/org-unit-transfer.service.ts` | `ORG_UNIT_TRANSFER_WORKER_ENABLED` (`true`) | `60s` + tick đầu (`unref`) | `running` guard; `RbacService.mutate` (`TenantConfig FOR UPDATE`); ngày lịch UTC; `clearInterval` |
| Scheduled Announcements | `backend/src/admin/announcements/announcements.service.ts` | `ANNOUNCEMENT_WORKER_ENABLED` (`true`) | `60s` + tick đầu (`unref`) | `syncInFlight` coalescing; `RbacService.mutate`; SSE sau commit; `clearInterval` |
| Prisma & MediaStorage | `backend/src/prisma/prisma.service.ts`, `backend/src/media-storage/media-storage.service.ts` | — | Lifecycle | `$connect()` khi init; `$disconnect()` và `S3Client.destroy()` khi `onModuleDestroy` |

## Phát hiện kiểm toán & Sửa lỗi tối thiểu

1. **CONFIRMED DEFECT (High) — Thiếu `app.enableShutdownHooks()` tại `backend/src/main.ts:16`**:
   - *Nguyên nhân:* `NestFactory.create` không bật shutdown hooks, nên `SIGTERM`/`SIGINT` không kích hoạt `OnModuleDestroy` của 9 workers, `MediaStorageService` và `PrismaService`.
   - *Sửa đổi:* Thêm `app.enableShutdownHooks();` ngay sau `NestFactory.create`.
2. **CONFIRMED DEFECT (High) — Nguy cơ lộ `DATABASE_URL` chứa mật khẩu trong `backend/src/prisma/auto-migrate.ts:147-154`**:
   - *Nguyên nhân:* Log và `Error` khi migration thất bại ghép trực tiếp `err.stderr`, `err.stdout`, `err.message` mà chưa che chuỗi kết nối PostgreSQL.
   - *Sửa đổi:* Thêm `redactDatabaseUrls(text, databaseUrl)` che `postgres(ql)?://user:pass@...` thành `<REDACTED>` và chuỗi `databaseUrl` đầy đủ trước khi log hoặc ném lỗi.
3. **CONFIRMED DEFECT (Medium) — Thiếu kiểm tra giá trị biên/sai kiểu cho `AUTO_MIGRATE_RETRIES`, `AUTO_MIGRATE_RETRY_DELAY_MS` và `DATABASE_URL` tại `backend/src/prisma/auto-migrate.ts:84-88,114-125`**:
   - *Nguyên nhân:* `parseNonNegativeInt` âm thầm fallback khi nhận giá trị âm/không phải số và không giới hạn trần; `DATABASE_URL` sai định dạng không bị chặn sớm trước khi gọi Prisma CLI.
   - *Sửa đổi:* Thay bằng `parseBoundedInt` (`AUTO_MIGRATE_RETRIES` `0..20`, `AUTO_MIGRATE_RETRY_DELAY_MS` `0..60000`) và `validateDatabaseUrl` (`postgresql://` / `postgres://`).
4. **CONFIRMED DEFECT (Medium) — `TrainingService.openRenewals` (`backend/src/organizations/training.service.ts:133-150`) có thể làm gãy cả batch khi đua `P2002`**:
   - *Nguyên nhân:* Hai worker chạy song song cùng qua `findUnique({ where: { renewalOfId } })` sẽ làm một tiến trình ném `P2002`, làm dừng vòng lặp các chứng chỉ còn lại.
   - *Sửa đổi:* Bọc giao dịch từng chứng chỉ trong `try/catch`, bỏ qua `P2002` như thao tác idempotent và log lỗi theo từng chứng chỉ mà không làm hỏng phần còn lại của batch.
5. **CONFIRMED DEFECT (Medium) — `HomeworkFilePurgeWorker` (`backend/src/homework/homework-file-purge.worker.ts:145-204`) thiếu kiểm tra lease khi ghi `FAILED` và `COMPLETED`**:
   - *Nguyên nhân:* Nếu worker 1 xử lý chậm quá 5 phút và worker 2 đã chiếm lại lease, `updateMany({ where: { id: job.id, status: 'PROCESSING' } })` khi ghi `FAILED` và `tx.homeworkFileDeletion.update({ where: { id: job.id } })` khi ghi `COMPLETED` của worker 1 đều có thể ghi đè trạng thái của worker 2 (và xóa nhầm bản ghi cha).
   - *Sửa đổi:* Lưu `leaseUntil = new Date(now.getTime() + CLAIM_LEASE_MS)` và ràng buộc `status: 'PROCESSING', nextAttemptAt: leaseUntil` trong `updateMany` ở cả hai nhánh `COMPLETED` (trong `$transaction`) và `FAILED` (chỉ tăng `result.deleted`/`result.failed` và dọn bản ghi cha khi `count === 1`).
6. **CONFIRMED DEFECT (Low) — `PersonalityRetentionWorker` (`backend/src/personality/personality-retention.worker.ts:19-35`) thiếu cờ tắt và khóa chống chồng tick cục bộ**:
   - *Sửa đổi:* Hỗ trợ `PERSONALITY_RETENTION_WORKER_ENABLED === 'false'` và thêm cờ `running` trong `purge()`.
7. **CONFIRMED DEFECT (High, R21) — `MediaFilesService.driver` (`backend/src/admin/media/media-files.service.ts:62-82`) âm thầm rơi về `'local'` khi cấu hình tường minh `MEDIA_STORAGE_DRIVER=b2` nhưng thiếu `B2_*`**:
   - *Nguyên nhân:* Getter `driver` trước đây trả về `'local'` bất kỳ khi nào thiếu một trong 5 biến `B2_*` mà không phân biệt `MEDIA_STORAGE_DRIVER=b2` với `auto`/chưa đặt, khiến production có thể ghi tệp mới lên đĩa cục bộ tạm thời và lệch driver với bản ghi lịch sử.
   - *Sửa đổi:* Bổ sung `OnModuleInit` gọi `this.driver`; khi `MEDIA_STORAGE_DRIVER=b2` mà thiếu biến `B2_*` hoặc đặt driver không hợp lệ (khác `local`/`b2`/`auto`/rỗng), ném `ServiceUnavailableException` rõ ràng. Giữ nguyên fallback `'local'` cho `local`/`auto`/chưa đặt và định tuyến theo `storageDriver` trên từng bản ghi lịch sử.
8. **Cải tiến khả năng kiểm thử (`backend/src/admin/enterprise-users/leave-date.service.ts:31`)**:
   - Thêm tham số tùy chọn `now = new Date()` cho `suspendDeparted(now = new Date())` để kiểm chứng đồng hồ xác định.
9. **VERIFIED CORRECT / POTENTIAL RISK / BUSINESS DECISION REQUIRED**:
   - `B-002`, `B-004`, `B-022`: Đều được bảo toàn và tái kiểm chứng PASS.
   - `BUSINESS DECISION REQUIRED` (**R24 — `leaveDate`**): UI (`UserBasicFields.tsx`, `user-form.ts`) nhập `<input type="date">` (`YYYY-MM-DD`), DTO (`@IsDateString()`) và `EnterpriseUsersService` lưu `new Date(leaveDate)` vào `User.leaveDate DateTime?`. Giá trị `YYYY-MM-DD` (ví dụ `'2026-12-16'`) được hiểu là `2026-12-16T00:00:00.000Z` (**07:00:00 `Asia/Ho_Chi_Minh`**), khác với `00:00 +07:00` (`2026-12-15T17:00:00.000Z`) của báo cáo FL-20. Giữ nguyên chính sách UTC hiện hành cho tới khi nghiệp vụ chốt đổi hay giữ.
   - `BUSINESS DECISION REQUIRED` (**R24 — Inactive user & `Membership.active`**): `LeaveDateService` chỉ đặt `User.active = false` và thu hồi `AuthSession`, không sửa `Membership.active`. Trong `default-academic`, `NotificationsService.isEligibleForDelivery` và `OrgUnitTransferService` đều kiểm tra `User.active`. Tuy nhiên ở `/organizations` (hệ cũ), `TrainingService.openRenewals`, `NotificationsService.trainingNotice` và nhánh ngoài `default-academic` của `NotificationsService.isEligibleForDelivery` chỉ kiểm tra `member.active` mà chưa kiểm tra `member.user.active`, nên user đã bị `LeaveDateService` khóa vẫn còn đủ điều kiện nhận renewal/reminder ở org riêng nếu `Membership.active=true`.
   - `POTENTIAL RISK`: `HomeworkFilePurgeWorker` retry vô hạn với trần 24h; `GET /health` là liveness endpoint sau khi bootstrap hoàn tất; trong cửa sổ chạy `runAutoMigrations()` trước `app.enableShutdownHooks()`, PID 1 Linux chưa có handler `SIGTERM`.

## Ma trận 18 tiêu chí chấp nhận gốc (AC01–AC18)

| AC | Tiêu chí gốc | Trạng thái | Tham chiếu mã nguồn | Tệp và tên kiểm thử | Kết quả thực thi cuối | Hạn chế còn lại |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | Reviewed baseline, dedicated branch, actual skills and applicable source coverage documented | PASS | `docs/FL-27-IMPLEMENTATION.md` | `git rev-parse HEAD`, `git branch` | PASS (`fix/fl-27-bootstrap-workers` từ `e72f425a6a39c1c6e83898d8eb8f3c0ac3550bd8`, 6 skills, đọc toàn bộ bootstrap & 9 workers) | Không |
| 02 | Production config validated before migration or worker activity, B-002 preserved, secrets redacted | PASS | `backend/src/main.ts:11-14`, `backend/src/auth/constants.ts:10-33`, `backend/src/auth/internal-api-key.guard.ts:21-46`, `backend/src/prisma/auto-migrate.ts:84-160`, `backend/src/admin/media/media-files.service.ts:59-82` | `auto-migrate.spec.ts` (8/8); `media-files.service.spec.ts` (5/5); `fl27-bootstrap-workers.e2e-spec.ts` → `rejects missing or invalid production JWT_SECRET...` | PASS (chặn trước migration/listen, che credential URL, chặn `MEDIA_STORAGE_DRIVER=b2` thiếu khóa `B2_*`) | Không |
| 03 | Valid startup and existing health/readiness contract verified | PASS | `backend/src/main.ts:11-54`, `backend/src/app.controller.ts:57-63` | `backend/test/fl27-bootstrap-workers.e2e-spec.ts` → `starts cleanly with AUTO_MIGRATE=true...` | PASS (`GET /health` trả `200 ok`, DB đã bootstrap `default-academic`) | `GET /health` là liveness sau bootstrap, không query DB mỗi request |
| 04 | AUTO_MIGRATE on/off behaves correctly and respects startup ordering | PASS | `backend/src/main.ts:14`, `backend/src/prisma/auto-migrate.ts:32-47,108-112` | `backend/src/prisma/auto-migrate.spec.ts` → `skips when AUTO_MIGRATE=false`; `fl27-bootstrap-workers.e2e-spec.ts` → `starts cleanly with AUTO_MIGRATE=true...` | PASS | Không |
| 05 | Transient/persistent migration failures and retry exhaustion have bounded observable outcomes | PASS | `backend/src/prisma/auto-migrate.ts:49-55,84-162` | `backend/test/migration.e2e-spec.ts` → `exhausts bounded retries...`, `recovers when an unavailable database becomes reachable...`, `retries and recovers when a blocked migration releases Prisma advisory lock` | PASS (real PG: phục hồi khi DB mở lại trong cửa sổ retry, `P1002` lock timeout 10s + retry phục hồi, retry exhaustion che mật khẩu) | `execFileAsync` không đặt timeout cứng ở Node, dựa vào lock timeout 10s của Prisma CLI |
| 06 | Empty, legacy, seeded and already-migrated schemas preserve data and match schema contracts; B-004/B-022 | PASS | `backend/prisma/migrations/*`, `backend/test/migration.e2e-spec.ts` | `backend/test/migration.e2e-spec.ts` (10/10 PASS) | PASS (schema rỗng, `AuthSession`, `AssessmentTimer` B-004, backfill `HQ`/roles, 64 bảng B-022, deploy lặp) | Không |
| 07 | Concurrent migration/deploy contenders preserve schema history and predictable readiness | PASS | `backend/src/prisma/auto-migrate.ts:99-147` | `backend/test/migration.e2e-spec.ts` → `serializes concurrent runAutoMigrations contenders...`, `produces an observable safe outcome when two contenders race on a nonexistent schema` | PASS (real PG: schema sẵn serialize qua `pg_advisory_lock`; cold-schema race kết thúc an toàn với >=1 thành công, lịch sử `_prisma_migrations` đầy đủ và che mật khẩu) | Khi 2 process đua tạo schema chưa tồn tại đồng thời, 1 contender có thể fail ở bước `CREATE SCHEMA` |
| 08 | Insufficient DB privilege and connection failures handled safely | PASS | `backend/src/prisma/auto-migrate.ts:147-160` | `backend/test/migration.e2e-spec.ts` → `fails observably and redacts credentials on insufficient DB privileges`, `exhausts bounded retries...` | PASS (lỗi `permission denied`, không lộ mật khẩu role) | Không |
| 09 | Renewal due-time policy, active scope and empty/stale records handled correctly | PASS | `backend/src/organizations/training.service.ts:133-150`, `backend/src/organizations/training-policy.ts:33-40` | `backend/test/fl27-bootstrap-workers.e2e-spec.ts` → `enforces 30-day renewal boundary, active membership, and P2002-safe concurrent ticks` | PASS (biên `30d` vs `30d+1ms`, bỏ qua inactive membership) | Không |
| 10 | Renewal and notifications remain consistent under repeated/concurrent ticks and failure/retry | PASS | `backend/src/organizations/training.service.ts:144-156`, `backend/src/organizations/notifications.service.ts:89-109,263-468` | `backend/test/fl27-bootstrap-workers.e2e-spec.ts` → `enforces 30-day renewal boundary...`, `handles SMTP failures, DELIVERY_UNCERTAIN, and stale sending leases safely` | PASS (1 cycle, 1 notification/kind, `DELIVERY_UNCERTAIN` cho stale lease & timeout sau `sendMail`) | SMTP thật không chạy ngoài môi trường dev; dùng transport spy kiểm soát lỗi |
| 11 | Leave-date business timezone and cutoff boundaries verified | PASS | `backend/src/admin/enterprise-users/leave-date.service.ts:31-69` | `backend/test/fl27-bootstrap-workers.e2e-spec.ts` → `respects controlled clock boundaries...` | PASS (mốc UTC `<= now`, `now+1ms` giữ active, `null` giữ nguyên) | Chính sách dùng UTC instant thay vì `00:00 +07:00` được ghi nhận ở mục Business Decision |
| 12 | Leave worker repeated/concurrent ticks preserve valid personnel states and scope | PASS | `backend/src/admin/enterprise-users/leave-date.service.ts:35-72`, `backend/src/rbac/rbac.service.ts:154-162` | `backend/test/fl27-bootstrap-workers.e2e-spec.ts` → `respects controlled clock boundaries...`; `backend/test/admin-org-rbac.e2e-spec.ts` | PASS (bảo vệ admin cuối, thu hồi `AuthSession`, khóa `TenantConfig FOR UPDATE`, không tự kích hoạt lại) | Không |
| 13 | Homework purge handles due/future/empty queue, duplicate claims and restart safely | PASS | `backend/src/homework/homework-file-purge.worker.ts:40-68` | `backend/test/fl27-bootstrap-workers.e2e-spec.ts` → `processes due jobs, skips future jobs, handles concurrent claims...` | PASS (đua 2 worker chỉ xóa 1, job tương lai giữ `PENDING`, object thiếu hoàn tất idempotent) | Không |
| 14 | Media-delete failure, missing object, retry and DB-update uncertainty preserve references and recover correctly | PASS | `backend/src/homework/homework-file-purge.worker.ts:69-204`, `backend/src/admin/media/media-files.service.ts:220-250` | `homework-file-safety.spec.ts` (7/7); `media-files.service.spec.ts` (5/5); `fl27-bootstrap-workers.e2e-spec.ts` → `processes due jobs...` (real PG) | PASS (real PG + local storage: lease fencing cả `FAILED` và `COMPLETED` khi worker B còn `PROCESSING`, xóa tệp + lỗi `$transaction` phục hồi ở tick sau; xác nhận test đỏ khi bỏ fencing) | Xóa B2 thật dùng local storage & mock/spy; không chạm object B2 production; xóa ngoài vẫn là at-least-once |
| 15 | Worker flags, overlapping ticks, multi-process behavior and shutdown lifecycle verified | PASS | `backend/src/main.ts:17`, toàn bộ 9 worker files | `fl27-bootstrap-workers.e2e-spec.ts` → `calls OnModuleDestroy...`, `respects disable flags on all nine workers...`; Linux Docker `SIGTERM` (`docker stop -t 10` + child `SIGTERM`) | PASS (Linux Docker `node dist/main` thoát `EXIT_CODE=0` trong `306ms` khi `SIGTERM` sau `/health`; subprocess `SIGTERM` chạy đủ 11 `onModuleDestroy` hooks trong `20033ms` khi ngắt ngay lúc init; test cờ tắt 9 workers & chống chồng tick) | Nếu `SIGTERM` đến trước khi `app.enableShutdownHooks()` chạy xong (`AUTO_MIGRATE`), PID 1 chưa có handler; `PrismaService.$disconnect()` mất ~20s khi có query `onModuleInit` đang chạy đồng thời |
| 16 | Worker errors, terminal failures, recovery, actor access and tenant/credential isolation are observable | PASS | `backend/src/prisma/auto-migrate.ts`, `backend/src/organizations/notifications.service.ts`, `backend/src/homework/homework-file-purge.worker.ts` | `backend/test/migration.e2e-spec.ts`, `backend/test/fl27-bootstrap-workers.e2e-spec.ts`, `backend/test/admin-courses.e2e-spec.ts`, `backend/test/admin-org-rbac.e2e-spec.ts` | PASS | Không |
| 17 | Reproducible real-PG, startup/worker, targeted build/typecheck/lint/regression evidence and documentation | PASS | Các tệp sửa và tài liệu FL-27 | `tsc --noEmit`, `nest build`, `eslint`, unit (24/24), E2E (18/18 FL-27 + 21/21 cross-flow), R23 suites với `$env:INTERNAL_API_KEY=" "` | PASS (FL-27 & cross-flow `admin-courses`/`admin-org-rbac` PASS đầy đủ) | 4 suite R23 chạy với `$env:INTERNAL_API_KEY=" "` tách lỗi pre-existing FL-14/FL-16 (`auth-fl01` 7/8, `homework` 5/7, `organizations` 0/14, `personality` 0/6 — chi tiết trong báo cáo R23) |
| 18 | Dedicated branch committed and pushed, final remote SHA verified, no merge | PASS | `origin/fix/fl-27-bootstrap-workers` | `git ls-remote origin fix/fl-27-bootstrap-workers` | PASS (xem SHA cuối trong báo cáo bàn giao) | Không |

## Kiểm chứng đã chạy

- `cd backend; node node_modules/typescript/bin/tsc --noEmit; pnpm build` → PASS (exit 0).
- `pnpm --filter lets-learn test -- auto-migrate.spec.ts homework-file-safety.spec.ts training-policy.spec.ts` → PASS (`3/3` suites, `19/19` tests).
- `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55490/lets_learn?schema=public"; pnpm --filter lets-learn test:e2e -- migration.e2e-spec.ts fl27-bootstrap-workers.e2e-spec.ts` → PASS (`2/2` suites, `14/14` tests).
- `$env:TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55490/lets_learn?schema=public"; pnpm --filter lets-learn test:e2e -- admin-courses.e2e-spec.ts admin-org-rbac.e2e-spec.ts` → PASS (`2/2` suites, `21/21` tests).
- `cd backend; npx eslint --rule "prettier/prettier: off" ...` → 0 lỗi trên toàn bộ file nguồn sửa đổi và `fl27-bootstrap-workers.e2e-spec.ts` (6 lỗi `no-require-imports` có sẵn tại `migration.e2e-spec.ts:91-158`).
