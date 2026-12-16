# FL-17 · Kiểm toán và triển khai chương trình, thẻ, phân công

[Luồng quản trị](flows/FL-17-training-rules.md) · [Tổng quan](PROJECT_OVERVIEW.md) · [Sổ lỗi](BUGS.md)

Ngày 15/12/2026. Nhánh `fix/fl-17-programs-tags-assignments`. `aa7972e` là tổ tiên của `b4ed53be87bfb25d9dd994d3a2ea60a777622b43` trên nhánh FL-16. Main đã nhận PR 8 tại `71ab8eba11848d09585d9a3f276f4c818d05bce2`, cùng cây mã với b4ed53b. Đã cập nhật nhánh bằng fast-forward trước khi commit. Giữ thứ tự FL-02 đến FL-17.

## Phạm vi và quyết định

Chủ sản phẩm duyệt trên phiên làm việc này. D17-01 giữ phân công tập trung toàn default-academic và duyệt theo FL-03. D17-02 chỉ xuất bản chương trình có ít nhất một khóa và tất cả đã xuất bản, gồm khóa nội bộ. D17-03 giữ chương trình nếu có bất kỳ yêu cầu ghi danh nào. D17-04 thêm khóa vào chương trình đã giao AUTO_ENROLL cần cả quyền giao và đồng bộ ngay. D17-05 cho giao trước DRAFT, chặn giao mới ARCHIVED và trùng hoàn toàn. D17-06 khôi phục từ ARCHIVED khi còn AUTO_ENROLL cần course_assignment:create và đồng bộ toàn bộ người hiện khớp. Không có thay đổi cấu trúc Prisma, phiên bản chương trình, hàng đợi, reset tiến độ hay thu hồi chứng chỉ.

## Phát hiện và cách tái hiện

Đường dẫn tương đối từ `backend/src` trừ khi nêu rõ. Số dòng chỉ điểm kiểm tra sau sửa. Các dòng CONFIRMED đã được xử lý. Bằng chứng đọc mã và bằng chứng chạy được tách ở cuối.

