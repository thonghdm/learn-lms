# FL-07 · Kiểm toán và triển khai vòng đời bài tập

[Danh mục](PROJECT_OVERVIEW.md) · [Luồng và QA](flows/FL-07-homework.md) · [Lỗi](BUGS.md)

**COMPLETED — READY FOR MERGE** · Rà soát cuối 15/12/2026

Đã fetch origin và kiểm tra git merge-base --is-ancestor từng cặp theo thứ tự dưới đây. FL-06 chưa nằm trong main. Triển khai đồng bộ backend và frontend cùng các client ngoài repo. Review và grant-attempts gửi revision từ bài đang xem. Reopen và extend-deadline chỉ có API trong phạm vi repo. Xem [hồi quy 409 và tệp](flows/FL-07-homework.md).

- PASS `pnpm --dir backend exec tsc --noEmit` và `pnpm --dir frontend exec tsc --noEmit`.
- PASS `pnpm --filter lets-learn test --runInBand homework-file-safety homework-access.service` 7/7. Trước sửa, `pnpm --filter lets-learn test --runInBand homework-file-safety` thất bại 1/5 do xóa khi mất ACK. Mock mô phỏng truy vấn chưa thấy commit, ba nguồn tham chiếu, lỗi truy vấn và retry sau lỗi storage. Callback đã hoàn tất mà giao dịch báo lỗi thì giữ tệp để đối soát, kể cả khi cuối cùng rollback.
- PASS `node` qua stdin trong frontend, chạy riêng handleDecision với classifyApiError thật và mock HTTP 409 cho APPROVED, FAILED, RETURNED, grant. Mỗi ca đúng một POST với revision 17, một thông báo và một yêu cầu tải lại. Kiểm tra giữ nháp theo khóa attempt bằng đọc mã. Chưa kiểm chứng trình duyệt, PostgreSQL mất kết nối thật hoặc B2 thật trong vòng cuối. Mất biên nhận vẫn có thể dẫn tới nộp trùng khi gửi lại. Các kết quả build và E2E bên dưới thuộc vòng trước.

Mốc so sánh là `770964fb96d0e631810f4a57ad898d25b151ef77` trên origin/fix/fl-06-lesson-video-progress. Đã kiểm tra tổ tiên từng cặp main → FL-02 → FL-03 → FL-04 → FL-05 → FL-06. Thứ tự tích hợp các nhánh chưa nhập main là FL-02 → FL-03 → FL-04 → FL-05 → FL-06 → FL-07. Không đổi Prisma, migration, kênh thông báo hoặc quy tắc cấp chứng chỉ.

## Kết quả theo bằng chứng

H là `backend/src/homework/homework.service.ts`. Số dòng chỉ vị trí bắt đầu phương thức sau sửa. E là `backend/test/homework.e2e-spec.ts`, L là `backend/test/lesson-fl06.e2e-spec.ts`. Các phát hiện đã sửa không cần phê duyệt thêm. Hai quyết định D07 đã được chủ sản phẩm xác nhận trong phiên này.

