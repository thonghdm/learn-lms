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
  D --> S1["GET /admin/overview/summary (cache GLOBAL/UNITS/EMPTY + days)"]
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
| 1 | `GET /admin/overview/summary` | Tách cache theo khóa `GLOBAL:<days>`, `UNITS:<sorted-unique-orgUnitIds>:<days>`, `EMPTY:<days>` (TTL `30s`, tối đa `200` mục; các trường theo người xem như `pendingEnrollments`, `pendingCertificates`, thống kê `AssessmentAttempt` luôn tính riêng ngoài cache). `activeLearnersToday` & `activeUsersChart` tính từ `VideoProgress.updatedAt`, `AssessmentAttempt.submittedAt`, `HomeworkSubmissionAttempt.submittedAt` theo múi giờ `Asia/Ho_Chi_Minh` (giữ lưu trữ/API UTC; lưu ý hạn chế `VideoProgress.updatedAt` ở mục dưới), gắn `capabilities.viewOperationalTelemetry` và ẩn telemetry với non-SysAdmin. | `backend/src/admin/overview/admin-overview.service.ts` |
| 2 | `GET /admin/overview/reports/*` & `export.csv` | Kiểm `validateReportQuery(..., true)`, `resultScope` (`403`), trần CSV `10.000` dòng (`413`), ngưỡng ẩn danh `>= 5` (`satisfaction`), bổ sung `submittedAtBusiness` (`+07:00`) trong CSV. | `backend/src/admin/overview/report-data.service.ts`, `backend/src/admin/overview/report-csv.ts` |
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
- [x] **Phân quyền & cô lập cache** — `@AcademicAccess()` + `resultScope`; cache `summary` tách khóa `GLOBAL:<days>` / `UNITS:<sorted-unique-orgUnitIds>:<days>` / `EMPTY:<days>` (TTL `30s`, tối đa `200` mục); kiểm chéo Manager Cha/Con/Trùng lặp/Không đơn vị/`SysAdmin`; ẩn telemetry toàn cục với manager theo đơn vị.
- [x] **Hài lòng > 10.000 dòng & ẩn danh** — Cursor batching tìm đúng bản ghi ngoài cửa sổ 10.000, gộp theo `(courseId, surveyTemplateId)`, ngưỡng `>= 5` học viên ẩn danh riêng biệt, `413` khi vượt 10.000 dòng xuất CSV.
- [x] **Thao tác lặp & ca đặc thù** — Nhấp export hai lần chỉ gửi 1 request; khử bí mật lịch sử khi đọc `AuditLog` (`query` & `exportCsv`), kiểm ranh giới ngày nghiệp vụ `Asia/Ho_Chi_Minh` (`17:00:00.000Z` hôm trước đến trước `17:00:00.000Z` ngày đích; lưu trữ DB và API transport giữ UTC ISO-8601), formula injection, UTF-8 BOM, CRLF, tiếng Việt & tiếng Trung phồn thể.
- [x] **Full-stack trình duyệt với backend thật** — Đã kiểm chứng 6/6 kịch bản nghiệp vụ đầu-cuối trên Next.js + NestJS + PostgreSQL 16 (không mock API) qua `frontend/tests/fl20-fullstack-smoke.spec.ts` (2/2 specs PASS): (1) System Admin thấy operational telemetry và link `/admin/audit-logs`; (2) Scoped manager thấy KPI đúng phạm vi đơn vị và ẩn hoàn toàn telemetry / `failedLogins24h`; (3) Scoped manager xuất `progress.csv` thật qua BFF chỉ gồm học viên trong phạm vi; (4) System Admin làm mới dashboard và đối soát hoàn thành khớp nhau giữa tổng quan, bảng `progress` và tab `units`; (5) System Admin lọc `/admin/audit-logs` theo ngày nghiệp vụ `Asia/Ho_Chi_Minh`; (6) System Admin tải `audit-logs.csv` thật qua BFF có UTF-8 BOM, cột `Business Time (Asia/Ho_Chi_Minh)` và đúng dữ liệu lọc.
- [x] **Final Remediation (`D20-03`, `D20-07`, `D20-08`, `RPT-R11`, `RPT-R12`)** — Đã kiểm chứng di trú `20261226100000_audit_log_scope` không phá hủy dữ liệu, phân tách `AuditScope`, ẩn telemetry theo `capabilities.viewOperationalTelemetry`, biên ngày `Asia/Ho_Chi_Minh`, KPI `activeLearnersToday` từ hoạt động học tập thực, và vòng đời `AuditInterceptor` (`fl20-final-remediation.e2e-spec.ts` 6/6 PASS).


