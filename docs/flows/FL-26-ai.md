# FL-26 — AI tư vấn và sinh nội dung

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-10](../PROJECT_OVERVIEW.md#s-10), [S-11](../PROJECT_OVERVIEW.md#s-11), [S-23](../PROJECT_OVERVIEW.md#s-23), [S-30](../PROJECT_OVERVIEW.md#s-30), [S-33](../PROJECT_OVERVIEW.md#s-33). **Phát hiện** [B-009](../BUGS.md#b-009), [B-021](../BUGS.md#b-021).

## Điều kiện và kết quả

- **Đầu vào** Provider được cấu hình cho nhánh tích hợp, actor có quyền tương ứng.
- **Đầu ra** Có câu trả lời, draft nội dung hoặc khóa được finalize theo action.

```mermaid
sequenceDiagram
  actor U as Học viên hoặc người soạn
  participant W as Giao diện
  participant A as AI API
  participant X as OpenRouter
  participant D as PostgreSQL
  U->>W: Gửi prompt hoặc chọn bước sinh nội dung
  W->>A: Yêu cầu theo nhánh
  alt Có cấu hình và quyền phù hợp
    A->>X: Gửi prompt và context
    X-->>A: Trả nội dung hoặc lỗi
    A-->>W: Phản hồi hoặc draft
    opt Finalize khóa
      W->>A: Gửi draft đã kiểm tra
      A->>D: Lưu khóa, chương hoặc đề liên quan
    end
  else Thiếu cấu hình hoặc quyền
    A-->>W: Trả lỗi
  end
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Nhận yêu cầu coach và chuyển context | JWT và lỗi input hoặc config. | `backend/src/ai/ai.controller.ts:14` |
| 2 | Coach gọi provider | Kiểm lỗi upstream, thời hạn và hành vi khi thiếu config. | `backend/src/ai/ai.service.ts:51` |
| 3 | Nhánh JSON dùng timeout và parse payload | Lỗi timeout/JSON cần trả đúng mã. | `backend/src/ai/ai-json.service.ts:56` |
| 4 | Chạy outline/content/quiz và finalize | Kiểm bước thiếu, retry và phản hồi làm dở. | `frontend/components/admin/courses/ai-wizard/AiCourseWizard.tsx:45` |
| 5 | Lưu khóa theo draft đã được gửi | Kiểm quyền, input và gửi lặp. | `backend/src/admin/courses/ai-wizard.controller.ts:29` |

**Dữ liệu biên** Provider 429, JSON không hợp lệ, thiếu key, prompt dài, finalize lặp.

## Hành vi trên worktree

Study Coach giới hạn cả tải headers và đọc body provider trong 30 giây, trả 504 khi hết hạn và 502 cho lỗi provider. analyze-content đếm snapshot đã cập nhật và ước lượng token/point. vectorize là alias tương thích. [B-009](../BUGS.md#b-009), [B-021](../BUGS.md#b-021).

## Trạng thái tải ở màn hình quản trị

Các bước sinh nội dung có khóa đồng bộ. Bước hoàn tất khóa học chặn tương tác và báo kết quả chưa xác định nếu timeout hoặc mất phản hồi. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Trạng thái tải ở không gian tổ chức

Tab coach của workspace dùng [`OrganizationCoachTab`](../../frontend/components/organizations/OrganizationCoachTab.tsx) với khóa yêu cầu từ workspace và tiến độ dạng không xác định trong lúc chờ phản hồi. [FL-22](FL-22-org-training.md)

## Checklist QA

- [ ] Bấm đúp nút hoàn tất và mô phỏng timeout khi máy chủ đang xử lý.

- [ ] **Happy path** — Tạo outline/default và hoàn thành draft.
- [ ] **Validation** — Prompt thiếu/sai/quá dài.
- [ ] **Mất mạng hoặc timeout** — Timeout và lỗi provider.
- [ ] **Phân quyền** — User không đủ quyền AI.
- [ ] **Thao tác lặp** — Bấm retry/finalize hai lần.
- [ ] **Dữ liệu cũ hoặc rỗng** — Draft rỗng hoặc provider đổi response.
- [ ] **Ca đặc thù** — Đối soát audit/log AI, snapshot nội dung, alias vectorize và quyền admin.

### Ca hồi quy đã chạy trên worktree

- [x] **PASS** · B-009 · Jest admin-courses.e2e-spec.ts mock OpenRouter timeout, trả 504.
- [x] **PASS** · B-021 · Jest admin-phase3.e2e-spec.ts kiểm hash đổi, thống kê và alias.

## Giao diện Phase 3

Trong tab trợ lý của tổ chức, giữ biểu tượng Sparkles và hiển thị nhãn gợi ý theo cách viết của bản dịch. Kiểm tra trạng thái chọn tab và độ rõ của nhãn ở giao diện sáng, tối. Quyền dùng AI không đổi.

## Hồi quy liên quan [FL-06](FL-06-lesson.md)

Trước sửa, ngữ cảnh học thuật có thể gồm khóa đã hủy. Thử khóa CANCELLED kèm một khóa gần đây hợp lệ. Chỉ chấp nhận đúng khóa yêu cầu, PUBLISHED, ghi danh ACTIVE và membership hoạt động. Không thay đổi snapshot đào tạo tổ chức.