| ID · mức · checklist | Điều kiện tái hiện, nguyên nhân và tác động | Hành vi sau sửa và kiểm chứng |
| --- | --- | --- |
| P07-01 · Cao · CONFIRMED · HW-01/02/13/16 | `homework-access.service.ts:11–64`, H105, 626, 1038, 1217, 1433, 2025, 2087. Gán grader rồi gỡ đơn vị cuối, tập rỗng từng trả null như toàn cục. Người ngoài cây có thể thấy bài, tải, chấm và nhận tin. | D07-01 chỉ cho Role.isSystemAdmin toàn cục. Truy vấn cây và quyền trong giao dịch sau khi chờ Enrollment. Lọc người nhận theo cây. Unit test trả null trước sửa, sau sửa trả []. E kiểm tra 403 với grader không quản đơn vị, manager xem con nhưng không xem nhánh bên và quản trị hệ thống xem cả hai. Chưa mô phỏng chuyển cây giữa các trang xuất. |
| P07-02 · Cao · CONFIRMED · HW-09–12/14/15 | H1433–1919. Lượt 1 hiển thị nhưng đã có lượt 2. Điều kiện ghi trước đây chỉ dùng revision vừa đọc trên máy chủ, có thể chấm nhầm. Snapshot cũ cũng có thể bỏ qua thay đổi đang chờ đối soát. | Bắt buộc revision trên review, reopen, extend-deadline và grant-attempts. Khóa Enrollment trước khi đọc lại, kiểm tra phiên, quyền, số lượt và trạng thái, ghi có điều kiện. E xác nhận revision cũ 409, hai truy vấn cùng chờ khóa chỉ có một quyết định và một audit. Client ngoài repo cần cập nhật đồng bộ. |
| P07-03 · Cao · CONFIRMED · HW-03/05/06/08/12 | H220, 402, 733, 2290, 2452. Đổi lịch, trạng thái khóa hoặc chương trong lúc upload. Giao dịch cũ thiếu kiểm tra lại. Sửa đề hoặc thêm tệp đồng thời có thể đếm 0 trước khi lượt đầu commit. | Kiểm tra lại sau khóa hàng assignment và Enrollment. Đọc sau khi chờ theo READ COMMITTED, kiểm tra phiên, chủ thể, revision, trạng thái và lịch trước ghi. E đổi availableFrom sau lưu local, trả 403 và thư mục không đổi. Trường hợp sửa đề đồng thời được rà bằng mã, chưa ép chồng giao dịch riêng. |
| P07-04 · Trung bình · CONFIRMED · HW-05/06/11/14/17 | `learner/learner-work.service.ts:357`, `learner-dashboard.service.ts:567`, H261. Trước đây RETURNED bỏ qua hạn mức, SUBMITTED bỏ qua cờ nộp lại, chương khóa vẫn có thể hiện hành động nộp. Lịch sử có thể kéo theo đề chưa xuất bản. | `submission-policy.ts:1` dùng chung lịch và lượt. Kiểm tra purge, tính khóa theo lô tại `progress/course-gate.util.ts:191`. L kiểm tra khóa → SUBMITTED → RETURNED, E kiểm tra hết lượt rồi cấp thêm. Tệp bài làm cũ vẫn qua endpoint sở hữu. |
| P07-05 · Trung bình · CONFIRMED · HW-13/17/18 | `useCourseHomework.ts:13`, `CourseHomeworkPanel.tsx:35`, `useHomeworkItem.ts:64`, `HomeworkReviewDrawer.tsx:70–160`. Đổi khóa hoặc lượt trong khi tải có thể giữ dữ liệu, PDF hoặc callback cũ. | Không giữ dữ liệu qua đổi dependency, khởi tạo lại theo chủ thể và lượt. Preview yêu cầu đúng attemptId, hủy và thu hồi URL qua useBlobUrl, bỏ qua phản hồi sau unmount. Chromium kiểm tra form lỗi và kích thước. Đổi phiên thật giữa lúc xem PDF chưa kiểm chứng. |
| P07-06 · Cao · CONFIRMED · HW-07/08/13 | H371, `homework-file-purge.worker.ts:69`. Khối catch từng xóa vô điều kiện kể cả khi trạng thái commit chưa rõ. Worker không kiểm tra owner khác cùng key. Nguy cơ mất tệp, xác nhận bằng đường mã. | Kiểm tra driver/key trên attempt, attachment và MediaAsset trước khi xóa bù hoặc purge. Không xóa khi truy vấn lỗi. E kiểm tra local, lỗi sau upload, retry worker. Vòng cuối bổ sung mock mất ACK và dùng chung key. B2 thật chưa kiểm chứng. |
| B-023/B-024 · Trung bình · ALREADY FIXED · HW-04/15 | H2204, 2452, `progress/course-completion.service.ts:188–345`. Kỳ vọng tắt toàn khóa khi tắt legacy hoặc cấp chứng chỉ khi cờ tắt là sai. | E kiểm PATCH bỏ trường, tắt mặc định khi bài khác còn công bố, archive, đối soát, mở lại và chứng chỉ bất biến. |
| D07-02 · Tính năng đã duyệt · HW-09/11/12/16 | H1481, `homework.dto.ts:192`. RETURNED hết lượt trước đây không thể nhận lượt riêng. | Cấp 1–500 lượt/lần cho bài có giới hạn với lý do không trắng. E kiểm lý do, quyền, đồng thời, gửi lặp, đúng một audit, hạn và phản hồi giữ nguyên, nộp tiếp thành công. |
| V07 · VERIFIED AS-IS · HW-01/03/07/10/16 | `auth/jwt.strategy.ts:19–54`, `organizations/legacy-access.interceptor.ts:39–110`, `homework-file-policy.ts:73`, `schema.prisma:411–503`. | JWT gắn AuthSession còn hạn, chưa thu hồi và user active. Mỗi bài thuộc một khóa, lesson hoặc session phải phù hợp. Chấm theo trạng thái và nhận xét. Giả thuyết thiếu kiểm tra điểm số là FALSE POSITIVE vì không có trường điểm số bài tập. |

