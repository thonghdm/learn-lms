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

[Route workspace](../../frontend/app/organizations/%5Bid%5D/page.tsx) gắn khóa theo ID tổ chức và ID người dùng. [`OrganizationWorkspace`](../../frontend/components/organizations/OrganizationWorkspace.tsx) dựng các tab, bao gồm `PeoplePanel` và `SettingsPanel`. [`useOrganizationReports`](../../frontend/components/organizations/useOrganizationReports.ts) lọc quyền qua `hasReports`, giữ dữ liệu khi tải lại và khi lỗi, đồng thời quản lý hủy yêu cầu xuất CSV. [`OrganizationReportsTab`](../../frontend/components/organizations/OrganizationReportsTab.tsx) hiển thị tiến độ tải lại và lỗi.

## Checklist QA

- [ ] **B6** — Mở tab báo cáo và làm mới dữ liệu workspace trong khi quyền/module giữ nguyên. Trước đây báo cáo phụ thuộc cả object workspace và có thể kẹt ở skeleton khi lỗi. Giờ báo cáo dựa vào query và điều kiện bật gồm token, tab, workspace đúng, module reports và vai trò admin/manager. Kiểm tra làm mới workspace không phát sinh GET báo cáo, đổi bộ lọc có GET, lỗi ban đầu có nút thử lại và lỗi tải lại giữ bảng hiện có.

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

### Tải dữ liệu và thao tác

Trang danh sách tổ chức hủy request khi rời trang, khóa form tạo tổ chức trong lúc gửi và hiển thị `InlineLoading` khi tải lại. Trang chấp nhận lời mời dùng overlay chặn thao tác với `keepPendingOnSuccess` và cảnh báo kết quả chưa xác định khi timeout/mất mạng. Trang chứng chỉ tổ chức hủy dữ liệu cũ theo tham số và báo lỗi khi thiếu token. Trang workspace khóa theo từng thao tác (`useKeyedBusy` cho ghi danh/đánh dấu đã đọc/nhân sự, `useSafeMutation` cho giao học/AI coach/xuất CSV/nộp quiz có overlay chặn), tách `HttpResponseError` để giữ thông báo máy chủ, gắn `key` theo user ID để làm mới token không làm mất tab/form, và giữ báo cáo cũ khi lọc hoặc lỗi nền.

Điều kiện tái hiện lỗi cũ: đổi bộ lọc báo cáo hoặc thao tác workspace trong lúc request đang chạy, hoặc làm mới token NextAuth khi đang nhập form. Hành vi đúng: báo cáo không bị xóa sang skeleton, lỗi có thể retry, request cũ không ghi đè dữ liệu mới và chuyển chu kỳ sẽ xóa lỗi quiz cũ.

Checklist hồi quy:
- [ ] chấp nhận lời mời không tự retry sau timeout và hiển thị cảnh báo kết quả chưa xác định;
- [ ] lọc báo cáo giữ bảng cũ, hiển thị `InlineLoading` và nút thử lại khi lỗi;
- [ ] export CSV dùng `AbortSignal`, lấy tên tệp từ header và chỉ khóa nút xuất;
- [ ] assign khóa, đọc thông báo và khóa nhân sự dùng khóa độc lập theo hàng/tác vụ;
- [ ] lỗi xác nhận giữ hộp thoại mở và chuyển sang khóa học khác xóa lỗi quiz trước đó.

Tổng quan: [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Giao diện Phase 3

Trong mục đào tạo, thẻ khóa học từng chỉ đổi viền và nền. Kiểm tra bóng và độ nhấc 2px trước và sau khi chọn. Khi giảm chuyển động, giữ bóng và bỏ độ nhấc. Chạm thẻ ở 390px phải mở chi tiết mà không cần hover. Khi tải danh sách tổ chức gặp lỗi mạng, khôi phục kết nối rồi chọn thử lại. Danh sách phải xuất hiện và lỗi biến mất. Kiểm tra nút nhận lời mời có mã và nút in chứng chỉ đổi nền khi rê chuột.

Trước đây thẻ mở tổ chức chỉ đổi viền và tab chưa chọn thiếu nền hover. Rê chuột vào thẻ, tab và hàng thành viên. Thẻ đổi viền và bóng, chỉ nhấc 2px khi cho phép chuyển động. Tab và hàng đổi nền tại chỗ. Khi rời chuột, trạng thái chọn vẫn còn.

Danh sách, trang tham gia, không gian làm việc và chứng chỉ tổ chức dùng bảng màu v2, `PillTabsList`/`PillTabsTrigger`, `useLocale()` đầy đủ 3 ngôn ngữ (`vi`/`zh-TW`/`en`), chip hạn `CalendarClock`, KPI phẳng tách khỏi khung báo cáo và chỉ gắn `.interactive-card` cho thẻ bấm được ([FE Sync Checklist](../../DESIGN.md#19-fe-sync-checklist-bắt-buộc-chuẩn-đối-chiếu-từ-dashboard--courses)). Khi thu cửa sổ xuống 320px, nhãn ẩn của tab và bảng thành viên từng làm cả trang cuộn ngang. Giới hạn nhãn trong vùng cuộn tương ứng. Kiểm tra chuyển tab bằng bàn phím, cuộn riêng bảng thành viên và báo cáo, mở liên kết thiếu mã mời và in chứng chỉ.

## Hồi quy tương tác dùng chung

Từ danh sách tổ chức của người đã đăng nhập, kiểm tra InteractiveCard chứa một liên kết đến đúng workspace. Rê chuột để kiểm tra viền, bóng và mũi tên như danh mục. Dùng Tab và Enter để mở, bật giảm chuyển động để kiểm tra thẻ đứng yên. Xem [checklist FE](../FE_CHECKLIST.md) và [tổng quan](../PROJECT_OVERVIEW.md).

### Chân thẻ dạng lưới

Mở /organizations. Kiểm tra nhãn mở workspace. Cả thẻ vẫn là một liên kết, không lồng thêm liên kết. Trước đây chân thẻ thư viện và tổ chức có thêm icon đầu và thiếu gạch chân so với danh mục. Kiểm tra [CardFooterAction](../FE_CHECKLIST.md) canh phải, chỉ có mũi tên cuối, gạch chân khi hover và bỏ gạch chân khi rời chuột. Khi giảm chuyển động, mũi tên đứng yên.
