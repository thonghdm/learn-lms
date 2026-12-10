# FL-27 — Khởi động, migration và tác vụ nền

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** Tác vụ nền hoặc entry point. **Phát hiện** [B-022](../BUGS.md#b-022), [B-002](../BUGS.md#b-002), [B-004](../BUGS.md#b-004).

## Điều kiện và kết quả

- **Đầu vào** Schema thử nghiệm riêng, cấu hình worker và media/DB hợp lệ.
- **Đầu ra** Migration chạy hoặc trả lỗi có thể quan sát, worker xử lý dữ liệu tới hạn.

```mermaid
sequenceDiagram
  participant B as Bootstrap
  participant M as Prisma Migrate
  participant D as PostgreSQL
  participant W as Worker Nest
  opt AUTO_MIGRATE bật
    B->>M: migrate deploy
    M->>D: Áp migration đang chờ
    M-->>B: Mã kết quả
  end
  alt Khởi động thành công
    B->>W: Khởi tạo module
    loop Tick theo worker
      W->>D: Lấy và xử lý bản ghi tới hạn
    end
  else Migration hoặc kết nối lỗi
    B-->>B: Retry migration hoặc dừng theo lỗi
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Chạy migration rồi dựng app và global validation | Bootstrap lỗi DB hoặc migration cần dừng và báo. | `backend/src/main.ts:14` |
| 2 | Thử migration theo số lần/delay cấu hình | Kiểm schema mới và lỗi persistent. | `backend/src/prisma/auto-migrate.ts:123` |
| 3 | Worker mở renewal và tạo thông báo | Kiểm việc đã chạy, retry, dữ liệu tới hạn. | `backend/src/organizations/training.service.ts:23` |
| 4 | Lịch vô hiệu hóa nhân sự đã nghỉ | Kiểm timezone và hành vi lỗi worker. | `backend/src/admin/enterprise-users/leave-date.service.ts:16` |
| 5 | Chạy hàng đợi xóa tệp bài tập | Kiểm pending, retry và trạng thái lỗi có dấu vết. | `backend/src/homework/homework-file-purge.worker.ts:40` |

**Dữ liệu biên** Migration đã áp dụng, schema rỗng hoặc seeded, deploy nhiều process.

## Hành vi trên worktree

Bootstrap kiểm JWT_SECRET trước auto migration. Fixture hợp đồng schema kiểm bảng media, homework, attendance, OrgUnit transfer, review và timer. [B-002](../BUGS.md#b-002), [B-022](../BUGS.md#b-022).

## Checklist QA

- [ ] **Happy path** — Khởi động trên schema riêng và kiểm health.
- [ ] **Validation** — Config rỗng/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — DB hoặc storage chậm/mất kết nối.
- [ ] **Phân quyền** — Credential DB quyền thấp và actor không có quyền admin.
- [ ] **Thao tác lặp** — Chạy migration/worker hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Schema trước migration và DB trống.
- [ ] **Ca đặc thù** — Kiểm cờ tắt worker, thời điểm đóng app và dọn schema.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-002 · Node 24 production thiếu JWT_SECRET từ chối startup.
- [x] **PASS** · B-004/B-022 · Jest migration.e2e-spec.ts kiểm schema rỗng, schema có attempt cũ và deploy lặp.
