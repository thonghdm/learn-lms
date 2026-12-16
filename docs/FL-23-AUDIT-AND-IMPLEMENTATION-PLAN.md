# FL-23 · Team Center

Base fix/fl-20-admin-reports-audit-csv @ 8783b6ecff2045ef75e3ae2e78c472375882177c → fix/fl-23-team-center-reports. Node 24.24.0 (.nvmrc 24), pnpm 10.28.2.

## Kiến trúc và ma trận trước sửa

Trang /team-center dùng NextAuth, BFF và JWT. Đường dẫn dưới đây tương đối với /team-center. M là người dùng và membership Academic active, quản ít nhất một đơn vị active. P là thành viên Academic active được phân công coi buổi. Quyền Console và System Admin không thay thế M hoặc P.

|Thao tác|Điều kiện và dữ liệu|
|---|---|
|GET scope|JWT, vào trang nếu M hoặc P có buổi chưa hủy|
|GET filters|M, đơn vị quản lý và khóa Academic PUBLISHED|
|GET reports/units và /export.csv|M, orgUnitId gồm con, courseId, search nhân viên, cây không phân trang, CSV thêm dòng trực thuộc và locale|
|GET reports/repeat-views và /export.csv|M, orgUnitId, courseId, search, enrollmentType, minViews, page/pageSize cho JSON|
|GET reports/satisfaction và /export.csv|M, orgUnitId, courseId, search, enrollmentType, page/pageSize cho JSON, kiểm tra ẩn danh trước phân trang|
|GET certificates và certificates/:id/preview|M, đơn vị hiện tại trong phạm vi, danh sách lọc nguồn, trạng thái, đơn vị, tìm kiếm và phân trang|
|POST certificates/:id/approve|M kiểm tra lại trong transaction, không tự duyệt, nhân viên hợp lệ, PENDING và điều kiện cấp theo nguồn|
|POST certificates/:id/reject|M, kiểm tra lại phạm vi, không tự duyệt, nhân viên hợp lệ và PENDING|
|GET attendance/sessions|Thành viên Academic, chỉ buổi được giao, API có thể gồm buổi hủy|
|GET attendance/sessions/:id/{qr,proctor-signature,roster}|P, kiểm tra buổi theo FL-25|
|POST attendance/sessions/:id/{start-checkin,start-checkout,close,proctor-signature}, PATCH .../:id/roster/:userId và /cancel|P và điều kiện trạng thái FL-25|

TeamScopeService dùng CTE đệ quy gộp gốc, chặn chu kỳ, SELECT DISTINCT, dừng tại đơn vị inactive. TeamManagerGuard kiểm tra từng request. Không suy ngược lịch sử từ User.orgUnitId. Dashboard chỉ có units, repeat-views, satisfaction. Hai báo cáo cuối dùng ReportDataService strict như FL-20. Admin units tìm tên/mã đơn vị và xuất phẳng, Team tìm nhân viên và xuất cây. Progress và assessments chỉ có ở Admin. Không có lọc ngày Team. Poll điểm danh 30 giây bằng usePolling. Chứng chỉ dùng CertificatesAdminService, khóa hàng, audit ACADEMIC, không thấy gửi thông báo trong review.

## Phạm vi kiểm tra

Đọc đối chiếu AGENTS, PRODUCT, DESIGN, tổng quan, BUGS, kế hoạch FL-20, FL-01/03/04/06/08/10/12/15/19/20/23/25 và schema Prisma. Kiểm tra trọng tâm backend/src/team-center, admin/overview (DTO, report-data, unit-tree-report, course-progress-batch), admin/certificates/certificates-admin, attendance/attendance-access, org-units, training-policy, frontend/app/team-center, components/team-center, hooks/useAsyncResource, usePolling, useAsyncLifecycle, lib/team-center, api, api-error, business-timezone, blob-utils, locale, OverviewPrimitives và route BFF. Đã quét các phụ thuộc RBAC, audit, review-scope, result-scope và i18n, chưa rà từng dòng mọi phụ thuộc. Bằng chứng kiểm thử trong backend/test/team-*.verify.cjs, unit-tree-report, course-gates-completion, ba suite fl20 và frontend/tests/fl23-team-center.spec.ts.

