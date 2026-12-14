# FL-09 — Soạn đề, ngân hàng câu hỏi và import

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-33](../PROJECT_OVERVIEW.md#s-33), [S-34](../PROJECT_OVERVIEW.md#s-34), [S-31](../PROJECT_OVERVIEW.md#s-31). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Actor có quyền assessment/question, có khóa/session khi cần liên kết.
- **Đầu ra** Đề, câu và link/assignment được lưu, import chỉ commit dòng đủ điều kiện.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Lọc đề, mở chỉnh sửa và thao tác lịch sử"]
  S2["Preview CSV multipart/text và commit"]
  S3["Gắn đề với khóa và thao tác giao bài"]
  S4["Sinh câu qua AI khi dùng tính năng"]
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
| 1 | Lọc đề, mở chỉnh sửa và thao tác lịch sử | Hiện lỗi và trạng thái rỗng. | `frontend/components/admin/assessments/AssessmentsTab.tsx:75` |
| 2 | Preview CSV multipart/text và commit | Kiểm tra size, dòng lỗi và trùng khi commit lại. | `backend/src/admin/assessments/questions.controller.ts:76` |
| 3 | Gắn đề với khóa và thao tác giao bài | Đối tượng và liên kết phải đi qua validation/scope. | `backend/src/admin/assessments/assessments.controller.ts:85` |
| 4 | Sinh câu qua AI khi dùng tính năng | Lỗi cấu hình hoặc phản hồi provider cần hiện tới người dùng. | `backend/src/admin/assessments/questions.controller.ts:109` |

**Dữ liệu biên** CSV BOM/header rỗng, đề có attempt, nhiều buổi cùng khóa.

## Trạng thái tải ở màn hình quản trị

Bảng giữ dữ liệu khi đổi bộ lọc. Nhập câu hỏi khóa thao tác đang chạy và báo kết quả chưa xác định khi yêu cầu ghi hết thời gian hoặc mất kết nối. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi bộ lọc liên tiếp, bấm đúp nút nhập và mô phỏng mất kết nối trong lúc ghi.

- [ ] **Mốc mở bài kiểm tra** — So sánh giá trị tự điền cho ngày mai và thứ Hai kế tiếp với giờ địa phương. Cả hai mốc vẫn đặt lúc 08:00.

- [ ] **Happy path** — Tạo đề, import rồi gắn lesson/session.
- [ ] **Validation** — CSV rỗng/sai delimiter/quá dung lượng.
- [ ] **Mất mạng hoặc timeout** — Timeout preview/commit và AI.
- [ ] **Phân quyền** — Actor chỉ view thử ghi.
- [ ] **Thao tác lặp** — Commit cùng CSV hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Xóa đề đang có attempt/không có câu.
- [ ] **Ca đặc thù** — Kiểm relink/unlink và câu hỏi chưa chỉnh format.


## Giao diện Phase 4B

Chuyển toàn bộ `/admin/assessments` và `/admin/assessments/import` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa `QuestionTypeBadge` và drawer bài kiểm tra theo token semantic.

- [ ] Kiểm tra Light/Dark, drawer, bảng và import câu hỏi trên trình duyệt ở desktop và mobile (chưa kiểm chứng).