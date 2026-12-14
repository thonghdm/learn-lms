# FL-03 — Kiểm toán đăng ký và duyệt yêu cầu

[Luồng FL-03](flows/FL-03-enrollment.md) · [Tổng quan](PROJECT_OVERVIEW.md) · [Nhật ký lỗi](BUGS.md)

Ngày 14/12/2026. Sau `git fetch origin`, main ở 53a50fc đã chứa FL-01 c2bea62. FL-02 6abf768 chưa có trong main. Nhánh `fix/fl-03-enrollment-approval` dựa trên 6abf768. Review diff với FL-02 và hợp nhất FL-02 trước FL-03. Không migration, không thay enum hoặc quy tắc cấp chứng chỉ.

## Phát hiện và xử lý

Đường dẫn rút gọn BE thuộc `backend/src/`, FE thuộc `frontend/components/`. Dòng tham chiếu theo bản bàn giao. CONFIRMED mô tả lỗi trước sửa. Các hàng này đã triển khai và không cần quyết định mới. NEEDS BUSINESS DECISION là đề xuất chưa thực hiện.

| ID · mức · phân loại | Vị trí và nguyên nhân | Tái hiện, ảnh hưởng | Kỳ vọng, xử lý và kiểm chứng |
| --- | --- | --- | --- |
| E01 · High · CONFIRMED · ENR-02/08 | BE organizations/legacy-access.interceptor.ts:42–93 chỉ bảo vệ đường trực tiếp. learner/learner-catalog.service.ts:433 và admin/assignments/enrollment-requests.service.ts:102 thiếu kiểm tra người nhận | Học viên có JWT nhưng thiếu Membership gọi POST chương trình được 201, khác đường khóa. Người bị vô hiệu sau khi gửi cũng có thể nhận quyền | Dùng cùng điều kiện tài khoản và membership học thuật đang hoạt động trong giao dịch, khóa đọc hai hàng ở enrollments/course-registration-policy.ts:4. E2E thiếu membership 403 rồi cấp membership và kiểm lại toàn bộ B-005. Vô hiệu membership giữa lúc chờ duyệt chưa kiểm chứng trực tiếp |
| E02 · High · CONFIRMED · ENR-07/08 | BE enrollments/course-registration-policy.ts:19 và program-registration.ts:24 chỉ lọc trạng thái. admin/assignments/enrollment-requests.service.ts:38 chấp nhận mọi programId khi liệt kê | Giữ PUBLISHED nhưng đổi isPublic=false sau khi gửi, duyệt vẫn 201. Dữ liệu lệch chuẩn hoặc chương trình có liên kết workspace riêng có thể xuất hiện sai phạm vi | Đồng bộ điều kiện khóa với LegacyAccessInterceptor, lọc dữ liệu chương trình ở catalog-page.ts:51 và learner-catalog.service.ts:70,228,475. Danh sách admin loại đích kép và chương trình lẫn workspace. E2E khóa ẩn, DRAFT, ARCHIVED trả 404, ASSIGNED_ONLY trả 403. Danh sách có liên kết lẫn workspace chưa kiểm chứng live |
| E03 · High · CONFIRMED · ENR-10/12/14 | BE enrollments/enrollments.service.ts:65–112,174 và progress/progress.service.ts:26–55,84,175,324. Truy vấn chỉ dùng khóa và người, thiếu trạng thái | Hồ sơ trả hai khóa dù chỉ một ACTIVE. Bản ghi CANCELLED có thể bị ghi tiến độ hoặc xóa. include course trả cột nội bộ | Dùng active-enrollment.ts:4–38, giới hạn trường trả về, chặn DELETE lặp và kiểm điều kiện ngay tại ghi. E2E hồ sơ chỉ còn một khóa, không organizationId, hai PUT và GET tiến độ khóa hủy cùng DELETE trả 404. Kiểm tra rollback video khi mất quyền giữa ghi còn thiếu |
| E04 · Medium · CONFIRMED · ENR-13/14 | FE courses/course-detail-content.tsx:77,147,211, learner/useProgramRegistration.ts:13, admin/courses/EnrollmentRequestsTab.tsx:38,223 | Đổi tài khoản khi POST còn chờ giữ state cũ. Trước sửa mọi 409 đều bật trạng thái đã học dù CANCELLED cũng gây 409. Mất phản hồi khiến danh sách chưa cập nhật | Tách state theo khóa hoặc chương trình và phiên. Đọc lại sau lỗi, giữ khóa gửi đồng bộ, không tự gửi lại POST. Cả hai màn chương trình chặn gửi khi refresh lỗi. Admin tải lại, giữ ghi chú khi lỗi tạm thời. Kiểm tra resolver 9 trạng thái. Cần thử chuyển tài khoản, timeout và double-click trên browser |
| E05 · Medium · CONFIRMED · ENR-05/14 | BE admin/assignments/enrollment-requests.service.ts:94 và learner/learner-catalog.service.ts:145–164,399 | Quyền có thể thay đổi khi chờ khóa tenant. Có một khóa trong chương trình làm catalog che request dù detail vẫn hiển thị | Đọc lại quyền sau khi lấy khóa. Giữ trạng thái yêu cầu cho tới khi đủ tất cả khóa và dùng thứ tự thời gian rồi ID. E2E thu hồi quyền với cùng JWT. Tranh chấp lúc chờ khóa và hiển thị đăng ký một phần chưa kiểm chứng live |
| E06 · High · ALREADY FIXED · B-005 · ENR-01/08 | BE enrollments/program-registration.ts:36, admin/assignments/enrollment-requests.service.ts:110 | Trộn khóa PUBLIC, APPROVAL_REQUIRED, ASSIGNED_ONLY và DRAFT trong chương trình mở và cần duyệt | E2E xác nhận chỉ PUBLIC tự cấp, yêu cầu khóa riêng cho chế độ cần duyệt, chỉ quyền create mới phân công. Giữ tiến độ 75 và hạn học. Không cần sửa hoặc duyệt lại chính sách |
| E07 · Medium · ALREADY FIXED · B-011 · ENR-03/04 | BE enrollments/pending-enrollment-request.ts:6–29 và backend/prisma/schema.prisma:604,659 | Gửi bốn lần song song hoặc trộn chương trình và trực tiếp | E2E một PENDING mỗi đích. PUBLIC ba POST nhận 201/409/409 và giữ tiến độ. Unique chỉ cho Enrollment, khóa giao dịch cho yêu cầu. Mọi đường ghi mới phải dùng cùng khóa. Không đề xuất migration |
| E08 · High · FALSE POSITIVE · ENR-06/09 | BE rbac/rbac.service.ts:70 và admin/assignments/enrollment-requests.service.ts:94–174 | update theo id trông như có thể ghi đè reviewer, nhưng TenantConfig mặc định được khóa FOR UPDATE trước khi đọc PENDING | Bốn cặp thao tác trả một 201 và một 409, note và kết quả khớp người thắng. Giả lập lỗi grant sau cập nhật bằng spy trên EnrollmentTargetsService, giao dịch thật trả lại PENDING. Không cần đổi khóa. Phụ thuộc hàng default, chưa đo độ trễ khi tải cao |
| E09 · High · VERIFIED AS-IS · ENR-12/15 | BE auth/jwt.strategy.ts:25, lessons/lessons.service.ts:152, homework/homework.service.ts:166, learner/learner-work.service.ts:984. frontend/app/api/bff/[...path]/route.ts:79–141 | Đổi userId trong body, dùng phiên bị thu hồi, thử bài học trước duyệt, sau từ chối hoặc hủy | Actor lấy từ phiên. E2E bài học 403 khi chưa có quyền và 200 sau duyệt, kiểm redaction FL-02, key, phiên. BFF vẫn kiểm origin, key và no-store. Homework, assessment có điều kiện riêng kể cả quyền độc lập. Chưa thử URL media trực tiếp và BFF trên browser. Không đổi policy |
| E10 · High · NEEDS BUSINESS DECISION · ENR-05 | BE rbac/permissions.guard.ts:17, rbac/rbac.service.ts:24, admin/assignments/enrollment-requests.controller.ts:16 | Role console có course_assignment:update là quyền toàn hệ thống học thuật. Không có quan hệ OrgUnit giữa reviewer và người gửi trong guard. Đổi id sang đơn vị khác vẫn qua kiểm tra quyền module | Xác nhận quyền toàn cục hay cây OrgUnit, ngoại lệ system admin và người chưa có đơn vị. Nếu giới hạn, áp cùng phạm vi cho list, count và review. Cần fixture A/B và thay đổi quản lý trong phiên. Không tự dùng rule Team Center |
| E11 · High · NEEDS BUSINESS DECISION · ENR-10/11 | BE enrollments/enrollments.service.ts:32,174 và backend/prisma/schema.prisma:543,640–659 | DELETE vẫn xóa ACTIVE theo API cũ, mất progress tổng, hạn và liên kết rule. VideoProgress còn lại trong test. Request chỉ có PENDING, APPROVED, REJECTED, không có API rút yêu cầu | Chốt chuyển ACTIVE sang CANCELLED, quyền hủy khóa được giao, rút PENDING và cách khôi phục record unique. Cần test hủy đối đầu duyệt, học lại, attempts và certificate trước khi đổi. Không tự thêm trạng thái hay sửa lịch sử |
| E12 · Medium · NEEDS BUSINESS DECISION · ENR-08/14 | BE learner/learner-catalog.service.ts:442–458 và enrollments/program-registration.ts:24 | Chương trình không có khóa hợp lệ có thể trả ENROLLED với 0/0 dù detail không coi là enrolled. B-011 dùng chương trình rỗng để kiểm tra PENDING | Chốt cho phép đặt chỗ hay từ chối khi không còn khóa. Sau quyết định kiểm cả đăng ký, duyệt và CTA. Chưa đổi hợp đồng |