Skill lms-business-rules cho hoàn thành, quyền và ẩn danh, permission-and-leak-audit cho guard và phạm vi, seed-and-fixtures cho giá trị độc lập, tdd cho ca hồi quy, impeccable cho tab và bố cục, code-review cho hai lượt soát tiêu chuẩn và đặc tả.

## Kết quả theo ứng viên

Dòng tham chiếu ở baseline, tên tệp rút gọn theo thư mục trên. ALREADY CORRECT chỉ mô tả logic đã đối chiếu, không có nghĩa mọi tổ hợp đã chạy.

|TC|Mức|Phân loại|Bằng chứng, ảnh hưởng và xử lý|
|---|---|---|---|
|01|P1|ALREADY CORRECT|team-scope.service.ts:105–118, team-center-shell.tsx:25–54, team-manager.guard.ts:17. M và P tách biệt. Chứng chỉ có bước kiểm tra riêng.|
|02|P1|PARTIALLY CONFIRMED|team-scope.service.ts:38–56, unit-tree-report.service.ts:100–116. Gộp đúng cây hợp lệ. Chu kỳ không treo nhưng thành phần không có gốc có thể bị bỏ khỏi cây. Không tự tạo gốc.|
|03|P1|ALREADY CORRECT|unit-tree-report.service.ts:119–170, report-data.service.ts:168–185. Đổi User.orgUnitId thay phạm vi khi truy vấn lại, giữ kết quả học.|
|04|P1|CONFIRMED DEFECT|use-team-resource.ts:11–18, page.tsx:44. Giữ dữ liệu cả khi 403. Loại snapshot khi 401/403/404, kiểm tra scope định kỳ và dựng lại khi ID hoặc quyền tab đổi.|
|05|P1|PARTIALLY CONFIRMED|team-center.controller.ts:81–133, report-data.service.ts:737–790. Khớp khi so cùng tập ID. Khác ngữ nghĩa search và dạng CSV units. Chưa có quyết định hợp nhất.|
|06|P1|ALREADY CORRECT|course-progress-batch.service.ts:164–185. Dùng computeCourseProgress, bài học thực tế, bài tập bắt buộc đã duyệt khi bật, bài thi bắt buộc đã đạt. Không tính khóa không bài hoặc enrollment hủy.|
|07|P1|ALREADY CORRECT|report-data.service.ts:584–602,664–726. Set theo cohort khóa/mẫu sau lọc, ngưỡng 5 người ẩn danh riêng biệt. Che định danh và thời gian, dùng cùng tập dòng cho CSV.|
|08|P1|CONFIRMED DEFECT|unit-tree-report.service.ts:271–335, team-center.controller.ts:81–118, team-shared.tsx:155–186. Cây xuất không giới hạn, thiếu no-store, xuất lệch bộ lọc. Đếm cả dòng trực thuộc, 413 khi vượt, khóa khi debounce/tải/lỗi, kiểm MIME và tên, bỏ paging, timeout 60 giây như FL-20.|
|09|P1|PARTIALLY CONFIRMED|certificates-admin.service.ts:318–470 đã khóa và tái kiểm tra. team-certificate-dialog.tsx:52–98 có thể giữ preview lỗi. Kiểm tra lại định kỳ, chặn duyệt khi lỗi nền, đóng khi POST 403/404, GET lại khi 409 hoặc kết quả không chắc chắn.|
|10|P2|CONFIRMED DEFECT|unit-tree-report.service.ts:147–168,281–308, locales/en.ts:552. Nhãn bắt buộc dễ hiểu nhầm. Đổi nhãn ba ngôn ngữ và CSV thành ghi danh đang hoạt động.|
|11|P2|PARTIALLY CONFIRMED|team-attendance-panel.tsx:31–45, usePolling.ts:22–48. Đã dừng khi ẩn, nhưng có thể ngắt request chậm. Bỏ qua tick khi đang tải. Giữ múi giờ tổ chức của FL-25.|
|12|P2|PARTIALLY CONFIRMED|useAsyncResource.ts:47–84 hủy và chặn kết quả cũ. Cửa sổ debounce xuất dữ liệu lệch đã xử lý ở TC-08.|
|13|P2|CONFIRMED DEFECT|team-center.dto.ts:10–16. DTO riêng bỏ qua bộ lọc không tương thích và search dài. Dùng chung TeamReportQueryDto và validateReportQuery strict. Ngày ngoài DTO bị whitelist loại bỏ.|
|14|P2|CONFIRMED DEFECT|team-manager.guard.ts:17–26. Đọc gốc lần nữa dù downstream chỉ dùng ID. Bỏ truy vấn thừa. Cây và satisfaction vẫn dựng trong bộ nhớ.|
|15|P2|CONFIRMED DEFECT|team-satisfaction-tab.tsx:140, team-certificates-panel.tsx:48, team-certificate-dialog.tsx:57. Browser có thể lệch ngày. Dùng BUSINESS_TIMEZONE, giữ API UTC.|
|16|P2|ALREADY CORRECT|page.tsx:23–30. Khóa theo user ID, giữ trạng thái nếu chỉ thay token và quyền không đổi.|
|17|P3|NOT REPRODUCIBLE|team-shared.tsx:207–240, team-unit-tree-table.tsx:18–35. Không thấy tràn trang ở các kích thước thử.|
|18|P3|CONFIRMED DEFECT|team-dashboard-panel.tsx:55, team-unit-tree-table.tsx:36–45. Skeleton sáu cột, bảng tám. Đã đồng bộ.|