| Mã · mức · ASN | Phân loại · nguồn | Tái hiện, nguyên nhân và ảnh hưởng | Xử lý, kiểm tra và giới hạn |
|---|---|---|---|
| F17-01 High · 01,02,09,10 | CONFIRMED · admin/assignments/assignments.service.ts:25,85 và enrollment-targets.service.ts:198,225,444 | Tài khoản active nhưng thiếu membership học viện xuất hiện trong options, có thể nhận khóa qua ID hoặc nhóm. List chấp nhận mọi programId. Guard trước đây chỉ kiểm quyền. | D17-01 lọc membership, nội dung hỗn hợp, ID và số lượng, dùng AcademicAccess. Test FL17 membership và Phase 3 private. Chưa chạy ma trận tài khoản riêng qua mọi route. |
| F17-02 High · 01,02,16 | CONFIRMED · rbac/rbac.service.ts:118, rbac/permissions.guard.ts:22 | Qua guard rồi chờ TenantConfig trong lúc bị thu hồi quyền vẫn có thể ghi. | Kiểm lại phiên, actor, membership và quyền sau khóa cho ghi chương trình, thẻ, assignment, duyệt. D kiểm 403, không có rule mới. Thu hồi riêng session chưa thử race. |
| F17-03 High · 10,15,16 | CONFIRMED · admin/assignments/enrollment-targets.service.ts:42, enrollments/mandatory-course.ts:42 | Reconcile đọc vị trí trước transaction. JSON cũ lẫn loại target hoặc nhóm không còn điều kiện có thể mở rộng đối tượng. | Đọc sau FOR SHARE, ràng buộc targetType từng nhánh. B bắt được lỗi khi Prisma bỏ OR rỗng trong lần sửa đầu. Dùng nhánh riêng từng ID. Giới hạn theo luồng nhân sự bên dưới. |
| F17-04 High · 03,05,06,12,15 | CONFIRMED · admin/programs/programs.service.ts:239,357,392 | Có thể xuất bản rỗng, thay danh sách mà không cấp enrollment mới và xóa mất liên kết yêu cầu đã xử lý do SetNull. | D17-02/03/04 kiểm cấu hình hiệu lực và quyền kép, ghi cùng transaction. C, ca editor, Phase 3. Không sửa ngược dữ liệu đã mất liên kết. |
| F17-05 High · 04,05,17,18 | CONFIRMED · frontend/components/admin/courses/ProgramForm.tsx:67,121 | Mở chương trình quota 1, sửa tiêu đề, payload ghi 0. Thay đổi điều kiện hoàn thành live. | Khởi tạo từ bản ghi, trường số 0–500, giữ khi lưu. Chrome mock kiểm biên 501, thứ tự và payload. |
| F17-06 Medium · 09,11,13,16 | CONFIRMED · admin/assignments/assignments.service.ts:145 và enrollment-targets.service.ts:380 | Hai lần gửi giống nhau tạo hai rule. Gói chung khóa lặp ghi và đếm theo nguồn, trước đây đọc rồi ghi từng cặp. | D17-05 trả 409, loại trùng trong batch, upsert PostgreSQL theo cặp. A và ca đảo thứ tự đích. Không hợp nhất rule cũ. |
| F17-07 Medium · 11,13,14 | CONFIRMED · enrollments/mandatory-course.ts:86, enrollments/enrollments.service.ts:96,235, admin/assignments/enrollment-targets.service.ts:412 | Xóa nguồn sớm nhất vẫn để hạn trên enrollment. Duyệt gói từng lấy hạn một khóa cho cả gói. | Đọc nghĩa vụ hiện hành cho GET danh sách và trạng thái, tính lịch duyệt theo khóa. Test đổi hạn, FL-03 và A. Cột vật lý là lịch đã ghi, có thể cũ. |
| F17-08 Medium · 15 | CONFIRMED · admin/enterprise-users/enterprise-users.service.ts:205,356,482 và admin/org-units/org-units.service.ts:387 | Tạo mới, đổi role hoặc bật lại cùng đơn vị bỏ qua reconcile. | Gọi sau commit. Test FL-15 bao phủ chuyển đơn vị. Chưa kiểm chứng mọi nhánh HR. |
| F17-09 Medium · 17,18 | CONFIRMED · frontend/app/admin/layout.tsx:21, frontend/components/admin/courses/AssignmentForm.tsx:188, hooks/useCourseBuilder.ts:36 trong frontend | Kiểm quyền xem khóa thay cho phân công chặn người chỉ có quyền giao. URL không đổi giữa hai tài khoản có thể giữ state cũ. Mạng đứt lúc lưu chỉ hiện lỗi chung, dễ tạo lại. | Kiểm theo tab, remount theo user, quyền nút từ API, khóa đồng bộ, cảnh báo và tải lại danh sách. Chrome mock cắt kết nối. Chưa thử chuyển tài khoản thật. |
| F17-10 Medium · 07,08 | CONFIRMED · admin/tags/tags.service.ts:8,69 | Số lượng khóa dùng thẻ có thể đếm cả workspace khác. | Chỉ đếm liên kết khóa học thuật. Test xóa thẻ giữ khóa, số đếm riêng kiểm bằng mã. |
| B-005, B-025, B-028 · 02,10,12,13 | ALREADY FIXED · backend/test/admin-courses.e2e-spec.ts:469, backend/test/admin-phase3.scenarios.cjs:670,1085 | Chỉ có quyền duyệt, GROUP kèm userIds và giao lại enrollment cũ. B-028 là lỗi fixture dùng trạng thái completed. | Hồi quy PostgreSQL. Giữ ACTIVE và progress 75. Fixture mới có role hệ thống, câu khảo sát RATING, tách công khai, sửa chương trước lịch sử. Không nới FL-12/16. |
| V17-01 · 04,07,08 | VERIFIED AS-IS · learner/learning-progress.util.ts:108, admin/admin.service.ts:437,597, backend/prisma/schema.prisma:883 | Đọc công thức, thử quota lớn và xóa thẻ. | Giữ giới hạn theo số khóa tự chọn hiện có, liên kết cascade chỉ xóa hàng nối. |
| V17-02 · 03,11 | FALSE POSITIVE · enrollments/active-enrollment.ts:23 | Có enrollment DRAFT không đồng nghĩa đã mở quyền học. | FL-03/04 tiếp tục kiểm PUBLISHED. Khóa nội bộ có quyền ACTIVE được học. |

