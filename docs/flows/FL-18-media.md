# FL-18 — Media, tệp và thu gom

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow) · [Báo cáo kiểm toán FL-18 (MED-01..19)](../FL-18-AUDIT-AND-IMPLEMENTATION-PLAN.md)

**Màn hình** [S-39](../PROJECT_OVERVIEW.md#s-39), [S-31](../PROJECT_OVERVIEW.md#s-31). **Phát hiện** [B-022](../BUGS.md#b-022).

## Điều kiện và kết quả

- **Đầu vào** Có quyền thư viện hoặc asset visibility tương ứng, có driver lưu trữ.
- **Đầu ra** Tệp quản lý được, URL hoặc stream phù hợp quyền, dọn tài sản theo worker.

```mermaid
sequenceDiagram
  actor R as Quản trị
  participant A as Media API
  participant F as B2 hoặc filesystem
  participant D as PostgreSQL
  R->>A: Upload hoặc quản lý asset
  A->>D: Kiểm metadata và folder
  alt Upload hợp lệ
    A->>F: Lưu tệp
    A->>D: Ghi MediaAsset
    A-->>R: Trả asset
  else Tệp hoặc driver lỗi
    A-->>R: Trả lỗi
  end
  R->>A: Xem asset hoặc lên lịch xóa
  A->>F: Stream, ký URL hoặc dọn theo điều kiện
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Định tuyến khóa lưu trữ theo mục đích và upload | Kiểm MIME, dung lượng, quyền, thực thể liên kết và bản nháp tạm theo mục đích (`temporary/{course-covers,lesson-*,program-covers}/`). | `backend/src/media-storage/storage-key.factory.ts`, `backend/src/admin/media/media.controller.ts:60` |
| 2 | Đọc hoặc stream tệp theo driver (hỗ trợ cả khóa mới và legacy) | Xử lý upstream lỗi và timeout ở nhánh fetch; tách quyền đọc (`STORAGE_TRUSTED_READ_PREFIXES`) khỏi quyền ghi/xóa (`isDeletableB2Key`). | `backend/src/admin/media/media-files.service.ts` |
| 3 | Trả asset theo policy media | Kiểm quyền và bản ghi asset vắng; `EXPORT` và tệp tạm giới hạn chủ sở hữu hoặc `Role.isSystemAdmin`. | `backend/src/admin/media/media-assets.controller.ts:13` |
| 4 | Worker xử lý dọn tài sản & kiểm kê chỉ đọc | Kiểm `scheduledDeleteAt`, khóa `MediaAsset FOR UPDATE` đồng bộ với writer (`409` nếu đã xóa), bảo vệ tham chiếu chéo bảng và kiểm kê `INACCESSIBLE` tách biệt `MISSING`. | `backend/src/admin/media/media-cleanup.worker.ts:20`, `backend/src/admin/media/storage-inventory.service.ts` |

**Dữ liệu biên** Local/B2, folder có con, asset đang dùng, filename Unicode.

## Hành vi trên worktree

Danh mục fixture có ATTENDANCE_SIGNATURE. [B-022](../BUGS.md#b-022).

## Trạng thái tải ở màn hình quản trị

Danh sách giữ dữ liệu khi tải lại. Tải ảnh hiển thị tiến độ đo được và bỏ qua thao tác tải lặp khi yêu cầu còn chạy. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Kéo thả và chọn tệp liên tiếp khi yêu cầu tải ảnh đầu tiên còn chạy.

- [ ] **Happy path** — Upload, move/copy, preview và xóa.
- [ ] **Validation** — Tệp rỗng/sai MIME/quá giới hạn.
- [ ] **Mất mạng hoặc timeout** — Timeout storage.
- [ ] **Phân quyền** — User không được cấp quyền dùng fixture.
- [ ] **Thao tác lặp** — Nhấp upload/xóa lặp.
- [ ] **Dữ liệu cũ hoặc rỗng** — Folder rỗng và asset bị mất tệp.
- [ ] **Ca đặc thù** — Kiểm cleanup rồi truy cập nội dung đã tham chiếu.
- [ ] **MED-19 Định tuyến & legacy** — Kiểm tự động chọn tiền tố theo `purpose`, đổi tên folder không đổi `storageKey`, nhân bản khóa học tách `ownerCourseId`, đọc tệp legacy và báo cáo `GET /admin/media/storage/inventory`.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-022 · Jest `admin-tags-media.e2e-spec.ts` (1/1 trên PostgreSQL 16 cô lập cổng `55439`, gồm kiểm tra `ATTENDANCE_SIGNATURE`, `MED-01` khách `404` / admin `200`/`206` và `UserRole` `isSystemAdmin`).
- [x] **PASS** · MED-01..19 & P18-01..04 · `node --test backend/test/media-storage.test.cjs` (10/10, mocked B2), `node --test backend/test/storage-routing-med19.test.cjs` (9/9), `node --test backend/test/fl18-media-audit.test.cjs` (8/8), `pnpm --filter lets-learn test -- --runInBand homework-file-safety` (5/5), `node --test frontend/lib/bff.test.ts` (11/11).
- [x] **PASS** · Concurrency PostgreSQL 16 (`backend/test/fl18-concurrency.e2e-spec.ts`) · 9/9 PASS (`Case A1`, `Case A2`, `Case B`, `Case C`, `Case D`, `Case D2`, `Case F`, `Case G`, `Case E`) trên PostgreSQL 16 cô lập cổng `55439`. Đồng bộ assertion theo đúng cơ chế khóa thực tế (`FOR UPDATE` chặn vs `FOR UPDATE SKIP LOCKED` bỏ qua ngay cho `expiredOnly=true` và trả `{ deleted: false }`, dùng `WITH RECURSIVE blocked` cho `pg_blocking_pids` và làm ấm pool 3 kết nối) mà không hạ chuẩn bảo vệ tham chiếu/tệp.
- [x] **PASS** · Gate 2 Storage & Recovery (`backend/test/gate2-storage-recovery.e2e-spec.ts` 3/3 + diễn tập `pg_dump`/`psql` schema cô lập) · Xác nhận `MediaCleanupWorker` mặc định tắt (`MEDIA_CLEANUP_WORKER_ENABLED=false`) và `dry-run` (`MEDIA_CLEANUP_DRY_RUN !== 'false'`), báo lỗi `NotFoundException` khi thiếu tệp vật lý, bảo toàn dữ liệu & SHA-256 tệp lịch sử (bìa, bài tập, bài nộp, chứng chỉ ngoài, chữ ký điểm danh) khi hủy ghi danh/lưu trữ khóa, và phục hồi DB `1|1`, `6|6`, `42|42`. Xem [Sổ tay Sao lưu & Phục hồi](../RUNBOOK-BACKUP-RECOVERY.md).
- [ ] **BLOCKED** · Backblaze B2 staging bucket thật · Chưa có bucket staging cô lập và thông tin xác thực staging riêng (`backend/.env` chỉ có `B2_BUCKET_NAME=navi-shop`, không được phép chạy kiểm thử xóa/ghi lên bucket này). Kiểm thử upload trình duyệt trực tiếp trên B2 staging cũng giữ trạng thái `BLOCKED`.

## Hồi quy liên quan [FL-06](FL-06-lesson.md)

Trước sửa, biết ID tệp có thể tải trực tiếp. Với tệp gắn bài qua videoUrl, nội dung, primaryMediaId hoặc attachmentMediaIds, kiểm tra quyền xem media quản trị hoặc quyền học ít nhất một bài tham chiếu trước khi gửi tệp hay ký URL. Thử khách, bài khóa, mất membership và bìa công khai. Bìa khóa công khai đã xuất bản, bìa chương trình đã xuất bản và hình cấu hình website vẫn công khai. URL đã ký có hiệu lực đến lúc hết hạn.

## Hồi quy [FL-07](FL-07-homework.md)

Khi nộp lỗi sau upload, kiểm tra tham chiếu trước khi xóa bù. Worker không xóa tệp còn do đối tượng khác tham chiếu. Thử lỗi storage và retry.

## Hồi quy [FL-11](FL-11-external-certs.md)

Chứng chỉ bên ngoài lưu cục bộ tại `uploads/external-certificates` với `commitPending` giữ tệp khi kết quả commit DB chưa xác định, không xóa tệp sẵn có khi `EEXIST`, kiểm tra `lstat` + `realpath` chống symlink ở thư mục cha, và chỉ xóa tệp sau commit xóa khi `certificate.count === 0`. Tệp orphan còn lại khi sập tiến trình giữa ghi tệp/xóa bản ghi cần được đối soát trong phạm vi FL-18.

## Hồi quy BFF proxy redirect media (Backblaze B2)

- **Điều kiện tái hiện:** Backend dùng driver `b2` (`MEDIA_STORAGE_DRIVER=auto` với đầy đủ biến `B2_*`). Frontend gọi `/api/bff/media/assets/:id` hoặc route tải tệp bài tập (`.../file`); backend trả `302` kèm header `Location` chứa Signed URL của Backblaze B2, nhưng Next.js BFF (`frontend/app/api/bff/[...path]/route.ts`) gọi `fetch(..., { redirect: "manual" })` và không liệt kê `location` trong `FORWARDED_RESPONSE_HEADERS`, khiến trình duyệt nhận `302` không có `Location`.
- **Hành vi đúng sau khi sửa:** BFF vẫn giữ `redirect: "manual"` (không tải trung gian qua server Next.js), kiểm tra an toàn `Location` qua `validateBffRedirectLocation` trong `frontend/lib/bff.ts`:
  - Redirect tương đối hoặc cùng origin (`expectedOrigin`) được giữ nguyên.
  - Redirect ra ngoài chỉ được phép trên route `/media/assets/:id` và các route tải tệp bài tập (`/admin/courses/:id/homework/.../file`, `/courses/:id/homework/.../file`), bắt buộc `https:`, khớp đúng origin của `B2_ENDPOINT` và tiền tố `/<B2_BUCKET_NAME>/` (khi cấu hình); trả `502` (`cache-control: private, no-store`) nếu không hợp lệ hoặc chưa cấu hình `B2_ENDPOINT`.
  - Chuỗi Signed URL được giữ nguyên từng byte (không re-serialize query parameters), không ghi log URL và luôn ép `cache-control: private, no-store`, xóa `etag`.
- **Ca kiểm tra hồi quy:** `node --test frontend/lib/bff.test.ts` (kiểm tra status 3xx, khớp route media/homework, fail-closed khi thiếu `B2_ENDPOINT`, giữ nguyên query SigV4, chặn host lạ/sai bucket/scheme nguy hiểm/CRLF/non-media route).
