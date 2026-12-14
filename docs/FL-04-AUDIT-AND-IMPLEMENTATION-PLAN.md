# FL-04 · Kiểm toán và triển khai lộ trình, Khóa học của tôi

14/12/2026 · [Tổng quan](PROJECT_OVERVIEW.md) · [Luồng và QA](flows/FL-04-program.md) · [Lỗi](BUGS.md) · [FL-02](FL-02-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [FL-03](FL-03-AUDIT-AND-IMPLEMENTATION-PLAN.md)

Nhánh fix/fl-04-programs-my-courses tách từ a6b38e5921f09acad0937d0638fd5137cabdacd3 sau git fetch origin. FL-03 hơn FL-02 hai commit và chứa 6abf768. origin/main ở 53a50fc. Thứ tự bắt buộc **FL-02 → FL-03 → FL-04**. So sánh với FL-03, không gộp thay đổi của các nhánh trước. Không thay đổi Prisma, dữ liệu sản xuất, tiêu chuẩn chứng chỉ hoặc trình tự học.

## Phát hiện và xử lý

Đường dẫn BE tính từ backend/src, FE từ frontend/components. LC là BE learner/learner-catalog.service.ts. Số dòng trỏ tới bản sửa. Cột cuối ghi mức kiểm chứng. Các sửa kỹ thuật không cần quyết định thêm.

| ID · mức · phân loại | Nguồn và tái hiện | Nguyên nhân, ảnh hưởng và kết quả sau sửa | Bằng chứng |
| --- | --- | --- | --- |
| P04-01 · High · CONFIRMED · PRG-01/13/18 | BE admin/programs/programs.service.ts:16,72,92,148,164,187,223,231,303. Tạo liên kết cũ tới khóa tenant riêng. GET quản trị trả 200 thay vì 404 trước sửa | Kiểm workspace khi lưu chưa bảo vệ dữ liệu cũ. Giới hạn mọi thành viên về default-academic khi đọc, đếm, ghim, xếp, nhân bản, sửa và xóa. Lộ trình lẫn workspace cần được sửa dữ liệu riêng | API kiểm danh sách, chi tiết, 403 học viên, 404 nhân bản và bản sao hợp lệ DRAFT. Các thao tác khác rà mã |
| P04-02 · High · CONFIRMED · PRG-14/18 | FE learner/MyCoursesView.tsx:39–69, mobile/MyCoursesView.tsx:40–70, RegistrationCenterView.tsx:47–76. Đổi A sang B khi vẫn authenticated | My Courses thiếu ID trong vòng đời đọc. Danh mục giữ snapshot qua đổi tài khoản. Tách cây theo trạng thái và ID, giữ dữ liệu khi làm mới cùng truy vấn, hủy lần đọc cũ | Rà useAsyncResource.ts:40–105 và TypeScript. Đổi hai phiên thật chưa kiểm chứng |
| P04-03 · Medium · CONFIRMED · PRG-03/05/07/10 | LC:259–283,357–394. Khách nhận UUID bài đầu. Dữ liệu bài hoàn thành tồn tại sau CANCELLED từng góp vào chi tiết dù My Courses bỏ qua | Chỉ truy vấn hoạt động của ACTIVE. Trả nextLessonId khi đã ghi danh và hàng mở. Không thay quyền trực tiếp ở FL-06 | Test đỏ trả UUID, sau sửa null. API kiểm hủy mô phỏng, khôi phục lịch sử, hàng khóa và bỏ thành viên. Playwright kiểm không có link học ở hàng khóa |
| P04-04 · Medium · CONFIRMED · PRG-04/06 | BE learner/learning-progress.util.ts:108–141. Lộ trình toàn tự chọn chỉ tiêu 0 trả COMPLETED ở 0% | Hai điều kiện 0/0 đều đúng. Theo quyết định đã duyệt, đặt hạn mức hiệu lực là một khi có khóa và toàn tự chọn. Danh sách rỗng chưa hoàn thành | API đỏ trước sửa, đạt sau sửa khi chưa học và sau khóa đầu |
| P04-05 · Medium · CONFIRMED · PRG-09/11 | LC:479–561,665–704. Yêu cầu PENDING hoặc giao gói riêng chưa có ACTIVE bị loại. FE learner/RegistrationCenterView.tsx:274,379 từng báo đã ghi danh toàn bộ khi chỉ có một khóa | Đã duyệt mở rộng danh sách theo bằng chứng bên dưới. Tách waiting khỏi tiến độ. Hiện số khóa thực có hoặc trạng thái yêu cầu. LC:386 và FE learner/useProgramRegistration.ts:27 tránh gửi lại khi chỉ còn khóa chờ. Không cấp quyền qua danh sách | API so người được giao với người khác, bỏ nhãn chờ khi đủ ACTIVE. Playwright kiểm nhãn chờ. Danh mục một phần rà mã |
| P04-06 · Medium · CONFIRMED · PRG-06/11/17 | LC:735–758, BE enrollments/mandatory-course.ts:18–76, FE learner/MyCoursesView.tsx:386,416,450,461, CourseListRow.tsx:65. Hoàn thành khóa chưa có chứng chỉ vẫn có link, thiếu dấu hiệu giao bắt buộc | Dùng cùng bộ lọc AUTO_ENROLL với hủy mềm, lấy theo lô trên trang. Link My Courses cần khóa hoàn thành, module bật, chứng chỉ APPROVED của người học. Không cấp mới hay thu hồi | API kiểm không có chứng chỉ, chuyển từ tự học sang bắt buộc. Playwright kiểm nhãn. Nhánh có chứng chỉ thật chưa kiểm chứng |
| P04-07 · Low · CONFIRMED · PRG-12/15 | LC:487–561,709–735. Xem tab khóa từng tải toàn bộ lộ trình và quan hệ, thứ tự lộ trình có thể hòa khi trùng thời gian | Dùng count cho tab khóa, chỉ lấy lộ trình phù hợp ở tab lộ trình, thêm id phân xử, bỏ count thừa ở chi tiết. Tiến độ tổng hợp theo lô trước phân trang phía máy chủ | API kiểm hai lộ trình một khóa, tổng và trang 99. Chưa benchmark |
| P04-08 · Low · CONFIRMED · PRG-12/14/16/17 | FE learner/MyCoursesView.tsx:118–160,196–213, mobile/MyCoursesView.tsx:116–204, useMyCourses.ts:4–26. Desktop đảo thứ tự tab, không chặn ký tự 121, rỗng thiếu lối đi. Chuyển loại thấy kết quả cũ | Đồng bộ thứ tự, giới hạn 120, EmptyState có thao tác, tách kết quả theo truy vấn và loại. Chi tiết trống có giải thích. Ba bộ dịch vi, zh-TW, en | Playwright kiểm 4 chiều rộng, lỗi 503 và phục hồi. Rà bản dịch, chưa smoke vi và zh-TW |
| P04-09 · Low · CONFIRMED · PRG-13/14 | FE admin/courses/ProgramsTab.tsx:80,112–131,361–410. Pin và duplicate chỉ có khóa riêng, sửa/xóa vẫn bật khi hàng bận | Thêm khóa theo ID trước khi gọi mutation, giữ trạng thái riêng cho nút và khóa sửa/xóa cùng hàng | Playwright giữ PATCH chờ, kiểm nút nhân bản, sửa và mở lại sau khi kết thúc. Hai client độc lập vẫn có thể tạo hai bản sao |

## Đối chiếu luồng liên quan

- **PRG-01/18 · VERIFIED AS-IS.** Prisma schema.prisma:555–583 lưu LearningProgram toàn cục, không có cờ riêng tư hoặc organizationId trên chương trình. Theo quyết định đã duyệt, khách được xem chi tiết PUBLISHED kể cả ASSIGNED_ONLY. Danh mục dùng quy tắc khám phá riêng tại learner/catalog-page.ts:59–83. Không suy quyền học từ ID chương trình. learner/learner-dashboard.controller.ts:68–92 dùng JWT tùy chọn cho GET chi tiết, bắt buộc cho POST và My Courses. enrollments/active-enrollment.ts:41 kiểm PUBLISHED, workspace, ACTIVE và membership cho nội bộ. JWT kiểm AuthSession và tài khoản active tại auth/jwt.strategy.ts:25–50. Không đổi BFF, CSRF, same-origin, no-store, key nội bộ, LegacyAccessInterceptor hoặc phạm vi duyệt. API kiểm tài khoản vô hiệu và key. BFF thật chưa kiểm chứng lại.
- **PRG-02/03/10 · ALREADY FIXED · B-005, B-011.** enrollments/program-registration.ts:10–74 khóa chương trình rồi các khóa theo ID. LC:440–466, admin/assignments/enrollment-requests.service.ts:84–135 và enrollments/course-registration-policy.ts:5–37 giữ membership, chính sách từng khóa và 409 khi rỗng. PUBLIC cấp hoặc tái kích hoạt, APPROVAL_REQUIRED tạo yêu cầu độc lập, ASSIGNED_ONLY phải được giao. Kết quả ENROLLED chỉ xác nhận xử lý, enrolledCourseCount đếm ACTIVE hợp lệ. Prisma:645–660 duy nhất theo userId/courseId. Không xóa lịch sử. enrollments/enrollments.service.ts:183–215 giữ chặn hoàn thành, chứng chỉ và nghĩa vụ. API kiểm ghi đồng thời, hạn, 75%, yêu cầu duy nhất, 403, 404, 409 và phạm vi OrgUnit.
- **PRG-04/05/06 · VERIFIED AS-IS ngoài P04-04.** learner/learning-progress.util.ts:51–101, LC:346,632 và learner/learner-dashboard.service.ts:637 dùng tỷ lệ bài xong, dự phòng enrollment.progress khi không có bài. Hoàn thành còn cần bài tập bắt buộc APPROVED và đánh giá bắt buộc đã qua. Phần trăm khóa có thể là 100 trước khi đủ điều kiện. Lộ trình dùng số khóa xong, không lấy trung bình phần trăm bài. Mẫu số là số bắt buộc cộng hạn mức tự chọn hiệu lực, tử số giới hạn phần tự chọn ở hạn mức, làm tròn trong 0–100. Chứng chỉ có điều kiện riêng ở progress/course-completion.service.ts:241–333, gồm yêu cầu có bài và kiểm tra homeworkEnabled. Không đồng nhất chứng chỉ với trạng thái khóa.
- **PRG-07/08 · FALSE POSITIVE đối với yêu cầu chặn URL độc lập.** LC:357–373, FE learner/ProgramDetailView.tsx:237–348 và mobile/ProgramDetailView.tsx:236–338 chỉ khóa hàng chưa xong sau khóa bắt buộc chưa xong. Tự chọn không chặn. Direct URL vẫn qua [FL-06](flows/FL-06-lesson.md). Thêm, gỡ, đổi thứ tự, bắt buộc, hiển thị hoặc archive tính lại theo tập hiện thấy. Archive chương trình 404. Không snapshot, không hủy dây chuyền, không thu hồi chứng chỉ. Kiểm API gỡ và archive, còn lại rà mã.
- **PRG-09/11 · Quyết định đã duyệt.** Giữ mọi lộ trình PUBLISHED có khóa ACTIVE nhìn thấy. Khi chưa có khóa ACTIVE hiển thị được, cần yêu cầu PENDING của chính học viên cho lộ trình, phân công lộ trình áp dụng cho học viên, hoặc yêu cầu lộ trình đã APPROVED của học viên kèm khóa hiển thị được đang chờ duyệt riêng hoặc chỉ phân công. PENDING cấp khóa đơn lẻ không chứng minh tham gia lộ trình. REJECTED và CANCELLED riêng lẻ không đủ. Đang chờ chưa có hoạt động thuộc NOT_STARTED. Khi đủ ACTIVE, bỏ nhãn chờ. SELF_ENROLL có thể chủ động đăng ký, không đồng nghĩa bắt buộc.
- **PRG-12/15 · VERIFIED AS-IS.** learner/learner-catalog.dto.ts:38–65 giới hạn q, kind, status, page, pageSize. Trim, lowercase, tìm tên/mã, tính tổng theo tìm kiếm trước lọc trạng thái. Tổng tab độc lập. common/pagination.ts:45–71 chặn trang vượt biên. Tính trạng thái vẫn đọc toàn bộ khóa ACTIVE phù hợp trước khi cắt trang. Đây là chi phí còn lại với tài khoản lớn. Không phân trang lại phía trình duyệt.
- **PRG-13 · VERIFIED AS-IS ngoài P04-01/09.** admin/programs/programs.controller.ts:23–71 kiểm course:view/create/update/delete. programs.service.ts:160–220 kiểm đủ ID khi xếp, copy cấu hình, template, pinned và liên kết, đặt code null, learnerOrder 0, DRAFT. save:229–298 kiểm trùng, phạm vi khóa, thay thành viên trong rbac.mutate. Phân công có quyền course_assignment:create riêng, enrollment-targets.service.ts:50–79,270–331. Theo xác nhận, giao gói có thể tạo ACTIVE trước cho DRAFT. API kiểm 4 hàng, 3 khóa hiển thị và GET khóa nháp 404.
- **PRG-14/16/17 · B-010.** B-010 trong BUGS là tranh chấp đăng ký tài khoản, đã chạy riêng. B10 trong FL-04 là vòng đời đọc. FE lib/api.ts:266–300 truyền signal, useAsyncResource hủy và loại kết quả cũ. useProgramRegistration.ts:33–44 khóa gửi, GET lại trong finally. MobileLayout đổi tại 48rem. Dùng lại CardFooterAction và token Brand v2. Chạy reduced motion, kiểm không tràn ngang và mất phản hồi POST không tự gửi lại. Chưa đo chuyển động từng icon.

## Kiểm chứng

Node v24.24.0 khớp .nvmrc 24, pnpm 10.28.2. PostgreSQL dùng container riêng fl04-db tại 127.0.0.1:55484. backend/test/postgres-test-db.ts tạo và hủy schema ngẫu nhiên, kiểm lại còn 0 schema e2e trước khi dừng container. Không dùng database máy chủ cổng 5432.

```powershell
$env:NODE_ENV='test'
$env:INTERNAL_API_KEY=' '
$env:TEST_DATABASE_URL='postgresql://postgres:fl04@127.0.0.1:55484/postgres'
$env:DATABASE_URL=$env:TEST_DATABASE_URL
pnpm --filter lets-learn test:e2e --runInBand --testTimeout=90000 "admin-courses|catalog-fl02|auth-fl01" -t "FL-04|FL-03|FL-02|applies each course|deduplicates concurrent|pages searched|rejects inactive accounts|rejects direct requests"
pnpm --filter lets-learn test:e2e --runInBand --testTimeout=90000 auth-fl01 -t B-010
```

PASS 20 ca trong 3 suite và 1 ca B-010 riêng. Bằng chứng backend/test/admin-courses.e2e-spec.ts:91–235,384–541,600. Test ban đầu nhầm số hàng giao gói với số khóa hiển thị. Kiểm riêng cả hai và so toàn bộ hàng trước/sau gỡ liên kết.

PASS hai build, hai lệnh tsc và ESLint riêng cho test. Trong shell thường, chạy mỗi build một lần. TypeScript frontend ban đầu lỗi unknown trong JSX, đã sửa và chạy lại. Lint toàn frontend có 0 lỗi, 2 cảnh báo có sẵn tại theme-toggle.tsx:25 và site-settings-context.tsx:70.

```powershell
pnpm --filter lets-learn build
pnpm --dir backend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend lint
pnpm --dir frontend exec tsc --noEmit
pnpm --filter lets-learn-web-frontend build
pnpm --dir frontend exec eslint tests/fl04-program.spec.ts
```

Playwright dùng Next production cục bộ, Chromium headless, phiên và API mock. Cấu hình tạm do Playwright quản lý server.

```powershell
$env:LMS_TEST_WEB_URL='http://127.0.0.1:55443'
$env:NEXTAUTH_URL=$env:LMS_TEST_WEB_URL
$env:NEXTAUTH_SECRET=[guid]::NewGuid().ToString()
$env:FL04_WEB=(Resolve-Path frontend).Path
Set-Content "$env:TEMP/fl04.config.cjs" "module.exports={testDir:process.env.FL04_WEB+'/tests',webServer:{command:'node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 55443',cwd:process.env.FL04_WEB,port:55443}}"
pnpm --dir frontend exec playwright test fl04-program.spec.ts --config="$env:TEMP/fl04.config.cjs" --workers=1 --reporter=line --output="$env:TEMP/fl04-browser"
pnpm --dir frontend exec playwright test fl04-program.spec.ts --config="$env:TEMP/fl04.config.cjs" --workers=1 --reporter=line --output="$env:TEMP/fl04-browser" -g 'FL-04 admin'
```

PASS 4 ca học viên tại 390, 767, 768, 1280px và 1 ca admin bổ sung. Lần đầu chọn nhầm thẻ grid ẩn trên mobile, đã đổi sang kiểm phần tử hiển thị. Chưa kiểm chứng full regression, luồng trình duyệt nối API thật, chuyển giữa hai tài khoản thật, ma trận đánh giá/bài tập/chứng chỉ, giao diện admin trên điện thoại, tải lớn hoặc hai cửa sổ nhân bản đồng thời. Không có quyết định nghiệp vụ còn chờ. Xem kết quả rà soát cuối bên dưới.

## Rà soát cuối · COMPLETED — READY FOR MERGE

**P04-05 · Medium · CONFIRMED, đã sửa.** LC:479–504 từng dùng PENDING của một khóa như nhánh OR độc lập. Kiểm thử PostgreSQL tại backend/test/admin-courses.e2e-spec.ts:126 tái hiện hai lộ trình xuất hiện sai. Đã đặt nhánh này dưới điều kiện APPROVED của chính người học ở cấp lộ trình. Giữ các nhánh ACTIVE, PENDING cấp lộ trình và phân công phù hợp. Cùng điều kiện cho danh sách và số tổng. Kiểm thử đạt lần lượt 0, 1, 2 lộ trình. Quy tắc giao theo cá nhân, vai trò và đơn vị dùng assignmentAudience tại BE enrollments/mandatory-course.ts:18–43.

**Giới hạn dữ liệu.** backend/prisma/schema.prisma:604–613 và BE enrollments/program-registration.ts:65–72 cho thấy yêu cầu cấp khóa được tạo với courseId, không lưu programId nguồn. Không thể quy nó cho một lộ trình cụ thể. Nếu chỉ có yêu cầu này, kể cả khi phát sinh từ lộ trình mở, My Courses không tự thêm lộ trình. Không thay schema.

**P04-02 · PASS.** frontend/tests/fl04-program.spec.ts:110 đổi phiên NextAuth giả lập A sang B không tải lại trang, giữ truy vấn A và tạm giữ phản hồi B. Liên kết A biến mất trước khi B nhận dữ liệu. Sau khi trả B rồi giải phóng phản hồi A, kiểm tra request cũ bị hủy, giao diện chỉ còn dữ liệu B. Dùng lại bản build hiện có. Chưa kiểm chứng với hai phiên thật.

Node v24.24.0 khớp .nvmrc 24, pnpm 10.28.2. Dùng lại biến môi trường và cấu hình Playwright ở trên, PostgreSQL riêng 55484. PASS 3 ca API, 1 smoke Chromium, TypeScript hai ứng dụng và lint tệp smoke. Không chạy lại build hoặc toàn bộ suite.

```powershell
pnpm --filter lets-learn test:e2e --runInBand --testTimeout=90000 admin-courses -t "FL-04 requires program evidence|FL-04 lists only matching|FL-04 shares active"
pnpm --dir frontend exec playwright test fl04-program.spec.ts --config="$env:TEMP/fl04.config.cjs" --workers=1 --reporter=line --output="$env:TEMP/fl04-switch" -g P04-02
pnpm --dir backend exec tsc --noEmit
pnpm --dir frontend exec tsc --noEmit
pnpm --dir frontend exec eslint tests/fl04-program.spec.ts
```