## 1. Quyền và ranh giới

JWT có sub và jti, AuthSession còn hiệu lực, account và membership học thuật active. Role.isSystemAdmin hoặc console kèm quyền cụ thể. InternalApiKeyGuard cấu hình khóa riêng, BFF kiểm same-origin trước ghi và chuyển khóa máy chủ. Xem `auth/jwt.strategy.ts`, `auth/internal-api-key.guard.ts:55`, `frontend/app/api/bff/[...path]/route.ts:84,98,125,173`. Không dùng User.role để cấp quyền API.

| Tài nguyên dưới /admin | Đọc | Ghi |
|---|---|---|
| programs, course-options | course:view | create và duplicate dùng course:create, sửa trạng thái/pin/reorder dùng update, xóa dùng delete |
| tags | tag:view | tag:create/update/delete tương ứng. Nối thẻ trong builder theo quyền sửa nội dung |
| course-assignments, options | course_assignment:view | create toàn học viện, delete theo quyền delete. POST :id/sync cần quyền create. Không có PATCH hoặc detail |
| enrollment-requests | course_assignment:view và phạm vi | update để duyệt/từ chối. System Admin toàn cục, người khác theo cây quản lý hiện tại, không quản lý trả 403, ID ngoài phạm vi trả 404 |

## 2–4. Chương trình, tiến độ và lịch sử

| Thao tác | Điều kiện và kết quả |
|---|---|
| Soạn DRAFT | title trim 1–200, code tùy chọn tối đa 50, chuẩn hóa hoa và unique, mô tả dạng chuỗi, cover HTTP(S), /images hoặc /media. Không có trường titleI18n. ID template phải tồn tại. |
| PUBLISHED | Kiểm khi gửi status PUBLISHED hoặc thay danh sách đang xuất bản. Tối đa 1.000 courseId học thuật khác nhau. Không dùng isPublic làm điều kiện. Không tự hạ chương trình nếu sau đó khóa bị lưu trữ. |
| Thứ tự | order không âm, mặc định vị trí, cùng giá trị phân xử bằng courseId. PATCH reorder sắp toàn bộ chương trình, tối đa 10.000 ID, từ chối thiếu, trùng, lạ. |
| Required và elective | R bắt buộc, E tự chọn, q = min(E, max(R bằng 0 thì 1, ngược lại 0, quota)). Mẫu số R + q, tử số số bắt buộc xong + min(q, tự chọn xong). Rỗng đạt 0%, chưa hoàn thành. Từng khóa dùng computeCourseProgress. |
| staged | Khóa bắt buộc chưa xong đầu tiên chặn khóa chưa xong phía sau trên đường này. Tự chọn không chặn. Quyền độc lập giữ nguyên. |
| Sửa live | Đọc mới tính lại khóa hiển thị, thứ tự, quota và hoàn thành, có thể giảm tiến độ chương trình. Không thay nội dung khóa, chứng chỉ, tiến độ hay lịch sử duyệt. Thêm khóa vào gói có AUTO hoặc khôi phục gói cần cả course:update và course_assignment:create. Bỏ khóa chỉ bỏ nghĩa vụ từ gói. |
| Duplicate, ARCHIVED và DELETE | Bản sao DRAFT, code null, giữ cấu hình và thứ tự, không mang rule hay lịch sử. Lưu trữ ngừng cấp mới và không xóa enrollment. Có rule hoặc yêu cầu bất kỳ trả 409 khi xóa. Không suy ra tham gia từ một enrollment độc lập. |

## 5. Thẻ

| Mục | Quy tắc |
|---|---|
| Danh mục chung | GET/POST/PATCH/DELETE, không có loại, trạng thái, reorder hay thẻ chương trình trực tiếp. vi, zh-TW, en cần ít nhất một tên. So khớp NFKC, trim, gộp khoảng trắng và chữ thường giữa các bản dịch. Chưa có giới hạn riêng cho độ dài tên. |
| Liên kết | CourseTag, QuestionTag có khóa kép. validateTags kiểm số ID, thay trong giao dịch. Bản sao khóa giữ metadata. Xóa thẻ gỡ liên kết, không xóa câu hỏi, khóa hoặc lịch sử. Bộ lọc tìm khóa dùng tagId. Phân bố thẻ dashboard mô tả nội dung học, không đo năng lực. |