## Giao diện Phase 4B

Chuyển `/admin` (Tổng quan), `/admin/audit-logs`, `/admin/email-logs` và `/admin/announcements` sang Brand v2 (`data-brand="v2"`), bỏ `admin-console-theme`, chuẩn hóa `TrainingKpiCards`, `OrgAndActivitySection`, `ResourceTelemetryCards` và bộ lọc thông báo.

- [x] **Kiểm chứng UI mock (Light/Dark, responsive & đa ngôn ngữ)** — `frontend/tests/fl20-reports-audit.spec.ts` (5/5 PASS với API mock) phủ Light/Dark, desktop `1280px` & mobile `390px`, đa ngôn ngữ `vi`/`zh-TW`/`en`, cô lập bộ lọc theo tab, chặn nhấp đúp export và xử lý lỗi mạng/`403`/`413`/`500`.
- [x] **Kiểm chứng full-stack với backend thật** — `frontend/tests/fl20-fullstack-smoke.spec.ts` (2/2 specs PASS, không mock API) đã xác nhận cả 6 kịch bản nghiệp vụ đầu-cuối trên Next.js + NestJS + PostgreSQL 16.

### Đối chiếu đăng ký và duyệt

Số yêu cầu chờ duyệt và chứng chỉ chờ duyệt trên tổng quan được tính riêng theo phạm vi người xem sau khi đọc cache chung (`GLOBAL:<days>`, `UNITS:<sorted-unique-orgUnitIds>:<days>`, `EMPTY:<days>`). Không có phạm vi thì trả 0. Thử hai người dùng khác phạm vi trên cùng khoảng thời gian. Xem [FL-03](FL-03-enrollment.md).

## Đối chiếu FL-06 ngày 15/12/2026

Khóa không bài có tiến độ 100% từng làm tăng KPI. Kiểm tra tổng hoàn thành và tỷ lệ theo đơn vị không tính khóa này vào tử số. Báo cáo giữ tỷ lệ cũ và hiển thị IN_PROGRESS. Xem [QA bài học](FL-06-lesson.md).

## Hạn chế đã ghi nhận (theo dõi riêng)

- **Độ chính xác lịch sử của `activeUsersChart` từ `VideoProgress.updatedAt`:** `activeUsersChart` gộp `VideoProgress.updatedAt`, `AssessmentAttempt.submittedAt` và `HomeworkSubmissionAttempt.submittedAt`. Do `VideoProgress` có khóa duy nhất `@@unique([userId, lessonId])` và `ProgressService.updateVideoProgress` cập nhật ghi đè tại chỗ (`@updatedAt`), việc học viên học lặp lại cùng một bài ở ngày nghiệp vụ sau sẽ ghi đè mốc ngày cũ, có thể làm đếm thiếu người học hoạt động ở ngày/tuần/tháng trước đó nếu học viên không có hoạt động nào khác trong kỳ cũ (`AssessmentAttempt` và `HomeworkSubmissionAttempt` là bảng ghi nối thêm nên không bị ghi đè). FL-20 không mở thêm bảng nhật ký học tập mới; vấn đề này được tách làm hạng mục theo dõi riêng.

## Cải tiến UI Tổng quan & Bộ lọc Báo cáo học tập (`/admin`)

- **Biểu đồ người dùng hoạt động (`OrgAndActivitySection.tsx`):** Mặc định chọn kỳ **Theo tuần** (`week`), phụ đề `trendPeriod(period, rows.length)` cập nhật đúng theo số ngày/tuần/tháng đang xem, bỏ khung nền xám cao bằng chiều cao cột ở các cột `0` và đồng bộ bảng thống kê vai trò/đơn vị & Top đơn vị hoàn thành theo token Brand v2.
- **Tab & bộ lọc Báo cáo học tập (`LearningReportsPanel.tsx` & `report-filter-chips.ts`):**
  - Thanh tab cuộn ngang trên mobile (`overflow-x-auto` + `shrink-0 whitespace-nowrap`) tránh đè chữ ở `320–430px`.
  - Gom cụm bộ lọc thành 1 thanh công cụ gọn (`Tìm người học`, `SegmentedControl` Chế độ báo cáo ở tab Tiến độ, nút `Bộ lọc` kèm số bộ lọc đang bật và `ExportButton` `variant="outline"`).
  - Bộ lọc phụ đặt trong panel thu gọn trên desktop (`md:`) và `Sheet side="bottom"` có safe-area footer trên mobile (`< md`), kèm hàng chip xóa nhanh từng bộ lọc.
  - **Tái cấu trúc Wave 2 (chỉ đổi cấu trúc, không đổi hành vi):** Tách phần tạo `Map` nhãn, đếm bộ lọc phụ (`activeSecondaryCount`) và dựng chip đang bật (`activeChips`) từ `LearningReportsPanel.tsx` sang module thuần có kiểu `frontend/components/admin/overview/report-filter-chips.ts` (`projectReportFilters`, chỉ dùng `import type { ReportTab }`, không phụ thuộc React/mạng/state). `ReportContent` tiếp tục sở hữu toàn bộ state (`draft`/`filters`/`page`/`pageSize`), hooks, bản dịch, API query, xuất CSV và DOM. Giữ nguyên thứ tự chip, fallback raw ID và khác biệt tab `satisfaction` (hiện chip `courseId` nhưng loại `courseId` khỏi `activeSecondaryCount`). Đối soát bằng probe 25.920 tổ hợp (`EQUIVALENCE_CHECKS_PASSED=25920`), `fl20-reports-audit.spec.ts` (8/8 PASS), `fl20-fullstack-smoke.spec.ts` (2/2 PASS) và PG16 FL-20 E2E (23/23 PASS). Xem [báo cáo Wave 2](../refactoring/wave-2.md).