## Ma trận quyền

| Chủ thể | Phạm vi và thao tác |
| --- | --- |
| Học viên | Membership học thuật và Enrollment ACTIVE, khóa PUBLISHED kể cả nội bộ. Chỉ xem lượt của mình. CANCELLED không nộp hay tải qua endpoint học viên. Kích hoạt lại cùng hàng giữ lịch sử. |
| Tác giả cấu hình | Guard course_homework:update cho tạo, sửa, lưu trữ và quản lý tệp đề. view cho danh sách cấu hình và tùy chọn người chấm. Kiểm tra grader là thành viên active. Cấu hình không tự cấp quyền xem bài nộp. |
| System Admin | Role.isSystemAdmin, phiên và membership hợp lệ, chỉ workspace default-academic. |
| Người khác | Quyền module theo action hoặc grader được gán cho đúng bài khi view/review. Legacy dùng course.homeworkGraderIds. Giao với hợp cây quản lý theo User.orgUnitId hiện tại. Không có cây trả 403 trên dữ liệu bài nộp. Chỉ quyền delete mới được yêu cầu purge. |
| Báo cáo, CSV, ZIP | Chung truy vấn theo bài, cây, học viên active, membership và enrollment ACTIVE. Thống kê áp phạm vi trước lọc trạng thái. CSV dùng BOM và csvCell chống ký tự công thức đầu ô. ZIP lấy lượt hiện tại, kiểm tra lại purge trước stream. Không bảo đảm thu hồi dữ liệu đã truyền. |

## Chuyển trạng thái và lịch

Một submission duy nhất theo assignmentId/userId. Mỗi cặp submissionId/attemptNumber là duy nhất. NOT_SUBMITTED là nhãn báo cáo. SUPERSEDED chỉ thuộc lượt. Không có trạng thái REOPENED.

| Từ → đến | Ai, yêu cầu và tác động | Audit HOMEWORK.* và thông báo |
| --- | --- | --- |
| Chưa nộp → SUBMITTED | Học viên gửi một tệp và ghi chú tùy chọn. Tạo lượt 1. | SUBMISSION_SUBMITTED, thông báo người chấm đúng phạm vi |
| SUBMITTED → SUBMITTED | Học viên được phép thay trước chấm, còn lượt. Lượt cũ SUPERSEDED. | Như trên theo ID lượt mới |
| SUBMITTED → APPROVED, RETURNED hoặc FAILED | Người chấm chọn quyết định, nhận xét tùy chọn. Lưu người chấm và thời gian trên lượt hiện tại. Không tự cấp lượt. | SUBMISSION_REVIEWED, thông báo học viên |
| APPROVED hoặc FAILED → RETURNED | Người chấm mở lại với lý do và hạn tương lai. Nếu đã hết lượt phải cấp kèm lượt. Không tạo attempt mới. | SUBMISSION_REOPENED, giữ phản hồi cũ |
| RETURNED → RETURNED | Cấp lượt hoặc gia hạn riêng với lý do và revision. Gia hạn phải ở tương lai và muộn hơn hạn trả hiện có. | ATTEMPTS_GRANTED hoặc SUBMISSION_DEADLINE_EXTENDED, không thêm kênh mới |
| RETURNED → SUBMITTED | Học viên còn lượt và trong hạn. Thêm attempt, giữ tệp và phản hồi trước. | SUBMISSION_SUBMITTED |

