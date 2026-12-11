# FL-08 — Làm bài kiểm tra và cấp thêm lượt

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-16](../PROJECT_OVERVIEW.md#s-16), [S-17](../PROJECT_OVERVIEW.md#s-17), [S-33](../PROJECT_OVERVIEW.md#s-33). **Phát hiện** [B-004](../BUGS.md#b-004).

## Điều kiện và kết quả

- **Đầu vào** Assessment có câu và learner có quyền theo link/giao bài/quy tắc.
- **Đầu ra** Attempt và điểm được lưu, quota phản ánh lượt cấp thêm và phiên hết hạn, review theo policy.

```mermaid
sequenceDiagram
  actor U as Học viên
  participant W as AssessmentTakerView
  participant A as Learner API
  participant D as PostgreSQL
  U->>W: Mở bài kiểm tra
  W->>A: Lấy đề và điều kiện
  A->>D: Đọc quyền, lần làm và cấu hình
  A-->>W: Lobby và trạng thái
  opt Đề có giới hạn thời gian
    U->>W: Bắt đầu
    W->>A: POST start
    A->>D: Khóa và tạo hoặc đọc phiên
    A-->>W: Câu hỏi, sessionId, hạn theo đồng hồ server
  end
  W->>W: Hiển thị thời gian và lưu nháp theo phiên
  W->>A: Nộp answers và sessionId nếu đề timed
  alt Quyền, thời hạn và quota hợp lệ
    A->>D: Chấm và lưu attempt một lần theo mã phiên
    A-->>W: Trả điểm và phần đáp án được phép
  else Thiếu điều kiện
    A-->>W: Trả lỗi và giữ trạng thái theo UI
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Trả đề và trạng thái lượt làm | Kiểm tra khóa, cửa sổ thời gian và không gửi đáp án chưa được phép. | `backend/src/learner/learner-work.service.ts:525` |
| 2 | Mở lobby, nháp, timer và nộp | Ghi nháp và điều hướng lại có xử lý client. | `frontend/components/learner/AssessmentTakerView.tsx:76` |
| 3 | Kiểm điều kiện, chấm và ghi attempt | Kiểm quota, tranh chấp đồng thời và lỗi validation. | `backend/src/learner/learner-work.service.ts:737` |
| 4 | Quản trị cấp thêm lượt, giữ lịch sử | Guard và policy của attempt grant quyết định kết quả. | `backend/src/admin/assessments/assessments.controller.ts:122` |
| 5 | Xem lại attempt theo answerRevealRule | Sai learner hoặc attempt không tồn tại bị từ chối. | `backend/src/learner/learner-work.service.ts:652` |

**Dữ liệu biên** Không có câu, hết hạn phiên, hết lượt, nhiều đáp án và cấp thêm.

## Hành vi trên worktree

Đề timed dùng POST /start để nhận câu hỏi, sessionId và mốc server. Hai lần start trả chung phiên khi còn hạn. Submit mang sessionId, sau hạn trả 403. Mã phiên đã chấm trả attempt cũ. Lượt hết hạn tính vào quota khi đề giới hạn lượt. Khi hết giờ, giao diện kết thúc phiên và nạp lại lobby. [B-004](../BUGS.md#b-004).

## Trạng thái tải ở màn học viên

Trung tâm bài kiểm tra giữ dữ liệu của tab trong lúc tải lại bộ lọc. Khi học viên bắt đầu hoặc thi lại, nút báo đang xử lý. Khi xác nhận nộp, hộp thoại còn mở và lớp chờ khóa thao tác. Bài không giới hạn giờ gặp mất mạng hoặc timeout giữ nguyên câu trả lời và báo kết quả chưa xác định.

## Checklist QA

- [ ] Đổi bộ lọc khi tải chậm, kiểm tra thanh tìm kiếm vẫn dùng được. Bấm nộp hai lần và thử dùng Tab hoặc Escape. Ngắt mạng sau khi gửi bài không giới hạn giờ, kiểm tra đáp án vẫn còn và không có lần gửi lại tự động.

- [ ] Để bài kiểm tra mở vài giây mà không đổi câu trả lời hay trang. Đồng hồ vẫn chạy và bản nháp chỉ ghi khi dữ liệu thay đổi. Tại danh sách, nhập từ khóa để kiểm tra chỉ tab hiện tại gửi yêu cầu. Mở URL có `assignmentId`, nộp bài và đóng ngăn để kiểm tra các bộ đếm cập nhật.

- [ ] **Happy path** — Mở, nộp, xem điểm và cấp thêm.
- [ ] **Validation** — Answers thiếu/sai kiểu/quá dài.
- [ ] **Mất mạng hoặc timeout** — Mất mạng ngay nộp và khôi phục nháp.
- [ ] **Phân quyền** — Learner không được giao bài không xem/nộp.
- [ ] **Thao tác lặp** — Bấm nộp hai lần hoặc hai tab.
- [ ] **Dữ liệu cũ hoặc rỗng** — Thi cũ, grant cũ, đề không câu.
- [ ] **Ca đặc thù** — Kiểm tra time limit server và window trước/sau.
- [ ] **Ca đặc thù** — Kiểm tra 3 chế độ reveal và lịch sử attempt sau grant.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-004 · Jest admin-courses.e2e-spec.ts kiểm thiếu/sai/hết hạn phiên, cấp thêm lượt và không tạo attempt trùng.
- [x] **PASS** · B-004 · Playwright mock start, khôi phục nháp cùng mã phiên sau reload và kết thúc đúng hạn server.
- [x] **PASS** · assessment-exam-rules.verify.cjs · 5 ca, gồm đề không timed và quyền xem kết quả.