## Mẫu số KPI

- Scope đếm đơn vị duy nhất, nhân viên active có membership Academic active ở đơn vị hiện tại, buổi chưa hủy được giao. Không áp dụng bộ lọc báo cáo cho tiêu đề.
- Units đếm người duy nhất sau lọc cây và tìm nhân viên. Lọc khóa chỉ giới hạn lượt ACTIVE của khóa PUBLISHED. Hoàn thành là số lượt đủ điều kiện, còn lại bằng tổng trừ hoàn thành. Quá hạn là chưa hoàn thành và dueAt trước thời điểm tính. Tỷ lệ bằng 100 nhân số hoàn thành chia tổng lượt. Tiến độ trung bình bằng tổng phần trăm tiến độ chia tổng lượt. Làm tròn nguyên, mẫu rỗng trả 0. Gộp trên người duy nhất trước khi tính, không cộng dòng cha và con. 145/200 hiển thị 73%.
- Repeat views đếm dòng VideoProgress đạt minViews (mặc định 2) và cộng viewCount, rỗng bằng 0. watchTime là giây theo dòng. Không suy ra tỷ lệ đạt.
- Satisfaction tính trên dòng được phép hiển thị. Rating trung bình trên dòng có rating, làm tròn hai chữ số. NPS bằng 100 nhân hiệu số promoter và detractor chia số dòng phân loại, làm tròn nguyên. Mẫu rỗng trả 0, chỉ có dữ liệu bị ẩn trả null. Tổng phản hồi đếm dòng nhìn thấy. Số chứng chỉ theo trạng thái đếm chứng chỉ trong phạm vi. Không có KPI tỷ lệ hoàn thành theo người, tỷ lệ đạt theo lượt thi hay người thi trên ba tab này.
- Ngày báo cáo dùng Asia/Ho_Chi_Minh. Mốc 17:00 UTC là đầu ngày kế tiếp, không đổi theo locale. CSV satisfaction giữ UTC và thêm submittedAtBusiness. CSV cây và lượt xem không có cột ngày.

## Kiểm chứng và giới hạn

PostgreSQL 16 Docker riêng, 127.0.0.1:55439, schema e2e ngẫu nhiên. Không dùng 5432. Trước sửa team-reports 7/7, unit-tree 6/6, course-gates 9/9. Fixture chứng chỉ cũ thiếu phiên và header nội bộ (403), fixture scope gọi update sai chữ ký. Cập nhật fixture, giữ nguyên guard. Thử ngày cấp tương lai nhận đúng 409, dùng ngày quá khứ để kiểm duyệt thành công.

