# FL-17 — Quản lý chương trình, gắn nhãn và giao khóa

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-28](../PROJECT_OVERVIEW.md#s-28), [S-45](../PROJECT_OVERVIEW.md#s-45), [S-14](../PROJECT_OVERVIEW.md#s-14). **Phát hiện** [B-005](../BUGS.md#b-005), [B-025](../BUGS.md#b-025), [B-028](../BUGS.md#b-028).

## Điều kiện và kết quả

- **Đầu vào** Có khóa, đối tượng nhận và quyền admin phù hợp.
- **Đầu ra** Quy tắc ghi nhất quán, learner thấy nhóm bắt buộc phù hợp.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Tạo/sửa lộ trình và thứ tự khóa"]
  S2["Quản lý danh mục nhãn"]
  S3["Tạo/xóa quy tắc giao khóa theo target"]
  S4["Tổng hợp nghĩa vụ từ quy tắc"]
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
| 1 | Tạo/sửa lộ trình và thứ tự khóa | Kiểm khóa đã đổi trạng thái, trùng thứ tự và thẻ rỗng. | `backend/src/admin/programs/programs.controller.ts:23` |
| 2 | Quản lý danh mục nhãn | Kiểm liên kết hiện có và quyền. | `backend/src/admin/tags/tags.controller.ts:18` |
| 3 | Tạo/xóa quy tắc giao khóa theo target | Kiểm target sai và chính sách. | `backend/src/admin/assignments/assignments.controller.ts:21` |
| 4 | Tổng hợp nghĩa vụ từ quy tắc | Kiểm descendant OrgUnit, user không có đơn vị và dữ liệu cũ. | `backend/src/learner/learner-dashboard.service.ts:585` |

**Dữ liệu biên** Ancestor/descendant, khóa archived, program rỗng, dạng target sai.

## Hành vi trên worktree

Phân công chủ động theo chương trình qua POST /admin/course-assignments yêu cầu quyền course_assignment:create và phạm vi khóa học của workspace mặc định. AUTO_ENROLL cấp quyền theo gói và giữ tiến độ cũ. [B-005](../BUGS.md#b-005).

GROUP xét đơn vị gồm hậu duệ và vai trò. INDIVIDUAL dùng danh sách userIds. Tài khoản ngoài nhóm không được auto-enroll chỉ vì có trong userIds gửi kèm GROUP. [B-025](../BUGS.md#b-025), [B-028](../BUGS.md#b-028).

## Trạng thái tải ở màn hình quản trị

Bảng phân công và yêu cầu ghi danh giữ dữ liệu trong lúc tải lại và khóa phân trang cho đến khi có kết quả. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi bộ lọc hoặc trang khi mạng chậm rồi kiểm tra thao tác trên bộ phân trang.

- [ ] **Happy path** — Tạo program/tag và gán quy tắc rồi xem learner dashboard.
- [ ] **Validation** — Input thiếu hoặc danh sách ID quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout lưu.
- [ ] **Phân quyền** — Actor chỉ view không tạo.
- [ ] **Thao tác lặp** — Tạo quy tắc giống nhau hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Danh sách khóa rỗng hoặc target cũ.
- [ ] **Ca đặc thù** — So sánh các đơn vị cha/con và người bị chuyển.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-025/B-028 · Jest admin-phase3.e2e-spec.ts kiểm GROUP, enrollment và giữ progress khi giao lại.

- [x] **PASS** · B-005 · Jest admin-courses.e2e-spec.ts kiểm tài khoản chỉ có quyền duyệt bị từ chối phân công, còn tài khoản có quyền phân công cấp được khóa qua gói.

### Đối chiếu đăng ký và duyệt

Quy tắc AUTO_ENROLL đang áp dụng trực tiếp hoặc qua chương trình chặn tự hủy dù không có hạn. Kiểm tra giao theo cá nhân, vai trò và đơn vị cha. Xem [FL-03](FL-03-enrollment.md).
