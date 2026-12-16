---
name: lms-business-rules
description: Dùng khi sửa hoặc rà soát đăng ký và phân công chương trình, logic khóa chương, hoàn thành khóa, cấp chứng chỉ, bài tập, bài kiểm tra, cấp thêm lượt thi, báo cáo Trung tâm nhóm hoặc điểm danh. Chứa các quyết định nghiệp vụ đã chốt; code làm khác là bug.
---
# Quyết định đã chốt
- FL-04 tính tiến độ lộ trình bằng số khóa bắt buộc đã xong cộng số khóa tự chọn đã xong trong hạn mức. Nếu chỉ có khóa tự chọn và chỉ tiêu 0, cần hoàn thành ít nhất một khóa. Lộ trình rỗng luôn 0% và chưa hoàn thành.
- My Courses chỉ liệt kê lộ trình PUBLISHED. Khi chưa có khóa ACTIVE hiển thị được, cần yêu cầu PENDING của chính học viên cho lộ trình, phân công lộ trình áp dụng cho học viên, hoặc yêu cầu lộ trình đã APPROVED của học viên kèm khóa hiển thị được đang chờ duyệt riêng hoặc chỉ phân công. PENDING cấp khóa đơn lẻ không chứng minh tham gia lộ trình. Chỉ enrollment ACTIVE được tính vào tiến độ. Khách xem được chi tiết lộ trình PUBLISHED kể cả ASSIGNED_ONLY, vẫn ẩn khóa nội bộ. Giao gói AUTO_ENROLL có thể ghi danh trước khóa DRAFT, chỉ cho học khi PUBLISHED.
- FL-03 dùng cờ Role.isSystemAdmin cho phạm vi toàn cục. Người duyệt theo đơn vị cần quyền course_assignment tương ứng và cây OrgUnit đang quản lý. Lọc cùng phạm vi khi liệt kê, đếm, duyệt và từ chối. Không suy quyền từ tên vai trò.
- Chỉ hủy mềm ACTIVE sang CANCELLED khi khóa chưa hoàn thành và không có phân công AUTO_ENROLL bắt buộc áp dụng. Giữ tiến độ, lượt thi, chứng chỉ và các quyền độc lập. Đăng ký lại dùng chính sách hiện hành và tái kích hoạt cùng hàng. Chưa hỗ trợ rút PENDING.
- Khóa nội bộ PUBLISHED cho phép học khi có ACTIVE và membership học thuật hợp lệ, kể cả khi không còn liên kết phân công. Không mở tự đăng ký khóa ẩn. Từ chối đăng ký và duyệt chương trình không có khóa hợp lệ, không coi 0/0 là đã ghi danh hay hoàn thành.
- Tự đăng ký chương trình và duyệt yêu cầu chương trình áp chính sách từng khóa đã xuất bản. `PUBLIC` cấp quyền tự đăng ký, `APPROVAL_REQUIRED` cần duyệt yêu cầu riêng cấp khóa, `ASSIGNED_ONLY` cần được phân công. Phân công chủ động theo gói cần quyền `course_assignment:create` trên phạm vi khóa thành viên. Giữ enrollment và tiến độ hiện có.
- Qua chương: bài tập bắt buộc phải ở SUBMITTED hoặc APPROVED; RETURNED, FAILED
  hoặc chưa nộp thì bị chặn.
- Cấp chứng chỉ: 100% bài học + 100% bài tập bắt buộc APPROVED + 100% bài kiểm
  tra bắt buộc PASSED. Chỉ cấp khi course.certificationEnabled và tổ chức bật
  module certifications. Khóa vẫn tính COMPLETED để mở lộ trình dù không cấp
  chứng chỉ.
- Được học nhảy bài nếu không bị bài kiểm tra/bài tập bắt buộc chặn; cuối khóa
  vẫn cần 100% bài học.
- Bài tập đã SUBMITTED rồi bị RETURNED: khóa lại chương sau và UI báo rõ lý do.
- Chứng chỉ đã cấp là bất biến, không tự thu hồi. Cấp chứng chỉ phải idempotent
  (upsert với id cố định), hai luồng chạy song song không được tạo trùng.
- FL-06 D06-01/02. Video chỉ hoàn thành khi ngưỡng tính được dương. Khi chưa có ngưỡng, vẫn lưu thời gian và hiển thị trạng thái chờ. Khóa không có bài giữ nguyên tiến độ lịch sử, kể cả 100%, nhưng không tính hoàn thành trong KPI, lộ trình hay cấp mới chứng chỉ. Giữ chứng chỉ đã cấp và mọi điều kiện hủy FL-03.
- FL-06 lưu watchTime theo tổng giây học tăng một chiều cho từng học viên và bài. Hai tab không cộng dồn thời gian trùng nhau. Gói cũ không đặt lại completed. Khi ghi tiến độ và xét cấp chứng chỉ, đồng bộ trên cùng hàng Enrollment với thao tác hủy.
- Khi thiếu thời lượng DB, giữ cách tính hiện tại lấy giá trị lớn hơn giữa ngưỡng theo thời lượng trình phát và minReadMinutes × 60. Bài không video chỉ dùng mốc đọc. Đây là thời gian trình duyệt báo về, không chứng minh sự chú ý.
- Thời lượng video lấy từ DB (Lesson.videoDurationSeconds), không tin giá trị
  client khi DB đã có.
- Cấp thêm lượt thi = cộng additionalAttemptsGranted, giữ nguyên lịch sử
  attempt, có audit log.
