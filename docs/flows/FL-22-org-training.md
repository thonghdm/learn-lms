# FL-22 — Giao học, quiz, chứng chỉ và báo cáo tổ chức

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-23](../PROJECT_OVERVIEW.md#s-23), [S-24](../PROJECT_OVERVIEW.md#s-24). **Phát hiện** [B-016](../BUGS.md#b-016).

## Điều kiện và kết quả

- **Đầu vào** Module cần thiết bật, membership đúng role, khóa thuộc org.
- **Đầu ra** TrainingCycle giữ snapshot, học/quiz ghi tiến độ và có thể sinh chứng chỉ.

```mermaid
sequenceDiagram
  actor R as Người giao đào tạo
  actor U as Học viên
  participant A as TrainingService
  participant D as PostgreSQL
  R->>A: Chọn khóa, mục tiêu và hạn
  A->>D: Tạo assignment và cycle theo snapshot
  U->>A: Đánh dấu lesson hoặc nộp quiz
  A->>D: Đọc cycle và quyền
  alt Đủ điều kiện ghi
    A->>D: Lưu lesson hoặc QuizAttempt
    opt Đã hoàn thành
      A->>D: Chốt cycle và lưu chứng chỉ khi đủ điều kiện
    end
  else Lỗi điều kiện
    A-->>U: Trả lỗi
  end
  R->>A: Xem báo cáo
  A-->>R: Dữ liệu trong phạm vi
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Soạn khóa riêng và nội dung | Kiểm course scope, author và dữ liệu nhập. | `backend/src/organizations/organizations.service.ts:392` |
| 2 | Giao khóa với snapshot theo user hoặc team | Kiểm deadline, module, mục tiêu và trùng. | `backend/src/organizations/training.service.ts:32` |
| 3 | Ghi hoàn thành lesson theo cycle | Kiểm cycle/cross-tenant và lesson trong snapshot. | `backend/src/organizations/training.service.ts:94` |
| 4 | Chấm quiz và gọi finish khi đủ | Kiểm lượt làm, thời điểm và điều kiện đạt. | `backend/src/organizations/training.service.ts:105` |
| 5 | Xuất kết quả theo quyền/org | Kiểm export rỗng và phạm vi manager. | `backend/src/organizations/training.service.ts:174` |

**Dữ liệu biên** Đổi course sau snapshot, hủy assignment, qua quiz, chứng chỉ hết hạn.

## Hành vi trên worktree

Giao đồng thời cùng org, khóa và học viên trả cùng assignment chưa hủy. Một chu kỳ và thông báo được tạo từ yêu cầu thắng. [B-016](../BUGS.md#b-016).

## Checklist QA

- [ ] Mở báo cáo, thực hiện thao tác làm mới dữ liệu tổ chức mà quyền dùng báo cáo giữ nguyên rồi kiểm tra không phát sinh yêu cầu tải báo cáo. Đổi bộ lọc để kiểm tra báo cáo vẫn tải lại.

- [ ] **Lỗi xác nhận thao tác** — Khi callback của hộp thoại ném lỗi, kiểm tra hộp thoại vẫn mở, hiển thị lỗi và cho phép thử lại. Khi đang gửi, bấm nhanh hai lần chỉ gọi callback một lần.

- [ ] **Happy path** — Soạn và giao khóa, học, thi đạt và mở chứng chỉ.
- [ ] **Validation** — Đáp án rỗng/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout khi nộp.
- [ ] **Phân quyền** — Membership sai org/role.
- [ ] **Thao tác lặp** — Submit và assign lặp.
- [ ] **Dữ liệu cũ hoặc rỗng** — Cycle cũ, snapshot rỗng.
- [ ] **Ca đặc thù** — Kiểm kết quả gia hạn, CSV có đúng scope và module tắt.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-016 · Jest organizations.e2e-spec.ts kiểm hai lần assign đồng thời, một cycle.
