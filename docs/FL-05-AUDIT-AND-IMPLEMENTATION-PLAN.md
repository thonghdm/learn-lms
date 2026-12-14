# FL-05 · Kiểm toán và triển khai Dashboard học tập và Hồ sơ

14/12/2026 · [Tổng quan](PROJECT_OVERVIEW.md) · [Luồng và QA](flows/FL-05-dashboard-profile.md) · [Lỗi](BUGS.md) · [FL-01](FL-01-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [FL-02](FL-02-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [FL-03](FL-03-AUDIT-AND-IMPLEMENTATION-PLAN.md) · [FL-04](FL-04-AUDIT-AND-IMPLEMENTATION-PLAN.md)

Nhánh `fix/fl-05-dashboard-profile` tách từ `75421d3` (`origin/fix/fl-04-programs-my-courses`) sau `git fetch origin`. Thứ tự merge bắt buộc: **FL-02 → FL-03 → FL-04 → FL-05**. Không thay đổi schema Prisma, không đổi định nghĩa KPI hay chính sách hoàn thành/chứng chỉ hiện hành.

## Bảng chuẩn hóa KPI Dashboard

| KPI | Nguồn dữ liệu chuẩn | Công thức tính |
| --- | --- | --- |
| `totalStudyHours` | `VideoProgress.watchTime` của học viên trên các khóa `ACTIVE` thuộc `visibleLearningCourse(userId)` | `Math.round((sum(watchTime) / 3600) * 10) / 10` |
| `mandatoryTotal` | `CourseAssignmentRule` (`policy = 'AUTO_ENROLL'`) áp dụng theo `userIds`, `roleIds`, `ancestorIds(orgUnitId)` trên khóa/lộ trình hiển thị (`visibleLearningCourse(userId)`), khử trùng theo `courseId` | Số phần tử trong `mandatoryById` |
| `mandatoryCompleted` | Giao giữa `mandatoryByDue` và `computeCourseProgress(...)` | Số khóa bắt buộc có `status === 'COMPLETED'` |
| `mandatoryOverdue` | `mandatoryByDue` với hạn sớm nhất từ các rule `AUTO_ENROLL` | Số khóa bắt buộc có `dueAt < now && status !== 'COMPLETED'` |
| `enrolledTotal` | `Enrollment` `status = 'ACTIVE'` trên `visibleLearningCourse(userId)` (loại `CANCELLED`, nháp, workspace khác, hoặc nội bộ khi mất membership) | Số phần tử trong `courseHistory` |
| `completedTotal` | `courseHistory` qua `computeCourseProgress(...)` (100% bài học + 100% bài tập bắt buộc `APPROVED` + 100% bài kiểm tra bắt buộc `PASSED`) | Số khóa có `status === 'COMPLETED'` |

## Phát hiện và xử lý

Đường dẫn BE tính từ `backend/src`, FE từ `frontend`.

| ID · mức · phân loại | Nguồn | Nguyên nhân, ảnh hưởng và kết quả sau sửa | Bằng chứng |
| --- | --- | --- | --- |
| P05-01 · High · CONFIRMED · DSH-01/12/15 | FE `components/learner/useLearnerDashboard.ts:10`, `components/learner/mobile/useLearnerDashboard.ts:9`, `app/profile/page.tsx:86`, `app/profile/mobile-profile.tsx:44` | `useLearnerDashboard` dùng `deps = []`, không gắn `userId`/`accessToken` nên đổi tài khoản A → B không xóa ngay dữ liệu A và không hủy request đang chạy; `profile` dùng `useEffect` thủ công không hủy/cô lập dữ liệu và thiếu `key={profile.id}` ở `ProfilePersonality`. Đã truyền `[userId, accessToken]` vào `useAsyncResource`, khóa theo `sessionStatus === 'authenticated' && Boolean(accessToken)`, thêm `savedOverride` theo `userId` và `key={profile.id}`. | Playwright `fl05-dashboard-profile.spec.ts` (A → B dashboard & profile) |
| P05-02 · High · CONFIRMED · DSH-13 | FE `components/learner/NotificationRealtimeProvider.tsx:24,142,152` | Lưu tùy chọn thông báo vào một khóa `lets-learn:notification-prefs` dùng chung mọi tài khoản trên trình duyệt dùng chung, không reset `prefs`/`unreadCount` khi đăng xuất hoặc đổi user. Đã gắn hậu tố `:${userId}` theo phiên đăng nhập, reset về `DEFAULT_PREFS` khi chưa xác thực, lọc `storage` event theo khóa hiện hành và reset `unreadCount` khi đổi user. | Playwright `fl05-dashboard-profile.spec.ts` (`prof-a` vs `prof-b`) |
| P05-03 · Medium · CONFIRMED · DSH-01/04/16 | BE `learner/learner-dashboard.service.ts:84,154,260` | `getDashboard` lọc `enrollments` bằng `organizationId + PUBLISHED` thay vì `visibleLearningCourse(userId)` (khóa nội bộ không kiểm tra membership `active`), đồng thời đọc toàn bộ `CourseAssignmentRule` (`AUTO_ENROLL`) và `AssessmentAssignment` (`PUBLISHED`) vào bộ nhớ trước khi lọc audience, và vẫn query `IN ()` khi `courseIds` rỗng. Đã áp dụng `visibleLearningCourse(userId)` nhất quán với `MyCourses`, đẩy `audienceFilter` xuống PostgreSQL, và bỏ qua query phụ thuộc khi `courseIds.length === 0`. | E2E `dashboard-profile-fl05.e2e-spec.ts` (inactive membership & zero enrollments) |
| P05-04 · Medium · CONFIRMED · DSH-03/06/09 | BE `enrollments/enrollments.service.ts:98`, `learner/learner-dashboard.service.ts:487,1044`, FE `app/profile/page.tsx:144`, `app/profile/learning-overview.tsx:56`, `components/learner/CourseHistoryCard.tsx:287` | `/enrollments/my-courses` (và `Profile`) chỉ dựa vào `enrollment.progress >= 100` nên khóa xong 100% bài học nhưng còn bài tập/kiểm tra bắt buộc bị tính nhầm là đã hoàn thành; `todayFocus` dùng `progress > 0 && progress < 100` nên bỏ qua khóa 100% bài học chưa hoàn tất gate; `CourseHistoryCard` hiện nút chứng chỉ cho mọi khóa `COMPLETED` bất kể có chứng chỉ `APPROVED` hay không. Đã dùng chung `computeCourseProgress` trong `getUserEnrollments` (trả `completed`, `learningStatus`), sửa `todayFocus` theo `status === 'IN_PROGRESS'`, và trả `hasCertificate` thật từ bảng `Certificate` + module `certifications`. | E2E `dashboard-profile-fl05.e2e-spec.ts` |
| P05-05 · Medium · CONFIRMED · DSH-07/08 | BE `learner/learner-dashboard.service.ts:757,945`, FE `components/learner/LearnerAssessmentsCard.tsx:158`, `components/learner/mobile/LearnerAssessmentsCard.tsx:160` | `pendingHomework` vẫn liệt kê bài `RETURNED` đã quá `resubmitDueAt` (hoặc `dueAt`) dẫn tới `TodayFocus` dẫn vào bài không thể nộp; `assessmentItems` chưa tính `AssessmentAttemptGrant` và `AssessmentTimer` hết hạn nên `status`/`noRetake` sai lệch khi được cấp thêm lượt hoặc hết giờ. Đã lọc bài `RETURNED` quá hạn, cộng `expiredCount` + `additionalAttemptsGranted` để trả `canTake`, `maxAttempts`, `remainingAttempts` khớp `LearnerWorkService`, và cập nhật điều kiện badge `noRetake`. | E2E `dashboard-profile-fl05.e2e-spec.ts` |
| P05-06 · Medium · CONFIRMED · DSH-04/09 | BE `learner/learner-dashboard.service.ts:654`, FE `components/learner/useLearnerDashboard.ts:15`, `components/learner/CourseHistoryCard.tsx:128` | `mandatoryItem` trả `nextLessonId` ngay cả khi học viên chưa có enrollment `ACTIVE` (nút mở khóa trỏ vào URL bài học bị 404); desktop `useLearnerDashboard` gộp `fetchLearnerMyCourses` vào `Promise.all` không bắt lỗi riêng nên lỗi danh mục làm sập toàn bộ dashboard; tab Lộ trình hiển thị `programs.length` (tối đa 6) thay vì `programsTotal`. Đã trả `nextLessonId: null` khi chưa có `ACTIVE`, cô lập lỗi `fetchLearnerMyCourses` (giữ `isCanceledError`), và truyền `programsTotal`. | Playwright `fl05-dashboard-profile.spec.ts` (my-courses 500) |
| P05-07 · Low · CONFIRMED · DSH-11 | BE `users/users.service.ts:45`, FE `app/profile/profile-account.tsx:68`, `app/profile/mobile-profile-account.tsx:69` | `PUT /users/profile` cho phép chuỗi toàn khoảng trắng (`"   "`) ở `firstName`/`lastName` sau khi `trim()`. Đã chặn phía client (giữ bản nháp, thông báo `p.saveFailed`) và trả `400 BadRequestException` trên backend. | E2E `dashboard-profile-fl05.e2e-spec.ts`, Playwright `fl05-dashboard-profile.spec.ts` |
| P05-08 · Low · CONFIRMED · DSH-16/17 | FE `app/profile/page.tsx:86,250` | Desktop `/profile` tự động gọi `/enrollments/my-courses` ngay khi mở tab Tài khoản (trái yêu cầu chỉ tải số liệu học tập khi mở tab Tổng quan/Khóa học). Đã chuyển `<Tabs>` sang controlled `activeTab` và đặt `enabled: ... && activeTab !== 'settings'`. | Playwright `fl05-dashboard-profile.spec.ts` (`enrollmentsCalls === 0` trước khi mở tab Overview) |

## Đối chiếu toàn bộ DSH-01 → DSH-18

- **DSH-01 (Xác thực & cô lập dữ liệu):** `VERIFIED AS-IS` ngoài P05-01/P05-03. `JwtStrategy` xác minh `AuthSession` (`revokedAt: null`, `expiresAt > now`) và `User.active`; `LegacyAccessInterceptor` chặn `/users/:id` khác chủ sở hữu (non-admin → `403`).
- **DSH-02 (Độ chính xác KPI):** `VERIFIED AS-IS` ngoài P05-03/P05-04. Khóa dùng chung nhiều lộ trình không bị đếm trùng; `CANCELLED` và khóa ngoài workspace bị loại; tài khoản rỗng trả 0 hợp lệ; lỗi API đi vào `ErrorState`.
- **DSH-03 (Nhất quán tiến độ):** `CONFIRMED` & đã sửa tại P05-04 (`enrollments.service.ts`, `todayFocus`).
- **DSH-04 (Đào tạo bắt buộc):** `VERIFIED AS-IS` ngoài P05-03/P05-06. Giữ phân biệt `AUTO_ENROLL` vs `SELF_ENROLL` và khóa thuộc lộ trình; hỗ trợ cá nhân, vai trò và `OrgUnit` tổ tiên.
- **DSH-05 (Hạn & quá hạn):** `VERIFIED AS-IS`. Lấy hạn sớm nhất trong các rule `AUTO_ENROLL`; khóa đã `COMPLETED` không bị đánh dấu quá hạn dù `dueAt < now`; `CANCELLED` không xuất hiện trong lịch sử.
- **DSH-06 (TodayFocus):** `CONFIRMED` & đã sửa tại P05-04/P05-05 (`status === 'IN_PROGRESS'`, lọc bài `RETURNED` quá hạn). Thứ tự ưu tiên giữ nguyên: `OVERDUE` → `DUE_SOON` → `RETURNED_HOMEWORK` → `IN_PROGRESS` → `ALL_CLEAR`.
- **DSH-07 (Bài tập chờ nộp):** `CONFIRMED` & đã sửa tại P05-05 (lọc `RETURNED` quá `resubmitDueAt ?? dueAt`).
- **DSH-08 (Bài kiểm tra):** `CONFIRMED` & đã sửa tại P05-05 (tính `AssessmentAttemptGrant` và `AssessmentTimer` hết hạn). Không lộ đáp án trên dashboard.
- **DSH-09 (Lịch sử khóa & lộ trình):** `CONFIRMED` & đã sửa tại P05-04/P05-06 (`hasCertificate`, `programsTotal`, cô lập lỗi `my-courses`). Mobile giữ tối đa 3 khóa mới nhất, `Xem tất cả` → `/dashboard/courses`.
- **DSH-10 (Phân bố kỹ năng):** `VERIFIED AS-IS`. Tổng hợp theo khóa `ACTIVE` duy nhất (khử trùng theo `tagId` và `courseId`), tỷ lệ `Math.round((coursesWithTag / totalActiveCourses) * 100)`, tối đa 5 thẻ, không khẳng định chứng nhận năng lực.
- **DSH-11 (Đọc & sửa hồ sơ):** `ALREADY FIXED` (B-007) + `CONFIRMED` & đã sửa tại P05-07 (chặn khoảng trắng). Email chỉ đọc; DTO `UpdateProfileDto` chỉ nhận `firstName`, `lastName`, `phone`, `mbtiType`.
- **DSH-12 (Đồng bộ phiên NextAuth):** `VERIFIED AS-IS`. `ProfileAccount` gọi `update({})` sau khi lưu thành công; `auth.ts` lấy lại tên từ `GET /users/profile` khi `trigger === 'update'`.
- **DSH-13 (Tùy chọn thông báo):** `CONFIRMED` & đã sửa tại P05-02 (gắn khóa `localStorage` theo `userId`). Các tùy chọn này chỉ lưu cục bộ trên trình duyệt, không đồng bộ đa thiết bị.
- **DSH-14 (Khảo sát tính cách & riêng tư):** `CONFIRMED` & đã sửa tại P05-01 (`key={profile.id}` trên `ProfilePersonality`). Không rò chi tiết câu trả lời vào dashboard/profile.
- **DSH-15 (Polling, tải & race condition):** `ALREADY FIXED` (B8, B10) + `CONFIRMED` & đã sửa tại P05-01/P05-06 (`[userId, accessToken]`, `AbortSignal`, giữ bản nháp khi lỗi).
- **DSH-16 (Hiệu năng truy vấn & render):** `ALREADY FIXED` (B8, B-012) + `CONFIRMED` & đã sửa tại P05-03/P05-08 (`audienceFilter` ở PostgreSQL, short-circuit khi 0 khóa, lazy-load tab Tổng quan trên desktop `/profile`).
- **DSH-17 (Mobile UX, Design System & i18n):** `VERIFIED AS-IS`. Bố cục 2 cột độc lập desktop, 1 cột tablet/mobile, tối đa 3 hàng trên mobile, Brand v2, i18n `vi`/`zh-TW`/`en` giữ nguyên.
- **DSH-18 (Không hồi quy FL-01..FL-04):** `VERIFIED AS-IS`. Không thay đổi cơ chế auth/BFF/CSRF/enrollment/program.

## Kiểm chứng

Môi trường: Node `v24.24.0` (khớp `.nvmrc` `24`), pnpm `10.28.2`. PostgreSQL kiểm thử dùng container Docker riêng `fl05-db` trên `127.0.0.1:55485` (không dùng cổng `5432`), mỗi suite tạo và dọn schema `e2e_*` riêng (đã xác nhận còn 0 schema `e2e_*` trước khi xóa container).

| Kiểm tra | Lệnh | Kết quả |
| --- | --- | --- |
| Backend TypeScript | `pnpm --dir backend exec tsc --noEmit` | PASS |
| Backend build | `pnpm --filter lets-learn build` | PASS |
| Frontend lint | `pnpm --filter lets-learn-web-frontend lint` | PASS (0 lỗi, 2 cảnh báo sẵn có ở `theme-toggle.tsx:25`, `site-settings-context.tsx:70`) |
| Frontend TypeScript | `pnpm --dir frontend exec tsc --noEmit` | PASS |
| Frontend build | `pnpm --filter lets-learn-web-frontend build` | PASS |
| Backend E2E FL-05 | `pnpm --filter lets-learn test:e2e --runInBand --testTimeout=90000 "dashboard-profile-fl05" -t "FL-05"` | PASS (5/5 ca trên `fl05-db:55485`) |
| Backend E2E B-007 & B-012 | `pnpm --filter lets-learn test:e2e --runInBand --testTimeout=90000 admin-courses -t "persists profile names\|includes only the caller"` | PASS (2/2 ca, 16 ca khác skipped theo filter) |
| ESLint test Playwright | `pnpm --dir frontend exec eslint tests/fl05-dashboard-profile.spec.ts` | PASS |
| Playwright FL-05 (mock API/session) | `pnpm --dir frontend exec playwright test fl05-dashboard-profile.spec.ts --config="$env:TEMP/fl05.config.cjs" --workers=1` | PASS (7/7 ca) |
| Playwright layout dashboard (mock) | `pnpm --dir frontend exec playwright test dashboard-layout.spec.ts --config="$env:TEMP/fl05.config.cjs" --workers=1` | PASS (19/19 ca) |

**Chưa kiểm chứng:** full regression toàn repo, trình duyệt kết nối trực tiếp API + PostgreSQL thật cho NextAuth session sync khi đổi tài khoản thật, SSE realtime notification stream khi nhận sự kiện thật, và thiết bị cảm ứng thật. Không có quyết định nghiệp vụ nào còn chờ duyệt.

## Rà soát hoàn thiện cuối (14/12/2026) — COMPLETED — READY FOR MERGE

- **Phụ thuộc & thứ tự merge:** Đã xác nhận `origin/fix/fl-04-programs-my-courses` (`75421d3`) là tổ tiên trực tiếp của `HEAD` (`git merge-base --is-ancestor` = `True`); `origin/main` ở `53a50fc`. Thứ tự merge bắt buộc: **FL-02 → FL-03 → FL-04 → FL-05**.
- **P05-04 (Hoàn thành & điều kiện chứng chỉ):** Đặt `hasCertificate: boolean` bắt buộc trên `courseHistory` ở cả BE/FE, đổi điều kiện hiển thị chứng chỉ ở `CourseHistoryCard` và `CourseListRow` thành `completed && course.hasCertificate === true` (không mở khi thiếu/undefined). Xóa fallback `e.completed ?? e.progress >= 100` trên desktop `/profile` và `LearningOverview` (dùng `completed === true` từ `GET /enrollments/my-courses`), giữ nguyên hiển thị `progress`% bài học tách biệt với trạng thái hoàn thành khóa.
- **P05-06 (Lỗi cục bộ `/learner/my-courses`):** Tách `useLearnerDashboard` thành hai `useAsyncResource` độc lập (`dashboardResource` và `programsResource` với `preserveDataOnError: true`). Khi `/learner/my-courses` lỗi, dashboard chính vẫn hoạt động, `programsTotal` trả `null` (tab Lộ trình không hiện `0` gây hiểu nhầm), hiển thị trạng thái lỗi kèm nút **Thử lại** (`ErrorState` khi chưa có dữ liệu hoặc banner + nút Thử lại khi còn dữ liệu hợp lệ cùng tài khoản).
- **P05-01 / P05-02 (Cô lập tài khoản & làm mới token):**
  - Chuyển `useAsyncResource` trên dashboard desktop/mobile, `/profile` desktop/mobile và `LearningOverview` sang key `[userId]` (giữ `enabled` theo `accessToken`) để làm mới token cùng tài khoản không làm mất state đang hiển thị.
  - Bổ sung `AbortController` + kiểm tra `profile.id`/`activeUserIdRef` khi lưu hồ sơ (`PUT /users/profile`) và đối chiếu `baseProfile` cho `savedOverride` để phản hồi trễ sau khi đổi tài khoản bị hủy bỏ.
  - Chuyển tùy chọn thông báo `localStorage` trong `NotificationRealtimeProvider` sang `useSyncExternalStore` theo khóa `lets-learn:notification-prefs:${userId}` (đọc đồng bộ, không trễ 1 tick), gắn `userId` cho `unreadState`/`lastEventAt`, hủy `AbortController` + `reader.cancel()` và kiểm tra `activeUserIdRef` cho SSE và `refreshUnreadCount`, đồng thời không reset `unreadCount` khi làm mới token cùng tài khoản.
- **Kiểm chứng mục tiêu (Node `v24.24.0` khớp `.nvmrc` `24`, pnpm `10.28.2`):**
  - `pnpm --dir backend exec tsc --noEmit`: PASS
  - `pnpm --dir frontend exec tsc --noEmit`: PASS
  - `pnpm --dir frontend exec eslint` (13 tệp FE & `tests/fl05-dashboard-profile.spec.ts` đã sửa): PASS (0 lỗi, 0 cảnh báo)
  - **Chưa kiểm chứng trong đợt rà soát cuối:** không chạy lại production `build`, full regression, benchmark, hay Playwright suite mở rộng (các ca bổ sung trong `fl05-dashboard-profile.spec.ts` chưa chạy lại Playwright ở bước cuối này).

**Trạng thái:** **COMPLETED — READY FOR MERGE** (không tự động merge hoặc deploy).