- Trung tâm nhóm: route /team-center, chạy trên OrgUnit của default-academic.
  Báo cáo tính theo User.orgUnitId hiện tại, bỏ qua OrgUnitTransfer. Rule giao
  cho đơn vị cha áp xuống đơn vị con. Manager không được duyệt chứng chỉ của
  chính mình và chỉ thao tác trong phạm vi cây đơn vị mình quản.
- Điểm danh QR là tự khai (không phải bằng chứng có mặt tại phòng). Giám thị
  được hủy điểm danh kèm lý do và audit. Điểm danh CHƯA nối vào hoàn thành khóa
  hay chứng chỉ. Nếu sau này nối, buổi đó phải dùng chế độ giám thị xác nhận.
- /organizations là hệ cũ: giữ nguyên, không đầu tư thêm.

# Khi sửa luật
- Sửa ở MỘT nơi dùng chung rồi kiểm tra mọi nơi gọi (service BE, util tính tiến
  độ, dashboard, catalog, lộ trình, FE). Không viết bản logic thứ hai.
- Cập nhật skill này trong CÙNG commit nếu quyết định thay đổi.

# Bằng chứng bắt buộc
- Test ma trận: (KT đầu khóa) x (chương trước xong/chưa) x (BT: chưa nộp/
  SUBMITTED/APPROVED/RETURNED) x (KT: chưa thi/PASSED/FAILED). Chứng chỉ được
  cấp đúng một lần, kể cả gọi song song.

## FL-07 · Phạm vi và lượt nộp đã duyệt

- Chỉ Role.isSystemAdmin được xem bài nộp toàn cục. Người khác cần quyền course_homework theo thao tác hoặc được gán chấm bài tương ứng cho view/review, đồng thời phải quản lý OrgUnit. Hợp các cây đang quản, xét User.orgUnitId hiện tại. Không quản đơn vị nào thì không có quyền trên bài nộp. Gán chấm không cấp quyền xóa.
- RETURNED giữ nguyên số lượt. Người chấm đúng phạm vi có thể cấp riêng 1–500 lượt mỗi yêu cầu cho bài có giới hạn, kèm lý do không trắng và revision hiện tại. Cộng additionalAttemptsGranted, tăng revision và ghi audit trong cùng giao dịch. Giữ hạn nộp, lượt cũ, tệp và phản hồi. Gia hạn là thao tác riêng. Chỉ chuyển sang SUBMITTED khi nộp mới thành công.
- Chấm, mở lại, cấp lượt và gia hạn phải khớp revision của bài đang xem. Mở lại APPROVED/FAILED vẫn cần hạn tương lai và lý do, chỉ cấp kèm lượt khi đã hết hạn mức.

## FL-08 · Bài kiểm tra, phiên thi, đáp án và cấp thêm lượt

- Chỉ `Role.isSystemAdmin` xem kết quả, báo cáo/CSV và cấp thêm lượt bài kiểm tra toàn cục trong `default-academic`. Người khác cần quyền (`quiz`/`dashboard`) và tập `managedOrgUnitIds` khác rỗng; tái kiểm tra quyền sau khi giữ khóa giao dịch; KPI kiểm tra không dùng cache chung.
- Hạn mở (`availableFrom`) và hạn nộp (`dueAt`) luôn có hiệu lực kể cả khi học viên đã `passed`; cấp thêm lượt không tự gia hạn `dueAt`; giữ nguyên kết quả/chứng chỉ cũ và quyền xem lại theo `answerRevealRule`.
- Có 4 chế độ `AnswerRevealRule`: `ALWAYS`, `AFTER_PASS`, `AFTER_PERFECT`, `NEVER`. `AFTER_PERFECT` bắt buộc `maxScore > 0` và `score` bằng chính xác `maxScore` theo điểm thô (`Decimal`), không dùng phần trăm làm tròn.
- Đề không giới hạn giờ khi hết `dueAt` không tự động nộp: quay về lobby, giữ nháp `localStorage` theo tài khoản, không tạo `AssessmentAttempt` hay trừ lượt; đề timed giữ nguyên quy tắc phiên `AssessmentTimer` (`B-004`) với `expiresAt = min(startedAt + timeLimit, dueAt)`.
- Thiết kế Assessment Versioning (`D08-02`) tách riêng, chưa thêm migration trong FL-08.

## FL-09 · Soạn đề, ngân hàng câu hỏi, nhập CSV và giao bài

