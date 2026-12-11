# FL-05 — Dashboard học tập và hồ sơ

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-14](../PROJECT_OVERVIEW.md#s-14), [S-20](../PROJECT_OVERVIEW.md#s-20). **Phát hiện** [B-007](../BUGS.md#b-007), [B-012](../BUGS.md#b-012).

## Điều kiện và kết quả

- **Đầu vào** Learner có phiên, có thể chưa đăng ký khóa.
- **Đầu ra** Dashboard tổng hợp dữ liệu. Tùy chọn thông báo lưu trong trình duyệt. Lưu họ tên qua API rồi đồng bộ tên trong phiên.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Đọc dashboard và đồng bộ định kỳ"]
  S2["Tính KPI, mục cần làm và liên kết tiếp theo"]
  S3["Đọc số bài hoàn thành cùng enrollment, mở form và lưu tên"]
  S4["Trình duyệt lưu tùy chọn thông báo"]
  C -->|Có| S1
  C -->|Không| E["Trả trạng thái lỗi hoặc rỗng"]
  S1 --> S2
  S2 --> S3
  S3 --> S4
  S4 --> F["Hiển thị hoặc lưu kết quả"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Đọc dashboard và đồng bộ định kỳ | Kiểm tra lỗi tải, phiên hết hạn và gỡ timer. | `frontend/components/learner/LearnerDashboardView.tsx:35` |
| 2 | Tính KPI, mục cần làm và liên kết tiếp theo | Thử user vắng hoặc không có dữ liệu. | `backend/src/learner/learner-dashboard.service.ts:82` |
| 3 | Đọc số bài hoàn thành cùng enrollment, mở form và lưu tên | Lỗi API giữ form; JWT thiếu hoặc hết hạn không thể lưu. | `frontend/app/profile/page.tsx:132` |
| 4 | Trình duyệt lưu tùy chọn thông báo | Đọc/ghi localStorage có xử lý lỗi theo provider. | `frontend/components/learner/NotificationRealtimeProvider.tsx:157` |

**Dữ liệu biên** User không có đơn vị, lịch sử rỗng, hồ sơ đã cũ.

## Hành vi trên worktree

Form hồ sơ lưu họ và tên của chủ JWT qua PUT /users/profile. Email chỉ đọc. NextAuth làm mới tên hiển thị từ API. Overview lấy completedLessonCount cùng enrollment, lỗi tải hiện trạng thái lỗi và nút thử lại. [B-007](../BUGS.md#b-007), [B-012](../BUGS.md#b-012).

## Trạng thái tải ở màn học viên

Dashboard báo lỗi nếu không tải được danh sách lộ trình. Hồ sơ hủy tải khóa đã đăng ký khi rời trang, giữ chỗ cho cột khảo sát tính cách khi tải hồ sơ, và báo đang lưu trên nút lưu tài khoản hoặc đổi mật khẩu.

## Checklist QA

- [ ] Cho yêu cầu lộ trình trả lỗi trong khi dashboard trả thành công, kiểm tra màn hình báo lỗi và có thể thử lại. Mở hồ sơ trên mạng chậm rồi rời trang. Kiểm tra khung chờ cột khảo sát và trạng thái nút khi gửi biểu mẫu.

- [ ] Để bảng điều khiển mở qua lần đổi phút. Chỉ đồng hồ lời chào cập nhật theo chu kỳ. Ẩn tab để kiểm tra đồng hồ ngừng cập nhật định kỳ rồi hiện tab để kiểm tra thời gian được đồng bộ lại.

Trong hồ sơ, người dùng có thể chủ động bắt đầu hoặc tiếp tục khảo sát tính cách, xem lịch sử và quản lý đồng ý đóng góp thống kê. Hồ sơ hiển thị MBTI tự khai riêng khi cài đặt hiện có cho phép. [FL-29](FL-29-personality-assessment.md)

- [ ] **Happy path** — Tải dashboard và thử chỉnh hồ sơ.
- [ ] **Validation** — Tên rỗng/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout ở đọc dashboard.
- [ ] **Phân quyền** — User khác bị từ chối cập nhật ngoài quyền.
- [ ] **Thao tác lặp** — Gửi lưu lặp khi tải.
- [ ] **Dữ liệu cũ hoặc rỗng** — Enrollment cũ hoặc rỗng.
- [ ] **Ca đặc thù** — Kiểm tra summary và ghi nhận giới hạn sửa hồ sơ.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-007/B-012 · Jest admin-courses.e2e-spec.ts kiểm chủ hồ sơ và completedLessonCount.
- [x] **PASS** · B-007/B-012 · Playwright mock lưu và reload hồ sơ, hiển thị số liệu và retry khi API trả 503.