## Trạng thái, tác dụng phụ và giới hạn

- PENDING lặp dùng lại yêu cầu. REJECTED có thể gửi mới nếu còn đủ điều kiện. APPROVED không thay thế ACTIVE để mở bài. Nếu đã có Enrollment kể cả CANCELLED thì đăng ký trực tiếp trả 409. Sau DELETE cũ không còn hàng nên có thể đăng ký theo policy hiện tại. Phân công và duyệt trực tiếp có thể kích hoạt lại hàng cũ theo EnrollmentTargetsService:321. Đăng ký chương trình giữ trạng thái có sẵn. Không hợp nhất các quy tắc này khi chưa duyệt.
- Đã rà các nơi dùng enrollmentRequest, gồm admin overview, chặn xóa khóa và chương trình còn PENDING. Không thấy phát thông báo hay audit event riêng trong giao dịch review. reviewedById, reviewedAt và reviewNote cùng giao dịch. Chưa chạy worker, email hoặc thử lỗi dịch vụ bên ngoài.
- Giả thuyết PUT progress=101 phải trả 400 là FALSE POSITIVE. LegacyAccessInterceptor:156–169 ghi đè bằng tỷ lệ bài hoàn thành. Fixture chưa hoàn thành trả 0. Không hạ điều kiện kiểm tra quyền.
- Không tìm thấy skill đúng tên systematic-debugging và test-driven-development trong thư mục skill cục bộ. Dùng diagnosing-bugs và tdd của repo với các giao diện HTTP, PostgreSQL và CTA được yêu cầu.