- Quản trị đề kiểm tra (`list`, `detail`, `update`, `remove`, `replaceQuestions`, `course-links`, `assignments`) chỉ thao tác trên `default-academic` (`academicAssessment`); đề gắn khóa tổ chức riêng trả `404`.
- Không xuất bản (`PUBLISHED`) đề có `0` câu hỏi, `graded=true` mà `totalPoints < passScore`, hoặc `timeLimitEnabled=true` thiếu `timeLimitMinutes >= 1`. Không xóa đề (`409`) khi còn `AssessmentAttempt` hoặc `AssessmentTimer` chưa hết hạn.
- Không gắn `CourseAssessmentLink` vào `OfflineSession` đã `CANCELLED`. Giao bài kiểm tra yêu cầu `dueAt > availableFrom` (nếu có cả hai) và chỉ chấp nhận `OrgUnit`/`User` đang `active`.
- Nhập CSV/XLSX (`D09-03`): kiểm tra UTF-8 nghiêm ngặt, từ chối cột trùng, báo lỗi dòng sai ngôn ngữ (`vi`/`en`/`zh-TW`), `preview` chỉ đọc, `commit` tái kiểm tra quyền `quiz:create` trong transaction và giữ so khớp trùng theo `normalizePrompt(prompt)` + `skipDuplicates` (chưa có idempotency key cấp request).
- Bảo vệ đề đã sử dụng (`D09-01`): chặn `409 Conflict` mọi sửa đổi trọng yếu (câu hỏi, đáp án, điểm, `passScore`, `graded`, `timeLimitEnabled`, `timeLimitMinutes`, sửa/xóa cưỡng bức `Question` dùng chung) khi bất kỳ đề liên quan có `AssessmentAttempt` hoặc `AssessmentTimer` còn hạn, đồng bộ bằng khóa advisory `assessment-structure` với `startAssessment`/`submitAssessment`; vẫn cho sửa metadata vô hại. Phiên untimed đang mở chưa thể phát hiện trước khi nộp.
- Phạm vi giao bài (`D09-02`): chỉ `Role.isSystemAdmin` giao bài toàn cục và giao theo `Role`; actor khác cần quyền `quiz_assignment` và cây `OrgUnit` quản lý khác rỗng (tái kiểm tra sau khóa giao dịch), bị chặn `403` ngoài cây đơn vị quản lý hoặc với giao bài theo `Role`/hỗn hợp.

## FL-10 · Cấp, duyệt, truy cập và hiển thị chứng chỉ

- Phạm vi quản trị chứng chỉ (`D10-01`): chỉ `Role.isSystemAdmin` có quyền xem/duyệt/tải tệp chứng chỉ học viên toàn cục trong `default-academic`; người khác trên Admin Console cần quyền `certificate` tương ứng, membership học thuật đang hoạt động và cây `OrgUnit` quản lý khác rỗng (tái kiểm tra sau khi giữ khóa). Cài đặt và mẫu chứng chỉ tách riêng khỏi phạm vi dữ liệu học viên.
- Truy cập chứng chỉ khóa học của học viên (`D10-03`): `GET /enrollments/:courseId/certificate`, `/dashboard/certificates` và `hasCertificate` chỉ công nhận chứng chỉ `APPROVED` và bảo toàn quyền xem/tải/in chứng chỉ `APPROVED` lịch sử kể cả khi khóa `ARCHIVED`, tắt `certificationEnabled` hoặc tắt module `certifications`, đồng thời chặn cấp mới và chặn duyệt `PENDING` mới (`409`).
- Duyệt/từ chối chứng chỉ (`D10-02`, `D10-04`): giữ thứ tự khóa `TenantConfig -> Enrollment -> Certificate` (`FOR UPDATE`), tái kiểm tra quyền/phạm vi sống, chặn tự duyệt (`userId === actorId` -> `403`) cho mọi vai trò kể cả `Role.isSystemAdmin`, và bắt buộc tái kiểm tra `CourseCompletionService.evaluateCourseCompletion` + `PUBLISHED` + `certificationEnabled` + module `certifications` trước khi duyệt `COURSE` (`409` nếu chưa đủ). Giữ nguyên `issuedAt` gốc khi duyệt `EXTERNAL`.
- Tệp chứng chỉ ngoài (`GET /learner/certificates/:id/file`) chỉ cho chủ sở hữu, `Role.isSystemAdmin` hoặc cây `OrgUnit` quản lý của Team Center (bỏ bypass `certificate:view` không giới hạn), gắn `Cache-Control: private, no-store`.
- Xem trước chứng chỉ (`preview`) ưu tiên `Course.certificateTemplateId` của khóa trước mẫu mặc định `ACTIVE`. Thiết kế Snapshot bất biến (`D10-05`) tách riêng tại `docs/superpowers/specs/2026-12-15-certificate-snapshot-design.md`.

## FL-11 · Chứng chỉ bên ngoài

- Tải lên chứng chỉ ngoài chỉ nhận PDF, JPG, PNG tối đa `10 MB` (chặn 0 byte, kiểm tra đồng thời phần mở rộng + MIME + magic bytes), luôn gán `organizationId = 'default-academic'`, `source = 'EXTERNAL'`, `approvalStatus = 'PENDING'`, `userId` từ phiên hiện hành; cắt khoảng trắng tên/tổ chức cấp, kiểm tra ngày lịch nghiêm ngặt (`expiresAt >= issuedAt`), và chặn `issuedAt` tương lai theo ngày lịch UTC của server (`D11-01`: `400` khi tải lên, `409` khi duyệt bản ghi `PENDING` tương lai, giữ lịch sử `APPROVED`).
- Khi module `certifications` của `default-academic` tắt (`D11-02`), chặn tải lên mới (`409` trước khi ghi tệp và tái kiểm tra trong transaction) và chặn duyệt `PENDING -> APPROVED` (`409`), nhưng giữ nguyên bản ghi/tệp lịch sử, quyền xem tệp gốc, quyền từ chối `PENDING` và quyền chủ sở hữu xóa `PENDING`/`REJECTED`.
- `GET /learner/certificates/:id/file` chỉ phục vụ chứng chỉ `EXTERNAL` thuộc `default-academic` theo quyền chủ sở hữu / `Role.isSystemAdmin` / cây `OrgUnit` quản lý, kiểm tra `lstat` + `realpath`, kèm `Cache-Control: private, no-store` và `X-Content-Type-Options: nosniff`.
- Chủ sở hữu chỉ được xóa chứng chỉ `EXTERNAL` ở trạng thái `PENDING` hoặc `REJECTED` (chặn `APPROVED` với `403` và chặn `COURSE` với `404`), đồng bộ khóa `TenantConfig -> Certificate FOR UPDATE` với luồng duyệt và chỉ xóa tệp vật lý sau commit khi không còn bản ghi tham chiếu (`commitPending` giữ tệp khi kết quả commit DB chưa xác định).