## 6–8. Đích và chế độ

Chỉ một trường courseId, courseIds, programId hoặc programIds. Mảng nội dung tối đa 100, mỗi mảng đích tối đa 1.000, không lặp trong mảng. Ngày ISO hợp lệ, note tối đa 10.000. ValidationPipe whitelist. Chuẩn hóa bỏ đích không tương thích trước kiểm tra. Rule trùng xét tài nguyên, targetType, tập ID không phụ thuộc thứ tự, policy, thời điểm và ghi chú đã trim. Không phân biệt người tạo. Khác hạn hoặc khác chế độ giữ riêng.

| Đích | Có trong userIds | Đơn vị trong cây | Có một role trùng | Kết quả với thành viên active |
|---|---|---|---|---|
| GROUP | bất kỳ | có | bất kỳ | nhận một lần |
| GROUP | bất kỳ | không hoặc thiếu | có | nhận một lần |
| GROUP | có | không | không | không nhận |
| GROUP | bất kỳ | không chọn đơn vị | không chọn role | 400 |
| INDIVIDUAL | có | bất kỳ | bất kỳ | nhận đúng ID |
| INDIVIDUAL | không | có | có | không nhận, rỗng trả 400 |

Đơn vị đích phải active, xét hậu duệ chống vòng lặp, không cắt độ sâu. ID cá nhân không đủ điều kiện trả 400. Đối tượng nhóm không active bị bỏ qua. Không chấp nhận tài nguyên private, gói trộn private hoặc giao mới cho chính tài nguyên ARCHIVED.

| Đường cấp | Tác động |
|---|---|
| AUTO_ENROLL mặc định | Giao hành chính cả bắt buộc và tự chọn, kể cả nội bộ hoặc ASSIGNED_ONLY và ghi danh trước khóa DRAFT (gói DRAFT chỉ lưu rule), bỏ qua thành viên ARCHIVED. Không tự duyệt PENDING. |
| SELF_ENROLL hoặc AssignmentPolicy.APPROVAL_REQUIRED hiện có | Không tự cấp enrollment hay nghĩa vụ. Không biến rule thành đơn chờ duyệt. |
| Tự đăng ký hoặc duyệt gói FL-03 | Chỉ khóa công khai đã xuất bản đủ điều kiện. PUBLIC cấp, APPROVAL_REQUIRED tạo yêu cầu riêng, ASSIGNED_ONLY cần giao. Giữ lịch SELF_ENROLL khi duyệt theo FL-03. |

## 9–10. Ma trận ghi danh và nghĩa vụ

| Trước | Nguồn và mode | Đích hiện tại | Khóa và chính sách | Enrollment | Nghĩa vụ | Lịch sử |
|---|---|---|---|---|---|---|
| Chưa có | Cá nhân AUTO | đúng ID | PUBLISHED nội bộ, ASSIGNED_ONLY | ACTIVE | có, kể cả không hạn | tạo mới |
| CANCELLED | Vai trò AUTO | khớp | PUBLISHED, PUBLIC | tái kích hoạt cùng ID | có | giữ |
| Đã xong | Đơn vị và gói AUTO | khớp cả hai | PUBLISHED, cần duyệt | dùng chung | một khóa, xong không quá hạn | giữ VideoProgress |
| ACTIVE | Hai gói AUTO | mất một nhóm | PUBLISHED bất kỳ | giữ | hạn sớm nhất nguồn còn khớp | giữ |
| ACTIVE | AUTO cuối bị xóa | không còn | PUBLISHED bất kỳ | giữ | hết bắt buộc | giữ |
| Đang chờ | Gói AUTO đã xuất bản | khớp | khóa DRAFT | ghi danh trước | chưa hiện để học | giữ PENDING |
| Chưa có | Nhóm SELF | khớp | PUBLISHED cần duyệt | chưa cấp | không | giữ |
| Chưa có | Nhóm AUTO | đã chuyển ra | PUBLISHED bất kỳ | không tạo | không | giữ |
| ACTIVE | Gói ARCHIVED | từng khớp | PUBLISHED | giữ | bỏ nguồn lưu trữ | giữ |