## Kiểm chứng

Node v24.24.0 phù hợp .nvmrc 24, pnpm 10.28.2. PostgreSQL riêng ở 127.0.0.1:55483. Helper postgres-test-db.ts tạo schema e2e ngẫu nhiên. Lần đầu hết thời gian setup và lần sau nhận 403 do key môi trường. Chạy lại trong chế độ test, bộ kiểm key tự cấu hình key riêng. Không dùng cổng máy chủ 5432.

```powershell
$env:NODE_ENV='test'
$env:INTERNAL_API_KEY=' '
$env:TEST_DATABASE_URL='postgresql://postgres:test@127.0.0.1:55483/postgres'
$env:DATABASE_URL=$env:TEST_DATABASE_URL
pnpm --filter lets-learn test:e2e --runInBand --testTimeout=90000 "admin-courses|catalog-fl02|auth-fl01" -t "FL-03|FL-02|applies each course|deduplicates concurrent|pages searched|rejects inactive accounts|rejects direct requests"
pnpm --filter lets-learn build
pnpm --dir backend exec tsc --noEmit
pnpm --dir frontend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend lint
pnpm --filter lets-learn-web-frontend build
```

PASS 15 ca trong 3 suite, 13 ca ngoài bộ lọc. Hai build và hai TypeScript PASS. Lint 0 lỗi, 2 cảnh báo cũ ở theme-toggle.tsx:25 và site-settings-context.tsx:70. Kiểm tra riêng bằng Node và TypeScript trên hàm resolveCourseActionState qua 9 nhánh. Không chạy full suite hay Playwright. Bộ kiểm thử hồi quy nằm ở backend/test/admin-courses.e2e-spec.ts:89 và backend/test/catalog-fl02.e2e-spec.ts:398.