## FL-12 · Đánh giá khóa học, khảo sát và ẩn danh

- Đánh giá khóa học (`CourseReview`) yêu cầu khóa `PUBLISHED` thuộc `default-academic` và hoàn thành khóa theo `CourseCompletionService` (hoặc đã có `CourseReview` trước đó khi tài khoản vẫn `ACTIVE` và còn membership học thuật hợp lệ; `INACTIVE_USER` bị chặn `403`). Đánh giá `1..5` số nguyên, nhận xét tối đa `2000` ký tự, hỗ trợ `anonymous` ở lần gửi đầu.
- Khảo sát khóa học (`CourseSurveyResponse`) độc lập với đánh giá, chỉ hiển thị khi khóa `PUBLISHED` thuộc `default-academic` có gắn `SurveyTemplate` ở trạng thái `ACTIVE` (không tự rơi về mẫu `isDefault`), yêu cầu `Enrollment` `ACTIVE` + tài khoản/membership hợp lệ, không chặn hoàn thành khóa hay cấp chứng chỉ.
- (`D12-03`) Lựa chọn `anonymous` trên cả `CourseReview` và `CourseSurveyResponse` trở thành **bất biến sau lần gửi đầu tiên**: bỏ qua trường `anonymous` khi cập nhật sẽ giữ nguyên giá trị đã lưu; gửi giá trị khác bị chặn `409 ANONYMITY_IMMUTABLE` (kiểm tra trong transaction dưới khóa advisory).
- (`D12-04`) Bảo toàn lịch sử khảo sát: chặn `409 SURVEY_TEMPLATE_IN_USE` mọi sửa đổi trọng yếu cấu trúc câu hỏi (`questionsJson`) khi mẫu đang gắn vào khóa hoặc có `CourseSurveyResponse`/`CourseReview` tham chiếu (vẫn cho sửa metadata như `nameI18n`); `PUT /learner/courses/:id/survey` bắt buộc `surveyTemplateId` + `surveyTemplateRevision` (trả `409 SURVEY_TEMPLATE_CHANGED` khi lệch hoặc template bị sửa, đọc lại `Course` sau khóa chia sẻ `survey-template`); giữ nguyên phản hồi lịch sử khi khóa đổi sang mẫu khác (`409 HISTORICAL_SURVEY_RESPONSE_LOCKED`, học viên xem chế độ chỉ đọc; học viên chưa có phản hồi dùng mẫu mới). Thiết kế `SurveyTemplateVersion` tách riêng tại `docs/superpowers/specs/2026-12-15-survey-template-versioning-design.md` (chưa thêm migration).
- (`D12-01`) Ngưỡng ẩn danh tối thiểu **5 học viên ẩn danh riêng biệt** trong phạm vi, khóa/mẫu và bộ lọc hiệu lực (không tính trùng dòng, không tính học viên công khai tên). Khi nhóm ẩn danh có `1..4` người, ẩn toàn bộ phản hồi ẩn danh cá nhân, tổng hợp/phân bổ dễ suy diễn (trả `null` ở trạng thái ẩn, không trả `0`, không lộ qua `pagination.total`, badge hay CSV). Khi đạt `>= 5`, ẩn `id` ổn định, `userId`, `username`, `email`, `employeeCode`, `orgUnitName` và mốc thời gian `createdAt`/`updatedAt`/`submittedAt`; `search` không khớp PII trên bản ghi ẩn danh; tách biệt review/survey khác chế độ ẩn danh của cùng học viên; gắn `Cache-Control: private, no-store` cho mọi endpoint báo cáo và xuất CSV nhạy cảm; không miễn trừ cho `Role.isSystemAdmin`.
- (`D12-02`) Phạm vi quản trị phản hồi học viên trên `/admin/courses/:id/reviews`, `/admin/courses/:id/survey-responses`, `/admin/overview/reports/satisfaction*` và `/team-center/reports/satisfaction*` áp dụng từ chối mặc định: chỉ `Role.isSystemAdmin` có phạm vi toàn cục `default-academic`; các actor khác cần quyền (`course:view` hoặc `dashboard:view` / `TeamManagerGuard`) và cây `managedOrgUnitIds` khác rỗng. Tách biệt quyền soạn khóa học/mẫu khảo sát khỏi quyền xem phản hồi cá nhân của học viên; không suy quyền từ tên vai trò.

## FL-13 · Thông báo realtime, lịch phát, email và SSE

