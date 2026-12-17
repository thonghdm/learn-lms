# FL-21 — Tạo tổ chức, mời, tài khoản và team

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-21](../PROJECT_OVERVIEW.md#s-21), [S-22](../PROJECT_OVERVIEW.md#s-22), [S-23](../PROJECT_OVERVIEW.md#s-23). **Phát hiện** [B-015](../BUGS.md#b-015).

## Điều kiện và kết quả

- **Đầu vào** Có phiên, quyền org phù hợp với thao tác, token hợp lệ để join.
- **Đầu ra** Organization, Membership, Department và Team được lưu đúng workspace.

```mermaid
sequenceDiagram
  actor R as Quản trị workspace
  actor U as Người được mời
  participant A as Organizations API
  participant D as PostgreSQL
  R->>A: Tạo workspace hoặc gửi lời mời
  A->>D: Lưu organization, membership hoặc invitation
  A-->>R: Trả kết quả và link mời
  U->>A: Chấp nhận invitation sau khi đăng nhập
  A->>D: Kiểm token, email và trạng thái
  alt Lời mời hợp lệ
    A->>D: Cập nhật Membership
    A-->>U: Mở workspace
  else Hết hạn hoặc sai tài khoản
    A-->>U: Trả lỗi
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Tạo workspace với membership chủ sở hữu | Validate timezone/modules và dữ liệu tạo. | `backend/src/organizations/organizations.service.ts:60` |
| 2 | Tạo token mời, link và thông báo tùy cấu hình | Kiểm người đã tham gia và lỗi gửi. | `backend/src/organizations/organizations.service.ts:150` |
| 3 | Xác nhận token và cập nhật membership | Kiểm token thiếu/hết hạn, email và tính lặp. | `backend/src/organizations/organizations.service.ts:183` |
| 4 | Áp membership, role và module | Quyền sai hoặc membership inactive bị chặn. | `backend/src/organizations/organization-access.service.ts:10` |

**Dữ liệu biên** Link mail, user chưa đăng nhập, mời lại, team thiếu manager.

## Hành vi trên worktree

Mỗi request workspace có deadline 15 giây. Trang chi tiết hủy tải và báo cáo cũ khi rời trang hoặc khi yêu cầu bị thay thế. [B-015](../BUGS.md#b-015).

**Gate 1 (`BIZ-14`):** Phân hệ `/organizations*` mặc định tắt qua `PRIVATE_ORGANIZATIONS_ENABLED` (`404` trên API) và `NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED` (UI thông báo tắt), giữ nguyên dữ liệu lịch sử và `NotificationsModule` dùng chung. `TrainingService.onModuleInit`/`tick` và `NotificationsService.generateReminders`/`isEligibleForDelivery` chặn xử lý nền và gửi email cho tổ chức riêng/lời mời khi cờ tắt, đồng thời giữ nguyên thông báo của `default-academic`. `OrganizationsService.accept` dùng cập nhật nguyên tử `acceptedAt: null`; `OrganizationAccess`, `TrainingService` và `NotificationsService` kiểm tra đồng thời `User.active` và `Membership.active` (`gate1-policies.e2e-spec.ts`, `gate1-roles-and-policies.spec.ts`).

## Checklist QA

- [ ] **Happy path** — Tạo org, mời, join và gắn team.
- [ ] **Validation** — Token/email sai hoặc body quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout khi join.
- [ ] **Phân quyền** — Actor từ org khác bị chặn với fixture.
- [ ] **Thao tác lặp** — Mời/accept lặp.
- [ ] **Dữ liệu cũ hoặc rỗng** — Invitation đã hết hạn và org không team.
- [ ] **Ca đặc thù** — Kiểm link callback và cả SMTP tắt.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-015 · Playwright giữ upstream tới timeout và thử rời màn hình khi request đang chạy.
