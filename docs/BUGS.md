# Bảng phát hiện QA

[Quay về tổng quan](PROJECT_OVERVIEW.md#10-bảng-bug-đã-phát-hiện)

**27 phát hiện theo mức độ** · 🔴 Critical 1 · 🟠 High 4 · 🟡 Medium 18 · 🟢 Low 4.

**Cách đọc**. Các mô tả và vị trí dựa trên source tại commit `d4b7c9255545fcfea20b2dc0fabe2cff0fd73749`. Ca tái hiện là đặc tả hồi quy để chạy với dữ liệu giả trong môi trường tách biệt. Bảng giữ bằng chứng snapshot. Mục xử lý bên dưới dẫn đến dòng hiện tại, ca kiểm chứng và quyết định còn mở.

| ID                      | Mức độ      | Flow/Màn hình                                                                                                                                   | File:dòng                                                                                                                                                                                                                                                   | Mô tả                                                                                                                                                                                                         | Cách tái hiện / ca hồi quy                                                                                                                    | Đề xuất                                                                                                                                | Trạng thái                         |
| ----------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| <a id="b-001"></a>B-001 | 🔴 Critical | [FL-16](flows/FL-16-course-admin.md) / S-28, S-29, S-31, S-32                                                                                   | `backend/src/courses/courses.controller.ts:47`, `backend/src/courses/courses.service.ts:280`, `backend/src/admin/admin.service.ts:552`, `backend/prisma/schema.prisma:497`                                                                                  | Đường xóa legacy gọi course.delete trực tiếp. Nếu quan hệ còn lại cho phép xóa, cascade xóa enrollment và tiến độ. Đường admin kiểm tra enrollments/assignments trước khi xóa.                                | Ca hồi quy trên fixture riêng với khóa đã có enrollment phải trả 409 và giữ các bản ghi liên quan cho mọi đường xóa.                          | Dùng chung nghiệp vụ delete/archive, kiểm các phụ thuộc trong transaction và kiểm thử toàn bộ entry point.                             | Đã sửa · đã kiểm chứng |
| <a id="b-002"></a>B-002 | 🟠 High     | [FL-01](flows/FL-01-auth.md) / S-08, S-07                                                                                                       | `backend/src/auth/constants.ts:2`, `frontend/lib/auth.ts:93`, `backend/src/auth/jwt.strategy.ts:13`                                                                                                                                                         | Backend JWT và NextAuth đều có fallback secret cố định trong source khi biến cấu hình trống. Deploy thiếu biến vẫn có đường sử dụng mặc định.                                                                 | Khởi động cấu hình production fixture thiếu từng biến bắt buộc và kiểm app phải từ chối startup hoặc auth.                                    | Bắt buộc secret mạnh qua validation khi bootstrap, luân chuyển nếu triển khai từng dùng giá trị mặc định.                              | Đã sửa · đã kiểm chứng |
| <a id="b-004"></a>B-004 | 🟠 High     | [FL-08](flows/FL-08-assessment.md) / S-16, S-17, S-33                                                                                           | `frontend/components/learner/AssessmentTakerView.tsx:164`, `frontend/components/learner/AssessmentTakerView.tsx:414`, `backend/src/learner/learner-work.dto.ts:4`, `backend/src/learner/learner-work.service.ts:679`                                        | Time limit của từng lượt được tính từ đồng hồ client và nháp. Submit server kiểm availableFrom/dueAt và quota nhưng thiếu phiên thi với start/deadline riêng.                                                 | Dùng đồng hồ giả trong test service của một đề có time limit và dueAt xa hơn. Kiểm kết quả khi phiên thi đã hết thời lượng.                   | Tạo attempt session có startedAt/expiresAt do server cấp, gắn vào ghi điểm và xác minh idempotency.                                    | Đã sửa · đã kiểm chứng |
| <a id="b-005"></a>B-005 | 🟠 High     | [FL-04](flows/FL-04-program.md), [FL-03](flows/FL-03-enrollment.md) / S-13, S-15, S-10, S-28                                                    | `backend/src/learner/learner-catalog.service.ts:493`, `backend/src/learner/learner-catalog.service.ts:549`, `backend/src/enrollments/enrollments.service.ts:40`                                                                                             | Program áp policy cấp program rồi tạo enrollment cho các khóa PUBLISHED, không áp policy riêng từng khóa. Hành vi cũ có thể cấp khóa ASSIGNED_ONLY hoặc APPROVAL_REQUIRED qua chương trình.       | Dùng fixture chương trình tự đăng ký chứa khóa yêu cầu duyệt, đối soát với yêu cầu nghiệp vụ và ghi trạng thái kỳ vọng.                       | Áp chính sách từng khóa trong hai đường đăng ký và tách quyền phân công chủ động.                       | Đã sửa · đã kiểm chứng |
| <a id="b-006"></a>B-006 | 🟠 High     | [FL-16](flows/FL-16-course-admin.md) / S-28, S-29, S-31, S-32                                                                                   | `backend/src/courses/courses.service.ts:271`, `backend/src/organizations/legacy-access.interceptor.ts:127`, `backend/src/admin/admin.service.ts:421`                                                                                                        | Đường PATCH legacy cho phép status nhưng ghi data trực tiếp, có thể để status và isPublic lệch nhau.                                                                                                          | Đổi trạng thái qua mỗi controller trên fixture khóa mặc định rồi tra cả status, isPublic và khả năng hiển thị public.                         | Đưa transition vào service dùng chung và luôn derive isPublic từ status cho default-academic.                                          | Đã sửa · đã kiểm chứng |
| <a id="b-007"></a>B-007 | 🟡 Medium   | [FL-05](flows/FL-05-dashboard-profile.md) / S-14, S-20                                                                                          | `frontend/app/profile/page.tsx:151`, `frontend/app/profile/page.tsx:418`, `backend/src/users/users.controller.ts:28`, `backend/src/organizations/legacy-access.interceptor.ts:27`                                                                           | Form lưu hồ sơ chỉ bật toast thông báo tính năng chưa có và đóng chế độ sửa. Tên/email đang nhập không được gửi hoặc lưu.                                                                                     | Nhập tên mới, lưu, tải lại. Giá trị lấy từ phiên ban đầu.                                                                                     | Nối các trường đã được chính sách cho phép vào DTO profile, cập nhật session sau lưu và xử lý email theo luồng quyền riêng.            | Đã sửa · đã kiểm chứng |
| <a id="b-008"></a>B-008 | 🟡 Medium   | [FL-02](flows/FL-02-catalog.md) / S-01, S-09, S-10                                                                                              | `frontend/app/courses/[id]/page.tsx:40`, `frontend/lib/api.ts:167`                                                                                                                                                                                          | SSR trả trang not-found cho mọi lỗi tải khóa, kể cả timeout và 5xx.                                                                                                                                           | Mock detail API lần lượt 404, 500 và timeout, kiểm 404 khác lỗi có thể thử lại.                                                               | Chỉ gọi notFound khi 404. Chuyển các lỗi khác vào boundary phù hợp.                                                                    | Đã sửa · đã kiểm chứng |
| <a id="b-009"></a>B-009 | 🟡 Medium   | [FL-26](flows/FL-26-ai.md) / S-10, S-11, S-30, S-33                                                                                             | `backend/src/ai/ai.service.ts:49`, `backend/src/ai/ai-json.service.ts:56`                                                                                                                                                                                   | Study Coach không thiết lập timeout tại lần gọi provider, trong khi nhánh AI JSON có deadline cụ thể.                                                                                                         | Dùng upstream mock chậm và kiểm request kết thúc trong thời gian ứng dụng cam kết.                                                            | Thêm AbortSignal timeout, chuẩn hóa response lỗi và quan sát latency theo provider.                                                    | Đã sửa · đã kiểm chứng |
| <a id="b-010"></a>B-010 | 🟡 Medium   | [FL-01](flows/FL-01-auth.md) / S-08, S-07                                                                                                       | `backend/src/auth/auth.service.ts:49`, `backend/src/auth/auth.service.ts:68`, `backend/prisma/schema.prisma:14`                                                                                                                                             | Hai đăng ký cùng username/email có thể cùng qua bước đọc. Unique index chặn ghi trùng, nhưng register không ánh xạ lỗi unique lúc create thành lỗi trùng thân thiện.                                          | Chạy hai đăng ký đồng thời với dữ liệu demo giống nhau, kỳ vọng lỗi trùng ổn định cho request thua.                                           | Bắt P2002 ngay tại create, trả mã lỗi API nhất quán và kiểm thử concurrency.                                                           | Đã sửa · đã kiểm chứng |
| <a id="b-011"></a>B-011 | 🟡 Medium   | [FL-03](flows/FL-03-enrollment.md), [FL-04](flows/FL-04-program.md) / S-10, S-28, S-13, S-15                                                    | `backend/src/enrollments/enrollments.service.ts:47`, `backend/src/learner/learner-catalog.service.ts:524`, `backend/prisma/schema.prisma:447`, `backend/prisma/migrations/20261207150000_course_builder_programs_homework/migration.sql:139`                | Cả hai đường approval dùng findFirst rồi create, schema Prisma không có unique cho một yêu cầu PENDING trên từng target và learner.                                                                           | Đồng bộ hai yêu cầu PENDING trong test DB riêng, kiểm chỉ có một hàng PENDING cho mỗi đối tượng.                                              | Áp unique có điều kiện hoặc khóa theo learner/target, làm create idempotent. Đối chiếu migration hiện hành.                            | Đã sửa · đã kiểm chứng |
| <a id="b-012"></a>B-012 | 🟡 Medium   | [FL-05](flows/FL-05-dashboard-profile.md) / S-14, S-20                                                                                          | `frontend/app/profile/page.tsx:118`, `frontend/app/profile/page.tsx:131`, `frontend/lib/api.ts:454`                                                                                                                                                         | Hồ sơ gửi N request tiến độ tuần tự. Lỗi ở một khóa bị ánh xạ vào mảng rỗng, khiến UI có thể hiển thị như chưa có tiến độ.                                                                                    | Fixture nhiều khóa, trì hoãn một response và để một response trả lỗi, quan sát thời gian và số liệu.                                          | Trả tiến độ theo batch hoặc trong projections enrollment, thể hiện lỗi riêng thay vì số liệu rỗng.                                     | Đã sửa · đã kiểm chứng |
| <a id="b-013"></a>B-013 | 🟡 Medium   | [FL-02](flows/FL-02-catalog.md) / S-01, S-09, S-10                                                                                              | `backend/src/learner/learner-catalog.service.ts:66`, `backend/src/learner/learner-catalog.service.ts:266`                                                                                                                                                   | Danh mục đọc tập khóa/lộ trình rồi lọc, sort và paginate trong bộ nhớ. Giới hạn pageSize không giới hạn dữ liệu đọc.                                                                                          | Đo query rows, heap và thời gian với fixture lớn, yêu cầu trang đầu có pageSize nhỏ.                                                          | Đưa điều kiện tìm kiếm/phân trang vào DB và tính counts bằng aggregate theo policy.                                                    | Đã sửa · đã kiểm chứng |
| <a id="b-014"></a>B-014 | 🟡 Medium   | [FL-14](flows/FL-14-accounts-rbac.md), [FL-16](flows/FL-16-course-admin.md) / S-46, S-47, S-42, S-43, S-28, S-29, S-31, S-32                    | `frontend/app/admin/layout.tsx:26`, `frontend/app/admin/layout.tsx:45`, `frontend/hooks/useAdminResource.ts:55`                                                                                                                                             | Admin layout dùng request probe để quyết định quyền. Timeout hoặc 5xx khiến người đã đăng nhập bị đưa sang signin, giống lỗi quyền.                                                                           | Giả lập request probe của tài khoản RBAC được cấp trả 503 và kiểm trang hiển thị lỗi có retry.                                                | Tách trạng thái auth, 403 và lỗi hạ tầng. Dùng khả năng truy cập có kiểu thay cho probe dữ liệu nặng.                                  | Đã sửa · đã kiểm chứng |
| <a id="b-015"></a>B-015 | 🟡 Medium   | [FL-21](flows/FL-21-workspace.md) / S-21, S-22, S-23                                                                                            | `frontend/lib/organizations.ts:148`, `frontend/app/organizations/[id]/page.tsx:155`                                                                                                                                                                         | Client workspace dùng fetch không truyền signal hoặc timeout, nên tải hoặc thao tác có thể chờ lâu khi upstream không kết thúc.                                                                               | Giữ response ở mocked network rồi điều hướng khỏi workspace. Kiểm timeout, hủy request và phản hồi lỗi.                                       | Dùng API wrapper có timeout và hủy khi unmount, phân biệt network/HTTP/abort.                                                          | Đã sửa · đã kiểm chứng |
| <a id="b-016"></a>B-016 | 🟡 Medium   | [FL-22](flows/FL-22-org-training.md) / S-23, S-24                                                                                               | `backend/src/organizations/training.service.ts:52`, `backend/src/organizations/training.service.ts:54`, `backend/prisma/schema.prisma:598`                                                                                                                  | Giao đào tạo kiểm assignment hiện có rồi tạo trong transaction nhưng chưa thấy unique active-assignment hay khóa cùng target. Hai giao việc đồng thời có thể cùng tạo cycle.                                  | Fixture hai thao tác assign đồng thời cùng user/khóa. Kiểm số assignment còn hiệu lực và thông báo.                                           | Thêm unique có điều kiện/khoá ghi và xử lý tái thử an toàn.                                                                            | Đã sửa · đã kiểm chứng |
| <a id="b-017"></a>B-017 | 🟡 Medium   | [FL-16](flows/FL-16-course-admin.md), [FL-25](flows/FL-25-attendance.md) / S-28, S-29, S-31, S-32, S-25, S-26                                   | `backend/src/admin/admin.service.ts:290`, `backend/src/admin/admin.service.ts:316`, `backend/src/progress/course-completion.service.ts:26`                                                                                                                  | Field requireAttendanceForCompletion đi qua DTO và có validation, nhưng create ép false và completion không đọc field. Cần chốt việc duy trì contract hiện tại vì tính năng chưa nối.                         | Bài kiểm tra hợp đồng kiểm input, dữ liệu đọc lại và hiệu ứng điểm danh lên trạng thái hoàn thành.                                            | Nếu chưa triển khai, làm rõ field/đáp ứng API. Nếu bật, triển khai state machine và chỉ dùng chế độ xác nhận hợp lệ.                   | Đã sửa · đã kiểm chứng |
| <a id="b-018"></a>B-018 | 🟢 Low      | [FL-19](flows/FL-19-site-config.md), [FL-28](flows/FL-28-support.md) / S-44, S-20, S-11, S-01, S-02, S-03, S-04, S-05, S-06                     | `frontend/app/layout.tsx:45`, `frontend/lib/i18n/use-locale.ts:37`, `frontend/components/admin/CreateLessonModal.tsx:107`                                                                                                                                   | Root html vẫn khai báo en khi đổi locale. Một số form legacy có UI tiếng Anh cố định.                                                                                                                         | Chuyển vi/zh-TW, đọc document.documentElement.lang và mở form lesson.                                                                         | Đồng bộ lang từ locale và chuyển copy của form còn lại vào dictionary.                                                                 | Đã sửa · đã kiểm chứng |
| <a id="b-019"></a>B-019 | 🟢 Low      | [FL-19](flows/FL-19-site-config.md), [FL-02](flows/FL-02-catalog.md) / S-44, S-20, S-11, S-01, S-09, S-10                                       | `frontend/lib/site-settings-context.tsx:73`, `frontend/app/courses/[id]/page.tsx:10`                                                                                                                                                                        | Provider global gán document.title bằng siteName và observer ghi lại khi title route thay đổi, có thể xóa title khóa trên client.                                                                             | Đi qua hai trang khóa khác nhau sau khi mount và so sánh metadata route với tiêu đề tab.                                                      | Đưa siteName vào metadata template hoặc chỉ cập nhật nhánh mặc định khi page không có title.                                           | Đã sửa · đã kiểm chứng |
| <a id="b-020"></a>B-020 | 🟢 Low      | [FL-01](flows/FL-01-auth.md), [FL-02](flows/FL-02-catalog.md) / S-08, S-07, S-01, S-09, S-10                                                    | `frontend/lib/api-client.ts:3`, `frontend/lib/api-client.ts:25`, `backend/prisma/schema.prisma:176`                                                                                                                                                         | Client Axios cũ khai báo ID kiểu number và chưa thấy import runtime. Có nguy cơ sai kiểu nếu dùng lại.                                                                                                        | Tìm import/static references toàn repo và kiểm contract với Course.id UUID trước khi dùng module.                                             | Xóa module khi xác nhận không có entry point ngoài repo, hoặc chuẩn hóa dùng API client hiện hành và string IDs.                       | Đã sửa · đã kiểm chứng |
| <a id="b-021"></a>B-021 | 🟢 Low      | [FL-26](flows/FL-26-ai.md) / S-10, S-11, S-30, S-33                                                                                             | `backend/src/admin/courses/course-builder.service.ts:213`, `backend/src/admin/courses/course-builder.service.ts:226`, `backend/src/admin/courses/course-builder.service.ts:245`                                                                             | Route báo vectorizedCount và lưu timestamp từ snapshot/hash, không có lời gọi embedding hay kho vector trong method.                                                                                          | Fixture chạy action vectorize và đối chiếu write set với kỳ vọng embedding thực tế.                                                           | Đổi tên action nếu chỉ thống kê nội dung, hoặc triển khai pipeline với trạng thái xử lý thực.                                          | Đã sửa · đã kiểm chứng |
| <a id="b-022"></a>B-022 | 🟡 Medium   | [FL-27](flows/FL-27-startup-jobs.md), [FL-18](flows/FL-18-media.md), [FL-14](flows/FL-14-accounts-rbac.md) / S-39, S-31, S-46, S-47, S-42, S-43 | `backend/test/migration.e2e-spec.ts:6`, `backend/prisma/schema.prisma:1136`, `backend/test/admin-tags-media.scenarios.cjs:160`, `backend/prisma/schema.prisma:745`, `backend/test/admin-org-rbac.scenarios.cjs:305`, `backend/src/rbac/rbac.constants.ts:9` | Ba kỳ vọng fixture đã lệch source. Migration thiếu 11 bảng trong danh sách expected, media thiếu ATTENDANCE_SIGNATURE, và ma trận course_homework thiếu review/delete.                                        | Đã chạy Jest trên PostgreSQL riêng với Node 24. Các assertion tương ứng đều thất bại ở danh sách expected.                                    | Đồng bộ expected tables, category và policy permissions với migration/schema/luật nghiệp vụ, giữ kiểm tra phát hiện drift có chủ đích. | Đã sửa · đã kiểm chứng |
| <a id="b-023"></a>B-023 | 🟡 Medium   | [FL-07](flows/FL-07-homework.md) / S-31, S-11, S-16                                                                                             | `backend/test/homework.e2e-spec.ts:1130`, `backend/src/homework/homework.service.ts:2090`, `backend/src/homework/homework.service.ts:2427`, `frontend/components/admin/courses/builder/homework/HomeworkSettingsStudio.tsx:209`                             | Khi course còn assignment PUBLISHED, cập nhật legacy homeworkEnabled=false vẫn dẫn tới course flag true sau tính lại. E2E kỳ vọng tạm dừng toàn khóa, editor hiện gửi flag từ trạng thái assignment mặc định. | Đã thấy GET trả true trong Jest sau khi PATCH trả 200. Dùng khóa fixture có bài tập thường và legacy để chốt kết quả đúng.                    | Quy định rõ công tắc là theo course hay chỉ assignment mặc định, thống nhất tên/contract và test lịch sử nộp sau đổi cờ.               | Đã sửa · đã kiểm chứng |
| <a id="b-024"></a>B-024 | 🟡 Medium   | [FL-07](flows/FL-07-homework.md), [FL-10](flows/FL-10-certificates.md) / S-31, S-11, S-16, S-12, S-18, S-37, S-25                               | `backend/test/homework.e2e-spec.ts:1188`, `backend/test/homework.e2e-spec.ts:1274`, `backend/test/homework.e2e-spec.ts:1340`, `backend/prisma/schema.prisma:206`, `backend/src/progress/course-completion.service.ts:233`                                   | Hai kịch bản chứng chỉ homework tạo khóa mà không bật certificationEnabled. Chúng kỳ vọng bản ghi chứng chỉ dù khóa fixture dùng mặc định false của Prisma.                                                   | Jest chạy ra không có Certificate ở hai assertion. Script riêng pass khi có cờ đúng và kiểm cả ca tắt cấp chứng chỉ.                          | Bật cờ trong fixture kịch bản phải cấp, giữ ca chứng minh hoàn thành khóa vẫn được tính khi tắt cấp chứng chỉ.                         | Đã sửa · đã kiểm chứng |
| <a id="b-025"></a>B-025 | 🟡 Medium   | [FL-17](flows/FL-17-training-rules.md) / S-28, S-45, S-14                                                                                       | `backend/test/admin-phase3.scenarios.cjs:662`, `backend/src/admin/assignments/assignments.service.ts:253`, `backend/src/admin/assignments/assignments.service.ts:256`                                                                                       | Kịch bản gửi userIds cùng targetType GROUP, service chỉ giữ userIds cho INDIVIDUAL. Jest quan sát enrolledCount 4 trong khi test đòi 6, cần chốt semantics target kết hợp.                                    | Đã có assertion thất bại với fixture course builder. Đối soát thành viên theo điều kiện GROUP và số enrollment sau một lần giao.              | Định nghĩa tường minh GROUP có nhận danh sách user bổ sung không. Đồng bộ DTO, UI và assertions theo quyết định.                       | Đã sửa · đã kiểm chứng |
| <a id="b-026"></a>B-026 | 🟡 Medium | [FL-14](flows/FL-14-accounts-rbac.md) / S-41 | `backend/test/org-unit-transfers.scenarios.cjs:87` | So sánh object JSON MBTI bằng strict deep equality trong Jest có thể thất bại khi payload đến từ realm khác. | Chạy `org-unit-transfers.e2e-spec.ts` trong Jest VM và giữ đối chiếu đầy đủ các trường. | Parse HTTP JSON trong realm của fixture. | Đã sửa · đã kiểm chứng |
| <a id="b-027"></a>B-027 | 🟡 Medium | [FL-16](flows/FL-16-course-admin.md) / S-32 | `frontend/components/admin/CreateLessonModal.tsx:79`, `backend/src/lessons/dto/create-lesson.dto.ts:18`, `frontend/components/admin/EditLessonModal.tsx:112` | Form legacy ép UUID khóa sang số. Interceptor lọc duration trong khi DTO tạo yêu cầu duration. Form sửa đọc/gửi description nhưng Lesson lưu content. | Tạo bài bằng UUID, sửa nội dung qua API, đọc lại cùng khóa. | Giữ UUID xuyên suốt, hiển thị các trường có API lưu được. | Đã sửa · đã kiểm chứng |
| <a id="b-028"></a>B-028 | 🟡 Medium | [FL-17](flows/FL-17-training-rules.md) / S-28, S-45 | `backend/test/admin-phase3.scenarios.cjs:1061` | Fixture giao lại khóa ghi status completed, trái enum EnrollmentStatus hiện tại. | Chạy Jest Phase 3, Prisma dừng ở lệnh update trước assertion bảo toàn tiến độ. | Dùng ACTIVE và giữ kiểm tra progress=75 sau giao lại. | Đã sửa · đã kiểm chứng |

## Xử lý trên worktree

Các thay đổi bên dưới hiện nằm trong worktree. Node `24.24.0` khớp `.nvmrc` và pnpm `10.28.2` được gọi qua `node24 pnpm.cjs`. Jest dùng PostgreSQL 16 tại cổng host `55439`, mỗi suite tự tạo schema tạm.

### B-001

Xóa legacy bỏ qua quan hệ cascade. Hai route chạy cùng kiểm tra phụ thuộc dưới khóa hàng Course trước khi xóa. GET/DELETE legacy vẫn theo phạm vi public hiện tại. `backend/src/courses/academic-course-lifecycle.ts:80`, `backend/test/admin-courses.e2e-spec.ts:208`.

Ca legacy trước sửa trả 200 thay cho 409. PASS hai đường trả 409 và giữ enrollment, VideoProgress. Suite admin-courses kiểm cả xóa khóa admin chưa sử dụng.

### B-002

Bootstrap Nest từ chối JWT_SECRET production trống, ngắn hoặc giá trị mặc định. NextAuth từ chối cấu hình tương tự khi xử lý auth production. Bí mật runtime phải độc lập và có tối thiểu 32 byte. `backend/src/auth/constants.ts:2`, `backend/src/main.ts:11`, `frontend/lib/auth.ts:11`.

PASS fixture production. Nest từ chối khởi động với JWT_SECRET trống, NextAuth trả 500 khi NEXTAUTH_SECRET trống và 200 với secret fixture hợp lệ. Môi trường triển khai thật chưa kiểm chứng.

### B-004

Submit trước đây chấm cả khi chưa có phiên. Start tạo hoặc trả lại cùng phiên cho cùng học viên/đề, chặn lộ câu trước start, lưu hạn theo giờ server và chặn nộp quá hạn. Phiên hết hạn tính vào quota với đề giới hạn lượt. Gửi lại sessionId đã chấm trả attempt cũ. Nháp timed chỉ dùng lại cho cùng phiên. `backend/src/learner/learner-work.service.ts:530`, `backend/src/learner/learner-work.service.ts:737`, `backend/test/admin-courses.e2e-spec.ts:243`, `backend/test/migration.e2e-spec.ts:64`.

Ca trước sửa trả 201 thay cho 403 khi nộp thiếu phiên. PASS API thiếu/sai/hết hạn session, start đồng thời, cấp thêm lượt, chống chấm lặp. Migration PASS trên schema sạch và fixture có attempt sẵn. PASS Playwright mock start, reload, resume cùng mã phiên và hết hạn. Đợt tiếp tục FL-08 bổ sung kiểm chứng `resultScope` theo cây `OrgUnit`, thu hồi quyền khi chờ khóa giao dịch, `AFTER_PERFECT` điểm thô, 4 chế độ `AnswerRevealRule`, hết hạn đề untimed không tự nộp và đồng thời duyệt bài tập + thi đạt cuối khóa ([FL-08](FL-08-AUDIT-AND-IMPLEMENTATION-PLAN.md)).

### B-005

Đăng ký và duyệt chương trình trước đây cấp enrollment theo danh sách khóa thành viên. Hai luồng hiện chạy cùng chính sách cấp khóa đã xuất bản của workspace mặc định. `PUBLIC` biểu diễn tự đăng ký và tạo enrollment nếu còn thiếu. `APPROVAL_REQUIRED` dùng yêu cầu duyệt riêng của khóa. `ASSIGNED_ONLY` cần đường phân công. Quyền `course_assignment:create` cho phép giao theo gói đối với chương trình thuộc phạm vi workspace mặc định. Giữ enrollment và tiến độ sẵn có. `backend/src/enrollments/program-registration.ts:36`, `backend/src/learner/learner-catalog.service.ts:430`, `backend/src/admin/assignments/enrollment-requests.service.ts:79`, `backend/test/admin-courses.e2e-spec.ts:86`.

Ca hồi quy trước bản sửa thất bại vì duyệt chương trình cấp cả khóa hạn chế và khóa nháp. PASS ca sau sửa kiểm tự đăng ký, duyệt chương trình, yêu cầu duyệt riêng, thao tác lặp, quyền duyệt tách khỏi phân công, giữ progress và cập nhật hạn sớm hơn theo rule. PASS Playwright với API mock kiểm thông báo khóa còn hạn chế và nút đăng ký sau khi thêm khóa tự đăng ký.

### B-006

PATCH legacy ghi status trực tiếp. Hai đường dùng chung publicationUpdate để cập nhật isPublic và giữ ngày xuất bản đã có. Legacy chấp nhận status hoặc isPublished trong phạm vi hiện tại. `backend/src/courses/academic-course-lifecycle.ts:31`, `backend/src/courses/courses.service.ts:277`, `backend/test/admin-courses.e2e-spec.ts:208`.

Ca API kiểm ARCHIVED, isPublic=false và không còn trong GET /courses.

### B-007

Settings trước đây không gửi form. PUT /users/profile lấy ID từ JWT, cập nhật firstName/lastName. Email hiển thị chỉ đọc. NextAuth lấy tên từ backend khi làm mới phiên. `backend/src/users/users.controller.ts:17`, `frontend/app/profile/page.tsx:132`, `backend/test/admin-courses.e2e-spec.ts:113`.

API kiểm ghi/truy xuất tên, bỏ qua email/role/id gửi kèm và trả 401 khi thiếu JWT. PASS Playwright với API/session mock, lưu và tải lại trang hiện tên mới. Đợt kiểm toán FL-05 bổ sung chặn tên toàn khoảng trắng (`400`) và kiểm tra cô lập hồ sơ khi đổi tài khoản ([FL-05](FL-05-AUDIT-AND-IMPLEMENTATION-PLAN.md)).

### B-008

Route khóa từng quy mọi lỗi sang notFound. Dữ liệu vắng hoặc HTTP 404 đi đúng trang not-found, lỗi hạ tầng được giữ để boundary xử lý. `frontend/app/courses/[id]/page.tsx:12`, `frontend/app/error.tsx:10`.

PASS Playwright với upstream 404, 500 và timeout. Chỉ 404 hiển thị trang khóa vắng, hai lỗi còn lại hiện nút thử lại. Đã kiểm tra lại ở đợt FL-02 với Next.js + NestJS + PostgreSQL thật cho khóa `DRAFT`/`ARCHIVED`.

### B-009

Fetch và đọc body OpenRouter có cùng deadline 30 giây. Trả 504 khi hết hạn và 502 khi lỗi provider. `backend/src/ai/ai.service.ts:51`, `backend/test/admin-courses.e2e-spec.ts:86`.

Ca API dùng upstream mock và deadline rút ngắn, không gọi provider thật.

### B-010

Kiểm trùng trước ghi chỉ giúp lỗi sớm. Prisma P2002 lúc create cũng được ánh xạ 409 và giữ nguyên thông báo. `backend/src/auth/auth.service.ts:89`, `backend/test/admin-courses.e2e-spec.ts:113`.

Ca API gửi đồng thời cùng username/email và kiểm 201/409.

### B-011

Tạo PENDING đi qua helper chung. Khóa giao dịch theo học viên và loại/ID đối tượng bao quanh read/create. Dữ liệu lịch sử giữ nguyên. `backend/src/enrollments/pending-enrollment-request.ts:5`, `backend/test/admin-courses.e2e-spec.ts:133`.

Ca API gửi bốn yêu cầu đồng thời trên từng target và kiểm một PENDING.

### B-012

Hồ sơ dùng completedLessonCount trong projections enrollment, lọc theo người gọi. Lỗi tải enrollment đi qua trạng thái lỗi có retry, toàn bộ số liệu không bị quy về 0. `backend/src/enrollments/enrollments.service.ts:125`, `frontend/app/profile/page.tsx:178`, `backend/test/admin-courses.e2e-spec.ts:157`.

Ca API đối chiếu hai học viên cùng bài. PASS Playwright với API 503 hiện lỗi/thử lại và không hiển thị thống kê rỗng. Đợt kiểm toán FL-05 bổ sung tính trạng thái hoàn thành qua `computeCourseProgress` trên `/enrollments/my-courses` và lazy-load theo tab trên desktop `/profile` ([FL-05](FL-05-AUDIT-AND-IMPLEMENTATION-PLAN.md)).

### B-013

PostgreSQL lọc scope, tìm kiếm, đếm và chọn trang. API tải card đã chọn trong cùng snapshot. Thứ tự chữ dùng collation của DB, ID làm thứ tự phụ cố định. `backend/src/learner/catalog-page.ts:8`, `backend/src/learner/learner-catalog.service.ts:41`, `backend/test/admin-courses.e2e-spec.ts:157`.

Ca API kiểm từ khóa qua HTML, khóa ASSIGNED_ONLY, counts, lọc enrolled và clamp trang. PASS benchmark HTTP trên 5.000 khóa: trả 5 mục và chỉ đọc chi tiết 5 ID. Một request đã làm nóng mất 50,7 ms, heap Node tăng khoảng 1.013 KiB và Prisma ghi 8 truy vấn. Ở đợt kiểm toán FL-02 (`CAT-09`), đã bỏ subquery đếm bài học/lượt ghi danh khi không sort theo `lessons`/`popular`, giảm thời gian xuống 23,78–28,67 ms trên 5.000 khóa (`pageSize=5`).

### B-014

Probe phân biệt thiếu phiên hoặc 401, từ chối quyền/phạm vi 403 hoặc 404, và lỗi hạ tầng có nút thử lại. Tiếp tục dùng quyền của endpoint hiện hành. `frontend/app/admin/layout.tsx:46`, `frontend/hooks/useAdminResource.ts:18`.

PASS Playwright với probe 503, giữ URL admin và thử lại thành công khi upstream trả 200.

### B-015

Wrapper dùng deadline 15 giây, kết hợp AbortSignal của người gọi. Trang chi tiết hủy tải workspace và báo cáo cũ khi đổi scope hoặc rời màn hình. `frontend/lib/organizations.ts:149`, `frontend/app/organizations/[id]/page.tsx:125`.

PASS Playwright giữ response để kiểm deadline 15 giây và xác nhận trình duyệt hủy request khi điều hướng.

### B-016

Luật hiện tại tái sử dụng assignment chưa hủy. Khóa theo org/course/user, lấy khóa theo thứ tự ổn định cho batch, rồi mới kiểm và tạo cycle/notice. `backend/src/organizations/training.service.ts:53`, `backend/test/organizations.e2e-spec.ts:84`.

Ca API hai yêu cầu song song nhận cùng assignment và chỉ tạo một cycle.

### B-017

Migration đã tắt cờ và luật nghiệp vụ giữ điểm danh ngoài điều kiện hoàn thành. Admin create/update trả 400 cho true, tiếp tục nhận false và đọc field cũ. `backend/src/admin/admin.service.ts:278`, `backend/prisma/migrations/20261219100000_disable_attendance_completion_gate/migration.sql:1`.

PASS ca API offline create/update trả 400 khi bật và giữ false.

### B-018

[FL-28](flows/FL-28-support.md) kiểm tra thêm chuyển vi, zh-TW, en và tải lại /help. Thuộc tính lang được đồng bộ tại `frontend/lib/site-settings-context.tsx:50`. Lỗi chữ tiếng Anh cố định trên desktop nằm ở bản sao FAQ và form liên hệ. Hai bố cục hiện dùng chung thành phần theo locale.

Root HTML dùng default locale của repo và đồng bộ lang khi đổi locale. Form tạo và sửa bài legacy dùng dictionary vi, zh-TW, en. `frontend/app/layout.tsx:47`, `frontend/lib/site-settings-context.tsx:28`, `frontend/components/admin/CreateLessonModal.tsx:52`.

PASS Playwright đọc HTML lang (`vi`, `zh-TW`, `en`) và kiểm i18n trên `fl19-site-settings.spec.ts` (mở form lesson legacy ở `vi`/`zh-TW` đã kiểm trước đó và đối chiếu tĩnh `CreateLessonModal.tsx`/`EditLessonModal.tsx`).

### B-019

Metadata mặc định dùng tên hệ thống. Provider cập nhật phần tên thương hiệu của title khi khớp template và giữ phần tên khóa. `frontend/app/layout.tsx:28`, `frontend/lib/site-settings-context.tsx:75`.

PASS Playwright với hai khóa và thương hiệu thay đổi. Cả hai title mang tên từng khóa. Đợt kiểm toán FL-02 đã sửa đồng bộ `<title>` streaming trong `SiteSettingsProvider` (theo dõi thêm `document.body` và `usePathname()`) để `document.title` luôn giữ tên khóa kèm tên thương hiệu động từ `site-settings/public`. Đã tái xác nhận bằng Playwright ở đợt kiểm toán FL-19 (`frontend/tests/fl19-site-settings.spec.ts`).

### B-020

git grep không thấy import runtime của module. Giữ đường dẫn và export cho consumer chưa biết, đổi kiểu ID khóa, enrollment và tài khoản thành string theo Prisma. `frontend/lib/api-client.ts:3`, `frontend/lib/api-client.ts:129`.

PASS đối chiếu `git grep -n api-client -- frontend` và TypeScript frontend (module đã được gỡ bỏ và không còn tham chiếu).

### B-021

Dữ liệu ghi là hash và timestamp snapshot. Route analyze-content báo số chương phân tích và ước lượng token/point. Route vectorize và shape cũ được giữ làm alias. `backend/src/admin/courses/course-builder.controller.ts:116`, `backend/src/admin/courses/course-builder.service.ts:213`, `backend/test/admin-phase3.scenarios.cjs:166`.

Fixture API kiểm write set, thống kê và alias.

### B-022

Expected bảng, category và quyền đã lệch schema/migration/ma trận. Fixture dùng danh sách tường minh để tiếp tục phát hiện drift. `backend/test/migration.e2e-spec.ts:6`, `backend/test/admin-tags-media.scenarios.cjs:161`, `backend/test/admin-org-rbac.scenarios.cjs:305`.

Kiểm bằng ba suite migration, admin-tags-media và admin-org-rbac.

### B-023

Editor gửi cờ theo bài legacy mặc định, service tính Course.homeworkEnabled từ các assignment đã publish. Bản sửa giữ trạng thái legacy khi PATCH bỏ field và trả cờ tổng hợp sau đồng bộ. `backend/src/homework/homework.service.ts:2392`, `backend/test/homework.e2e-spec.ts:1126`.

Fixture giữ bài riêng đã publish khi tắt legacy và giữ lịch sử khi bỏ xuất bản các bài còn lại.

### B-024

Fixture kỳ vọng cấp chứng chỉ nhưng khóa dùng mặc định false. Bật certificationEnabled cho các khóa fixture cần cấp. Ca tắt cờ vẫn nằm trong script kiểm hoàn thành khóa. `backend/test/homework.e2e-spec.ts:1209`, `backend/test/course-gates-completion.verify.cjs:418`.

Kiểm bằng suite homework và script course-gates-completion. Đã tái xác nhận ở đợt kiểm toán FL-10 (`backend/test/certificates-fl10.verify.cjs`, [FL-10](FL-10-AUDIT-AND-IMPLEMENTATION-PLAN.md)): hoàn thành khóa với `certificationEnabled=false` vẫn hợp lệ và không cấp chứng chỉ mới; chứng chỉ `APPROVED` lịch sử vẫn xem/tải được khi tắt cờ hoặc tắt module `certifications` (`D10-03`).

### B-025

UI chọn GROUP hoặc INDIVIDUAL. GROUP lấy hợp đơn vị/cây con và vai trò, INDIVIDUAL lấy userIds. Fixture giữ user ngoài scope để kiểm không được cấp enrollment khi gửi kèm GROUP. `backend/src/admin/assignments/assignments.service.ts:253`, `backend/test/admin-phase3.scenarios.cjs:662`.

Fixture hai người × hai khóa, bỏ qua tài khoản không nằm trong nhóm.

### B-026

Node fetch trả object JSON từ realm khác Jest. Parse text bằng JSON.parse trong fixture để giữ strict equality với expected. `backend/test/org-unit-transfers.scenarios.cjs:48`.

Kiểm bằng suite org-unit-transfers.

### B-027

Form gửi UUID string, không còn trường duration/order không được ghi. Admin append sau order lớn nhất. Form sửa đọc content và ghi content. `frontend/components/admin/CreateLessonModal.tsx:72`, `frontend/components/admin/EditLessonModal.tsx:82`, `backend/src/admin/admin.service.ts:493`, `backend/test/admin-courses.e2e-spec.ts:181`.

Ca API tạo/sửa bài bằng UUID đã chạy và được tái xác nhận tại đợt đóng FL-19: PostgreSQL E2E (`backend/test/fl19-site-settings.e2e-spec.ts` — `POST /admin/lessons`, `PATCH /admin/lessons/:id`, `GET /admin/lessons` trên PostgreSQL 16 cổng `5439`) và Playwright UI smoke test (`frontend/tests/fl19-site-settings.spec.ts` — `CreateLessonModal.tsx` gửi `courseId` UUID string, `EditLessonModal.tsx` nạp/gửi `content` cùng i18n `t.legacyLessons`). Ghi nhận thêm từ baseline lint: `CreateLessonModal.tsx:118` và `EditLessonModal.tsx:125` có lỗi `react-hooks/refs` tồn tại sẵn từ baseline `0f243fd` để bảo trì riêng.

### B-028

Fixture giờ dùng trạng thái ACTIVE hợp lệ và kiểm progress 75 sau khi giao lại. `backend/test/admin-phase3.scenarios.cjs:1061`.

Đã tái hiện fixture cũ lỗi Prisma khi ghi completed.

## Lệnh kiểm chứng worktree

`$auditNode` trỏ đến executable Node 24.24.0 tại `%TEMP%/lets-learn-audit-d4b7c925/tools/node_modules/node/bin/node.exe`. `$pnpmEntry` trỏ đến `%APPDATA%/npm/node_modules/pnpm/bin/pnpm.cjs` (pnpm 10.28.2). Cả hai lần build pnpm chạy với thư mục Node 24 ở đầu PATH.

| Kiểm tra | Lệnh PowerShell | Kết quả |
| --- | --- | --- |
| Backend build | `& $auditNode $pnpmEntry --filter lets-learn build` | PASS |
| Backend TypeScript | `& $auditNode node_modules/typescript/bin/tsc --noEmit` tại backend | PASS |
| Frontend lint | `& $auditNode $pnpmEntry --filter lets-learn-web-frontend lint` | PASS, 0 lỗi, 22 cảnh báo |
| Frontend build | `& $auditNode $pnpmEntry --filter lets-learn-web-frontend build` | PASS |
| Frontend TypeScript | `& $auditNode node_modules/typescript/bin/tsc --noEmit` tại frontend | PASS |
| Toàn bộ Jest E2E | `& $auditNode --experimental-vm-modules node_modules/jest/bin/jest.js --config test/jest-e2e.json --runInBand --watchman=false --testTimeout=15000` tại backend | PASS, 10 suite, 39 ca |
| Cửa học và chứng chỉ | `& $auditNode test/course-gates-completion.verify.cjs` tại backend | PASS, 9 ca |
| Luật đề thi | `& $auditNode test/assessment-exam-rules.verify.cjs` tại backend | PASS, 5 ca |
| Secret production Nest | `$env:NODE_ENV='production'; $env:JWT_SECRET=' '; & $auditNode dist/main.js` tại backend | PASS, ứng dụng từ chối startup với exit 1 |
| NextAuth và luồng giao diện | `& $auditNode "$env:TEMP/lets-learn-bugs-browser.cjs"`, `& $auditNode "$env:TEMP/lets-learn-bugs-browser-extra.cjs"` và `& $auditNode "$env:TEMP/lets-learn-bugs-browser-resume.cjs"` tại repo, Chromium local, API mock | PASS với từng ca ghi ở các flow |
| Benchmark danh mục | `& $auditNode --expose-gc "$env:TEMP/lets-learn-bugs-catalog.cjs"` với API và PostgreSQL riêng | PASS, 5.000 khóa, pageSize 5 |
| Mermaid | `& $auditNode "$env:TEMP/lets-learn-audit-d4b7c925/verify-mermaid.mjs" (Resolve-Path docs).Path` | PASS, 31 sơ đồ |
| Liên kết và bằng chứng | `python "$env:TEMP/lets-learn-bugs-docs.py"` | PASS, 30 file, 85 bảng, 311 liên kết, vị trí dẫn chiếu worktree hợp lệ |

Một lượt Jest chạy đồng thời với build chạm timeout mặc định 5 giây ở kịch bản homework dài. Kiểm lại toàn bộ suite bằng `--testTimeout=15000` sau khi build đã kết thúc và đạt 39/39 ca. Các assertion và bản vá giữ nguyên.

### Lần kiểm lại B-005

| Kiểm tra | Lệnh | Kết quả |
| --- | --- | --- |
| Jest E2E PostgreSQL cổng 55439 | `& $auditNode --experimental-vm-modules node_modules/jest/bin/jest.js --config test/jest-e2e.json --runInBand --watchman=false --testTimeout=20000` tại backend | PASS, 10 suite, 40 ca |
| Build backend và frontend | `& $auditNode $pnpmEntry --filter lets-learn build` và `& $auditNode $pnpmEntry --filter lets-learn-web-frontend build` | PASS cả hai |
| TypeScript backend và frontend | `& $auditNode node_modules/typescript/bin/tsc --noEmit` tại từng package | PASS cả hai |
| Frontend lint | `& $auditNode $pnpmEntry --filter lets-learn-web-frontend lint` | PASS, 0 lỗi, 22 cảnh báo hiện có |
| Giao diện lộ trình | `& $auditNode "$env:TEMP/lets-learn-b005-browser.cjs"` | PASS Playwright với API mock |
| Tài liệu và flow | `python "$env:TEMP/lets-learn-b005-docs.py"` và parse Mermaid | PASS, 27 ID, 31 sơ đồ |

### Lần kiểm lại FL-01 (B-002, B-010, B-020 và AUTH-01..AUTH-24)

Xem chi tiết toàn bộ 24 phát hiện và kết quả kiểm chứng trong [FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md](FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md) và [FL-01](flows/FL-01-auth.md).

- **B-002 / AUTH-18:** Đã kiểm chứng lại trên `backend/dist/main.js` với `NODE_ENV=production` và `JWT_SECRET` khoảng trắng hoặc `change-me-in-production` (thoát mã lỗi 1), kiểm tra độc lập `JWT_SECRET !== NEXTAUTH_SECRET` và kiểm tra `INTERNAL_API_KEY` 256-bit trong production.
- **B-010:** Đã kiểm chứng lại đăng ký đồng thời trả 201/409 trong `backend/test/auth-fl01.e2e-spec.ts` và `backend/test/admin-courses.e2e-spec.ts`.
- **B-020:** Đã xác nhận `frontend/lib/api-client.ts` không còn tồn tại trong repo.
- **Migration E2E (`backend/test/migration.e2e-spec.ts`):** Đã đồng bộ 9 bảng `Personality*` từ migration `20261210120000_personality_assessment` và bảng `AuthSession` từ `20261225100000_auth_sessions` vào `EXPECTED_TABLES` để suite kiểm tra drift bảng đạt PASS đầy đủ.
- **AUTH-03 / BFF / Production Docker (`fix/fl-01-authentication-lifecycle`):** Node `24.24.0` (khớp `.nvmrc` `24`), pnpm `10.28.2`. Backend unit 13 suite / 47 ca PASS; Jest E2E PostgreSQL cổng `55439` 12 suite / 55 ca PASS; frontend lint (0 lỗi, 3 cảnh báo sẵn có), `tsc --noEmit`, `next build` PASS; `docker-compose.prod.yml` + Playwright đa thiết bị thực tế PASS (CSRF 403, `X-Internal-API-Key` 403/200, outbound egress 200 từ `backend`, cô lập `postgres`, logout từng phiên và thu hồi toàn bộ phiên khi đổi mật khẩu).


### Kiểm lại FL-03 ngày 14/12/2026

B-005 và B-011 đã qua kiểm thử PostgreSQL riêng. [Báo cáo FL-03](FL-03-AUDIT-AND-IMPLEMENTATION-PLAN.md) ghi E01–E05 đã sửa ở 17fb662. E10–E12 đã được phê duyệt và triển khai. Trước sửa người ngoài phạm vi có thể duyệt, hủy làm mất enrollment và chương trình rỗng trả thành công. Đã kiểm chứng phạm vi, hủy mềm, tái kích hoạt, từ chối 0/0 và E02 cho phép học nội bộ theo ACTIVE.

## Kiểm toán FL-04 ngày 14/12/2026

Xem [phát hiện và kiểm thử](FL-04-AUDIT-AND-IMPLEMENTATION-PLAN.md) và [luồng tái hiện](flows/FL-04-program.md).

- P04-01, P04-02 · High. Liên kết cũ sang tổ chức riêng có thể lộ qua quản trị. Đổi người dùng có thể giữ danh sách của phiên trước. Đã giới hạn chương trình quản trị và tách dữ liệu theo phiên.
- P04-03 đến P04-06 · Medium. Chi tiết từng trả ID bài cho khách, dùng lịch sử đã hủy, hoàn thành lộ trình toàn tự chọn ở 0%, bỏ sót trạng thái chờ và hiển thị sai hành động. Đã đồng bộ tiến độ, điều kiện chờ và nhãn.
- P04-07 đến P04-09 · Low. Đã giới hạn truy vấn lộ trình, ổn định thứ tự, đồng bộ bộ lọc và khóa thao tác cùng hàng. Đối chiếu B-005, B-010 và B-011 trong báo cáo.

- [P04-05](flows/FL-04-program.md) · Medium. Một khóa dùng chung đang chờ duyệt từng kéo theo mọi lộ trình chứa khóa đó. Đã sửa điều kiện chung của danh sách và tổng số, giữ nguyên hiển thị dựa trên ACTIVE.

## Hồi quy FL-06

Xem [bằng chứng và giới hạn](FL-06-AUDIT-AND-IMPLEMENTATION-PLAN.md) và [QA bài học](flows/FL-06-lesson.md).

- P06-01/02 · Cao · Đã sửa. Tải asset theo ID hoặc đọc đề ở chương khóa từng bỏ qua điều kiện mở bài. Kiểm tra quyền trước khi phục vụ tệp, ký URL và trả nội dung.
- P06-03/04 · Cao · Đã sửa. Ghi đồng thời có thể giảm thời gian, đảo completed hoặc xét chứng chỉ trên dữ liệu chưa đồng bộ. Khóa theo enrollment và kiểm tra kết quả cuối trong PostgreSQL.
- P06-05/06/07 · Trung bình · Đã sửa. Trình phát từng có thể chuyển tới chứng chỉ chưa được duyệt, chờ mãi khi YouTube lỗi hoặc mất thời gian chưa lưu. Ngữ cảnh AI từng gồm khóa đã hủy.

## Hồi quy FL-07

[Bằng chứng](FL-07-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [QA](flows/FL-07-homework.md#checklist-qa)

- P07-01 · Cao. Người chấm không quản đơn vị từng thấy toàn bộ bài nộp. Chỉ System Admin toàn cục, người khác phải quản đơn vị của học viên hoặc đơn vị cha.
- P07-02/03 · Cao. Chấm từ màn hình cũ hoặc nộp lúc điều kiện thay đổi từng có thể ghi sai lượt hoặc vượt điều kiện. Đối chiếu revision, phiên, chương, lịch và dữ liệu sau khóa.
- P07-04/05 · Trung bình. Trung tâm từng báo có thể nộp khi hết lượt. Bản xem và phản hồi có thể gắn với lượt cũ. Dùng chính sách chung, khóa theo danh tính và lượt.
- P07-06 · Cao. Khi giao dịch trả lỗi sau commit hoặc khóa lưu trữ bị dùng chung, xóa bù có thể làm mất tệp. Kiểm tra tham chiếu trước xóa.
- B-023/B-024 giữ nguyên quy tắc công tắc legacy và điều kiện chứng chỉ.

## Hồi quy FL-14 (15/12/2026)

B-014, B-022, B-026 giữ nguyên trạng thái đã sửa. Các phát hiện bảo mật & phân quyền mới (F14-01..F14-05) đã được khắc phục và kiểm chứng trên PostgreSQL cô lập; chi tiết xem [FL-14-AUDIT-AND-IMPLEMENTATION-PLAN.md](FL-14-AUDIT-AND-IMPLEMENTATION-PLAN.md).

### FL-17 · Kiểm tra lại ngày 15/12/2026

[Bảng tái hiện, mức độ và bằng chứng F17-01 đến F17-10](FL-17-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [Luồng FL-17](flows/FL-17-training-rules.md).

Đã xử lý việc lấy người nhận thiếu membership học viện, xét quyền và đơn vị trước khi chờ khóa, thêm khóa vào gói đã giao thiếu đồng bộ, lưu chương trình làm mất quota, xóa liên kết yêu cầu đã xử lý và đọc hạn cũ khi hết nghĩa vụ. Kiểm lại bằng giao chồng lấn, thay đổi chương trình, chuyển đơn vị và thu hồi quyền với PostgreSQL. B-005, B-025, B-028 vẫn qua hồi quy. Fixture Phase 3 dùng quyền hệ thống thực, mẫu khảo sát có câu hỏi và thứ tự sửa nội dung phù hợp FL-16.

## Hồi quy FL-20 (16/12/2026)

[Báo cáo kiểm toán FL-20](FL-20-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [Luồng FL-20](flows/FL-20-admin-reports.md).

- `RPT-01`, `RPT-02` · High · Đã sửa. Bổ sung `@AcademicAccess()`, `resultScope` và `Cache-Control: private, no-store` cho toàn bộ 5 báo cáo + CSV export; tách `pendingCertificates` khỏi cache chung `/admin/overview/summary` theo cây `OrgUnit` quản lý.
- `RPT-03` · High · Đã sửa. Đồng bộ điều kiện hoàn thành (có bài học, `progress >= 100`, bài tập bắt buộc `APPROVED`, bài kiểm tra bắt buộc `passed`) trên `summary` (`completedEnrollments`, `topUnits`) và `reports/progress` (chỉ tính `ACTIVE`).
- `RPT-05` · High · Đã sửa. Chặn formula injection có khoảng trắng/ký tự điều khiển đứng đầu (`csvCell`) và giữ nguyên số âm hợp lệ.
- `RPT-06` · High · Đã sửa. Khử dữ liệu nhạy cảm đệ quy trong `AuditLog.metadataJson` và `errorMessage` (`audit-sanitize.ts`).
- `RPT-08`, `RPT-09`, `RPT-10` · Medium/Low · Đã sửa. Phân trang DB cho `reports/assessments`, giới hạn xuất CSV (`10.000` / `5.000` trả `413`), chuẩn hóa UTC cho `aiTrend` ở Round 1 (đã chuyển sang biên ngày `Asia/Ho_Chi_Minh` ở Final Remediation `D20-03`, giữ lưu trữ và API transport UTC), chia batch truy vấn `buildSummary`, chặn `startDate > endDate` (`400`), kiểm enum `status` và sắp xếp tất định `AuditLog`.
- `RPT-14` · High · Đã sửa. Sửa lỗi xuất CSV `/admin/audit-logs` gửi nhầm `pageSize=5000`, kiểm `text/csv`, dùng `extractFilename` và kiểm tra khoảng ngày trước khi gửi.
- Final Remediation (`D20-03`, `D20-07`, `D20-08`, `RPT-R11`, `RPT-R12`, `RPT-R13`) · Đã hoàn tất và kiểm chứng trên PostgreSQL 16 + full-stack browser smoke (Next.js + NestJS): thêm `AuditScope` (`PLATFORM`/`ACADEMIC`/`ORG`) không phá hủy dữ liệu lịch sử, ẩn telemetry qua `capabilities.viewOperationalTelemetry`, chuẩn hóa múi giờ báo cáo `Asia/Ho_Chi_Minh`, tính `activeLearnersToday` từ hoạt động học tập thực (`VideoProgress`, `AssessmentAttempt`, `HomeworkSubmissionAttempt`) và xác minh vòng đời `AuditInterceptor` sau Guard, trước `ValidationPipe`.

## FL-23 · Phạm vi, CSV và trình bày báo cáo

- P1. Trước đây 403 khi tải lại vẫn giữ snapshot và preview có thể cũ sau điều chuyển. Loại dữ liệu bị từ chối, kiểm tra lại phạm vi và preview định kỳ. Khi bộ lọc đang chờ, khóa xuất để tránh tải khác bảng. Áp giới hạn 10.000 dòng cả cây đơn vị và private, no-store cho báo cáo.
- P1 (`TC-R01`). Khi điều chuyển nhân viên nhưng tập `managedUnitIds` của quản lý không đổi, báo cáo đang mở từng giữ dữ liệu cũ đến khi tải lại thủ công. Đã sửa bằng `useTeamActiveRefresh` làm mới tab đang mở khi `scope.totalEmployees` đổi hoặc khi quay lại tab/focus (`focusCooldownMs = 15s`), không poll 30s tab ẩn.
- P2. Truy vấn units bỏ qua status và nhận search quá dài. Dùng kiểm tra FL-20 cho cả CSV và JSON. Bỏ truy vấn gốc thừa, tránh poll chồng yêu cầu chậm, dùng ngày UTC+7 cho phản hồi và chứng chỉ. Sửa nhãn ghi danh vì số liệu gồm cả khóa tự chọn. Bổ sung placeholder tìm nhân viên (`D23-09`) cho `vi`/`zh-TW`/`en`, cảnh báo giới hạn `Logger.warn` cho chu kỳ không gốc (`D23-10`), và lọc `allowedOrgUnitIds` ngay tại truy vấn `OrgUnit` (`TC-R05`).
- P3. Skeleton cây từng có sáu cột thay vì tám. [Điều kiện tái hiện và kiểm tra hồi quy](flows/FL-23-team.md#checklist-qa).

## Gate 1 · Xử lý M01, M02, M06, M19, M22 (`feat/gate-1-access-hr-scope-m19`)

- **M01 (`BIZ-01`)** · Đã sửa · Đã kiểm chứng (`gate1-policies.e2e-spec.ts`, `auth.service.spec.ts`): Tắt tự đăng ký công khai tại `AuthService.register` (`403 PUBLIC_REGISTRATION_DISABLED`) và UI (`/auth/signup`, `SignInForm`, `MainNav`); giữ nguyên cấp tài khoản HR/Admin và dữ liệu hiện có.
- **M02 (`BIZ-02`, `BIZ-03`)** · Đã sửa · Đã kiểm chứng (`gate1-policies.e2e-spec.ts`): Chuẩn hóa `leaveDate` theo `00:00 Asia/Ho_Chi_Minh` (`parseBusinessEffectiveDate`), dọn chỗ offline `REGISTERED` tương lai, đóng `EnrollmentRequest` `PENDING`, hủy `OrgUnitTransfer` `SCHEDULED` và hủy email chờ qua `offboardUserInTx`; bảo toàn tiến độ, bài nộp, điểm danh/chữ ký, chứng chỉ và không chuyển `Enrollment` sang `ADMIN_MANUAL`.
- **M06 (`BIZ-04`)** · Đã sửa · Đã kiểm chứng (`gate1-policies.e2e-spec.ts`, `fl17-v2-phase08-gate.e2e-spec.ts`): Tách quyền `enrollment_management` cho quản lý khu vực/cửa hàng theo `managedOrgUnitIds` khỏi quyền phân công trung tâm `course_assignment`.
- **M19** · Đã sửa · Đã kiểm chứng (`gate1-m19.e2e-spec.ts`): Ràng buộc `consentedOfflineSeats` theo `{ sessionId, attendanceId, updatedAtMs }`, buộc xác nhận lại nếu chỗ offline bị hủy và đặt lại trên cùng buổi học sau khi duyệt operation.
- **M22 (`BIZ-14`)** · Đã sửa · Đã kiểm chứng (`gate1-policies.e2e-spec.ts`): Kiểm tra `User.active` trên `TrainingService`, `NotificationsService`, `OrganizationAccess`; sửa race condition `OrganizationsService.accept` bằng cập nhật nguyên tử `acceptedAt: null`; tắt `/organizations*` qua cờ `PRIVATE_ORGANIZATIONS_ENABLED` / `NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED` (mặc định tắt) và giữ nguyên `NotificationsModule`.

## Gate 2 · Xử lý M09, M25 (`feat/gate-2-storage-integrity-recovery`)

- **M09 (Concurrency FL-18, `MediaCleanupWorker` & B2 staging):**
  - `fl18-concurrency.e2e-spec.ts` (9/9 PASS trên PG 16 cổng `55439`): Sửa 5 ca lỗi trước đây bằng cách phân tách rõ thao tác chờ khóa `FOR UPDATE` (`blocks`) với cleanup `expiredOnly=true` dùng `FOR UPDATE SKIP LOCKED` (`skips`, bỏ qua ngay khi hàng bị khóa), dùng truy vấn đệ quy `pg_blocking_pids` (`WITH RECURSIVE blocked`) và làm ấm pool kết nối trước khi chồng lấn.
  - `MediaCleanupWorker` (`backend/src/admin/media/media-cleanup.worker.ts`, `backend/.env.example`): Mặc định tắt (`MEDIA_CLEANUP_WORKER_ENABLED=false`) và khi bật chạy `dryRun` mặc định (`MEDIA_CLEANUP_DRY_RUN !== 'false'`) với giới hạn 100 bản ghi/lần và log JSON có cấu trúc.
  - `admin-tags-media.e2e-spec.ts` (1/1 PASS trên PG 16 cổng `55439`), `media-storage.test.cjs` (10/10), `storage-routing-med19.test.cjs` (9/9), `fl18-media-audit.test.cjs` (8/8), `homework-file-safety.spec.ts` (5/5), `bff.test.ts` (11/11).
  - Live Backblaze B2 staging: **BLOCKED** (chưa có bucket staging cô lập; `navi-shop` trong `.env` không được phép kiểm thử).
- **M25 (An toàn tệp dùng chung, bảo toàn lịch sử & sao lưu/phục hồi):**
  - `gate2-storage-recovery.e2e-spec.ts` (3/3 PASS trên PG 16 cổng `55439`): Xác minh `dryRun` không xóa tệp, báo `NotFoundException` khi thiếu tệp vật lý (`G2-08`), và bảo toàn 100% dữ liệu + SHA-256 tệp lịch sử (ảnh bìa, tệp bài tập, bài nộp, chứng chỉ ngoài, chữ ký điểm danh) khi hủy ghi danh và lưu trữ khóa học (`G2-11`).
  - Diễn tập sao lưu/phục hồi `pg_dump` + `psql` trên schema cô lập (`gate2_backup_src` -> `gate2_backup_dst`): PASS (`1|1` `MediaAsset`, `6|6` `Role`, `42|42` `_prisma_migrations`), kèm tài liệu [RUNBOOK-BACKUP-RECOVERY.md](RUNBOOK-BACKUP-RECOVERY.md).

## Release B · Sửa lỗi chuyển tiếp `Idempotency-Key` tại BFF (`B4-LIVE`)

- **Phạm vi & nguyên nhân:** `FORWARDED_REQUEST_HEADERS` trong `frontend/app/api/bff/[...path]/route.ts` không có `idempotency-key`, khiến yêu cầu từ trình duyệt qua `/api/bff/courses/:id/homework/assignments/:assignmentId/submissions`, `/api/bff/admin/questions/import/commit` và `/api/bff/admin/questions/import/commit-file` bị rơi header `Idempotency-Key` trước khi tới backend.
- **Khắc phục & kiểm chứng:** Bổ sung `'idempotency-key'` vào `FORWARDED_REQUEST_HEADERS` (không mở rộng allowlist thừa, giữ nguyên xác thực, CSRF, `INTERNAL_API_KEY`, tenant và phân quyền). Đã tái hiện lỗi trước sửa (`201` thay cho `409` khi đổi payload cùng khóa) và xác minh `9/9` ca hồi quy live qua BFF thật trên PostgreSQL 16 cô lập; giữ lại test kiểm tra allowlist trong `frontend/lib/bff.test.ts` (`12/12` PASS). Xem [FL-07](flows/FL-07-homework.md) · [FL-09](flows/FL-09-assessment-admin.md) · [OPEN-RISKS.md](refactoring/release-b/OPEN-RISKS.md).

## Release B · Sửa lỗi tuần tự hóa JSON của `StreamableFile` trên `snapshot-assets` (`B6-SNAP`)

- **Phạm vi & nguyên nhân:** `LegacyAccessInterceptor.redact` (`backend/src/organizations/legacy-access.interceptor.ts`) duyệt `Object.entries(value)` cho mọi object trả về khác `Date`, làm biến đổi `StreamableFile` của `GET /learner/certificates/:id/snapshot-assets/:assetHash` thành JSON `{ options, stream }` thay vì byte ảnh nhị phân.
- **Khắc phục & kiểm chứng:** Cho phép `redact` giữ nguyên `value instanceof StreamableFile || Buffer.isBuffer(value)`, bảo toàn kiểm tra quyền sở hữu/OrgUnit, SHA-256, `X-Content-Type-Options: nosniff` và `Cache-Control: private, no-store`. Đã tái hiện lỗi trước sửa (`95982d3af...` != `ebf4f635a...`) và xác minh `5/5` PASS trên `backend/test/gate3-learning-data-integrity.e2e-spec.ts` (`127.0.0.1:55455`). Xem [FL-10](flows/FL-10-certificates.md) · [Báo cáo B7A–B7B](refactoring/release-b/wave-B7A-B7B.md).