- (`D13-01`, `D13-02`) Quản trị thông báo áp từ chối mặc định trong `default-academic`: chỉ `Role.isSystemAdmin` được chọn `ALL` hoặc `targetRoleIds` (kể cả `CUSTOM` hỗn hợp); actor khác cần `announcement` RBAC tương ứng (tách quyền `create` cho `DRAFT` khỏi `update` cho phát/đặt lịch) và `managedOrgUnitIds` khác rỗng, kiểm tra cả người nhận lịch sử để chặn rò sau chuyển đơn vị. `syncScheduled()` (`60s`, `take: 100`) tái kiểm tra quyền của actor đã đặt lịch (không cần phiên đăng nhập còn sống), chuyển `UNPUBLISHED` + ghi `AuditLog` khi hết hạn, rỗng người nhận hoặc mất quyền; phát SSE chỉ sau commit và chống trùng khi republish.
- Kết nối SSE (`GET /learner/notifications/stream`) kiểm tra `AuthSession` và `activeAcademicUser` (`User.active` + `Membership` học thuật active) ngay khi mở và mỗi `25s` (fail-closed khi lỗi DB), hủy tức thì khi logout/đổi mật khẩu/vô hiệu hóa, phát `event: auth-error` rồi đóng stream; sự kiện `notification` chỉ mang `{ kind, createdAt }`. Single-instance SSE sẵn sàng; multi-instance SSE chưa sẵn sàng (chưa có `pg` `LISTEN/NOTIFY`).
- (`D13-03`, `D13-04`) `GET /admin/email-logs*` phạm vi theo `managedOrgUnitIds` (chỉ `Role.isSystemAdmin` xem toàn cục). `POST /admin/email-logs/:id/retry` chỉ dành cho `Role.isSystemAdmin`, chỉ nhận `failed` còn đủ điều kiện khi `EMAIL_ENABLED=true`, yêu cầu `acknowledgeDuplicateRisk: true` với bản ghi `DELIVERY_UNCERTAIN` và ghi `AuditLog`. Lease quá hạn, timeout sau `sendMail` hoặc lỗi DB sau khi SMTP chấp nhận chuyển sang `failed` với `DELIVERY_UNCERTAIN`, không tự động gửi lại.
- Bộ đếm chưa đọc trên `/learner/dashboard` loại trừ thông báo hết hạn đồng bộ với `/learner/notifications`; `markAllNotificationsRead` chỉ đánh dấu bản ghi có `createdAt <= cutoff` và giữ nguyên `readAt` gốc khi đánh dấu lặp.

## FL-14 · Người dùng, vai trò và phân quyền

- **Chuẩn System Admin (`D14-04`):** Chỉ `Role.isSystemAdmin` (kèm tài khoản `active` và membership `'default-academic'` `active`) mang lại quyền System Admin học thuật. Không dùng tên role hoặc cờ legacy `User.role === 'admin'` đơn lẻ để vượt quyền học thuật.
- **Ngoại lệ phạm vi nhân sự (`D14-01`):** Quyền `employee.*` áp dụng toàn cục trong `default-academic` (không yêu cầu `OrgUnitManager`), nhưng không mở rộng sang tổ chức riêng và không cấp quyền duyệt đăng ký (FL-03), chấm bài tập (FL-07), bài thi (FL-08), chứng chỉ (FL-10), khảo sát ẩn danh (FL-12), thông báo/email log (FL-13) hay Team Center.
- **Ủy quyền và chống leo thang (`D14-02`):** Actor không phải System Admin bị chặn sửa chính mình, tài khoản/role ngang hoặc cao cấp hơn; tạo/sửa role, tạo user, gán role, import CSV và default role đều phải qua `RbacService.assertCanGrant` (chỉ được cấp quyền mà actor đang có hiệu lực); sửa thông tin nhạy cảm (`password`, `email`, `username`, `active`, `canAccessConsole`, `leaveDate`) phải qua `assertCanControl`; `reorder` và `set-default` chỉ dành cho System Admin.
- **Chuyển giao Admin & bảo vệ admin cuối (`D14-03`):** Bảo vệ admin cuối đếm theo `eligibleAdminWhere`. Chuyển giao admin chạy trong `RbacService.mutate`, kiểm tra cả hai phía có membership `'default-academic'` active, thu hồi toàn bộ `AuthSession` của **cả nguồn và đích**, đồng bộ `Membership.role`, ghi `AuditLog` `ADMIN_TRANSFER` và ngắt SSE cả hai phía sau commit.

## FL-15 · Cây đơn vị và điều chuyển nhân sự

