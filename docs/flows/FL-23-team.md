# FL-23 — Báo cáo Team Center

[Quay về tổng quan](../PROJECT_OVERVIEW.md#6-sơ-đồ-điều-hướng-toàn-app-và-các-flow)

[S-25](../PROJECT_OVERVIEW.md#s-25) · [Ma trận API, KPI và kiểm thử](../FL-23-AUDIT-AND-IMPLEMENTATION-PLAN.md)

## Điều kiện và kết quả

Phiên hợp lệ, tài khoản và membership Academic đang hoạt động. Quản lý đơn vị active được xem báo cáo và chứng chỉ trong cây hiện tại. Giám thị có buổi chưa hủy được vào điểm danh. Không suy quyền từ cấp bậc hay quyền Console.

```mermaid
flowchart TD
  A[/team-center/] --> B{Phiên hợp lệ?}
  B -->|Không| C[Đăng nhập]
  B -->|Có| D[GET scope theo user ID]
  D --> E{Quyền từng tab}
  E -->|Không có| F[Thông báo không có quyền]
  E -->|Manager| G[Dashboard và filters]
  G --> H[GET units, repeat-views hoặc satisfaction]
  G --> I[CSV khi bộ lọc đã tải thành công]
  I --> J{Tối đa 10000 dòng?}
  J -->|Có| K[Tải tệp]
  J -->|Không| L[413, thu hẹp bộ lọc]
  E -->|Proctor| M[Điểm danh, poll 30 giây khi hiện]
  E -->|Manager| N[Danh sách chứng chỉ]
  N --> O[Preview theo phạm vi hiện tại]
  O --> P{Được duyệt và đang chờ?}
  P -->|Có| Q[POST approve hoặc reject]
  Q --> R[Khóa hàng và kiểm tra lại quyền]
  R -->|200| S[Ghi audit và tải lại danh sách]
  R -->|403| T[Đóng và tải lại danh sách]
  R -->|409| U[Tải lại preview]
  D -->|Thay đổi phạm vi| V[Tạo lại tab và xóa dữ liệu cũ]
```

## Các bước và nhánh lỗi

| Bước | Xử lý | Nhánh lỗi và việc cần đối soát | Bằng chứng |
| --- | --- | --- | --- |
| 1 | Xác định scope và tab hiển thị | Không có phiên hiển thị signin, thiếu scope có empty state. | `frontend/app/team-center/page.tsx:18` |
| 2 | Mở rộng đơn vị con và lấy phạm vi hiện tại | Cây rỗng hoặc đơn vị ngoài scope bị xử lý. | `backend/src/team-center/team-scope.service.ts:56` |
| 3 | Guard áp cho từng API report | Rà filter và path export. | `backend/src/team-center/team-center.controller.ts:67` |
| 4 | Render báo cáo theo tab, bộ lọc, CSV | Phản hồi tải/lỗi/rỗng, export giới hạn theo API. | `frontend/components/team-center/team-dashboard-panel.tsx:38` |

**Dữ liệu biên** Manager nhiều gốc, ancestor vs sibling, không quản đơn vị, dữ liệu sau transfer.

## Giao diện Phase 4A

Trên `/team-center`, hai cấp tab dùng phím mũi tên. Các chỉ số nằm trong thẻ riêng. Bảng báo cáo, cây đơn vị và danh sách chứng chỉ cuộn ngang trong khung. Khi rê chuột, hàng đổi nền tại chỗ.

## Hồi quy FL-23 và quyết định vòng 2 (TC-R01..TC-R07, D23-09..D23-11)

Khi scope hoặc quyền tab đổi, trang dựng lại nội dung theo tập ID đã sắp xếp (`TeamCenterShell` key). Scope, danh sách chứng chỉ khi không mở preview và preview khi không gửi quyết định được kiểm tra định kỳ 30 giây và khi quay lại theo cooldown. Lỗi `401`/`403`/`404` loại snapshot của tài nguyên đó; lỗi mạng giữ dữ liệu trước.

- **TC-R01 (Độ tươi báo cáo sau điều chuyển):** Khi `managedUnitIds` không đổi nhưng `scope.totalEmployees` đổi (hoặc khi người dùng quay lại tab/focus sau cooldown 15 giây), `useTeamActiveRefresh` làm mới tab báo cáo đang mở và giữ nguyên bộ lọc hợp lệ, không poll 30 giây các tab ẩn. Giới hạn: đổi 1-1 cùng tổng nhân viên hoặc chuyển nội bộ trong cùng cây chờ lần focus/visibility tiếp theo; không có cập nhật tức thời khi trình duyệt offline/tab ẩn.
- **TC-R02 (Thu hồi một phần phạm vi):** Giảm phạm vi (ví dụ `[T031, T032, T038]` → `[T031, T032]`) tự động loại `T038` khỏi bộ lọc, đối soát lựa chọn đơn vị, tính lại KPI/CSV và trả `403` khi gọi trực tiếp đơn vị bị thu hồi.
- **TC-R03 (Phiên và chuyển tài khoản):** Gắn `key` theo `session?.user?.id`: làm mới token cùng tài khoản giữ nguyên bộ lọc và hộp thoại; đăng xuất hoặc đổi sang quản lý khác xóa sạch dữ liệu cũ.
- **TC-R04 (CSV):** Kiểm chứng biên 10.000/10.001 dòng bằng PostgreSQL thật trên `repeat-views/export.csv`, dữ liệu sinh cho cây `units/export.csv` (gồm dòng trực thuộc 3 ngôn ngữ) và mock count ở vòng 1; kiểm tra `Content-Disposition`, `Content-Type: text/csv; charset=utf-8`, `Cache-Control: private, no-store` và khóa nút khi debounce/lỗi.
- **TC-R05 (Hiệu năng):** Đẩy lọc `allowedOrgUnitIds` xuống truy vấn `OrgUnit` của `UnitTreeReportService`; tab ẩn không mount nên không gửi request. Ghi nhận giới hạn: `ReportDataService` vẫn gom bản ghi khớp vào bộ nhớ khi tổng hợp `satisfaction` và `progress`.
- **D23-09..D23-11:** Tìm kiếm `units`/`repeat-views` của Team Center dùng placeholder tìm nhân viên (`searchEmployees` cho `vi`/`zh-TW`/`en`); cây lỗi chu kỳ không gốc chỉ ghi `Logger.warn` giới hạn (tối đa 5 mã mẫu) và giữ nhánh hợp lệ; giữ quy thuộc hiện hành theo `User.orgUnitId`.

## Checklist QA

- [x] Đổi tìm kiếm khi bảng còn cũ, kể cả trong debounce hoặc sau lỗi. Chỉ cho xuất khi kết quả mới thành công. Xuất cây 10.000 dòng thành công, 10.001 trả 413 kể cả dòng trực thuộc. *(PASS — Playwright mocked API + PASS — PostgreSQL + PASS — Mock boundary verification cho cây 10.000/10.001; PASS — PostgreSQL thật 10.000/10.001 dòng cho `repeat-views/export.csv`)*
- [x] Thu hồi membership khi đang xem, chuyển nhân viên trong lúc mở preview, xác nhận mất dữ liệu bị thu hồi sau truy vấn lại. Gửi hai quyết định đồng thời, kiểm tra một 200, một 409 và một audit. *(PASS — PostgreSQL + PASS — Playwright mocked API + PASS — Real full-stack browser cho thu hồi/điều chuyển/duyệt chứng chỉ)*
- [x] Kiểm tra ngày khảo sát và chứng chỉ lúc 17 giờ UTC ngày 31/12 hiển thị 01/01 năm sau ở cả ba locale. Kiểm tra skeleton cây có tám cột. *(PASS — Playwright mocked API)*
- [x] Kiểm tra search dài 201 ký tự hoặc status=PASS cho units trả 400 cả JSON và CSV. *(PASS — PostgreSQL + PASS — Real HTTP through BFF)*

- [x] Dùng phím mũi tên đổi tab, mở và thu gọn đơn vị. Kiểm tra số liệu, cột và thứ tự trên màn hình hẹp và rộng. *(PASS — Playwright mocked API ở 360/390/768/1280px sáng/tối + PASS — Real full-stack browser cho mở rộng đơn vị)*

- [x] **B9** — Mở tab điểm danh trong Trung tâm nhóm rồi ẩn tab trình duyệt hoặc gây lỗi khi poll. Giờ chu kỳ 30 giây tạm dừng khi ẩn, tiếp tục khi tab hiển thị lại và lỗi nền giữ danh sách. *(PASS — Playwright mocked API)*

- [x] **Đọc dữ liệu và xuất báo cáo** — Helper nhận `AbortSignal`. Mở Trung tâm nhóm, kiểm tra tải phạm vi và bộ lọc, rồi xuất CSV với tên báo cáo và header `Content-Disposition`/`no-store`. *(PASS — Real HTTP through BFF + PASS — Real full-stack browser)*

- [x] **Happy path** — So sánh unit/repeat/satisfaction với fixture độc lập và với Admin cùng tập ID. *(PASS — PostgreSQL)*
- [x] **Validation** — Query sai/quá dài (`400`) và giới hạn export 10.000/10.001 (`413`). *(PASS — PostgreSQL + PASS — Real HTTP through BFF)*
- [ ] **Mất mạng hoặc timeout** — Timeout khi lọc/xuất hoặc mất mạng khi duyệt chứng chỉ. *(PARTIALLY VERIFIED — lỗi 500 giữ snapshot đã kiểm chứng qua Playwright mocked API; chưa kiểm thử toàn bộ ca timeout trình duyệt thật)*
- [x] **Phân quyền** — Manager con, actor ngoài scope (`403`), thu hồi một phần phạm vi (`TC-R02`) và chỉ còn quyền giám thị. *(PASS — PostgreSQL + PASS — Playwright mocked API + PASS — Real full-stack browser)*
- [x] **Thao tác lặp** — Nhấp export đúp chỉ gửi một yêu cầu; filter nhanh hủy phản hồi cũ. *(PASS — Playwright mocked API)*
- [x] **Dữ liệu cũ hoặc rỗng** — Đơn vị rỗng hoặc user mới chuyển (`TC-R01`, `D23-11`). *(PASS — PostgreSQL + PASS — Playwright mocked API + PASS — Real full-stack browser)*
- [x] **Ca đặc thù** — Đối soát list, summary và CSV cho từng scope; ẩn danh `< 5` / `>= 5`; làm mới token và chuyển tài khoản (`TC-R03`). *(PASS — PostgreSQL + PASS — Playwright mocked API cho token refresh + PASS — Real full-stack browser cho chuyển tài khoản NextAuth thật)*

### Tải lại và thao tác Team Center

Trang Trung tâm nhóm gắn `key` theo user ID để làm mới token không làm mất bộ lọc hoặc hộp thoại đang mở. Các truy vấn phạm vi, bộ lọc, báo cáo và chứng chỉ dùng `AbortSignal` để hủy phản hồi cũ, giữ snapshot trước khi tải lại hoặc khi lỗi nền. Bảng vẫn hiển thị khi đổi bộ lọc, phân trang (`AdminPagination`) bị vô hiệu trong lúc tải và nút Làm mới chỉ xoay khi đang refresh. Export CSV dùng mutation khóa đồng bộ. Duyệt chứng chỉ theo dõi riêng hành động approve/reject, chặn đóng bằng phím Escape hoặc click ngoài khi đang gửi. Hộp thoại đóng và danh sách được tải lại khi POST trả 403/404, tải lại preview khi gặp 409.

Điều kiện tái hiện lỗi cũ: đổi bộ lọc liên tiếp khi truy vấn trước chưa hoàn tất, nhấn phân trang trong lúc tải hoặc mở lại chứng chỉ khi request cũ còn chạy. Hành vi đúng: chỉ kết quả mới nhất được áp dụng, bảng giữ dữ liệu cũ khi lỗi tải lại và lỗi mạng khi duyệt chỉ kích hoạt đọc lại kết quả. Không tự gửi lại POST.

Checklist hồi quy:
- [x] thay filter nhanh không cho phản hồi trễ ghi đè và skeleton bảng khớp số cột từng tab; *(PASS — Playwright mocked API)*
- [x] pager bị khóa khi tải và nút Làm mới chỉ xoay khi refresh sau lần tải đầu; *(PARTIALLY VERIFIED — cấu hình UI và `latest result` đã kiểm tra; chưa có ca riêng cho nút Làm mới)*
- [x] export nhấp đúp chỉ gửi một yêu cầu; *(PASS — Playwright mocked API)*
- [x] approve/reject hiển thị lỗi 403/409 đúng thông báo máy chủ, không cho đóng dialog khi đang gửi. *(PASS — PostgreSQL + PASS — Playwright mocked API)*

*(Trạng thái lint toàn cục ngoài phạm vi FL-23: `BASELINE FAILURE` tại `CreateLessonModal.tsx:118` và `EditLessonModal.tsx:125`; tệp FL-23 frontend đạt 0 lỗi/0 cảnh báo, backend FL-23 không phát sinh lỗi mới so với baseline `8783b6e`.)*

Tổng quan: [PROJECT_OVERVIEW.md](../PROJECT_OVERVIEW.md#trạng-thái-tải-và-lỗi-dùng-chung-ở-frontend).

## Gate 5 — Kiểm tra hồi quy

CSV đọc trong REPEATABLE READ. Kiểm tra lại đơn vị trước khi trả kết quả. Thử thu hẹp quyền trong lúc xuất và xác minh 403. Loại phản hồi ẩn danh khỏi báo cáo giới hạn theo đơn vị. Wave 3 tách tuần tự hóa CSV thuần sang `backend/src/admin/overview/report-csv.ts` nhưng `TeamCenterController` tiếp tục dùng facade `report-data.service.ts` (`REPORT_CSV_MAX_ROWS`, `ReportDataService`) với hành vi và hợp đồng CSV không đổi ([Báo cáo Wave 3](../refactoring/wave-3.md)). [Tổng quan](../PROJECT_OVERVIEW.md)

## Tái cấu trúc Release B · Wave B1 — Tách cache điều hướng Team Center

1. **Vị trí cũ:** Biến cache `navScope`, `clearTeamNavScopeCache()` và logic deduplicate/TTL trong `frontend/lib/team-center.ts`.
2. **Vị trí mới:** Module lá `frontend/lib/team-nav-scope-cache.ts`; `team-center.ts` ủy quyền `fetchTeamNavScope` cho `getOrFetchTeamNavScope` và re-export `clearTeamNavScopeCache`.
3. **Trách nhiệm di chuyển:** Lưu trữ `navScope` theo `userId`, TTL `30_000 ms`, deduplicate Promise đang chạy, tự xóa khi Promise bị từ chối và hàm xóa cache `clearTeamNavScopeCache`.
4. **Hằng số dùng chung:** `TEAM_NAV_SCOPE_TTL_MS = 30_000`.
5. **Hành vi runtime bảo toàn:** `fetchTeamNavScope(userId, token, signal)` giữ nguyên bỏ qua cache khi có `AbortSignal`, giữ nguyên endpoint `/team-center/scope`, header `Authorization`, và không thay đổi hành vi `useWorkspaceNav`.
6. **Hợp đồng bảo mật & cô lập:** Không dùng cache để phân quyền hành động/trang; chuyển tài khoản hoặc đăng xuất xóa cache ngay và không cho phép phản hồi trễ của tài khoản A ghi đè cache tài khoản B.
7. **Bằng chứng hồi quy:** `frontend/lib/team-nav-scope-cache.test.ts` (`5/5` PASS), `frontend/tests/fl23-team-center.spec.ts` (`8/8` PASS), kiểm tra BFF sống `/api/bff/team-center/scope` (`smoke-sysadmin` → `smoke-mgr`).
8. **Hạn chế còn lại:** Hợp nhất `'default-academic'` được hoãn sang các wave sau theo phạm vi Wave B1. Xem [Báo cáo Wave B1](../refactoring/release-b/wave-B1.md).

## Tái cấu trúc Release B · Wave B5 — Bảo toàn báo cáo Team Center (`ReportDataService`)

- **Phạm vi & kiểm chứng:** Sau khi tách [`satisfaction-cohort-grouping.ts`](../../backend/src/admin/overview/satisfaction-cohort-grouping.ts) khỏi `ReportDataService`, phạm vi `OrgUnit` quản lý (`allowedOrgUnitIds`), `restrictAnonymous`, `Cache-Control: private, no-store` và giới hạn CSV `10.000` dòng được giữ nguyên trên `/team-center/reports/*`. Trong Step 0 Release B (`5bf7a53`), đã cập nhật kỳ vọng lỗi thời tại `backend/test/team-reports.verify.cjs:206` để khớp quy tắc ẩn danh `D12-01`/`D12-02` (`anonymousSuppressed === true` trên phạm vi quản lý đơn vị). Xem [Báo cáo Wave B7A–B7B](../refactoring/release-b/wave-B7A-B7B.md) · [Tổng quan](../PROJECT_OVERVIEW.md).