- **Checklist QA:**
  - [ ] Mở `/admin` ở desktop và `360px` mobile: `Người dùng hoạt động` mặc định `Theo tuần` với phụ đề `8 tuần gần nhất`; các tab `Báo cáo học tập` không đè chữ; thanh công cụ 1 dòng + mở panel/sheet bộ lọc và xóa từng chip hoạt động bình thường.

## Gate 5 — Kiểm tra hồi quy

Ngày Việt Nam tính theo Asia/Ho_Chi_Minh. Biểu đồ đếm người riêng biệt theo đơn vị lúc phát sinh, kiểm tra quyền hiện tại. Nhân sự theo đơn vị hiện tại. Dữ liệu trước nâng cấp có thể thiếu và không rõ đơn vị. Kiểm tra chuyển đơn vị, xem lại qua nửa đêm, CSV 10.000 và 10.001 dòng, thu hồi quyền khi xuất. [Tổng quan](../PROJECT_OVERVIEW.md)

### Rà soát cuối Gate 5

Biểu đồ cũ thiếu cảnh báo về dữ liệu lịch sử. Kiểm tra tiêu đề và chú thích ở vi, en, zh-TW với khóa lets-learn-admin-locale. Hoạt động chưa rõ đơn vị chỉ tính toàn cục. Tài khoản hoặc thành viên ngừng hoạt động bị loại kể cả khỏi số liệu quá khứ. Kiểm tra CSV lượt xem khi dữ liệu thay đổi giữa đếm và đọc, và khi quản lý mất quyền trước khi trả tệp.

## Tái cấu trúc Wave 3 — Tuần tự hóa CSV thuần (chỉ đổi cấu trúc, không đổi hành vi)

- Tách `serializeReportCsv`, `ReportCsvRowLimitError` và hằng số `REPORT_CSV_MAX_ROWS = 10_000` từ `backend/src/admin/overview/report-data.service.ts` sang module thuần `backend/src/admin/overview/report-csv.ts` (không phụ thuộc NestJS/Prisma/I/O, tái sử dụng `csvCell` và `formatBusinessDateTime`).
- `report-data.service.ts` giữ nguyên facade tương thích (`reportCsv`, `REPORT_CSV_MAX_ROWS`) cho `ReportDataService`, `AdminLogsService` và `TeamCenterController`, giữ nguyên toàn bộ kiểm tra quyền, `RepeatableRead` (`30_000 ms`), thông báo `413` theo từng caller và bảo vệ CSV Formula Injection.
- Kiểm chứng: `gate5.spec.ts` B01–B07 (`9/9`), equivalence probe byte-level + SHA-256 `10.000` dòng, PG16 FL-20 E2E (`23/23`), mocked Playwright (`8/8`), live full-stack Playwright (`2/2`). Xem [báo cáo Wave 3](../refactoring/wave-3.md).

## Tái cấu trúc Release B · Wave B1 — Hợp nhất hằng số múi giờ `BUSINESS_TIMEZONE`