- Toàn bộ thay đổi cây `OrgUnit`, gán/gỡ `managerUserId`, nhập CSV (`per-row` transaction) và điều chuyển/hủy `OrgUnitTransfer` chạy dưới khóa `TenantConfig FOR UPDATE` (`RbacService.mutate`), tái kiểm tra actor `active` + membership `'default-academic'` `active` + quyền tương ứng sau khi giữ khóa và ghi `AuditLog`.
- (`D15-01`) Quản trị hành chính (`view`, tạo đơn vị thường, sửa metadata, `reorder`, xóa đơn vị rỗng không tham chiếu) áp dụng toàn cục theo quyền `org_unit.*`; chỉ `Role.isSystemAdmin` được đổi `parentId` (kể cả `null`), lưu trữ (`active: false`) hoặc kích hoạt lại (`active: true`) trên mọi đường API và CSV import. Gán hoặc gỡ `managerUserId` yêu cầu ứng viên `active` thuộc `'default-academic'`; actor không phải System Admin bị chặn tự gán chính mình, phải có `employee:update`, `managedOrgUnitIds` khác rỗng, `assertBelow` và `assertCanControl` trên cả ứng viên lẫn người phụ trách cũ.
- (`D15-02`) Lưu trữ (`active: false`) không lan xuống con/nhân viên và bị chặn `409 ORG_UNIT_ARCHIVE_BLOCKED` nếu cây con còn đơn vị con active, nhân viên học thuật active, lịch chuyển `SCHEDULED` hoặc lịch chuyển tạm thời `ACTIVE` (`endDate != null`); chuyển hẳn `ACTIVE` (`endDate: null`) không chặn lưu trữ. Kích hoạt lại kiểm tra đủ chuỗi cha active và người phụ trách giữ lại (`400 ORG_UNIT_INVALID_MANAGER` nếu không hợp lệ). Chặn xóa `409 ORG_UNIT_IN_USE` khi còn đơn vị con, nhân viên, lịch sử chuyển, `CourseAssignmentRule`, `AssessmentAssignment`, `Announcement` hoặc `PersonalitySettings`.
- (`D15-03`) Tạo và hủy lịch chuyển (`POST /admin/org-units/transfers/:id/cancel`) yêu cầu đồng thời `org_unit:update` + `employee:update`, `assertBelow` + `assertCanControl`, và nhân viên `active` thuộc `'default-academic'`. Hủy lịch chỉ hợp lệ khi `SCHEDULED` và `startDate > today` (UTC), không yêu cầu đích còn active, bảo toàn dữ liệu gốc và ghi `ORG_UNIT_TRANSFER_CANCEL`. Worker (`60s`, ngày lịch UTC: `00:00 UTC = 07:00 VN`) hủy `TRANSFER_WINDOW_EXPIRED` nếu lịch tạm thời quá hạn mà chưa từng áp dụng; hoàn trả tạm thời kiểm tra đủ chuỗi đơn vị gốc active.
- (`D15-04`, `D15-05`) Mọi dịch chuyển thực tế (`OrgUnitTransfer` và `PATCH /admin/users/:id` đổi `orgUnitId`) chỉ gỡ `managerUserId` ở đúng đơn vị rời đi (`moveUserOrgUnit`), giữ nguyên các đơn vị quản lý khác, không tự gán quản lý đích và không tự khôi phục quyền quản lý khi hoàn trả. Sau commit, `EnrollmentTargetsService.reconcileAutoEnrollForUsers` đồng bộ `AUTO_ENROLL` cho khóa/lộ trình `PUBLISHED` (giới hạn đồng bộ cây con tối đa 100 user active), không chạm `SELF_ENROLL` và giữ nguyên toàn bộ `Enrollment`, `VideoProgress`, `HomeworkSubmission`, `AssessmentAttempt` và `Certificate` `APPROVED` lịch sử; phạm vi `TeamScopeService` không cắt cụt độ sâu cây và luôn chống vòng lặp.


## FL-16 · Vòng đời khóa học, Course Builder và toàn vẹn nội dung

- Toàn bộ quản trị khóa/bài học (`/admin/courses*`, `/admin/lessons*`, Course Builder, Import, AI Wizard) chỉ thao tác trên `'default-academic'`, tái kiểm tra `User.active` + membership `'default-academic'` active + quyền RBAC (`course` / `quiz`) sau khi giữ khóa `TenantConfig FOR UPDATE` (`requireAcademicCourseActor`), khóa `Course FOR UPDATE` (`lockAcademicCourse`) cho mọi mutation.
- Xóa cứng khóa học (`deleteUnusedAcademicCourse`) hoặc xóa chương/bài học (`deleteAcademicLessonSafe`) trên cả đường admin và legacy phải trả `409 Conflict` khi còn bất kỳ dữ liệu học tập/cấu trúc nào (`Enrollment`, `TrainingAssignment`, `CourseAssignmentRule`, `EnrollmentRequest(PENDING)`, `Certificate`, `VideoProgress`, `HomeworkSubmission`/tệp đính kèm, `CourseReview`, `CourseSurveyResponse`, `LearningProgramCourse`, `OfflineAttendance`, hoặc `CourseAssessmentLink` có attempt/timer); `ProgressService.updateVideoProgress` giữ `lockLearningEnrollment` trước khi đọc `Lesson` để tránh race với xóa bài.
- `CoursesService.update` giữ nguyên `isPublic` khi không gửi `status`/`isPublished` để không vô tình công khai khóa nội bộ `PUBLISHED` (`isPublic = false`). B-017: `requireAttendanceForCompletion: true` tiếp tục bị từ chối `400`.
- `AdminService.duplicateCourse` sao chép đầy đủ cấu hình khóa (chỉ giữ `certificateTemplateId`/`surveyTemplateId` đang `ACTIVE`), `courseTags` và toàn bộ trường chương ở trạng thái `DRAFT`, `isPublic: false`, `publishedAt: null`, tuyệt đối không sao chép dữ liệu học viên hay bài nộp/chứng chỉ/đánh giá.
- Chỉ gắn `MediaAsset` có `category = 'MEDIA'` và URL hợp lệ (`http(s)://` hoặc `/images/` / `/media/`). `ChapterImportService.preview` chỉ đọc (không tạo `MediaFolder`) và từ chối cột trùng; `AiCourseWizardService.finalize` yêu cầu thêm `course:update` và nội dung chương khác rỗng nếu lưu `PUBLISHED`.
- (`D16-01`) Tách độc lập `Course.status`, `isPublic` và `enrollmentMode`: `DRAFT`/`ARCHIVED` luôn `isPublic = false`; `PUBLISHED` mặc định nội bộ (`isPublic = false`) trừ khi chọn công khai tường minh (`isPublic: true`), giữ nguyên `isPublic` khi sửa metadata hoặc lặp `PUBLISHED` và không tự đổi `enrollmentMode`.
- (`D16-02`) Chặn xuất bản mới/xuất bản lại khóa `ONLINE` có `0` chương (`400 COURSE_PUBLISH_NO_CHAPTERS`) hoặc chương rỗng nội dung/media (`400 COURSE_PUBLISH_EMPTY_CHAPTERS`) dưới khóa `Course FOR UPDATE`; giữ nguyên khóa `DRAFT` rỗng và khóa `PUBLISHED` lịch sử có `0` bài.
- (`D16-03`) Khóa đã xuất bản có lịch sử `Enrollment` (kể cả `CANCELLED`) hoặc có hoạt động học tập thực tế bị khóa chỉnh sửa cấu trúc (`409 COURSE_STRUCTURE_PROTECTED`) trên mọi đường admin, legacy, import, bài tập bắt buộc và liên kết bài kiểm tra (không thể lách bằng unpublish/archive); khóa `DRAFT` chưa từng xuất bản chỉ có phân công trước (`Enrollment`) và 0 hoạt động học tập vẫn sửa được (`FL-04`). Thiết kế `CourseVersion` tách riêng tại `docs/superpowers/specs/2026-12-15-course-versioning-design.md` (chưa thêm migration).
- (`D16-04`) `AdminService.duplicateCourse` tạo `DRAFT` (`isPublic: false`, `publishedAt: null`, UUID mới, mã duy nhất), giữ media dùng chung (`ownerCourseId: null`), sao chép tệp vật lý sang `MediaAsset` mới cho media thuộc khóa nguồn, từ chối `409 COURSE_DUPLICATE_MEDIA_RESTRICTED` nếu tham chiếu media riêng khóa khác, và không sao chép bài tập tùy chỉnh, liên kết bài kiểm tra hay dữ liệu học viên.