| Trường hợp | Cửa sổ nộp theo đồng hồ máy chủ |
| --- | --- |
| Lần đầu hoặc thay trước duyệt | availableFrom ≤ hiện tại ≤ dueAt. Bỏ biên không có giá trị. Kiểm trước và sau upload. |
| Bị trả có hạn gốc | resubmitDueAt bằng mốc muộn hơn giữa dueAt và thời điểm trả cộng resubmitDays × 24 giờ. |
| Bị trả không hạn gốc | Không có hạn cho tới khi đặt hạn riêng. Khi nộp lại dùng hạn trên lượt bị trả. |
| Mở lại | Dùng hạn tương lai do người chấm đặt. Cấp thêm lượt riêng không gia hạn. |
| Đã đạt hoặc trượt | Không nộp tới khi mở lại. Không có thời gian ân hạn. |

## Mở chương và hoàn thành

| Điều kiện | Chương sau | Hoàn thành và cấp chứng chỉ |
| --- | --- | --- |
| Bắt buộc theo chương, thiếu, FAILED hoặc RETURNED | Chặn lại, giữ tiến độ | Chưa đạt |
| SUBMITTED | Qua điều kiện bài tập | Chưa đạt |
| APPROVED | Qua điều kiện bài tập | Đạt riêng bài này |
| Bắt buộc cấp khóa | Không chặn theo thứ tự chương | Cần APPROVED |
| Tự chọn hoặc chưa công bố | Không chặn | Không tính |

Mọi bài bắt buộc áp dụng đều phải đạt. Giữ gate kiểm tra đầu khóa và theo chương. `learning-progress.util.ts:64–76` và CourseCompletionService yêu cầu có bài học, đủ bài học, bài tập và kiểm tra bắt buộc PASSED. Dashboard, hồ sơ, My Courses và lộ trình dùng dữ liệu hoàn thành độc lập với sự tồn tại của chứng chỉ. Chỉ cấp khi cờ khóa và module certifications bật. Khóa Enrollment và ID academic-<enrollmentId> với skipDuplicates ngăn trùng. Tự động dùng APPROVED, thủ công dùng PENDING. Không tự thu hồi.

## Tệp và vận hành

Một tệp tối đa 25 MiB, PDF, DOC/DOCX, PPT/PPTX, ZIP hoặc RAR, đối chiếu tên chuẩn hóa, MIME và chữ ký đầu tệp. OOXML chỉ kiểm tra chữ ký ZIP. Upload local hoặc B2 trước giao dịch, không giữ khóa khi truyền. Local PDF inline, loại khác attachment, nosniff và private/no-store. B2 chuyển hướng URL ký 300 giây, không thu hồi tức thì. Archive giữ attempts và audit. Xóa tệp là thao tác riêng, hàng đợi ẩn tệp khi PENDING/PROCESSING/FAILED, chỉ xóa owner sau khi các job hoàn tất. Lỗi xóa bù báo 503, sự cố tiến trình giữa lưu và ghi DB vẫn cần đối soát FL-18. Export nhiều trang vẫn tốn bộ nhớ và có thể thay đổi trong lúc đọc. Chưa có khóa idempotency cho lần gửi mới sau khi mất biên nhận nếu chính sách cho thay bài trước duyệt.

## Rà soát trước bàn giao

- Standards phát hiện tính điều kiện lặp và vùng cuộn di động. Đã dùng chung chính sách, xử lý purge và tách phần cuộn khỏi tiêu đề. Nút cấp lượt nằm trong form cuộn. Có thể gom tham số ngữ cảnh và bộ lọc xuất khi bảo trì.
- Spec phát hiện hai tình huống đọc số lượt trước khi khóa và callback upload quá hạn. Đã sửa cả cấu hình thường, legacy, tệp đề và kiểm tra vòng đời callback.