Dashboard gộp theo courseId, lấy min dueAt khác null. Nguồn không hạn vẫn chặn hủy. Danh sách và trạng thái enrollment đọc hạn bắt buộc live. Cột Enrollment.dueAt và assignmentRuleId là lịch lưu lúc cấp, không đại diện toàn bộ nguồn. My Courses dùng mandatoryCourseIds, My Programs theo bằng chứng FL-04. Không tìm thấy phép tính hạn CourseAssignmentRule riêng trong Team Center. Danh sách quản trị đếm theo rule.

## 11–12. Đồng bộ và giao dịch

| Sự kiện | Bảo đảm và khôi phục |
|---|---|
| POST giao hoặc thêm khóa vào gói AUTO | TenantConfig FOR UPDATE rồi kiểm lại quyền, khóa chương trình khi sửa, xác định đối tượng và upsert theo thứ tự userId, courseId. Một giao dịch 20 giây, lỗi rollback cả rule và enrollment. Ghi theo tập để tránh truy vấn từng cặp. Khôi phục xử lý mọi khóa đủ điều kiện, tải cây và ứng viên một lần, xét rule theo hạn tăng dần, mỗi người chỉ ghi một lần. Cần tuần tự với HR, FL-16 và hủy FL-03. Tập lớn vẫn có thể chờ hoặc timeout. |
| Tạo/import nhân viên, tạo manager kèm đơn vị, đổi role, chuyển quyền admin, bật lại, đổi đơn vị, chuyển tạm hoặc hoàn trả | Sau commit, mỗi user một transaction FOR SHARE trên TenantConfig, đọc lại account, membership, role, cây và rule. Chỉ đồng bộ chương trình và khóa PUBLISHED. Không khóa toàn bộ cây trong một transaction. |
| Di chuyển cây | Theo FL-15 chỉ 100 thành viên active đầu theo id. Lỗi từng người ghi log và trả failedUserIds trong service, không rollback nhân sự. Dùng Đồng bộ theo từng rule và tiếp tục đến hết trang (D17-07). |
| Gỡ rule, rời nhóm, đổi quota/thứ tự | Đọc lại nghĩa vụ, giữ enrollment. Xuất bản lại từng khóa chỉ xét rule liên quan. Sửa trực tiếp DB không chạy đồng bộ. Giao trước đã có enrollment mở học theo trạng thái khóa. |
| Timeout giao diện | Xem lại danh sách có thẩm quyền trước khi gửi lại. Không tự retry. Giao và thêm khóa là nguyên tử. Lỗi đồng bộ HR sau commit độc lập với kết quả lưu HR. |

## API và phát hành

Ba danh sách programs, tags và course-assignments bổ sung capabilities.create/update/delete. GET quản trị liên quan private, no-store. enrolledCount đếm cặp học viên–khóa duy nhất trong batch, kể cả dùng lại. Giao trùng trả 409, đích sai trả 400, tài nguyên ngoài phạm vi hoặc không được giao trả 404, thiếu quyền trả 403. Triển khai backend trước frontend vì giao diện đóng thao tác khi thiếu capabilities. PostgreSQL cần gen_random_uuid(). Không cần migrate, không tự triển khai.

## Kiểm chứng và giới hạn

Node `v24.24.0` khớp `.nvmrc` 24 và yêu cầu Jest từ 24.9, pnpm `10.28.2`. PostgreSQL 19 tạm trên loopback cổng 55417. TEST_DATABASE_URL và DATABASE_URL trỏ vào cụm test, JWT_SECRET và INTERNAL_API_KEY ngẫu nhiên theo tiến trình. Dùng postgres-test-db.ts với schema e2e ngẫu nhiên, kiểm còn 0 schema và dừng cụm. Không dùng DB ứng dụng. Test HTTP chạy với guard, test service FL-17 gọi trực tiếp trên DB thật.