## FL-17 · Chương trình, thẻ và phân công

- Đọc docs/flows/FL-17-training-rules.md và docs/FL-17-AUDIT-AND-IMPLEMENTATION-PLAN.md. Quyền course_assignment:create tập trung trong default-academic. Duyệt theo FL-03, không suy quyền giao từ quyền duyệt. Kiểm phiên, membership và quyền sau khóa TenantConfig.
- Xuất bản chương trình cần ít nhất một khóa, tất cả PUBLISHED kể cả nội bộ. Giữ quota, staged và tính tiến độ live FL-04. Có bất kỳ yêu cầu ghi danh hoặc rule thì chặn xóa. Thêm khóa vào gói AUTO_ENROLL hoặc khôi phục từ ARCHIVED cần cả course:update và course_assignment:create, đồng bộ nguyên tử phần thêm hoặc toàn gói khi khôi phục.
- GROUP là hợp đơn vị gồm hậu duệ và vai trò. INDIVIDUAL chỉ nhận ID chỉ định. Chỉ tài khoản active có membership học viện active. Chặn rule trùng hoàn toàn và giao mới ARCHIVED. Giao trước DRAFT không mở học sớm. Thẻ chỉ là metadata.
- AUTO_ENROLL dùng duy nhất Enrollment(userId, courseId), giữ ID và tiến độ. SELF_ENROLL và APPROVAL_REQUIRED không tự kích hoạt. Nghĩa vụ lấy từ rule hiện hành, hạn nhỏ nhất khác null. Rule không hạn vẫn chặn hủy. Đồng bộ HR sau commit đọc lại trạng thái dưới khóa, giữ giới hạn cây FL-15. Không gỡ lịch sử khi mất điều kiện.
- Dùng backend/test/fl17.e2e-spec.ts để kiểm A–D có pg_blocking_pids, cùng admin-phase3, ca B-005 trong admin-courses và ca D15-04 kèm fixture đầu của FL-15.
- D17-07 · Gói DRAFT chỉ lưu rule, chưa cấp quyền hay nghĩa vụ. Giữ giao trước khóa DRAFT theo FL-03. Khi chuyển sang PUBLISHED, xét AUTO_ENROLL trực tiếp và gói PUBLISHED liên quan, dùng reconcileGrants trong cùng giao dịch sau khóa TenantConfig. Đọc lại quyền và đối tượng. Cần course_assignment:create nếu phát sinh ghi danh hoặc kích hoạt lại, luôn cần khi thêm khóa hoặc khôi phục theo D17-04/06. Không quét rule khi chỉ sửa metadata.
- Bù lỗi HR hoặc phần sau 100 người qua POST /admin/course-assignments/:id/sync trong default-academic, cần course_assignment:create. Chỉ đồng bộ nội dung đã xuất bản, mỗi trang đọc lại người còn khớp, lặp an toàn. Xem FL-17 và backend/test/fl17-publication.e2e-spec.ts. Giữ AuditLog cùng giao dịch, ID, tiến độ, chứng chỉ và nguồn quyền độc lập.

## FL-18 · Media, lưu trữ có cấu trúc và thu gom