|Lệnh|Kết quả|
|---|---|
|pnpm --filter lets-learn build|PASS|
|pnpm --filter lets-learn-web-frontend build|PASS|
|pnpm exec tsc --noEmit (từng thư mục backend và frontend)|PASS cả hai|
|node test/team-scope.verify.cjs (backend)|PASS 5 nhóm, mock actor admin cho kiểm tra chu kỳ|
|node test/team-reports.verify.cjs (backend)|PASS 10 nhóm|
|node test/team-certificates.verify.cjs (backend)|PASS, 200/409 đồng thời, đúng một audit ACADEMIC, chuyển ra ngoài phạm vi trả 403|
|node test/unit-tree-report.verify.cjs (backend)|PASS 6, 8 truy vấn trên fixture|
|node test/course-gates-completion.verify.cjs (backend)|PASS 9|
|pnpm test:e2e fl20 --runInBand --testTimeout=180000 (backend)|PASS 15/15. Lần đầu không thêm timeout đọc trúng mã đang thay đổi và lỗi biên dịch|
|LMS_TEST_WEB_URL=http://127.0.0.1:3230 pnpm exec playwright test tests/fl23-team-center.spec.ts --workers=1 --reporter=line (frontend)|PASS 4/4 Chromium, giả lập BFF và phiên|
|pnpm exec eslint app/team-center/page.tsx components/team-center hooks/useAsyncResource.ts lib/team-center.ts lib/i18n/locales tests/fl23-team-center.spec.ts (frontend)|PASS|
|pnpm --filter lets-learn-web-frontend lint|FAIL hai lỗi refs ở CreateLessonModal:118, EditLessonModal:125 và bốn cảnh báo ngoài phạm vi|
|pnpm exec eslint src/team-center/team-center.controller.ts src/team-center/team-center.dto.ts src/team-center/team-manager.guard.ts src/admin/overview/report-data.service.ts src/admin/overview/unit-tree-report.service.ts test/team-reports.verify.cjs test/team-certificates.verify.cjs test/team-scope.verify.cjs (backend)|FAIL 128 lỗi. ESLint.lintText so git show 8783b6e theo rule và dòng nguồn có 135 lỗi nền, không thấy dòng lỗi mới. Prettier và no-require-imports.|

Fixture rút gọn NORTH/T031 và SOUTH/T038 có bảy người và bảy lượt. Giao thêm T031 và T038 cho quản lý NORTH cho hai gốc hiệu lực, tổng vẫn bảy. So khớp cây trực tiếp với Admin và JSON hai báo cáo còn lại với dịch vụ FL-20 cùng bộ ID. Khi gỡ T038 rồi chuyển người học bằng cập nhật User.orgUnitId, tổng NORTH và SOUTH lần lượt 5 và 2, CSV xem lại chỉ còn tên người chuyển ở SOUTH. Giữ ID ghi danh, 50% trước và sau, học tiếp đạt hoàn thành với bài thi bắt buộc đã qua. Đây là kiểm tra trạng thái sau điều chuyển, không kiểm tra tác vụ hẹn giờ FL-15. Bốn người ẩn danh bị ẩn, năm được hiển thị đã che thông tin. Kiểm tra biên CSV dùng cây giả lập 10.000/10.001 dòng và mock count cho repeat views. Không thử tạo 10.001 phản hồi thật.

Smoke HTTP thật dùng Next production 127.0.0.1:3231, BACKEND_INTERNAL_URL trỏ Nest 127.0.0.1:3232 và khóa nội bộ tạm. Chạy hai harness team-reports và team-certificates qua node - với địa chỉ listen và fetch đổi trong bộ nhớ sang /api/bff, thêm Origin cho POST. Cả hai PASS. Phiên JWT do fixture ký, chưa kiểm chứng đăng nhập qua UI thật. Playwright kiểm tra 360/390/768/1280 sáng tối, phím mũi tên, lọc trễ, nhấp đôi CSV, 403 ba locale, 500 giữ dữ liệu, mất tab quản lý, poll ẩn/hiện, 409 rồi 403 preview và ngày đầu năm.