| Lệnh kiểm tra | Kết quả |
|---|---|
| `pnpm --filter lets-learn build` | PASS sau thay đổi cuối |
| `pnpm exec tsc --noEmit` chạy trong backend và frontend | PASS cả hai sau rà soát |
| `pnpm --filter lets-learn-web-frontend build` | PASS trước lần chỉnh cuối về probe theo tab và hàm xử lý lỗi dùng chung. Bản cuối kiểm TypeScript và Chrome dev, chưa build production lại |
| `pnpm --filter lets-learn-web-frontend lint` | FAIL khi nạp eslint-config-next do thiếu eslint-plugin-import. Chưa kiểm chứng lint mã |
| `pnpm --filter lets-learn test --runInBand 'enrollment-targets.service\|learning-progress.util\|learner-dashboard.service'` | PASS 1/1 mock số truy vấn. Chỉ khớp suite enrollment-targets |
| `pnpm --filter lets-learn test:e2e --runInBand 'fl17\|admin-phase3\|admin-courses\|fl15-org-units-security' -t 'FL-17\|admin course management\|Phase 3a\|enforces tree integrity\|D15-04'` | PASS 29, lọc bỏ 6. admin-courses 19/19, Phase 3 một kịch bản tổng hợp, FL-15 hai ca và FL-17 bảy ca tại thời điểm chạy |
| `pnpm --filter lets-learn test:e2e --runInBand 'fl17\|admin-phase3\|fl14-rbac-security\|fl15-org-units-security' -t 'FL-17\|Phase 3a\|enforces tree integrity\|enforces InternalApiKeyGuard\|D14-03'` | PASS 12, lọc bỏ 9 sau bổ sung đếm theo cặp và hook HR. Không cộng dồn các lần chạy |
| `pnpm --filter lets-learn test:e2e --runInBand fl17` | PASS 9/9 sau sửa khôi phục và tải đối tượng một lần. Không chạy lại toàn bộ FL-01–16 |
| `node scripts/verify-fl17.mjs --dev` trong frontend | PASS Chrome 1280×900, session và BFF mock, chặn quyền GET /admin/courses. Quota, reorder, GROUP/INDIVIDUAL, SELF_ENROLL, gửi hai lần, ngắt mạng, tải lại, phân trang chậm và đổi tab khi options chưa về. Ngắt request có chủ đích, không mô phỏng server commit thật |

Lần đầu chạy riêng D15-04 thiếu admin do phụ thuộc fixture ca đầu, đã chọn thêm ca tạo fixture. Phase 3 ban đầu lỗi 403 do chỉ có role cũ, sau đó gặp giả định công khai, duyệt và sửa cấu trúc cũ. Đã tạo câu hỏi khảo sát hợp lệ theo FL-12, chưa tái hiện độc lập lỗi survey trước khi cập nhật fixture. Bộ admin-courses phát hiện lệch giờ UTC+7 khi dùng SQL mới, đã chuyển rõ về UTC và kiểm lại.

### PostgreSQL A–D

`backend/test/fl17.e2e-spec.ts` giữ TenantConfig bằng transaction điều phối, kiểm chuỗi chờ bằng truy vấn đệ quy pg_blocking_pids trong pg_stat_activity trước khi nhả khóa. Không coi việc chạy song song là bằng chứng. A và C yêu cầu hai thao tác cùng chờ. B và D cập nhật trong transaction giữ khóa trước commit.

- A giao trực tiếp và qua chương trình. Một enrollment cũ CANCELLED trở lại ACTIVE, giữ ID, progress 100 và VideoProgress, hạn sớm hơn đúng UTC.
- B bỏ đơn vị trong lúc chờ. Không có enrollment mới từ ảnh chụp cũ. Không có role và cây không làm GROUP mở rộng.
- C thêm khóa và giao gói đồng thời, người nhận cũ và mới đều có khóa. Bỏ thành viên làm hết nghĩa vụ tương ứng, giữ lịch sử.
- D xóa role trước khi giao lấy khóa. Trả 403, không ghi rule.

### Standards

Rà soát độc lập ghi nhận hai điểm bảo trì mức thấp. Đã dùng SessionActor cho chữ ký service và useBuilderError cho xử lý mất mạng, giữ khóa từng dòng. Không phát hiện vi phạm bắt buộc trong phần được rà. Đã đối chiếu lại tài liệu sau khi cập nhật.

### Spec