- Upload qua `/admin/media/upload` chỉ nhận `category ∈ {MEDIA, EXPORT}`, kiểm tra active academic membership, quyền `media:create` và quyền/sở hữu theo `purpose` (`COURSE_COVER`, `LESSON_*`, `PROGRAM_COVER`, `CERTIFICATE_TEMPLATE`, `SITE_LOGO`, `SITE_BANNER`, `USER_AVATAR`).
- `CERTIFICATE_EXTERNAL` (FL-11) bắt buộc lưu cục bộ tại `uploads/external-certificates`, từ chối trên `b2`. `NODE_ENV=production` bắt buộc cấu hình tường minh `STORAGE_ENV`. Tách biệt ranh giới namespace đọc (`STORAGE_TRUSTED_READ_PREFIXES`, legacy `lets-learn/`), ghi (`isWritableKey` chỉ cho `${STORAGE_APP_PREFIX}/${STORAGE_ENV}/`), và xóa (`isDeletableB2Key` chặn non-prod xóa `lets-learn/` trừ khi bật `STORAGE_ALLOW_LEGACY_DELETE=true`).
- Tệp tạm (`scheduledDeleteAt = +7 ngày` chờ phê duyệt nghiệp vụ) phân tiền tố theo mục đích (`temporary/{course-covers,lesson-videos,lesson-images,lesson-attachments,program-covers}/`), chỉ cho phép chính `createdById` chốt xóa `scheduledDeleteAt = null` khi lưu thực thể (`finalizeTemporaryMediaAssets` khóa `MediaAsset ORDER BY id FOR UPDATE` và trả `409` nếu asset đã bị xóa). `forViewer` giới hạn `EXPORT` và tệp tạm cho `createdById` hoặc `Role.isSystemAdmin`.
- Xóa tài sản dùng cơ chế hai pha (khóa `MediaAsset FOR UPDATE` / `SKIP LOCKED`, kiểm đủ tham chiếu chéo bảng gồm `Course.description`, `Lesson.description`, `HomeworkAssignment.prompt`, `Question`, `CertificateTemplate.configJson` và `MediaAsset` cùng khóa vật lý, xóa DB rồi mới `files.remove` sau commit) và xóa bù bảo thủ (`safeRollbackStoredFile` giữ tệp khi `COMMIT_OUTCOME_UNCERTAIN` hoặc `UNKNOWN_OUTCOME`, tạo tệp local `open('wx')` không xóa tệp sẵn có khi `EEXIST`). `GET /admin/media/storage/inventory` chỉ đọc và yêu cầu `Role.isSystemAdmin`.

## FL-20 · Báo cáo quản trị, Audit Scope, Múi giờ & KPI học tập

- (`D20-07`) `AuditLog` phân loại theo `AuditScope` (`PLATFORM` | `ACADEMIC` | `ORG`) và `organizationId` (nullable). `Role.isSystemAdmin` xem toàn bộ kể cả bản ghi lịch sử `NULL`; auditor học thuật (`audit_log:view`) chỉ xem `ACADEMIC` (`default-academic`) đồng nhất trên `list`, `count`, `distinctActions`, bộ lọc và CSV; không tự cấp quyền audit cho manager/học viên.
- (`D20-08`) Telemetry vận hành (`aiTokens`, `mediaStorage`, `videoStreaming`, `security`, `actionAlerts.failedLogins24h`) chỉ dành cho `Role.isSystemAdmin` qua `capabilities.viewOperationalTelemetry`; luôn zero trên server và ẩn hoàn toàn trên UI với người dùng không có quyền.
- (`D20-03`) Múi giờ báo cáo nghiệp vụ cố định `Asia/Ho_Chi_Minh` (`UTC+7`) với biên đầu bao gồm (`17:00:00.000Z` hôm trước) và cuối loại trừ (`17:00:00.000Z` ngày đích); giữ lưu trữ DB và API transport UTC, đồng thời xuất rõ cột `Business Time (Asia/Ho_Chi_Minh)` / `submittedAtBusiness` (`+07:00`) trong CSV.
- (`RPT-R11`) `trainingKpis.activeLearnersToday` và `activeUsersChart` đếm học viên học thuật active riêng biệt trong phạm vi quản lý có hoạt động học tập thực (`VideoProgress`, `AssessmentAttempt`, `HomeworkSubmissionAttempt`), loại trừ chỉ đăng nhập và thao tác quản trị.

## FL-24 · Buổi học offline, sức chứa, đăng ký và lịch sử

- Quản trị buổi học offline chỉ thao tác trên khóa `OFFLINE` thuộc `default-academic`, tái kiểm tra actor học thuật active + quyền RBAC `course` trong transaction; từ chối `ONLINE` (`400`), `ARCHIVED` (`409` trên cả tạo/sửa/xếp thứ tự/gán roster/xóa-hủy buổi), tổ chức riêng (`404`), thiếu timezone offset (`400`) và proctor không phải thành viên học thuật active (`400`).
- Đăng ký và gán roster khóa theo thứ tự chuẩn `Enrollment FOR SHARE (ORDER BY id ASC)` -> `OfflineSession FOR UPDATE` (đồng bộ với `EnrollmentsService.unenroll`): chỉ chấp nhận học viên có hàng `Enrollment` đã được khóa `FOR SHARE` trước khi khóa `OfflineSession` (tái kiểm tra đơn vị trong `roster` giới hạn trên tập ứng viên đã khóa, loại trừ hàng mới phát sinh sau bước khóa), yêu cầu khóa `PUBLISHED` + `Enrollment` `ACTIVE`, không chiếm chỗ trùng, không vượt `capacity` (`409`), và từ chối (`409`) ghi đè `OfflineAttendance` đã `CANCELLED` có lịch sử điểm danh FL-25 (`checkedInAt`/`checkedOutAt`/`learnerSignatureKey`).
- Hủy buổi xóa cứng khi chưa có bất kỳ lịch sử/đăng ký/chữ ký nào, ngược lại chuyển `CANCELLED` (chỉ hủy `REGISTERED`, giữ nguyên lịch sử điểm danh/chữ ký/ghi chú). `EnrollmentsService.unenroll` hủy các chỗ `REGISTERED` đang mở mà vẫn bảo toàn lịch sử điểm danh. Mọi thao tác ghi FL-24 ghi `AuditLog` (`AuditScope.ACADEMIC`, `organizationId = 'default-academic'`) trong cùng transaction.