## Đánh giá trước tích hợp

- Standards. Bổ sung tổng quan và luồng, gom điều kiện debounce trong TeamExport. Không đổi schema, quyền Admin hoặc Organizations.
- Spec. Bổ sung tái kiểm tra preview kể cả khi tập đơn vị không đổi và kiểm thử lỗi ba locale. Còn khoảng trễ đến lần đọc tiếp theo. Tab ẩn ngừng polling. Không đảm bảo thu hồi tức thời khi mất mạng. Thay đổi tập đơn vị đặt lại cả tab và bộ lọc.
- Cần chủ sản phẩm quyết định nếu muốn đổi cách tìm units, biểu diễn cây không gốc do dữ liệu hỏng, hoặc quy thuộc lịch sử. Không giả định quyền mới. Chưa kiểm chứng toàn bộ tổ hợp RBAC, đổi tài khoản và refresh token thật, tất cả tổ hợp homework/assessment theo từng tab, thiết bị thật, mọi lỗi timeout, CSV sát ngưỡng với dữ liệu thật và thông báo ngoài transaction.
- Khuyến nghị review trước khi merge vì lint chưa sạch và còn ca chưa kiểm chứng. Xem [luồng FL-23](flows/FL-23-team.md).


## Vòng 2 — Khắc phục bổ sung và kiểm chứng tích hợp (TC-R01..TC-R07, D23-09..D23-11)

| Mã | Mức | Phân loại | Xử lý và bằng chứng vòng 2 |
|---|---|---|---|
| TC-R01 | P1 | CONFIRMED DEFECT → FIXED | `useTeamActiveRefresh` (`use-team-resource.ts`) làm mới tab báo cáo đang mở (và `TeamCertificatesPanel` khi không mở dialog) khi `scope.totalEmployees` đổi hoặc khi `focus`/`visibilitychange` (cooldown 15 giây), không poll 30 giây tab ẩn và giữ nguyên bộ lọc hợp lệ. Giới hạn: đổi 1-1 cùng tổng nhân viên hoặc chuyển nội bộ cùng cây chờ lần focus/visibility tiếp theo; không push tức thời khi offline/tab ẩn. |
| TC-R02 | P1 | VERIFIED | Thu hồi một phần phạm vi (`[T031, T032, T038]` → `[T031, T032]`), mất toàn bộ membership và chuyển từ quản lý sang chỉ giám thị: `TeamCenterShell` dựng lại bộ lọc/tab theo `managedUnitIds`, guard/service trả `403` cho đơn vị bị thu hồi, KPI/CSV cập nhật theo phạm vi còn lại, lỗi mạng tạm thời giữ snapshot trong khi `401`/`403`/`404` xóa snapshot. |
| TC-R03 | P2 | VERIFIED | Làm mới token cùng `user.id` giữ nguyên bộ lọc/trạng thái (Playwright mocked NextAuth); đăng xuất và chuyển tài khoản `mgr_a_smoke` → `mgr_b_smoke` xóa sạch dữ liệu tài khoản cũ (cả Playwright mocked NextAuth và Real full-stack NextAuth). |
| TC-R04 | P2 | VERIFIED | Tách rõ loại kiểm chứng CSV: **Real PostgreSQL** (`repeat-views/export.csv` 10.001 dòng trả `413` và 10.000 dòng trả `200` + BOM + `Content-Disposition` + `Cache-Control: private, no-store`; dòng trực thuộc `(trực thuộc)`/`(direct)`/`(直屬)` trên `units/export.csv`), **Generated rows** (`units/export.csv` 10.000/10.001 dòng), và **Mock count** (`repeatViewsCount` vòng 1). Chưa tạo 10.001 phản hồi thật cho `satisfaction`. |
| TC-R05 | P2 | IMPROVED | `UnitTreeReportService.buildUnitReport` lọc `allowedOrgUnitIds` ngay tại truy vấn `orgUnit.findMany`; Radix `TabsContent` không dùng `forceMount` nên tab ẩn gửi 0 request. Giới hạn khả năng mở rộng còn lại: `ReportDataService` (`satisfactionReport`, `rows`) vẫn gom các bản ghi khớp vào bộ nhớ ứng dụng trước khi tổng hợp/phân trang/kiểm giới hạn CSV (giữ nguyên hợp đồng FL-20 dùng chung). |
| TC-R06 | P2 | VERIFIED | So sánh ESLint với baseline `8783b6e`: tệp FL-23 frontend **0 lỗi / 0 cảnh báo** (toàn repo frontend còn 2 lỗi baseline ở `CreateLessonModal.tsx:118`, `EditLessonModal.tsx:125` + 4 cảnh báo ngoài phạm vi); tệp FL-23 backend giảm từ **135 → 131** lỗi (`0` lỗi mới trên dòng thêm/sửa; toàn bộ `src/team-center/*` và `unit-tree-report.service.ts` đạt `0` lỗi). |
| TC-R07 | P1 | VERIFIED | Smoke full-stack thật (Next.js production + NextAuth thật + NestJS + PostgreSQL 16 cổng `55439`, schema tạm tự hủy) PASS 7/7 kịch bản: đăng nhập `mgr_a_smoke`, xem cây `NORTH`/`T031`/`T032`/`T038`, xuất CSV thật qua `/api/bff/team-center/reports/units/export.csv`, thu hồi `T038`, chuyển nhân viên sang `T038`, đăng xuất/đăng nhập `mgr_b_smoke` không rò dữ liệu cũ, và xem trước + duyệt chứng chỉ lưu PostgreSQL. |

