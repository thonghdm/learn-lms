# FL-20 — Báo cáo quản trị, audit và xuất CSV

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-27](../PROJECT_OVERVIEW.md#s-27), [S-36](../PROJECT_OVERVIEW.md#s-36). **Phát hiện** `RPT-01..03`, `RPT-05..06`, `RPT-08..10`, `RPT-14` ([Báo cáo kiểm toán FL-20](../FL-20-AUDIT-AND-IMPLEMENTATION-PLAN.md)).

## Điều kiện và kết quả

- **Đầu vào** Có quyền báo cáo/audit cho API tương ứng.
- **Đầu ra** Bảng/list và CSV phản ánh bộ lọc và quyền.

```mermaid
flowchart TD
  A["Bắt đầu"] --> B["Kiểm tra điều kiện"]
  B --> C{"Điều kiện phù hợp?"}
  C -->|Có| D["Thực hiện các bước ghi bên dưới"]
  S1["API summary và dữ liệu theo loại báo cáo"]
  S2["GET audit list và export"]
  S3["UI tải, lọc, refresh và xuất"]
  S4["Interceptor audit ghi cho hành động được cấu hình"]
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
| 1 | API summary và dữ liệu theo loại báo cáo | Kiểm bộ lọc, page và quyền. | `backend/src/admin/overview/admin-overview.controller.ts:13` |
| 2 | GET audit list và export | Kiểm quyền và lọc action/status/khoảng ngày. | `backend/src/audit/audit.controller.ts:11` |
| 3 | UI tải, lọc, refresh và xuất | Hiện lỗi hoặc kết quả rỗng theo dữ liệu. | `frontend/app/admin/audit-logs/page.tsx:158` |
| 4 | Interceptor audit ghi cho hành động được cấu hình | Kiểm lỗi ghi, thao tác thành công/thất bại theo nhánh. | `backend/src/app.module.ts:51` |

**Dữ liệu biên** Export ngày giờ, bộ lọc cũ, dữ liệu rỗng, phân trang.

## Trạng thái tải ở màn hình quản trị

Audit Log hủy yêu cầu cũ khi bộ lọc đổi và giữ các hàng trong lúc chờ. Báo cáo học tập hiển thị skeleton cho bộ lọc khóa và bài kiểm tra đang tải. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [ ] Đổi bộ lọc Audit Log liên tiếp và mở báo cáo học tập khi mạng chậm.

- [ ] **Lỗi audit và xuất CSV** — Mô phỏng timeout và mất mạng ở màn hình nhật ký. Kiểm tra thông báo dịch theo locale. Với xuất CSV thành công, kiểm tra tên tệp và dữ liệu giữ nguyên.

- [x] **Happy path** — Đối soát KPI/CSV với fixture (`fl20-reports-audit.e2e-spec.ts` trên PostgreSQL 16 cổng `55439`).
- [x] **Validation** — Ngày sai/rỗng/quá dài (`startDate > endDate`, `page=0`, `pageSize=5000`, `search > 200`, `status=BOGUS` trả `400`).
- [x] **Mất mạng hoặc timeout** — Timeout export `60s`, kiểm tra `text/csv` và `413` trên `/admin/audit-logs` + `ExportButton` (Playwright UI mock `fl20-reports-audit.spec.ts`).
- [x] **Phân quyền** — `@AcademicAccess()` + `resultScope` (`dashboard:view` + `managedOrgUnitIds` khác rỗng) trên toàn bộ 5 báo cáo và CSV; `pendingCertificates` tách khỏi cache chung.
- [x] **Thao tác lặp** — Nhấp export hai lần chỉ gửi 1 request (`fl20-reports-audit.spec.ts`).
- [x] **Dữ liệu cũ hoặc rỗng** — Hủy request cũ khi đổi bộ lọc; `0` lessons -> `IN_PROGRESS` (`FL-06`), bỏ `CANCELLED` khỏi `reports/progress`, xử lý tập rỗng + BOM.
- [x] **Ca đặc thù** — Kiểm dấu phẩy, ngoặc kép, newline, `vi`/`zh-TW`/`en`, formula injection (`=1+1`, `+1+1`, `-1+1`, `@SUM(1,2)`, `"  =1+1"`, `"\t=1+1"`), khử bí mật `metadataJson`/`errorMessage`, và `SITESETTINGS.RESET_DEFAULTS`.


## Giao diện Phase 4B

Chuyển `/admin` (Tổng quan), `/admin/audit-logs`, `/admin/email-logs` và `/admin/announcements` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa `TrainingKpiCards`, `OrgAndActivitySection`, `ResourceTelemetryCards` và bộ lọc thông báo.

- [x] Kiểm tra Light/Dark, desktop `1280px` & mobile `390px` và đa ngôn ngữ `vi`/`zh-TW`/`en` bằng Playwright UI mock (`fl20-reports-audit.spec.ts`); kiểm chứng trình duyệt full-stack với backend thật chưa thực hiện.

### Đối chiếu đăng ký và duyệt

Số yêu cầu chờ duyệt trên tổng quan được tính riêng theo phạm vi view sau khi đọc cache chung. Không có phạm vi thì trả 0. Thử hai người dùng khác phạm vi trên cùng khoảng thời gian. Xem [FL-03](FL-03-enrollment.md).

## Đối chiếu FL-06 ngày 15/12/2026

Khóa không bài có tiến độ 100% từng làm tăng KPI. Kiểm tra tổng hoàn thành và tỷ lệ theo đơn vị không tính khóa này vào tử số. Báo cáo giữ tỷ lệ cũ và hiển thị IN_PROGRESS. Xem [QA bài học](FL-06-lesson.md).
