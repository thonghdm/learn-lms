# Sổ tay Sao lưu & Phục hồi (PostgreSQL + Lưu trữ Tệp) — Gate 2

[Quay về tổng quan](PROJECT_OVERVIEW.md) · [Luồng FL-18](flows/FL-18-media.md) · [Master Plan](BUG-17122026/LMS-MASTER-HARDENING-IMPLEMENTATION-PLAN.md)

## 1. Phạm vi dữ liệu cần bảo toàn

- **PostgreSQL (`DATABASE_URL`):** Toàn bộ bảng nghiệp vụ (`User`, `Membership`, `Course`, `Lesson`, `Enrollment`, `EnrollmentSource`, `HomeworkAssignment`, `HomeworkAssignmentAttachment`, `HomeworkSubmission`, `HomeworkSubmissionAttempt`, `Certificate`, `OfflineSession`, `OfflineAttendance`, `MediaAsset`, `AuditLog`, `_prisma_migrations`, ...).
- **Kho lưu trữ tệp cục bộ (`MEDIA_LOCAL_DIR`, mặc định `uploads/`):**
  - Tài sản thư viện/khóa học/bài học/bài tập (`${STORAGE_APP_PREFIX}/${STORAGE_ENV}/...`)
  - Chứng chỉ bên ngoài (`uploads/external-certificates/`, chỉ lưu cục bộ theo FL-11)
  - Chữ ký điểm danh (`OfflineSession.proctorSignatureKey`, `OfflineAttendance.learnerSignatureKey`)
- **Kho lưu trữ Backblaze B2 (nếu bật `MEDIA_STORAGE_DRIVER=b2` hoặc `auto` với đủ biến `B2_*`):** Không giả định B2 tự bật Object Versioning; cần đồng bộ snapshot/inventory cùng checkpoint CSDL.

## 2. RPO / RTO đề xuất (chờ Owner ký duyệt)

- **RPO mục tiêu:** ≤ 24 giờ (sao lưu tự động hằng ngày; khuyến nghị WAL archiving nếu cần RPO ≤ 15 phút).
- **RTO mục tiêu:** ≤ 2 giờ cho phục hồi CSDL + đồng bộ tệp cục bộ.

## 3. Quy trình sao lưu nhất quán

1. Ghi nhận checkpoint thời gian (UTC) và xuất CSDL PostgreSQL:
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges -f "backup_${TS}.dump"
   ```
2. Tạo bản sao lưu tệp cục bộ kèm bảng băm SHA-256 (`MEDIA_LOCAL_DIR` và `uploads/external-certificates`):
   ```bash
   tar -czf "storage_${TS}.tar.gz" -C "$MEDIA_LOCAL_DIR" .
   sha256sum "backup_${TS}.dump" "storage_${TS}.tar.gz" > "checksums_${TS}.sha256"
   ```
3. Kiểm tra `GET /admin/media/storage/inventory` (System Admin) ở chế độ chỉ đọc để đối soát không có tham chiếu mồ côi hoặc thiếu tệp trước khi phát hành.

## 4. Quy trình phục hồi trên môi trường sạch (không chạy đè production)

1. Kiểm tra toàn vẹn checksum: `sha256sum -c "checksums_${TS}.sha256"`.
2. Khôi phục vào **database/schema sạch** (hoặc container cô lập):
   ```bash
   pg_restore --no-owner --no-privileges -d "$TARGET_DATABASE_URL" "backup_${TS}.dump"
   ```
3. Giải nén tệp vào thư mục lưu trữ đích và kiểm tra `MEDIA_LOCAL_DIR` trỏ đúng thư mục đó.
4. Đối soát sau phục hồi:
   - Số lượng dòng các bảng cốt lõi (`_prisma_migrations`, `Role`, `Course`, `Enrollment`, `HomeworkSubmissionAttempt`, `Certificate`, `OfflineAttendance`, `MediaAsset`).
   - Đối chiếu SHA-256 các tệp được tham chiếu (`MediaAsset.storageKey`, `HomeworkAssignmentAttachment.storageKey`, `HomeworkSubmissionAttempt.storageKey`, `Certificate.fileStorageKey`, `OfflineSession.proctorSignatureKey`, `OfflineAttendance.learnerSignatureKey`).

## 5. Vận hành an toàn Worker dọn tệp & Commit bất định

- `MEDIA_CLEANUP_WORKER_ENABLED` mặc định `false` trong `backend/.env.example`.
- Khi bật (`MEDIA_CLEANUP_WORKER_ENABLED=true`), worker chạy chế độ **dry-run** mặc định (`MEDIA_CLEANUP_DRY_RUN !== 'false'`), chỉ ghi log JSON `media_cleanup_dry_run_candidate` (giới hạn 100 bản ghi/lần) và không xóa tệp. Chỉ đặt `MEDIA_CLEANUP_DRY_RUN=false` sau khi đã rà soát log dry-run.
- Với lỗi commit DB không chắc chắn (`COMMIT_OUTCOME_UNCERTAIN` / `UNKNOWN_OUTCOME`), `safeRollbackStoredFile` giữ nguyên tệp vật lý để đối soát thủ công qua inventory thay vì xóa nhầm.

## 6. Bằng chứng diễn tập đã chạy (Gate 2)

- **Diễn tập `pg_dump` + `psql` trên PostgreSQL 16 cô lập (`127.0.0.1:55439`, schema `gate2_backup_src` -> `gate2_backup_dst`):** PASS — khôi phục nguyên vẹn `MediaAsset` (`1/1`), `Role` (`6/6`), `_prisma_migrations` (`42/42`) và xóa sạch schema tạm sau kiểm thử.
- **Kiểm thử E2E (`backend/test/gate2-storage-recovery.e2e-spec.ts`):** PASS 3/3 — xác minh mặc định tắt + dry-run của `MediaCleanupWorker`, phát hiện tệp thiếu (`NotFoundException` + `missingPhysicalCount`), và bảo toàn 100% dữ liệu + mã băm SHA-256 của ảnh bìa, tệp bài tập, bài nộp, chứng chỉ ngoài và chữ ký điểm danh sau khi hủy ghi danh và lưu trữ khóa học.
- **Backblaze B2 staging:** **BLOCKED** — chưa có bucket B2 staging cô lập (chỉ có `B2_BUCKET_NAME=navi-shop` trong `backend/.env`, không thực hiện kiểm thử ghi/xóa lên bucket này).