Rà soát độc lập ghi nhận ba điểm. Rủi ro cao nhất là gói lưu trữ được thêm khóa nhưng thiếu đồng bộ khi khôi phục. D17-06 đã xử lý và có test PostgreSQL. Hai điểm còn lại là probe course:view chặn tab phân công và tải lại cây cho từng rule. Đã dùng probe riêng theo tab và dùng chung truy vấn cây, ứng viên cho cả gói. Vẫn cần giới hạn vận hành với nhóm lớn.

### Chưa kiểm chứng

Chưa benchmark nhóm cực lớn, tranh chấp xóa thẻ với gắn thẻ, đua xóa chương trình với tạo yêu cầu mới, toàn bộ nhánh nhập HR và thu hồi riêng AuthSession. Chưa kiểm chứng giao diện trên thiết bị thật, đổi tài khoản thật, mọi locale và theme, HTTP timeout sau khi máy chủ đã commit hoặc đối chiếu đầy đủ AuditLog. D17-07 bổ sung log thành công, đồng bộ lúc xuất bản và HTTP như dưới đây.

## D17-07 · Đối soát khi xuất bản, 15/12/2026

Đã tái hiện trước sửa trên PostgreSQL 16.16 tại mốc 6dae16c. Khi đổi vai trò sau giao trước, HR bỏ qua nội dung nháp và PATCH xuất bản trả 200 nhưng thiếu Enrollment cho cả khóa và gói. Giao gói nháp chứa khóa đã xuất bản còn có thể cấp sớm. Xem [quy trình và cách phục hồi](flows/FL-17-training-rules.md).

Các đường PATCH /admin/courses/:id, /admin/courses/:id/status và /courses/:id dùng reconcileCoursePublication. ProgramsService.save dùng chung reconcileGrants. Sau khóa TenantConfig và kiểm tra lại phiên, quyền và đối tượng, giao dịch chỉ đối soát AUTO_ENROLL liên quan khi chuyển sang PUBLISHED hoặc theo D17-04/06. Gói nháp chưa cấp quyền. Nếu phải tạo hoặc kích hoạt lại ghi danh, thiếu course_assignment:create làm giao dịch xuất bản thất bại. Giao trước khóa đơn và chính sách FL-03 giữ nguyên.

AuditLog ghi COURSE_ASSIGNMENT.CREATE theo rule, RECONCILE theo nguồn cấp khi xuất bản hoặc cập nhật gói và khi HR cấp bù, SYNC theo trang. Ghi cùng giao dịch, actor HTTP hoặc SYSTEM cho HR. Khôi phục bằng xuất bản lại nếu rollback, hoặc Đồng bộ từng trang cho nội dung đã xuất bản. Mỗi trang đọc lại đối tượng, dùng after theo ID, không có ảnh chụp xuyên trang. Giới hạn 100 người mỗi trang thủ công khác với xuất bản nguyên tử toàn nhóm. Nhóm rất lớn vẫn có thể gặp timeout.

### Standards

Rà soát phát hiện thiếu kiểm thử phạm vi workspace của sync. Đã bổ sung gọi bằng người có quyền với rule khóa riêng, xác nhận 404 và không có ghi danh. Giao diện dùng Button, thông báo và hướng dẫn GROUP theo vi, en, zh-TW.

### Spec

Rà soát giới hạn trong diff D17-07. `pnpm --filter lets-learn test:e2e --runInBand fl17-publication` đạt 6/6, InternalApiKeyGuard bật, schema PostgreSQL 16.16 cô lập trên 55417. Có kiểm tra từ chối thiếu khóa nội bộ, đổi vai trò và đơn vị, 403 khi cấp thêm, giữ giao trước, lưu trữ, 409 trùng, loại chính sách khác, 102 người đổi điều kiện giữa trang, lặp với tiến độ 100 và log CREATE, RECONCILE, SYNC. `pnpm exec tsc --noEmit` đạt ở backend và frontend, Node v24.24.0 đúng .nvmrc 24, pnpm 10.28.2.

Chưa kiểm chứng giao diện thực tế, tải lớn, lỗi mạng sau commit, mô phỏng lỗi 503 và đối chiếu chứng chỉ trực tiếp trong đợt này. Không chạy lại toàn bộ luồng, lint hay build production. Không thêm migration, queue hoặc worker.