## Nhật ký kiểm chứng

Windows, Node v24.24.0 khớp major 24 trong .nvmrc và cao hơn 24.9. pnpm 10.28.2. PostgreSQL 16 Alpine trong container tạm fl07pg chỉ bind 127.0.0.1:55437, cả TEST_DATABASE_URL và DATABASE_URL trỏ instance này. Dùng helper tạo schema riêng và kiểm tra chỉ còn public, information_schema ngoài schema hệ thống sau teardown. Không dùng 5432. NODE_ENV=test và INTERNAL_API_KEY là khoảng trắng theo chế độ test của guard. JWT, AuthSession và RBAC thật trong ứng dụng Nest thử nghiệm. Không kiểm chứng proxy với khóa thật, CSRF, email hoặc B2.

| Lệnh chạy từ gốc repo | Kết quả |
| --- | --- |
| `pnpm --filter lets-learn build` | PASS |
| `pnpm --dir backend exec tsc --noEmit` | PASS kể cả sau bổ sung test |
| `pnpm --filter lets-learn test --runInBand homework` | PASS 7/7, access, file policy, ZIP |
| `pnpm --filter lets-learn test:e2e --runInBand homework.e2e-spec.ts lesson-fl06.e2e-spec.ts dashboard-profile-fl05.e2e-spec.ts -t 'homework\|deduplicates shared courses\|blocks certificate\|concurrent passing assessment' --testTimeout=30000` | PASS 9 ca, 13 ca ngoài bộ lọc. Gồm B-023/024, mở và khóa lại chương, tranh chấp chấm, cấp lượt và đối soát khi hoàn tất bài cuối với chứng chỉ bật/tắt. |
| `pnpm --filter lets-learn test:e2e --runInBand homework.e2e-spec.ts --testTimeout=30000` | PASS 5/5 chạy lại sau bổ sung assertion. Mock lỗi ghi audit sau tạo attempt buộc rollback PostgreSQL. Thu hồi phiên sau upload local, kiểm tra thư mục không đổi. Lỗi worker trong log là ca mô phỏng storage lỗi rồi retry. |
| `pnpm --filter lets-learn-web-frontend lint` | PASS 0 lỗi, 2 cảnh báo có sẵn ở theme-toggle.tsx và site-settings-context.tsx |
| `pnpm --filter lets-learn-web-frontend build` | PASS một lần |
| `pnpm --dir frontend exec tsc --noEmit` | PASS sau khi Next tái tạo validator cho route thử đã gỡ |
| `pnpm exec next dev --hostname 127.0.0.1 --port 3147` trong frontend, Chromium Playwright | Ngăn chấm thật với dữ liệu mẫu, API giả lập 400. Rộng 390/767/768 px, xen kẽ sáng tối. clientWidth và scrollWidth bằng nhau lần lượt 356/765/766 px, lý do còn sau lỗi. Đã dừng server và gỡ route. |

Lần đầu E2E bị 403 do khóa nội bộ môi trường, sau đó fixture khóa DRAFT bị 404 theo FL-06. Đã dùng cấu hình test riêng và tạo khóa PUBLISHED, gán Role.isSystemAdmin thật cho fixture toàn cục. Ca tích hợp nhiều bước từng vượt 5 giây khi chạy cùng lint, đặt timeout 30 giây. Không bỏ assertion về tổng toàn cục, kiểm thêm tổng của manager. Đo hai truy vấn chấm cùng chờ bằng pg_stat_activity. Race cấp lượt và bài học cuối dùng yêu cầu song song, không chứng minh chồng giao dịch cho hai ca đó.

Chưa kiểm chứng riêng việc duyệt bài tập đúng lúc đỗ kiểm tra cuối, chế độ cấp thủ công và tắt module, toàn bộ tổ hợp gate, mất kết nối sau commit, thay vai trò khi stream ZIP đang chạy, luồng đăng nhập trình duyệt thật, ba ngôn ngữ và reduced motion trên mọi màn hình. Chưa chạy toàn bộ regression. Không còn quyết định nghiệp vụ chặn review.
