# FL-12 — Đánh giá khóa và trả lời khảo sát

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-10](../PROJECT_OVERVIEW.md#s-10), [S-11](../PROJECT_OVERVIEW.md#s-11), [S-31](../PROJECT_OVERVIEW.md#s-31), [S-37](../PROJECT_OVERVIEW.md#s-37). **Phát hiện** —.

## Điều kiện và kết quả

- **Đầu vào** Learner đáp ứng điều kiện, mẫu tồn tại với khảo sát.
- **Đầu ra** Review hoặc response được ghi, báo cáo tôn trọng tùy chọn ẩn danh.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["Tính quyền hiện form và bản ghi hiện tại"]
  S2["Validate và ghi review theo learner/khóa"]
  S3["Validate đáp án theo template và ghi response"]
  S4["Tổng hợp báo cáo phía quản trị"]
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
| 1 | Tính quyền hiện form và bản ghi hiện tại | Khóa không tồn tại hoặc chưa đủ điều kiện. | `backend/src/learner/course-review.service.ts:49` |
| 2 | Validate và ghi review theo learner/khóa | Kiểm phạm vi và điểm. | `backend/src/learner/course-review.service.ts:87` |
| 3 | Validate đáp án theo template và ghi response | Giá trị sai hoặc thiếu câu bắt buộc bị chặn. | `backend/src/learner/course-survey.service.ts:352` |
| 4 | Tổng hợp báo cáo phía quản trị | Kiểm giữa các phiên bản mẫu và danh tính nếu ẩn danh. | `backend/src/learner/course-survey.service.ts:438` |

**Dữ liệu biên** Template bị archive, không đủ điều kiện, update response, báo cáo 0 mục.

## Trạng thái tải ở màn học viên

Khi học viên đủ điều kiện gửi nhận xét hoặc khảo sát, biểu mẫu khóa trường nhập và đóng hộp thoại trong khi gửi. Lỗi giữ biểu mẫu để người dùng sửa hoặc thử lại.

## Trạng thái tải ở màn hình quản trị

Báo cáo giữ nội dung khi đổi trang và tạm khóa phân trang trong lúc tải. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi trang khi mạng chậm và xác nhận bảng, số liệu và vị trí phân trang vẫn hiển thị.

- [ ] Trì hoãn lần gửi và thử bấm hai lần, chỉnh trường nhập hoặc đóng bằng Escape. Cho yêu cầu thất bại, kiểm tra biểu mẫu mở lại thao tác và giữ dữ liệu.

- [ ] **Happy path** — Gửi review và survey rồi xem số liệu.
- [ ] **Validation** — Thiếu điểm/câu, nội dung quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout khi upsert.
- [ ] **Phân quyền** — Chưa học hoặc không thuộc scope không được ghi.
- [ ] **Thao tác lặp** — Gửi lặp một learner.
- [ ] **Dữ liệu cũ hoặc rỗng** — Template cũ/rỗng.
- [ ] **Ca đặc thù** — Kiểm CSV/báo cáo với review ẩn danh và survey mẫu cũ.
