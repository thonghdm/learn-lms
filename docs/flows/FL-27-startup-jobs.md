# FL-27 — Khởi động, migration và tác vụ nền

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [Báo cáo kiểm toán & kiểm chứng FL-27](../FL-27-IMPLEMENTATION.md)

**Màn hình** Tác vụ nền hoặc entry point. **Phát hiện** [B-022](../BUGS.md#b-022), [B-002](../BUGS.md#b-002), [B-004](../BUGS.md#b-004).

## Điều kiện và kết quả

- **Đầu vào** Schema thử nghiệm riêng, cấu hình production/worker và media/DB hợp lệ.
- **Đầu ra** Cấu hình production (`JWT_SECRET`, `INTERNAL_API_KEY`) được kiểm tra trước khi chạy migration; `runAutoMigrations` áp migration an toàn với retry có giới hạn và che credential; `app.enableShutdownHooks()` kích hoạt `OnModuleDestroy` cho toàn bộ 10 worker (`AnnouncementsService`, `AssignmentOperationsWorker`, `LeaveDateService`, `MediaCleanupWorker`, `OrgUnitTransferService`, `AuthSessionCleanupService`, `HomeworkFilePurgeWorker`, `NotificationsService`, `TrainingService`, `PersonalityRetentionWorker`) và `PrismaService`/`MediaStorageService`.

```mermaid
sequenceDiagram
  participant B as Bootstrap (main.ts)
  participant C as Config & Secrets
  participant M as Prisma Migrate
  participant D as PostgreSQL
  participant W as 10 Workers Nest
  B->>C: Kiểm tra JWT_SECRET & INTERNAL_API_KEY (B-002)
  opt AUTO_MIGRATE bật
    B->>M: runAutoMigrations (validate URL & bounds, redact secrets)
    M->>D: migrate deploy (pg_advisory_lock)
    M-->>B: Kết quả hoặc retry có giới hạn
  end
  alt Khởi động thành công
    B->>W: Khởi tạo module + enableShutdownHooks()
    B->>B: app.listen() -> /health trả 200 ok
    loop Tick theo worker
      W->>D: Claim & xử lý bản ghi tới hạn
    end
  else Migration hoặc config lỗi
    B-->>B: Log đã che bí mật & thoát mã khác 0
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Kiểm tra `JWT_SECRET`, `INTERNAL_API_KEY`, `MEDIA_STORAGE_DRIVER=b2` rồi chạy migration, bật `enableShutdownHooks()` và dựng app | Thiếu/trùng secret production, thiếu khóa `B2_*` khi bật `b2` hoặc lỗi DB dừng trước khi lắng nghe `/health`. | `backend/src/main.ts:11-54`, `backend/src/admin/media/media-files.service.ts:59-82` |
| 2 | Thử migration theo `AUTO_MIGRATE_RETRIES` (`0..20`) và `AUTO_MIGRATE_RETRY_DELAY_MS` (`0..60000`) | Lỗi tham số/URL bị từ chối sớm; lỗi kết nối retry có giới hạn và che mật khẩu URL. | `backend/src/prisma/auto-migrate.ts:84-162` |
| 3 | `TrainingService` mở gia hạn (`30d`) và `NotificationsService` phát nhắc việc/email (`60s`) | Bắt `P2002` từng chứng chỉ khi đua; claim email có lease 5 phút và `DELIVERY_UNCERTAIN`. | `backend/src/organizations/training.service.ts:133-156`, `backend/src/organizations/notifications.service.ts:263-468` |
| 4 | `LeaveDateService` vô hiệu hóa nhân sự có `leaveDate <= now` (`60s`) | Khóa `TenantConfig FOR UPDATE`, bảo vệ admin cuối, thu hồi `AuthSession` và SSE. | `backend/src/admin/enterprise-users/leave-date.service.ts:31-79` |
| 5 | `HomeworkFilePurgeWorker` xóa tệp bài tập tới hạn (`60s`) | Claim `PROCESSING` kèm lease fencing (`status: 'PROCESSING', nextAttemptAt: leaseUntil`) ở cả `COMPLETED` và `FAILED`, kiểm tham chiếu 6 bảng, backoff tối đa 24h. | `backend/src/homework/homework-file-purge.worker.ts:40-204` |
| 6 | Các worker chu kỳ khác (`AuthSessionCleanupService`, `PersonalityRetentionWorker`, `MediaCleanupWorker`, `OrgUnitTransferService`, `AnnouncementsService`, `AssignmentOperationsWorker`) | Mỗi worker có cờ tắt qua env (`ASSIGNMENT_OPERATIONS_WORKER_ENABLED=false` cho FL-17 V2), chống chồng tick cục bộ, lease fencing (`FOR UPDATE SKIP LOCKED` + `fenceToken`) và dọn timer trong `onModuleDestroy()`. | `backend/src/personality/personality-retention.worker.ts:19-62`, `backend/src/admin/media/media-cleanup.worker.ts:20-60`, `backend/src/admin/assignments/assignment-operations.worker.ts` |

**Dữ liệu biên** Migration đã áp dụng, schema rỗng hoặc seeded, deploy nhiều process trên schema đã tồn tại, quyền DB thấp, lease quá hạn.

## Checklist QA

- [x] **Happy path** — Khởi động production trên schema cô lập và kiểm `/health` (`fl27-bootstrap-workers.e2e-spec.ts`).
- [x] **Validation** — Config rỗng/sai/vượt ngưỡng (`AUTO_MIGRATE_RETRIES`, `AUTO_MIGRATE_RETRY_DELAY_MS`, `DATABASE_URL`, `JWT_SECRET`, `INTERNAL_API_KEY`).
- [x] **Mất mạng hoặc timeout** — DB không kết nối được (retry hữu hạn), SMTP timeout (`DELIVERY_UNCERTAIN`), storage lỗi + phục hồi tick sau.
- [x] **Phân quyền** — Role DB thiếu quyền DDL (`permission denied`, che mật khẩu) và bảo vệ admin cuối ở `LeaveDateService`.
- [x] **Thao tác lặp & đồng thời** — Deploy migration lặp/đồng thời, đua `openRenewals` (`P2002`), đua `HomeworkFilePurgeWorker` + lease fencing.
- [x] **Dữ liệu cũ hoặc rỗng** — Schema rỗng, `AuthSession`, `AssessmentTimer` (B-004), backfill `HQ`/roles, 64 bảng (B-022).
- [x] **Shutdown & cờ tắt** — `PERSONALITY_RETENTION_WORKER_ENABLED=false` và `app.enableShutdownHooks()` gọi `onModuleDestroy()` khi `app.close()`.
- [x] **Mốc nghỉ việc `00:00 Asia/Ho_Chi_Minh` & dọn dữ liệu (`BIZ-02`, `BIZ-03` / Gate 1)** — `LeaveDateService.suspendDeparted` và tắt tài khoản qua `EnterpriseUsersService.update` gọi `offboardUserInTx`: giải phóng chỗ `REGISTERED` tương lai, từ chối `EnrollmentRequest` `PENDING`, hủy `OrgUnitTransfer` `SCHEDULED` và hủy email chờ; giữ nguyên tiến độ, bài nộp, điểm danh/chữ ký, chứng chỉ và `Enrollment`; hỗ trợ giá trị `leaveDate` cũ, khóa đồng thời với `TenantConfig FOR UPDATE`, bảo vệ admin cuối và xóa `leaveDate` quá hạn khi tái kích hoạt (`gate1-policies.e2e-spec.ts`).

## Gate 5 — Kiểm tra hồi quy

GET /ready dùng khóa nội bộ khi được cấu hình, trả 503 khi DB lỗi hoặc đang dừng. GET /health giữ nguyên. Kiểm tra dừng trong lúc worker chạy và phục hồi DB. Dọn DailyLearningActivity theo ngày Việt Nam sau 24 tháng, không xóa nguồn. DISABLE_ACTIVITY_RETENTION=true tắt tác vụ này. [Tổng quan](../PROJECT_OVERVIEW.md)

### Rà soát cuối Gate 5

Nếu một worker chờ hoàn tất trước khi Nest gọi hook của controller, readiness có thể vẫn trả 200 trong lúc dừng. SIGTERM và SIGINT nay đánh dấu dừng ngay khi nhận tín hiệu. Kiểm tra cả truy vấn đang chờ trả 503 và app.close() chờ công việc đã nhận trước khi đóng Prisma.

## Rà soát Release B · Wave B1 — `ActivityRetentionService`

1. **Vị trí cũ / hiện tại:** `backend/src/activity-retention.service.ts:24` (`AT TIME ZONE 'Asia/Ho_Chi_Minh'` trong `$executeRaw`).
2. **Quyết định B1-B:** Giữ nguyên nguyên văn trong `$executeRaw` (không nội suy `${BUSINESS_TIMEZONE}`) để không làm thay đổi tham số hóa SQL hoặc kế hoạch thực thi của PostgreSQL; giữ nguyên ngưỡng lưu trữ 24 tháng theo ngày Việt Nam, `DISABLE_ACTIVITY_RETENTION=true` và `WorkerDrain`.
3. **Bằng chứng hồi quy:** `fl27-bootstrap-workers.e2e-spec.ts` và `fl20-reports-audit.e2e-spec.ts` (gồm `ActivityRetentionService.purge()`) PASS trên PostgreSQL 16 (`127.0.0.1:55449`). Xem [Báo cáo Wave B1](../refactoring/release-b/wave-B1.md).

## Rà soát Release B · Wave B7D — `AssignmentOperationsWorker` & Vòng đời thao tác phân công

1. **Vị trí cũ / mới:** Chu kỳ polling (`OPERATION_WORKER_POLL_INTERVAL_MS = 5_000`) và toàn bộ vòng đời claim/lease/fencing/shutdown/retry/cancel được tách từ `backend/src/admin/assignments/assignment-operations.service.ts` sang [`assignment-operation-lifecycle.ts`](../../backend/src/admin/assignments/assignment-operation-lifecycle.ts) và dùng chung với [`assignment-operations.worker.ts`](../../backend/src/admin/assignments/assignment-operations.worker.ts).
2. **Hành vi bảo toàn:** `FOR UPDATE SKIP LOCKED`, tăng `fenceToken`, kiểm tra `clock_timestamp()` trong `assertLeaseStillValidInTx`, `onModuleDestroy()` chờ batch đang chạy hoàn tất rồi gọi `releaseLeaseOnShutdown`, và `ASSIGNMENT_OPERATIONS_WORKER_ENABLED=false`.
3. **Bằng chứng hồi quy & giới hạn:** `fl27-bootstrap-workers.e2e-spec.ts` PASS (`13/13` suite, `72/72` test trên PG16 `127.0.0.1:55457`), kiểm chứng 2 OS process fencing (`fenceToken` `1 -> 2`, `staleFenced=true`) và `onModuleDestroy()` drain (`2 -> 4` mục, `leaseOwner=null`) PASS; kiểm thử `SIGTERM` gốc trên Linux ở trạng thái `NOT_RUN` trên Windows. Xem [Báo cáo Wave B7C–B7D](../refactoring/release-b/wave-B7C-B7D.md).