1. **Vị trí cũ:** Chuỗi `'Asia/Ho_Chi_Minh'` lặp lại ở `backend/src/admin/overview/admin-overview.service.ts` (L324, L824 cho `activityCoverage.timezone` và L456, L458, L459, L669 trong raw SQL) và `backend/src/audit/audit.service.ts` (L348 cho tiêu đề cột CSV).
2. **Vị trí mới:** Tái sử dụng `BUSINESS_TIMEZONE` từ `backend/src/common/business-timezone.ts`.
3. **Trách nhiệm di chuyển:** Không tách module mới; chỉ thay 3 chuỗi literal TypeScript (`admin-overview.service.ts` L324/L824 và `audit.service.ts` L348) sang hằng số dùng chung `BUSINESS_TIMEZONE`.
4. **Hằng số dùng chung:** `BUSINESS_TIMEZONE = 'Asia/Ho_Chi_Minh'` (`backend/src/common/business-timezone.ts`).
5. **Hành vi runtime bảo toàn:** Giữ nguyên biên ngày `16:59:59.999Z` / `17:00:00.000Z`, lưu trữ UTC, định dạng CSV `Business Time (Asia/Ho_Chi_Minh)` / `submittedAtBusiness` (`+07:00`), và giữ nguyên `4` chuỗi `'Asia/Ho_Chi_Minh'` trong `Prisma.sql`/`$queryRaw` tại `admin-overview.service.ts` để không đổi tham số hóa SQL.
6. **Hợp đồng bảo mật & cô lập:** Bảo toàn `AuditScope`, ẩn telemetry theo `capabilities.viewOperationalTelemetry`, `resultScope`, và ngưỡng ẩn danh `< 5`.
7. **Bằng chứng hồi quy:** `business-timezone.spec.ts` (`7/7` PASS), `gate5.spec.ts` PASS, PG16 E2E (`fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation`, `audit-logs` PASS), `fl20-reports-audit.spec.ts` (`8/8` PASS), `fl20-fullstack-smoke.spec.ts` (`2/2` PASS).
8. **Hạn chế còn lại:** `4` chuỗi `'Asia/Ho_Chi_Minh'` nằm trong raw SQL tại `admin-overview.service.ts` được giữ nguyên có chủ đích cho đến khi có seam bảo toàn SQL riêng. Xem [Báo cáo Wave B1](../refactoring/release-b/wave-B1.md).


## Tái cấu trúc Release B · Wave B2C — Tách thanh lọc và bảng kết quả báo cáo (`LearningReportsPanel`)

- **Phạm vi cấu trúc:** Tách phần điều khiển lọc/chip/sheet di động và phần hiển thị kết quả/phân trang/thông báo ẩn danh từ `frontend/components/admin/overview/LearningReportsPanel.tsx` (`651 → 223` LOC) sang [`ReportFilterBar.tsx`](../../frontend/components/admin/overview/ReportFilterBar.tsx) (`397` LOC), [`ReportResultsTable.tsx`](../../frontend/components/admin/overview/ReportResultsTable.tsx) (`158` LOC) và unit test `ReportResultsTable.test.ts` (`26` LOC).
- **Hành vi được bảo toàn:** Giữ nguyên trạng thái `draft` vs `filters`, danh sách trường lọc hợp lệ theo từng tab (`allowedFilterKeys`), ẩn cột `chapterTitle` ở chế độ khóa (`getVisibleReportColumns`), biểu ngữ ẩn danh tab hài lòng (`anonymousSuppressed`), `ExportButton` CSV và trạng thái lỗi/tải lại `EnterpriseState`. Xem [Báo cáo Wave B2B–B2E](../refactoring/release-b/wave-B2B-B2E.md) · [Tổng quan](../PROJECT_OVERVIEW.md).

## Tái cấu trúc Release B · Wave B5 — Tách gom nhóm ẩn danh báo cáo hài lòng (`ReportDataService`)

- **Phạm vi cấu trúc:** Tách logic gom nhóm ẩn danh, ẩn thống kê và tìm kiếm an toàn từ `backend/src/admin/overview/report-data.service.ts` (`1.051 → 862` LOC) sang [`satisfaction-cohort-grouping.ts`](../../backend/src/admin/overview/satisfaction-cohort-grouping.ts) (`272` LOC) kèm `satisfaction-cohort-grouping.spec.ts` (`210` LOC), đồng thời hợp nhất vòng lặp cursor pagination thành `fetchCursorBatches`.
- **Hành vi được bảo toàn:** Giữ nguyên giao dịch `RepeatableRead`, giới hạn CSV `10.000` dòng (`413`), `Cache-Control: private, no-store`, ngưỡng ẩn danh `5` và kiểm chứng `fl20-reports-audit`, `fl20-remediation-round2`, `fl20-final-remediation` (`3/3` suite, `23/23` test PASS). Xem [Báo cáo Wave B5–B6](../refactoring/release-b/wave-B5-B6.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