### Quyết định nghiệp vụ đã chốt (D23-09..D23-11)

- **D23-09 (Ngữ nghĩa tìm kiếm Units):** Giữ nguyên tách biệt giữa Admin Units (tìm tên/mã đơn vị) và Team Center Units/Repeat Views (tìm nhân viên). Bổ sung khóa `teamCenter.searchEmployees` ở cả `vi`, `zh-TW`, `en`.
- **D23-10 (Cây đơn vị lỗi cấu trúc):** Không tự tạo đơn vị gốc giả, không tự sửa dữ liệu sản xuất và không mở rộng phạm vi từ dữ liệu hỏng; giữ chặn chu kỳ, giữ các nhánh hợp lệ hoạt động và ghi cảnh báo giới hạn qua `Logger.warn` (số lượng + tối đa 5 mã mẫu).
- **D23-11 (Quy thuộc đơn vị lịch sử):** Giữ nguyên quy thuộc theo `User.orgUnitId` hiện tại cho báo cáo trạng thái hiện hành; không suy ngược lịch sử và không thêm migration lịch sử trong FL-23.

### Kiểm chứng bổ sung vòng 2 (Node `v24.24.0`, `.nvmrc` `24`, pnpm `10.28.2`)

- `pnpm --filter lets-learn build` + `tsc --noEmit` (backend): PASS.
- `node backend/test/team-scope.verify.cjs`: PASS 5/5 (bao gồm `D23-10` cảnh báo chu kỳ không gốc trên `UnitTreeReportService`).
- `node backend/test/team-reports.verify.cjs`: PASS 12/12 (bao gồm `TC-R02` thu hồi một phần và `TC-R04` biên 10.000/10.001 dòng PostgreSQL thật + nhãn trực thuộc 3 ngôn ngữ + header BFF/HTTP).
- `node backend/test/team-certificates.verify.cjs`: PASS.
- `node backend/test/unit-tree-report.verify.cjs`: PASS 6/6.
- `pnpm --filter lets-learn-web-frontend build` + `tsc --noEmit` (frontend): PASS.
- `playwright test tests/fl23-team-center.spec.ts --workers=1`: PASS 8/8 (mocked BFF/session: bổ sung `TC-R01`, `TC-R02`, `TC-R03`, `D23-09`).
- Full-stack browser smoke (NextAuth thật + BFF + NestJS + PostgreSQL 16 `55439`): PASS 7/7.
- Review 2 trục (Standards + Spec) đối chiếu `8783b6e`: Standards PASS (0 vi phạm `AGENTS.md`), Spec PASS (đã khắc phục race cập nhật `previousCount` khi tải song song).
