# FL-20 — Báo cáo quản trị, audit và xuất CSV

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

**Màn hình** [S-27](../PROJECT_OVERVIEW.md#s-27), [S-36](../PROJECT_OVERVIEW.md#s-36). **Phát hiện** `RPT-01..03`, `RPT-05..06`, `RPT-08..10`, `RPT-14` ([Báo cáo kiểm toán FL-20](../FL-20-AUDIT-AND-IMPLEMENTATION-PLAN.md)).

## Điều kiện và kết quả

- **Đầu vào** Có quyền báo cáo/audit cho API tương ứng.
- **Đầu ra** Bảng/list và CSV phản ánh bộ lọc và quyền.

```mermaid
flowchart TD
  A["Truy cập /admin hoặc /admin/audit-logs"] --> B["JwtAuthGuard + PermissionsGuard + @AcademicAccess"]
  B --> C{"Đạt quyền & phạm vi?"}
  C -->|Không| E["401 / 403 Forbidden (giữ Cache-Control: private, no-store)"]
  C -->|Có| D["Nhánh đọc dữ liệu / xuất CSV"]
  D --> S1["GET /admin/overview/summary (cache tách theo scope + days)"]
  D --> S2["GET /admin/overview/reports/* & export.csv (validateReportQuery + resultScope)"]
  D --> S3["GET /admin/audit-logs & export.csv (khử bí mật khi đọc, giới hạn 5.000 dòng)"]
  S1 --> UI["UI Admin: ẩn telemetry nếu !viewOperationalTelemetry, định dạng Asia/Ho_Chi_Minh"]
  S2 --> UI
  S3 --> UI
  W["Mutation /admin/* (POST/PUT/PATCH/DELETE) qua Guard (trước Interceptor)"] --> P["ValidationPipe (sau khi vào AuditInterceptor) & Controller/Service"]
  P --> S4["AuditInterceptor ghi AuditLog (SUCCESS/FAILED, AuditScope, khử bí mật)"]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | `GET /admin/overview/summary` | Tách cache theo phạm vi (`GLOBAL` / `SCOPED` / `EMPTY`) + `days`, `activeLearnersToday` tính từ hoạt động học tập thực (`VideoProgress`, `AssessmentAttempt`, `HomeworkSubmissionAttempt`) theo múi giờ `Asia/Ho_Chi_Minh`, gắn `capabilities.viewOperationalTelemetry` và ẩn telemetry với non-SysAdmin. | `backend/src/admin/overview/admin-overview.service.ts` |
| 2 | `GET /admin/overview/reports/*` & `export.csv` | Kiểm `validateReportQuery(..., true)`, `resultScope` (`403`), trần CSV `10.000` dòng (`413`), ngưỡng ẩn danh `>= 5` (`satisfaction`), bổ sung `submittedAtBusiness` (`+07:00`) trong CSV. | `backend/src/admin/overview/report-data.service.ts` |
| 3 | `GET /admin/audit-logs` & `export.csv` | Kiểm `audit_log:view` + `AuditScope` (`SysAdmin` xem toàn bộ kể cả `NULL`; Auditor học thuật chỉ xem `ACADEMIC`), biên ngày `Asia/Ho_Chi_Minh` (`400` nếu sai/đảo), khử bí mật khi ghi và đọc, trần CSV `5.000` dòng (`413`), cột `Business Time (Asia/Ho_Chi_Minh)`. | `backend/src/audit/audit.service.ts` |
| 4 | UI `/admin` & `/admin/audit-logs` | Hủy request cũ khi đổi bộ lọc, bỏ filter không tương thích khi chuyển tab, ẩn `ResourceTelemetryCards` & `failedLogins24h` khi `!viewOperationalTelemetry`, hiển thị giờ `Asia/Ho_Chi_Minh`, chặn nhấp đúp export, kiểm `text/csv`. | `frontend/app/admin/page.tsx`, `frontend/components/admin/overview/TrainingKpiCards.tsx`, `frontend/app/admin/audit-logs/page.tsx` |
| 5 | `AuditInterceptor` | Guard (`JwtAuthGuard`, `PermissionsGuard`) chạy **trước** `AuditInterceptor` (`401`/`403` từ guard không vào interceptor); `ValidationPipe` chạy **sau** khi đã vào interceptor nên `400` DTO sau xác thực/phân quyền và lỗi service đều được ghi `FAILED`. | `backend/src/audit/audit.interceptor.ts` |

**Dữ liệu biên** Export ngày giờ, bộ lọc cũ, dữ liệu rỗng, phân trang.

## Trạng thái tải ở màn hình quản trị

Audit Log hủy yêu cầu cũ khi bộ lọc đổi và giữ các hàng trong lúc chờ. Báo cáo học tập hiển thị skeleton cho bộ lọc khóa và bài kiểm tra đang tải. [Trạng thái tải và lỗi dùng chung ở frontend](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Checklist QA

- [x] **Đổi bộ lọc & chuyển tab** — Hủy request cũ khi đổi bộ lọc liên tiếp ở Audit Log; `LearningReportsPanel` chỉ gửi tham số hợp lệ theo từng tab (`fl20-reports-audit.spec.ts`, API mock).
- [x] **Lỗi audit và xuất CSV** — Kiểm mất mạng, `403`, `413`, `500`, ngày đảo ngược, non-CSV content-type, tên tệp `Content-Disposition` và thông báo lỗi theo locale (`fl20-reports-audit.spec.ts`, API mock).
- [x] **Happy path & đối soát Round 2** — Đối soát KPI tổng quan, `reports/progress`, `reports/units` và CSV với ma trận hoàn thành chuẩn hóa `VideoProgress` (`fl20-reports-audit.e2e-spec.ts`, `fl20-remediation-round2.e2e-spec.ts`, `unit-tree-report.verify.cjs` 6/6, `team-reports.verify.cjs` 7/7, `course-gates-completion.verify.cjs` 9/9 trên PostgreSQL 16 cổng `55439`).
- [x] **Validation** — Từ chối filter chéo loại báo cáo (`progress?status=PASS`, `assessments?status=COMPLETED`, `units?status=COMPLETED`, `repeat-views?mode=chapter`, `satisfaction?minViews=2` -> `400` cả list & CSV) và ngày lịch sai (`2026-02-31` -> `400`).
- [x] **Phân quyền & cô lập cache** — `@AcademicAccess()` + `resultScope`; cache `summary` tách khóa `GLOBAL`/`SCOPED`/`EMPTY` + `days`; kiểm chéo Manager Cha/Con/Trùng lặp/Không đơn vị/`SysAdmin`; ẩn telemetry toàn cục với manager theo đơn vị.
- [x] **Hài lòng > 10.000 dòng & ẩn danh** — Cursor batching tìm đúng bản ghi ngoài cửa sổ 10.000, gộp theo `(courseId, surveyTemplateId)`, ngưỡng `>= 5` học viên ẩn danh riêng biệt, `413` khi vượt 10.000 dòng xuất CSV.
- [x] **Thao tác lặp & ca đặc thù** — Nhấp export hai lần chỉ gửi 1 request; khử bí mật lịch sử khi đọc `AuditLog` (`query` & `exportCsv`), kiểm ranh giới `00:00:00Z` UTC, formula injection, UTF-8 BOM, CRLF, tiếng Việt & tiếng Trung phồn thể.
- [x] **Full-stack trình duyệt với backend thật** — Đã kiểm chứng 6/6 kịch bản trên Next.js + NestJS + PostgreSQL 16 (không mock API) qua `frontend/tests/fl20-fullstack-smoke.spec.ts` (2/2 PASS).
- [x] **Final Remediation (`D20-03`, `D20-07`, `D20-08`, `RPT-R11`, `RPT-R12`)** — Đã kiểm chứng di trú `20261226100000_audit_log_scope` không phá hủy dữ liệu, phân tách `AuditScope`, ẩn telemetry theo `capabilities.viewOperationalTelemetry`, biên ngày `Asia/Ho_Chi_Minh`, KPI `activeLearnersToday` từ hoạt động học tập thực, và vòng đời `AuditInterceptor` (`fl20-final-remediation.e2e-spec.ts` 6/6 PASS).


## Giao diện Phase 4B

Chuyển `/admin` (Tổng quan), `/admin/audit-logs`, `/admin/email-logs` và `/admin/announcements` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa `TrainingKpiCards`, `OrgAndActivitySection`, `ResourceTelemetryCards` và bộ lọc thông báo.

- [x] Kiểm tra Light/Dark, desktop `1280px` & mobile `390px` và đa ngôn ngữ `vi`/`zh-TW`/`en` bằng Playwright UI mock (`fl20-reports-audit.spec.ts`); kiểm chứng trình duyệt full-stack với backend thật chưa thực hiện.

### Đối chiếu đăng ký và duyệt

Số yêu cầu chờ duyệt trên tổng quan được tính riêng theo phạm vi view sau khi đọc cache chung. Không có phạm vi thì trả 0. Thử hai người dùng khác phạm vi trên cùng khoảng thời gian. Xem [FL-03](FL-03-enrollment.md).

## Đối chiếu FL-06 ngày 15/12/2026

Khóa không bài có tiến độ 100% từng làm tăng KPI. Kiểm tra tổng hoàn thành và tỷ lệ theo đơn vị không tính khóa này vào tử số. Báo cáo giữ tỷ lệ cũ và hiển thị IN_PROGRESS. Xem [QA bài học](FL-06-lesson.md).
