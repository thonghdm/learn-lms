# Tổng quan hệ thống Let's Learn LMS

## Metadata

| Thuộc tính | Giá trị |
| --- | --- |
| Dự án | Let's Learn LMS |
| Ngày tạo | 2026-12-10, Asia/Saigon |
| Commit được rà soát | `d4b7c9255545fcfea20b2dc0fabe2cff0fd73749` |
| Người tạo | Codex |
| Kiểm kê | 47 trang route, 3 trạng thái framework, 49 tính năng, 28 flow, 312 route NestJS đã đăng ký. |

## 1. Mục tiêu & phạm vi

Theo mã nguồn, ứng dụng quản lý danh mục khóa công khai, tiến độ và đánh giá dành cho học viên, bảng điều hành quản trị, cùng các workspace đào tạo nội bộ. PostgreSQL chứa cả Academic mặc định và membership của workspace riêng. `backend/src/courses/courses.service.ts:44`, `backend/src/learner/learner-dashboard.controller.ts:47`, `backend/src/organizations/organizations.controller.ts:14`, `backend/prisma/schema.prisma:526`.

**Suy luận từ tổ chức mã nguồn**. Hệ thống phục vụ đồng thời đào tạo tự học và vận hành đào tạo theo đơn vị. `/team-center` xử lý scope OrgUnit của Academic. `/organizations` dựa vào Membership và TrainingCycle theo tenant. `backend/src/team-center/team-scope.service.ts:38`, `backend/src/organizations/organization-access.service.ts:10`, `backend/src/organizations/training.service.ts:78`.

Mốc này kiểm kê route, hợp đồng tĩnh, dữ liệu, tác vụ nền và ca QA. Mục 12 ghi phạm vi đọc, kiểm chứng thực thi và câu hỏi cần quyết định.

## 2. Kiến trúc tổng thể

```mermaid
flowchart LR
  B["Trình duyệt"] --> W["Next.js App Router"]
  W --> N["NextAuth Credentials"]
  N --> A["NestJS REST"]
  B --> A
  A --> P["Prisma"]
  P --> D[("PostgreSQL")]
  A --> M["Media local hoặc B2 S3"]
  A --> O["OpenRouter"]
  A --> E["SMTP"]
  A -->|SSE| B
  J["Worker trong tiến trình Nest"] --> P
  B --> Y["YouTube IFrame API"]
```

Nguồn bootstrap, route auth, cơ sở dữ liệu và luồng tích hợp. `frontend/app/layout.tsx:44`, `frontend/app/api/auth/[...nextauth]/route.ts:5`, `frontend/lib/auth.ts:39`, `backend/src/main.ts:10`, `backend/prisma/schema.prisma:1`, `backend/src/learner/learner-dashboard.controller.ts:102`, `backend/src/admin/media/media-files.service.ts:44`, `backend/src/ai/ai.service.ts:51`, `backend/src/organizations/notifications.service.ts:84`, `frontend/lib/youtube-player.ts:48`.

### Cấu trúc repo đến ba cấp

```text
workspace
├── backend/
│   ├── prisma/ → schema.prisma, migrations/
│   ├── scripts/ → seed, verify, fixtures/
│   ├── src/ → admin/, ai/, attendance/, audit/, auth/, common/, courses/,
│   │          enrollments/, homework/, learner/, lessons/, media-storage/,
│   │          organizations/, prisma/, progress/, rbac/, team-center/, users/
│   └── test/ → E2E và schema tạm
├── frontend/
│   ├── app/ → admin/, api/, attendance/, auth/, courses/, dashboard/,
│   │          organizations/, programs/, team-center/, profile/, các trang thông tin
│   ├── components/ → admin/, attendance/, auth/, courses/, home/, layout/,
│   │                 learner/, learning/, organizations/, team-center/, theme/, ui/
│   ├── hooks/, lib/, public/, scripts/, types/
│   └── next.config.ts
├── docs/
└── package.json, pnpm-workspace.yaml, pnpm-lock.yaml, docker-compose.yml, turbo.json
```

Đây là monorepo web/API có hai package và workspace pnpm. Turbo điều phối dev. `pnpm-workspace.yaml:1`, `package.json:6`, `package.json:10`, `turbo.json:4`.

### Stack và phiên bản

| Lớp | Dependency / phiên bản khai báo |
| --- | --- |
| Frontend | `next` `16.4.6` (`frontend/package.json:38`), `react` `^19.3.1` (`frontend/package.json:42`), `typescript` `^6.0.3` (`frontend/package.json:59`), `tailwindcss` `^4.3.5` (`frontend/package.json:58`), `@radix-ui/react-dialog` `^1.3.1` (`frontend/package.json:19`), `@tiptap/react` `^3.35.2` (`frontend/package.json:31`), `axios` `^1.21.1` (`frontend/package.json:33`) |
| Frontend auth và form | `next-auth` `^4.24.15` (`frontend/package.json:39`), `react-hook-form` `^7.92.0` (`frontend/package.json:44`), `zod` `^4.6.7` (`frontend/package.json:48`) |
| API | `@nestjs/core` `^12.6.0` (`backend/package.json:40`), `@nestjs/platform-express` `^12.6.0` (`backend/package.json:43`), `@nestjs/swagger` `^12.1.2` (`backend/package.json:44`), `@nestjs/jwt` `^12.0.5` (`backend/package.json:41`), `bcrypt` `^6.0.0` (`backend/package.json:46`), `class-validator` `^0.15.1` (`backend/package.json:48`) |
| Dữ liệu và tích hợp | `@prisma/client` `6.19.3` (`backend/package.json:45`), `prisma` `6.19.3` (`backend/package.json:80`), `nodemailer` `^10.6.1` (`backend/package.json:51`), `@aws-sdk/client-s3` `3.907.0` (`backend/package.json:36`), PostgreSQL 16 (`docker-compose.yml:3`) |
| QA | `jest` `^30.5.2` (`backend/package.json:78`), `ts-jest` `^29.4.15` (`backend/package.json:83`), `supertest` `^7.3.2` (`backend/package.json:82`), `@playwright/test` `^1.65.1` (`frontend/package.json:51`) |
| Workspace | `turbo` `2.11.13` (`package.json:25`), `package.json:6`, `.nvmrc:1` |

Các phiên bản có ký hiệu `^` hoặc `~` là range ghi trong manifest. Lockfile được dùng khi cần tái tạo dependency. `pnpm-lock.yaml:1`.

### Chạy và build

1. Dùng Node 24 theo `.nvmrc:1` và pnpm theo `package.json:6`. Tạo môi trường từ template frontend/backend với tên biến ở mục 12.
2. `pnpm install` tạo Prisma Client qua `postinstall`. Chạy `pnpm db:up` và `pnpm db:migrate` khi dùng Compose dev. `package.json:14`, `docker-compose.yml:1`, `backend/package.json:9`.
3. `pnpm dev` chạy cả hai package. `pnpm dev:fe` và `pnpm dev:be` chạy riêng. `package.json:11`. Express gọi migration trước khi Nest khởi tạo và cấu hình CORS, DTO validation, Swagger. `backend/src/main.ts:10`, `backend/src/prisma/auto-migrate.ts:100`.
4. `pnpm --filter lets-learn build` và `pnpm --filter lets-learn-web-frontend build` biên dịch từng package. Lệnh chạy production nằm trong manifest. `backend/package.json:13`, `backend/package.json:21`, `frontend/package.json:7`.
5. Entry point API ở `backend/src/main.ts:10` và module graph ở `backend/src/app.module.ts:25`. Entry point giao diện ở `frontend/app/layout.tsx:44`. Route từng trang theo các file `page.tsx` ở mục 4.

## 3. Vai trò người dùng & ma trận phân quyền

| Vai trò / ngữ cảnh | Danh mục và học | Admin | Tổ chức | Team Center | Bằng chứng |
| --- | --- | --- | --- | --- | --- |
| Khách | Danh mục và nội dung public, form xác thực | — | Chỉ trang mời trước xác thực | — | `backend/src/courses/courses.controller.ts:29`, `backend/src/learner/learner-dashboard.controller.ts:60`, `frontend/app/organizations/join/page.tsx:76` |
| Learner active | Hồ sơ tự thân, enrollment, progress, assessments và chứng chỉ khi đủ điều kiện | Theo quyền RBAC nếu được gán | Theo membership và module | Chỉ khi có scope quản lý hoặc proctor | `backend/src/auth/jwt.strategy.ts:31`, `backend/src/enrollments/enrollments.controller.ts:10`, `backend/src/organizations/legacy-access.interceptor.ts:23`, `backend/src/team-center/team-scope.service.ts:100` |
| Platform admin | Quyền rộng hơn cho legacy và media admin | Admin bypass trong hasPermission, service vẫn áp điều kiện dữ liệu | Tạo organization, ngữ cảnh organization kiểm Membership | Attendance admin có nhánh operator, các route report dùng TeamManagerGuard | `backend/src/rbac/rbac.service.ts:14`, `backend/src/organizations/organizations.service.ts:60`, `backend/src/organizations/organization-access.service.ts:10`, `backend/src/attendance/attendance-access.service.ts:24`, `backend/src/team-center/team-center.controller.ts:41` |
| Enterprise RBAC | Learner nếu có membership phù hợp | `Role.permissions` theo module/action. Layout có probe cho người không mang role admin | Theo Membership riêng | Theo cây quản lý hoặc buổi được phân | `backend/src/rbac/rbac.constants.ts:1`, `backend/src/rbac/permissions.guard.ts:17`, `frontend/app/admin/layout.tsx:25`, `backend/src/team-center/team-scope.service.ts:100` |
| Org admin / instructor | Learner view theo điều kiện | Instructor của Academic có nhánh author cho legacy content | Admin org: membership/settings. Instructor: tác vụ khóa theo ngữ cảnh và author | Theo scope | `backend/src/organizations/organization-access.service.ts:10`, `backend/src/organizations/organization-access.service.ts:18`, `backend/src/organizations/legacy-access.interceptor.ts:89` |
| Org manager / learner | Learner đọc và nộp trong cycle của mình | Không mở admin theo role org đơn lẻ | Manager bị giới hạn bởi scope team, learner bởi dữ liệu của mình | Cây Academic tính riêng | `backend/src/organizations/organization-access.service.ts:24`, `backend/src/organizations/training.service.ts:87`, `backend/src/team-center/team-scope.service.ts:56` |
| OrgUnit Manager Academic | Quyền học cá nhân theo membership | Theo platform role hoặc RBAC | Dữ liệu tổ chức theo membership riêng | Báo cáo và duyệt chứng chỉ trong cây đơn vị, guard ở API | `backend/src/team-center/team-center.controller.ts:41`, `backend/src/team-center/team-center.controller.ts:135`, `backend/src/team-center/team-scope.service.ts:56` |
| Proctor Academic | Quyền học cá nhân theo membership | Theo platform role hoặc RBAC | Dữ liệu tổ chức theo membership riêng | Danh sách buổi được phân và thao tác attendance theo từng session | `backend/src/team-center/team-attendance.service.ts:29`, `backend/src/attendance/attendance-access.service.ts:67` |

Các endpoint NestJS có thể chịu đồng thời guard, interceptor và kiểm tra service. `JwtStrategy` đọc user hiện tại và từ chối tài khoản inactive. `PermissionsGuard` đọc metadata module/action. `LegacyAccessInterceptor` áp phạm vi Academic, kiểm quyền viết các route legacy và lọc payload người dùng. `backend/src/auth/jwt.strategy.ts:17`, `backend/src/rbac/permissions.guard.ts:17`, `backend/src/organizations/legacy-access.interceptor.ts:23`.

Khóa private không được giải qua `/admin/courses*` hoặc `/admin/lessons*` ở nhánh interceptor này. Người gọi API workspace riêng phải vượt kiểm tra membership và module tương ứng. `backend/src/organizations/legacy-access.interceptor.ts:40`, `backend/src/organizations/legacy-access.interceptor.ts:65`, `backend/src/organizations/organization-access.service.ts:10`.

## 4. Bảng danh sách màn hình

| ID | Tên | File | Mục đích | Vào từ | Đi tới | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| [S-01](#s-01) | **Trang chủ** `/` | `frontend/app/page.tsx:9` | Tham quan và khám phá khóa học | Logo điều hướng | Danh mục, đăng ký, dashboard, liên hệ | ❓ Cần xác nhận |
| [S-02](#s-02) | **Giới thiệu** `/about` | `frontend/app/about/page.tsx:22` | Giới thiệu mô hình học tập | Footer | Danh mục, đăng ký | ❓ Cần xác nhận |
| [S-03](#s-03) | **Trợ giúp** `/help` | `frontend/app/help/page.tsx:21` | Tìm câu hỏi và xem hướng dẫn | Footer, Liên hệ | Liên hệ và CTA theo chủ đề | ❓ Cần xác nhận |
| [S-04](#s-04) | **Liên hệ** `/contact` | `frontend/app/contact/page.tsx:22` | Soạn liên hệ hỗ trợ | Trang chủ, Footer, Help, Terms, Privacy | Help và mailto | ❓ Cần xác nhận |
| [S-05](#s-05) | **Quyền riêng tư** `/privacy` | `frontend/app/privacy/page.tsx:21` | Hiển thị nội dung quyền riêng tư | Footer | Liên hệ | ❓ Cần xác nhận |
| [S-06](#s-06) | **Điều khoản** `/terms` | `frontend/app/terms/page.tsx:19` | Hiển thị điều khoản | Footer | Liên hệ | ❓ Cần xác nhận |
| [S-07](#s-07) | **Đăng nhập** `/auth/signin` | `frontend/app/auth/signin/page.tsx:15` | Đổi credentials lấy phiên | MainNav, các trang cần phiên, signup | Callback hợp lệ, dashboard hoặc admin, signup | ❓ Cần xác nhận |
| [S-08](#s-08) | **Đăng ký** `/auth/signup` | `frontend/app/auth/signup/page.tsx:5` | Tạo tài khoản theo form | MainNav, Trang chủ, Giới thiệu, Mời tổ chức | Đăng nhập và callback | ❓ Cần xác nhận |
| [S-09](#s-09) | **Danh mục đăng ký** `/courses` | `frontend/app/courses/page.tsx:9` | Tìm khóa và chương trình | MainNav qua tab học, Footer, Trang chủ | Chi tiết khóa và chương trình | ❓ Cần xác nhận |
| [S-10](#s-10) | **Chi tiết khóa** `/courses/[id]` | `frontend/app/courses/[id]/page.tsx:36` | Xem nội dung, đăng ký và tiếp tục học | Danh mục, dashboard, chương trình, hồ sơ | Danh mục hoặc Khóa học của tôi, lesson, signin, assessment | 🟡 Dở dang |
| [S-11](#s-11) | **Học bài** `/courses/[id]/lessons/[lessonId]` | `frontend/app/courses/[id]/lessons/[lessonId]/page.tsx:17` | Xem nội dung và cập nhật tiến độ | Chi tiết khóa, dashboard, bài trước/sau | Chi tiết khóa, bài trước/sau, bài thi, chứng chỉ | 🟡 Dở dang |
| [S-12](#s-12) | **Chứng chỉ khóa** `/courses/[id]/certificate` | `frontend/app/courses/[id]/certificate/page.tsx:16` | Xem và xuất chứng chỉ khóa | Khóa học của tôi, bài học, trung tâm chứng chỉ | Khóa, danh mục, signin, trung tâm chứng chỉ | ❓ Cần xác nhận |
| [S-13](#s-13) | **Chi tiết lộ trình** `/programs/[id]` | `frontend/app/programs/[id]/page.tsx:3` | Xem các khóa và trạng thái đăng ký lộ trình | Danh mục, Khóa học của tôi | Danh mục, Khóa học của tôi, chi tiết khóa, signin | ❓ Cần xác nhận |
| [S-14](#s-14) | **Trung tâm học tập** `/dashboard` | `frontend/app/dashboard/page.tsx:3` | Xem ưu tiên hôm nay và tiến độ | Điều hướng, signin, profile/workspace | Khóa, bài học, bài kiểm tra, tab trung tâm | ❓ Cần xác nhận |
| [S-15](#s-15) | **Khóa học của tôi** `/dashboard/courses` | `frontend/app/dashboard/courses/page.tsx:3` | Tìm khóa/lộ trình của tài khoản | Tab học, CTA chi tiết khóa | Lộ trình, khóa/bài học, chứng chỉ, signin | ❓ Cần xác nhận |
| [S-16](#s-16) | **Bài kiểm tra và bài tập** `/dashboard/assessments` | `frontend/app/dashboard/assessments/page.tsx:3` | Theo dõi nghĩa vụ và kết quả | Tab học và dashboard | Làm bài, mở khóa liên quan, signin | ❓ Cần xác nhận |
| [S-17](#s-17) | **Làm bài kiểm tra** `/dashboard/assessments/[id]` | `frontend/app/dashboard/assessments/[id]/page.tsx:3` | Mở đề, lưu nháp và xem kết quả | Trung tâm bài thi, lesson, buổi offline | Danh sách bài thi, signin | 🟡 Dở dang |
| [S-18](#s-18) | **Trung tâm chứng chỉ** `/dashboard/certificates` | `frontend/app/dashboard/certificates/page.tsx:3` | Xem chứng chỉ và quản lý hồ sơ ngoài | Tab học, trang chứng chỉ | Chứng chỉ khóa, bài học, signin | ❓ Cần xác nhận |
| [S-19](#s-19) | **Trung tâm thông báo** `/dashboard/notifications` | `frontend/app/dashboard/notifications/page.tsx:3` | Đọc và quản lý trạng thái đã đọc | MainNav, tab học, thông báo realtime | Trang đích theo href dữ liệu, signin | ❓ Cần xác nhận |
| [S-20](#s-20) | **Hồ sơ** `/profile` | `frontend/app/profile/page.tsx:74` | Xem thông tin, khóa đang học và cấu hình thông báo | MainNav | Khóa, danh mục, signin | 🟡 Dở dang |
| [S-21](#s-21) | **Danh sách tổ chức** `/organizations` | `frontend/app/organizations/page.tsx:28` | Liệt kê và tạo workspace | Điều hướng dành cho tài khoản có workspace, URL trực tiếp | Workspace, signin, danh mục | ❓ Cần xác nhận |
| [S-22](#s-22) | **Nhận lời mời** `/organizations/join` | `frontend/app/organizations/join/page.tsx:16` | Chấp nhận token lời mời | Link mời từ backend | Signin, signup, workspace | ❓ Cần xác nhận |
| [S-23](#s-23) | **Workspace tổ chức** `/organizations/[id]` | `frontend/app/organizations/[id]/page.tsx:110` | Điều hành hoặc tham gia đào tạo riêng | Danh sách, link mời, chuyển workspace | Danh sách, workspace khác, chứng chỉ, dashboard, signin | 🟡 Dở dang |
| [S-24](#s-24) | **Chứng chỉ tổ chức** `/organizations/[id]/certificates/[certificateId]` | `frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx:13` | Tìm chứng chỉ theo ID trong dữ liệu workspace | Tab chứng chỉ workspace | Workspace, signin | ❓ Cần xác nhận |
| [S-25](#s-25) | **Trung tâm nhóm** `/team-center` | `frontend/app/team-center/page.tsx:18` | Báo cáo đơn vị, chứng chỉ và điểm danh | MainNav khi backend trả scope phù hợp | Dashboard, signin, đổi tab nội bộ | ❓ Cần xác nhận |
| [S-26](#s-26) | **Quét mã điểm danh** `/attendance/scan` | `frontend/app/attendance/scan/page.tsx:160` | Mở token QR và nộp điểm danh | URL chứa token sinh từ QR | Signin có callback, xem kết quả tại chỗ | ❓ Cần xác nhận |
| [S-27](#s-27) | **Tổng quan quản trị** `/admin` | `frontend/app/admin/page.tsx:19` | Theo dõi KPI, hoạt động và báo cáo | Workspace nav | Chứng chỉ, yêu cầu học, audit logs, subnav | ❓ Cần xác nhận |
| [S-28](#s-28) | **Quản lý khóa** `/admin/courses` | `frontend/app/admin/courses/page.tsx:68` | Quản lý khóa, chương trình, giao học và yêu cầu đăng ký | Admin nav, KPI, editor quay lại | Tạo thủ công/AI, builder, tab nội bộ | ❓ Cần xác nhận |
| [S-29](#s-29) | **Tạo khóa thủ công** `/admin/courses/new` | `frontend/app/admin/courses/new/page.tsx:28` | Nhập metadata và lưu khóa | CreateCourseMenu, CourseListTab | Danh sách và builder | ❓ Cần xác nhận |
| [S-30](#s-30) | **Tạo khóa bằng AI** `/admin/courses/ai-wizard` | `frontend/app/admin/courses/ai-wizard/page.tsx:3` | Sinh cấu trúc, nội dung và quiz trước khi lưu | CreateCourseMenu | Danh sách và builder sau finalize | ❓ Cần xác nhận |
| [S-31](#s-31) | **Course Builder** `/admin/courses/[id]` | `frontend/app/admin/courses/[id]/page.tsx:36` | Chỉnh nội dung và cấu hình theo khóa | Quản lý khóa, các form tạo, liên kết assessment | Danh sách khóa, cài đặt bài thi, tabs | 🟡 Dở dang |
| [S-32](#s-32) | **Quản lý bài học cũ** `/admin/lessons` | `frontend/app/admin/lessons/page.tsx:19` | CRUD bài học theo khóa | URL trực tiếp theo mã đang theo dõi | Quản lý khóa | ❓ Cần xác nhận |
| [S-33](#s-33) | **Quản lý bài kiểm tra** `/admin/assessments` | `frontend/app/admin/assessments/page.tsx:86` | Quản lý đề, câu hỏi và giao bài | Admin nav, Course Builder | Import và Course Builder, tabs | ❓ Cần xác nhận |
| [S-34](#s-34) | **Nhập câu hỏi** `/admin/assessments/import` | `frontend/app/admin/assessments/import/page.tsx:3` | Preview và commit câu hỏi từ CSV | Ngân hàng câu hỏi | Tab câu hỏi | ❓ Cần xác nhận |
| [S-35](#s-35) | **Thông báo quản trị** `/admin/announcements` | `frontend/app/admin/announcements/page.tsx:79` | Soạn và phát thông báo theo đối tượng | Admin nav | Dialog tại chỗ | ❓ Cần xác nhận |
| [S-36](#s-36) | **Nhật ký audit** `/admin/audit-logs` | `frontend/app/admin/audit-logs/page.tsx:74` | Tìm sự kiện và xuất CSV | Admin nav, KPI tổng quan | Chi tiết ở bảng và tải CSV | ❓ Cần xác nhận |
| [S-37](#s-37) | **Cấu hình chứng chỉ và khảo sát** `/admin/certificates` | `frontend/app/admin/certificates/page.tsx:14` | Quản lý template, approve/reject | Admin nav, KPI tổng quan | Studio, preview và review tại chỗ | ❓ Cần xác nhận |
| [S-38](#s-38) | **Nhật ký email** `/admin/email-logs` | `frontend/app/admin/email-logs/page.tsx:41` | Theo dõi gửi và thử lại | Admin nav | Export và retry tại chỗ | ❓ Cần xác nhận |
| [S-39](#s-39) | **Thư viện media** `/admin/media` | `frontend/app/admin/media/page.tsx:6` | Quản lý thư mục, tài sản và tải lên | Admin nav, trình chọn media mở ở tính năng khác | Preview và folder tại chỗ | 🟡 Dở dang |
| [S-40](#s-40) | **Cấu hình thông báo** `/admin/notification-settings` | `frontend/app/admin/notification-settings/page.tsx:325` | Điều chỉnh kênh và mẫu thông báo | Admin nav | Lưu tại chỗ | ❓ Cần xác nhận |
| [S-41](#s-41) | **Đơn vị tổ chức** `/admin/org-units` | `frontend/app/admin/org-units/page.tsx:46` | Quản lý cây đơn vị và chuyển nhân sự | Admin nav | Modal tại chỗ và danh sách thành viên | ❓ Cần xác nhận |
| [S-42](#s-42) | **Vai trò** `/admin/roles` | `frontend/app/admin/roles/page.tsx:34` | Quản lý permission và vai trò mặc định | Admin nav, editor quay lại | Editor /new hoặc /:id | ❓ Cần xác nhận |
| [S-43](#s-43) | **Chỉnh vai trò** `/admin/roles/[id]` | `frontend/app/admin/roles/[id]/page.tsx:15` | Tạo vai trò qua tham số new hoặc sửa theo ID | Danh sách vai trò | Danh sách vai trò | ❓ Cần xác nhận |
| [S-44](#s-44) | **Cài đặt website** `/admin/settings` | `frontend/app/admin/settings/page.tsx:262` | Cấu hình nhận diện và bảo vệ nội dung | Admin nav | Lưu hoặc reset tại chỗ | ❓ Cần xác nhận |
| [S-45](#s-45) | **Nhãn và kỹ năng** `/admin/tags` | `frontend/app/admin/tags/page.tsx:21` | Quản lý nhãn đa ngôn ngữ | Admin nav | Modal tại chỗ | ❓ Cần xác nhận |
| [S-46](#s-46) | **Quản lý người dùng** `/admin/users` | `frontend/app/admin/users/page.tsx:25` | Quản lý danh sách, trạng thái và CSV | Admin nav | Chi tiết người dùng | ❓ Cần xác nhận |
| [S-47](#s-47) | **Chi tiết người dùng** `/admin/users/[id]` | `frontend/app/admin/users/[id]/page.tsx:12` | Sửa hồ sơ và chuyển quyền quản trị theo điều kiện | Bảng người dùng | Danh sách người dùng | ❓ Cần xác nhận |
| [S-48](#s-48) | **Trang tải dùng chung** `/@loading` | `frontend/app/loading.tsx:3` | Hiển thị trạng thái tải route | Next App Router khi suspend | Trang vừa tải | ❓ Cần xác nhận |
| [S-49](#s-49) | **Lỗi dùng chung** `/@error` | `frontend/app/error.tsx:10` | Báo lỗi render và cho thử lại | Next App Router error boundary | Retry hoặc điều hướng từ status layout | ❓ Cần xác nhận |
| [S-50](#s-50) | **Trang không tìm thấy** `/@not-found` | `frontend/app/not-found.tsx:7` | Báo URL hoặc resource không tìm thấy | URL không khớp hoặc notFound từ detail | Trang chủ hoặc danh mục tùy liên kết status | ❓ Cần xác nhận |

### Quyền, thành phần, hành động và trạng thái UI

`P` là public. `J` cần phiên JWT cho thao tác được nêu. `A` đi qua layout admin và guard API. `L` là loading, `E` là empty, `R` là error, `S` là success. Navigation dùng `MainNav`, `Footer`, `LearningCenterShell`, `AdminSubNav` và liên kết chi tiết. Trạng thái mặc định ❓ nghĩa là có mã thực thi nhưng chưa có bằng chứng kiểm thử end-to-end toàn màn hình. `frontend/components/layout/main-nav.tsx:53`, `frontend/components/layout/footer.tsx:20`, `frontend/components/learner/LearningCenterShell.tsx:30`, `frontend/app/admin/layout.tsx:25`.

| ID | Truy cập | UI và hành động | API, service hoặc store | Trạng thái hiện thực và khoảng trống | Bằng chứng |
| --- | --- | --- | --- | --- | --- |
| <a id="s-01"></a>S-01 | P | HeroSection, FeaturedCourses, GrowthFeatures và thẻ khóa | GET /courses | L/E/R ở FeaturedCourses | `frontend/components/home/featured-courses.tsx:13` · `frontend/app/page.tsx:31`, `frontend/app/page.tsx:34`, `frontend/components/home/featured-courses.tsx:47`, `frontend/components/home/featured-courses.tsx:8` |
| <a id="s-02"></a>S-02 | P | Khối giới thiệu và CTA | — | Nội dung tĩnh | `frontend/app/about/page.tsx:22` · `frontend/app/about/page.tsx:234`, `frontend/app/about/page.tsx:237` |
| <a id="s-03"></a>S-03 | P | HelpContent, tìm câu hỏi, accordion | — | E theo tìm kiếm FAQ, không tải từ API | `frontend/app/help/help-content.tsx:15` · `frontend/app/help/page.tsx:159`, `frontend/app/help/help-content.tsx:7` |
| <a id="s-04"></a>S-04 | P | ContactForm, thông tin hỗ trợ | mailto, NEXT_PUBLIC_SUPPORT_EMAIL | R khi thiếu địa chỉ, tạo bản nháp, chưa xác minh gửi | `frontend/app/contact/contact-form.tsx:16` · `frontend/app/contact/page.tsx:161`, `frontend/app/contact/page.tsx:171` |
| <a id="s-05"></a>S-05 | P | Nội dung tĩnh | — | Nội dung tĩnh | `frontend/app/privacy/page.tsx:21` · `frontend/app/privacy/page.tsx:339` |
| <a id="s-06"></a>S-06 | P | Nội dung tĩnh | — | Nội dung tĩnh | `frontend/app/terms/page.tsx:19` · `frontend/app/terms/page.tsx:263` |
| <a id="s-07"></a>S-07 | P | SignInForm và kiểm tra phiên | NextAuth Credentials → POST /auth/login | L/R/S chuyển trang | `frontend/components/auth/sign-in-form.tsx:17` · `frontend/app/auth/signin/page.tsx:10`, `frontend/components/auth/sign-in-form.tsx:40`, `frontend/components/auth/sign-in-form.tsx:68` |
| <a id="s-08"></a>S-08 | P | SignUpForm, xác nhận mật khẩu phía UI | POST /auth/register | L/R/S, E theo validation | `frontend/components/auth/sign-up-form.tsx:37` · `frontend/components/auth/sign-up-form.tsx:98`, `frontend/components/auth/sign-up-form.tsx:63` |
| <a id="s-09"></a>S-09 | P | Từ khóa, bộ lọc, grid/list, phân trang | GET /learner/catalog | L/E/R/S danh sách | `frontend/components/learner/RegistrationCenterView.tsx:40` · `frontend/components/learner/RegistrationCenterView.tsx:18` |
| <a id="s-10"></a>S-10 | P/J thao tác | CTA đăng ký, bài học, đánh giá, khảo sát, buổi offline | GET /courses/:id, /enrollments, /learner/courses/:id | E/R, lỗi fetch server vào not-found, S toast ghi | `frontend/components/courses/course-detail-content.tsx:78` · `frontend/components/courses/course-detail-content.tsx:205`, `frontend/components/courses/course-detail-content.tsx:420`, `frontend/components/courses/course-detail-content.tsx:517`, `frontend/components/courses/course-detail-content.tsx:146` |
| <a id="s-11"></a>S-11 | J học theo quyền nội dung | VideoPlayer, watermark, danh sách bài, tệp và AI | GET /courses/:id, /progress, /enrollments, /ai/study-coach | L/E/R, chặn bài, S lưu/đi tiếp | `frontend/components/courses/video-player.tsx:122` · `frontend/components/courses/video-player.tsx:518`, `frontend/components/courses/video-player.tsx:533`, `frontend/components/courses/video-player.tsx:904`, `frontend/components/courses/video-player.tsx:1036` |
| <a id="s-12"></a>S-12 | J và certificate eligibility | Certificate, tải ảnh, phương án in | GET /courses/:id, GET /enrollments/:courseId/certificate | L/E/R, phản hồi download | `frontend/components/courses/certificate.tsx:45` · `frontend/components/courses/certificate.tsx:274`, `frontend/components/courses/certificate.tsx:289`, `frontend/components/courses/certificate.tsx:300`, `frontend/components/courses/certificate.tsx:87` |
| <a id="s-13"></a>S-13 | P/J đăng ký | ProgramDetailView, khóa bắt buộc/tự chọn, trạng thái và chính sách từng khóa, tiến độ | GET /learner/programs/:id, POST /learner/programs/:id/enroll | L/E/R/S, thông báo khi khóa thành viên còn cần duyệt hoặc phân công | `frontend/components/learner/ProgramDetailView.tsx:33` · `frontend/components/learner/ProgramDetailView.tsx:89`, `frontend/components/learner/ProgramDetailView.tsx:187`, `frontend/components/learner/ProgramDetailView.tsx:19` |
| <a id="s-14"></a>S-14 | J | KPI, khóa bắt buộc, lịch sử, bài tập, bài thi, kỹ năng | GET /learner/dashboard | L/R/S, từng thẻ có dữ liệu rỗng riêng | `frontend/components/learner/LearnerDashboardView.tsx:35` · `frontend/components/learner/LearnerDashboardView.tsx:22` |
| <a id="s-15"></a>S-15 | J | Lọc, tìm kiếm, grid/list và phân trang | GET /learner/my-courses | L/E/R/S | `frontend/components/learner/MyCoursesView.tsx:33` · `frontend/components/learner/MyCoursesView.tsx:483`, `frontend/components/learner/MyCoursesView.tsx:527`, `frontend/components/learner/MyCoursesView.tsx:53`, `frontend/components/learner/MyCoursesView.tsx:11` |
| <a id="s-16"></a>S-16 | J | Tabs, bộ lọc, chi tiết bài tập, danh sách bài thi | GET /learner/assessments, GET /learner/homework | L/E/R/S | `frontend/components/learner/AssessmentsCenterView.tsx:61` · `frontend/components/learner/AssessmentsCenterView.tsx:640`, `frontend/components/learner/AssessmentsCenterView.tsx:931`, `frontend/components/learner/AssessmentsCenterView.tsx:116`, `frontend/components/learner/AssessmentsCenterView.tsx:22` |
| <a id="s-17"></a>S-17 | J và eligibility server | Lobby, timer theo server, trả lời, đánh dấu, điều hướng, review lần làm | GET /learner/assessments/:id, POST /start cho đề timed, POST /submit, GET /attempts/:attemptId | L/R/S điểm, E khi lọc câu hỏi | `frontend/components/learner/AssessmentTakerView.tsx:76` · `frontend/components/learner/AssessmentTakerView.tsx:128`, `frontend/components/learner/AssessmentTakerView.tsx:30` |
| <a id="s-18"></a>S-18 | J | Lọc nguồn, phân trang, tải lên, xem tệp và xóa | GET /learner/certificates, POST /external, GET file, DELETE | L/E/R/S | `frontend/components/learner/CertificatesCenterView.tsx:58` · `frontend/components/learner/CertificatesCenterView.tsx:404`, `frontend/components/learner/CertificatesCenterView.tsx:485`, `frontend/components/learner/CertificatesCenterView.tsx:92`, `frontend/components/learner/CertificatesCenterView.tsx:29` |
| <a id="s-19"></a>S-19 | J | Tìm/lọc, phân trang, chi tiết, đánh dấu đọc | GET /learner/notifications, POST read/read-all, SSE stream | L/E/R/S danh sách và trạng thái đọc | `frontend/components/learner/NotificationsCenterView.tsx:55` · `frontend/components/learner/NotificationsCenterView.tsx:80`, `frontend/components/learner/NotificationsCenterView.tsx:33` |
| <a id="s-20"></a>S-20 | J | Thông tin cá nhân, chỉnh sửa, tùy chọn thông báo | GET/PUT /users/profile, GET /enrollments/my-courses, tùy chọn thông báo lưu localStorage | L/E/R, lưu họ tên và làm mới tên hiển thị trong phiên | `frontend/app/profile/page.tsx:74` · `frontend/app/profile/page.tsx:202`, `frontend/app/profile/page.tsx:364`, `frontend/app/profile/page.tsx:91`, `frontend/app/profile/page.tsx:16` |
| <a id="s-21"></a>S-21 | J | Thẻ workspace, form tạo | GET/POST /organizations | L/E/R/S | `frontend/app/organizations/page.tsx:28` · `frontend/app/organizations/page.tsx:78`, `frontend/app/organizations/page.tsx:107`, `frontend/app/organizations/page.tsx:116`, `frontend/app/organizations/page.tsx:12` |
| <a id="s-22"></a>S-22 | J để nhận, P xem hướng dẫn | Token query, xác nhận tham gia | POST /organizations/invitations/accept | L/R, S điều hướng, E token thiếu | `frontend/app/organizations/join/page.tsx:16` · `frontend/app/organizations/join/page.tsx:84`, `frontend/app/organizations/join/page.tsx:87`, `frontend/app/organizations/join/page.tsx:41`, `frontend/app/organizations/join/page.tsx:11` |
| <a id="s-23"></a>S-23 | J, membership và role org | Tabs học, khóa, giao việc, thành viên, chứng chỉ, báo cáo, cấu hình | REST /organizations/:orgId và export CSV | L/E/R/S theo tab | `frontend/app/organizations/[id]/page.tsx:110` · `frontend/app/organizations/[id]/page.tsx:218`, `frontend/app/organizations/[id]/page.tsx:239`, `frontend/app/organizations/[id]/page.tsx:318`, `frontend/app/organizations/[id]/page.tsx:410` |
| <a id="s-24"></a>S-24 | J, phạm vi chứng chỉ theo service org | Hiển thị và in | GET /organizations/:orgId/certificates | L/E/R, thao tác in | `frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx:13` · `frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx:51`, `frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx:65`, `frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx:83`, `frontend/app/organizations/[id]/certificates/[certificateId]/page.tsx:8` |
| <a id="s-25"></a>S-25 | J, manager/proctor theo tenant mặc định | TeamDashboardPanel, TeamAttendancePanel, TeamCertificatesPanel | GET /team-center/scope và API theo panel | L/E/R/S theo panel | `frontend/app/team-center/page.tsx:18` · `frontend/app/team-center/page.tsx:35`, `frontend/app/team-center/page.tsx:71`, `frontend/app/team-center/page.tsx:8` |
| <a id="s-26"></a>S-26 | J để resolve và submit | Ký nếu được yêu cầu, xác nhận kết quả | GET /learner/attendance/resolve, POST /learner/attendance/submit | L/E/R/S | `frontend/app/attendance/scan/page.tsx:16` · `frontend/app/attendance/scan/page.tsx:83`, `frontend/app/attendance/scan/page.tsx:64`, `frontend/app/attendance/scan/page.tsx:8` |
| <a id="s-27"></a>S-27 | A | KPI, bộ lọc ngày, refresh, bảng và export | GET /admin/overview/summary, /admin/overview/reports/* | L/R, widget báo cáo có E | `frontend/app/admin/page.tsx:19` · `frontend/app/admin/page.tsx:23` |
| <a id="s-28"></a>S-28 | A | Tabs, tìm/lọc, sao chép, đổi trạng thái, xóa, sắp thứ tự | REST /admin/courses, /programs, /course-assignments, /enrollment-requests dưới /admin | L/E/R/S theo tab | `frontend/components/admin/courses/CourseListTab.tsx:44` · `frontend/app/admin/courses/page.tsx:35`, `frontend/components/admin/courses/CourseListTab.tsx:137`, `frontend/components/admin/courses/CourseListTab.tsx:142`, `frontend/components/admin/courses/CourseListTab.tsx:198` |
| <a id="s-29"></a>S-29 | A | CourseSettingsFields, cách tạo, validation qua form/backend | POST /admin/courses, GET mẫu chứng chỉ/khảo sát có điều kiện | R, S chuyển builder, L khi submit | `frontend/app/admin/courses/new/page.tsx:28` · `frontend/app/admin/courses/new/page.tsx:139`, `frontend/app/admin/courses/new/page.tsx:41`, `frontend/app/admin/courses/new/page.tsx:148` |
| <a id="s-30"></a>S-30 | A và quyền AI tại API | Các bước nguồn, outline, nội dung, quiz, finalize | GET status, POST outline/generate-content/generate-quiz/finalize tại /admin/courses/ai-wizard | L/R/S theo bước, E theo dữ liệu nháp | `frontend/components/admin/courses/ai-wizard/AiCourseWizard.tsx:45` · `frontend/components/admin/courses/ai-wizard/AiCourseWizard.tsx:50`, `frontend/components/admin/courses/ai-wizard/AiCourseWizard.tsx:162`, `frontend/components/admin/courses/ai-wizard/AiCourseWizard.tsx:261`, `frontend/components/admin/courses/ai-wizard/AiCourseWizard.tsx:331` |
| <a id="s-31"></a>S-31 | A | Cài đặt, buổi offline, chương, bài thi, bài tập, review, survey, AI usage | GET/PATCH /admin/courses/:id, các route con | L/E/R/S theo tab, xác nhận khi rời form bẩn | `frontend/app/admin/courses/[id]/page.tsx:36` · `frontend/app/admin/courses/[id]/page.tsx:41`, `frontend/app/admin/courses/[id]/page.tsx:64`, `frontend/app/admin/courses/[id]/page.tsx:68`, `frontend/app/admin/courses/[id]/page.tsx:123` |
| <a id="s-32"></a>S-32 | A, layout chỉ nhận admin cho path này | Bảng, hộp tạo/sửa/xóa | CRUD /admin/lessons, GET /admin/courses không phân trang | L/E/R/S | `frontend/app/admin/lessons/page.tsx:19` · `frontend/app/admin/lessons/page.tsx:30`, `frontend/app/admin/lessons/page.tsx:41`, `frontend/app/admin/lessons/page.tsx:55`, `frontend/app/admin/lessons/page.tsx:66` |
| <a id="s-33"></a>S-33 | A | Danh sách đề, ngân hàng câu hỏi, AI, giao/thu hồi, xem attempt và cấp thêm | REST /admin/assessments, /admin/questions | L/E/R/S theo tab | `frontend/app/admin/assessments/page.tsx:86` · `frontend/app/admin/assessments/page.tsx:34` |
| <a id="s-34"></a>S-34 | A | Upload, nội dung CSV, tải mẫu, preview và dữ liệu hàng lỗi | GET template và POST preview/commit dưới /admin/questions/import* | L/R/S và bảng dòng lỗi theo preview | `frontend/components/admin/assessments/QuestionImportClient.tsx:51` · `frontend/components/admin/assessments/QuestionImportClient.tsx:79`, `frontend/components/admin/assessments/QuestionImportClient.tsx:112`, `frontend/components/admin/assessments/QuestionImportClient.tsx:147`, `frontend/components/admin/assessments/QuestionImportClient.tsx:174` |
| <a id="s-35"></a>S-35 | A | Tìm kiếm, form, preview, publish/unpublish, duplicate và delete | REST /admin/announcements | L/E/R/S | `frontend/app/admin/announcements/page.tsx:79` · `frontend/app/admin/announcements/page.tsx:101`, `frontend/app/admin/announcements/page.tsx:131`, `frontend/app/admin/announcements/page.tsx:144`, `frontend/app/admin/announcements/page.tsx:157` |
| <a id="s-36"></a>S-36 | A | Bộ lọc, refresh, phân trang và export | GET /admin/audit-logs, GET /admin/audit-logs/export.csv | L/E/R/S | `frontend/app/admin/audit-logs/page.tsx:74` · `frontend/app/admin/audit-logs/page.tsx:163`, `frontend/app/admin/audit-logs/page.tsx:198`, `frontend/app/admin/audit-logs/page.tsx:16` |
| <a id="s-37"></a>S-37 | A | Certificate Studio, approvals, survey editor | REST /admin/certificates và /admin/surveys/templates | L/E/R/S theo panel | `frontend/app/admin/certificates/page.tsx:14` |
| <a id="s-38"></a>S-38 | A | Metric, lọc trạng thái, phân trang, xuất CSV | GET /admin/email-logs, GET export.csv, POST :id/retry | L/E/R/S | `frontend/app/admin/email-logs/page.tsx:41` · `frontend/app/admin/email-logs/page.tsx:55`, `frontend/app/admin/email-logs/page.tsx:62` |
| <a id="s-39"></a>S-39 | A | Tạo folder, upload, cắt/dán, copy, xóa, tìm/lọc | REST /admin/media, GET /media/assets/:id | L/E/R/S | `frontend/components/admin/media/MediaBrowser.tsx:44` · `frontend/components/admin/media/MediaBrowser.tsx:63`, `frontend/components/admin/media/MediaBrowser.tsx:127`, `frontend/components/admin/media/MediaBrowser.tsx:145`, `frontend/components/admin/media/MediaBrowser.tsx:449` |
| <a id="s-40"></a>S-40 | A | Form, các toggle, trường mẫu | GET/PATCH /admin/notification-settings | L/R/S, E không áp dụng cho form singleton | `frontend/app/admin/notification-settings/page.tsx:325` · `frontend/app/admin/notification-settings/page.tsx:90`, `frontend/app/admin/notification-settings/page.tsx:326` |
| <a id="s-41"></a>S-41 | A | Tìm, cây, reorder, create/edit/delete, import, transfer | REST /admin/org-units | L/E/R/S | `frontend/app/admin/org-units/page.tsx:46` · `frontend/app/admin/org-units/page.tsx:52`, `frontend/app/admin/org-units/page.tsx:55`, `frontend/app/admin/org-units/page.tsx:97`, `frontend/app/admin/org-units/page.tsx:209` |
| <a id="s-42"></a>S-42 | A | Danh sách, reorder, chọn mặc định, xóa | REST /admin/roles | L/E/R/S | `frontend/app/admin/roles/page.tsx:34` · `frontend/app/admin/roles/page.tsx:38`, `frontend/app/admin/roles/page.tsx:76`, `frontend/app/admin/roles/page.tsx:308`, `frontend/app/admin/roles/page.tsx:310` |
| <a id="s-43"></a>S-43 | A | RoleEditor, PermissionMatrix, lưu | GET/POST/PATCH /admin/roles | L/R/S, E khi không có role | `frontend/components/admin/roles/RoleEditor.tsx:22` · `frontend/app/admin/roles/[id]/page.tsx:19`, `frontend/app/admin/roles/[id]/page.tsx:27`, `frontend/components/admin/roles/RoleEditor.tsx:59`, `frontend/components/admin/roles/RoleEditor.tsx:61` |
| <a id="s-44"></a>S-44 | A | Branding, Sign-in banner, watermark, bảo vệ thao tác | GET/PATCH /admin/settings, POST reset-defaults | L/R/S, E không áp dụng form singleton | `frontend/app/admin/settings/page.tsx:262` · `frontend/app/admin/settings/page.tsx:96`, `frontend/app/admin/settings/page.tsx:245`, `frontend/app/admin/settings/page.tsx:263` |
| <a id="s-45"></a>S-45 | A | Tìm, phân trang, tạo/sửa/xóa | CRUD /admin/tags | L/E/R/S | `frontend/app/admin/tags/page.tsx:21` · `frontend/app/admin/tags/page.tsx:31`, `frontend/app/admin/tags/page.tsx:117` |
| <a id="s-46"></a>S-46 | A | Thống kê, lọc, tạo, import/export và vô hiệu hóa | REST /admin/users, GET /admin/org-units | L/E/R/S | `frontend/app/admin/users/page.tsx:25` · `frontend/app/admin/users/page.tsx:47`, `frontend/app/admin/users/page.tsx:48`, `frontend/app/admin/users/page.tsx:56`, `frontend/app/admin/users/page.tsx:170` |
| <a id="s-47"></a>S-47 | A | UserProfileEditor, vai trò, đơn vị và TransferAdminCard | GET/PATCH /admin/users/:id, POST transfer-admin, GET /admin/roles và org units | L/R/S, xử lý khi bản ghi vắng ở resource state | `frontend/components/admin/users/UserProfileEditor.tsx:16` · `frontend/app/admin/users/[id]/page.tsx:15`, `frontend/app/admin/users/[id]/page.tsx:16`, `frontend/app/admin/users/[id]/page.tsx:17`, `frontend/app/admin/users/[id]/page.tsx:25` |
| <a id="s-48"></a>S-48 | P | LoadingRegion và skeleton | — | L | `frontend/app/loading.tsx:3` · `frontend/app/loading.tsx:1` |
| <a id="s-49"></a>S-49 | P | ErrorState/global reset | — | R | `frontend/app/error.tsx:10` · `frontend/app/error.tsx:40` |
| <a id="s-50"></a>S-50 | P | StatusPage | — | E | `frontend/app/not-found.tsx:7` · `frontend/app/not-found.tsx:15`, `frontend/app/not-found.tsx:18` |

## 5. Bảng danh sách tính năng

Các nhãn được dùng theo chứng cứ ở commit này. ✅ Hoàn chỉnh cần xác minh end-to-end. 🟡 Dở dang có phần triển khai và ghi nhận khoảng trống. ❌ Stub / TODO / chưa nối có khung hoặc hành vi giả lập. 💀 Code chết nghĩa là không có entry point đăng ký hoặc gọi trong phạm vi đối chiếu. ❓ Cần xác nhận gồm tính năng có code nhưng chưa đủ kết quả thực thi để đánh dấu hoàn chỉnh.

| ID | Tên / mô tả và API | Màn hình | Module/API | Dữ liệu đọc hoặc ghi | Tích hợp | Trạng thái |
| --- | --- | --- | --- | --- | --- | --- |
| F-01 | **Đăng ký tài khoản.** POST /auth/register, tạo tài khoản trong workspace mặc định, hash mật khẩu và trả 409 khi trùng đồng thời | [S-08](#s-08) | `backend/src/app.controller.ts:28`, `backend/src/auth/auth.service.ts:44` | User, Membership, UserRole | bcrypt | ❓ Cần xác nhận |
| F-02 | **Đăng nhập, phiên và đăng xuất.** NextAuth Credentials gọi POST /auth/login, nhận accessToken, bảo vệ API bằng JWT, kiểm secret production | [S-07](#s-07), [S-20](#s-20) | `frontend/lib/auth.ts:2`, `frontend/components/layout/main-nav.tsx:6` | User, phiên JWT | — | 🟡 Dở dang |
| F-03 | **Trang thông tin và liên hệ.** Thông tin tĩnh, tìm FAQ và mở chương trình email | [S-01](#s-01), [S-02](#s-02), [S-03](#s-03), [S-04](#s-04), [S-05](#s-05), [S-06](#s-06) | `frontend/app/contact/contact-form.tsx:69`, `frontend/app/help/help-content.tsx:15` | Dữ liệu tĩnh và địa chỉ hỗ trợ | Trình khách email | ❓ Cần xác nhận |
| F-04 | **Danh mục công khai.** GET /learner/catalog, GET /courses, lọc/tìm/đếm trong PostgreSQL, chỉ hiển thị PUBLISHED | [S-01](#s-01), [S-09](#s-09), [S-10](#s-10) | `backend/src/learner/catalog-page.ts:8`, `backend/src/courses/courses.service.ts:44` | Course, LearningProgram, Enrollment | — | ❓ Cần xác nhận |
| F-05 | **Lộ trình học và đăng ký.** GET /learner/programs/:id, POST /enroll áp chính sách đăng ký của từng khóa, hiển thị trạng thái và thứ tự | [S-13](#s-13), [S-15](#s-15) | `backend/src/learner/learner-catalog.service.ts:427`, `backend/src/learner/learner-catalog.service.ts:211` | LearningProgram, LearningProgramCourse, Enrollment | — | ❓ Cần xác nhận |
| F-06 | **Đăng ký khóa và yêu cầu duyệt.** POST /enrollments, tạo PENDING lặp an toàn, duyệt hoặc từ chối dưới /admin/enrollment-requests | [S-10](#s-10), [S-28](#s-28) | `backend/src/enrollments/enrollments.service.ts:18`, `backend/src/admin/assignments/enrollment-requests.controller.ts:16` | Enrollment, EnrollmentRequest, Course | — | ❓ Cần xác nhận |
| F-07 | **Dashboard và lịch sử học.** GET /learner/dashboard và /learner/my-courses, tổng hợp các mục ưu tiên | [S-14](#s-14), [S-15](#s-15), [S-20](#s-20) | `backend/src/learner/learner-dashboard.service.ts:82`, `backend/src/learner/learner-catalog.service.ts:485` | Enrollment, VideoProgress, CourseAssignmentRule, AssessmentAttempt | — | ❓ Cần xác nhận |
| F-08 | **Hồ sơ và tùy chọn cá nhân.** Sửa họ tên qua API chủ phiên, lấy số bài hoàn thành cùng danh sách khóa, tùy chọn thông báo nằm trong localStorage | [S-20](#s-20) | `frontend/app/profile/page.tsx:132`, `frontend/components/learner/NotificationRealtimeProvider.tsx:157` | User qua phiên, Enrollment, VideoProgress, localStorage | — | 🟡 Dở dang |
| F-09 | **Phát bài, tệp và bảo vệ nội dung.** Hiện văn bản/video/tệp theo tiến độ và quyền, áp dụng watermark theo cấu hình | [S-11](#s-11) | `frontend/components/courses/video-player.tsx:122`, `backend/src/courses/courses.service.ts:76` | Lesson, Course, MediaAsset | YouTube, lưu trữ | ❓ Cần xác nhận |
| F-10 | **Tiến độ, khóa chương và hoàn thành.** PUT /progress/video, kiểm tra điều kiện rồi tính hoàn thành theo lesson/homework/assessment | [S-11](#s-11), [S-14](#s-14) | `backend/src/progress/progress.service.ts:82`, `backend/src/progress/course-completion.service.ts:188` | VideoProgress, Enrollment, HomeworkSubmission, AssessmentAttempt | — | 🟡 Dở dang |
| F-11 | **Bài tập và tệp đính kèm.** Danh sách, tải tệp, nộp và lưu từng lần nộp, kiểm tra hạn. Cờ tổng hợp theo các bài PUBLISHED | [S-11](#s-11), [S-16](#s-16) | `backend/src/homework/homework.service.ts:240`, `backend/src/homework/homework.service.ts:349` | HomeworkAssignment, HomeworkSubmission, HomeworkSubmissionAttempt, HomeworkAssignmentAttachment | B2 hoặc local theo media driver | ❓ Cần xác nhận |
| F-12 | **Chấm/trả bài và xuất tệp.** Quản lý bài tập, review, reopen, đổi hạn, xóa, CSV và download-bulk | [S-31](#s-31) | `backend/src/homework/homework.service.ts:1398`, `backend/src/homework/homework.service.ts:1967` | HomeworkAssignment, HomeworkSubmission, HomeworkSubmissionAttempt, HomeworkFileDeletion | B2 hoặc local | ❓ Cần xác nhận |
| F-13 | **Làm và chấm bài kiểm tra.** Mở đề, nháp, nộp, lưu điểm, xem theo answerRevealRule | [S-16](#s-16), [S-17](#s-17) | `backend/src/learner/learner-work.service.ts:525`, `backend/src/learner/learner-work.service.ts:737`, `frontend/components/learner/AssessmentTakerView.tsx:76` | Assessment, AssessmentAttempt, Question | — | 🟡 Dở dang |
| F-14 | **Quản lý đề, câu hỏi và hạn mức.** CRUD đề/câu hỏi, gắn khóa/buổi, giao bài, theo dõi attempt và cấp thêm | [S-33](#s-33), [S-31](#s-31) | `backend/src/admin/assessments/assessments.controller.ts:30`, `backend/src/admin/assessments/questions.controller.ts:33` | Assessment, AssessmentTimer, AssessmentAttemptGrant, AssessmentAssignment, Question, CourseAssessmentLink | — | ❓ Cần xác nhận |
| F-15 | **Import câu hỏi.** Template, preview, commit CSV văn bản hoặc multipart | [S-34](#s-34) | `backend/src/admin/assessments/questions.controller.ts:76`, `frontend/components/admin/assessments/QuestionImportClient.tsx:51` | Question, QuestionTag | — | ❓ Cần xác nhận |
| F-16 | **AI tạo câu hỏi.** Sinh câu hỏi qua OpenRouter bằng JSON có kiểm tra phía service | [S-33](#s-33) | `backend/src/admin/assessments/questions.controller.ts:109`, `backend/src/ai/ai-json.service.ts:56` | Question, AiUsageLog | OpenRouter | ❓ Cần xác nhận |
| F-17 | **Chứng chỉ hoàn thành và renderer.** Xem eligibility khóa, dựng ảnh và in chứng chỉ | [S-12](#s-12), [S-18](#s-18) | `backend/src/enrollments/enrollments.service.ts:126`, `frontend/components/courses/certificate.tsx:45` | Certificate, Enrollment | html2canvas và API in trình duyệt | ❓ Cần xác nhận |
| F-18 | **Tệp chứng chỉ ngoài.** Tải ảnh, đọc tệp và xóa chứng chỉ nguồn ngoài, theo chủ sở hữu | [S-18](#s-18) | `backend/src/learner/learner-certificates.service.ts:128`, `backend/src/learner/learner-certificates.service.ts:238` | Certificate | Media storage | ❓ Cần xác nhận |
| F-19 | **Quản trị mẫu và duyệt chứng chỉ.** CRUD template, cấu hình cấp chứng chỉ và duyệt/từ chối bản ghi | [S-37](#s-37) | `backend/src/admin/certificates/certificate-templates.controller.ts:21`, `backend/src/admin/certificates/certificates-admin.controller.ts:22` | TenantConfig, CertificateTemplate, Certificate | — | ❓ Cần xác nhận |
| F-20 | **Đánh giá khóa.** Giữ một review mỗi learner/khóa, báo cáo có thông tin ẩn danh | [S-10](#s-10), [S-11](#s-11), [S-31](#s-31) | `backend/src/learner/course-review.service.ts:87`, `backend/src/learner/course-review.service.ts:145` | CourseReview, Course, Enrollment | — | ❓ Cần xác nhận |
| F-21 | **Khảo sát khóa và mẫu.** Gắn mẫu vào khóa, trả lời theo câu hỏi mẫu và xem báo cáo | [S-10](#s-10), [S-31](#s-31), [S-37](#s-37) | `backend/src/learner/course-survey.service.ts:352`, `backend/src/admin/certificates/survey-templates.controller.ts:18` | SurveyTemplate, CourseSurveyResponse | — | ❓ Cần xác nhận |
| F-22 | **Thông báo trong app và realtime.** Danh sách, read/read-all và stream, cập nhật huy hiệu | [S-19](#s-19), [S-20](#s-20) | `backend/src/learner/learner-dashboard.controller.ts:102`, `frontend/components/learner/NotificationRealtimeProvider.tsx:226` | Notification, dữ liệu announcement, Subject realtime | HTTP SSE | ❓ Cần xác nhận |
| F-23 | **Thông báo quản trị có lịch.** CRUD, preview, nhắm người/đơn vị, publish/unpublish, worker các mục tới lịch | [S-35](#s-35) | `backend/src/admin/announcements/announcements.controller.ts:25`, `backend/src/admin/announcements/announcements.service.ts:56` | Announcement, Notification | SMTP gián tiếp | ❓ Cần xác nhận |
| F-24 | **Nhắc hạn, gia hạn, SMTP và retry.** Worker tạo nhắc việc, email gửi từ hàng đợi, xem log và retry | [S-38](#s-38), [S-40](#s-40), [S-23](#s-23) | `backend/src/organizations/notifications.service.ts:66`, `backend/src/organizations/training.service.ts:23`, `backend/src/admin/logs/admin-logs.controller.ts:15` | Notification, TrainingCycle | Nodemailer SMTP | ❓ Cần xác nhận |
| F-25 | **Quản trị người dùng và chuyển admin.** Tạo/sửa/đổi trạng thái, import/export theo scope backend | [S-46](#s-46), [S-47](#s-47) | `backend/src/admin/admin.controller.ts:71`, `backend/src/admin/admin.controller.ts:97` | User, Membership, UserRole, AuditLog | — | ❓ Cần xác nhận |
| F-26 | **Cây đơn vị và chuyển đơn vị.** CRUD cây, nhập CSV, chuyển nhân sự theo thời điểm | [S-41](#s-41) | `backend/src/admin/org-units/org-units.controller.ts:26`, `backend/src/admin/org-units/org-unit-transfer.service.ts:33` | OrgUnit, User, OrgUnitTransfer | — | ❓ Cần xác nhận |
| F-27 | **Vai trò và permissions.** CRUD vai trò và kiểm tra module/action, vai trò mặc định | [S-42](#s-42), [S-43](#s-43) | `backend/src/rbac/rbac.service.ts:24`, `backend/src/admin/roles/roles.controller.ts:17` | Role, UserRole | — | ❓ Cần xác nhận |
| F-28 | **Quản lý vòng đời khóa.** Soạn, sửa, nhân bản, PUBLISHED/ARCHIVED đồng bộ isPublic, bảo vệ hard delete trên admin và legacy, learner-order | [S-28](#s-28), [S-29](#s-29) | `backend/src/admin/admin.controller.ts:127`, `backend/src/admin/admin.controller.ts:136` | Course, Lesson, Enrollment, CourseAssignmentRule | — | ❓ Cần xác nhận |
| F-29 | **Builder chương/bài và import.** Tạo/sửa/xóa và đổi thứ tự chapter/lesson, upload và import qua preview/commit | [S-31](#s-31), [S-32](#s-32) | `backend/src/admin/courses/course-builder.controller.ts:77`, `backend/src/admin/courses/course-builder.controller.ts:72` | Course, Lesson, MediaAsset | Media storage | ❓ Cần xác nhận |
| F-30 | **Quản lý chương trình.** CRUD, nhân bản, pin, reorder và cấu hình khóa thành viên | [S-28](#s-28) | `backend/src/admin/programs/programs.controller.ts:23`, `frontend/components/admin/courses/ProgramsTab.tsx:58` | LearningProgram, LearningProgramCourse | — | ❓ Cần xác nhận |
| F-31 | **Giao khóa theo quy tắc.** Giao khóa theo đối tượng và chính sách, hiển thị nhóm bắt buộc. GROUP theo đơn vị/vai trò, INDIVIDUAL theo userIds. Giao theo gói cần course_assignment:create | [S-28](#s-28), [S-14](#s-14) | `backend/src/admin/assignments/assignments.controller.ts:21`, `backend/src/learner/learner-dashboard.service.ts:585` | CourseAssignmentRule, User, OrgUnit | — | ❓ Cần xác nhận |
| F-32 | **Nhãn/kỹ năng.** CRUD nhãn, gắn khóa/câu hỏi và tổng hợp kỹ năng | [S-45](#s-45), [S-31](#s-31) | `backend/src/admin/tags/tags.controller.ts:18`, `backend/src/learner/learner-dashboard.service.ts:708` | Tag, CourseTag, QuestionTag | — | ❓ Cần xác nhận |
| F-33 | **Media và cleanup.** Upload, folder, move/copy/delete, phục vụ asset và dọn rác | [S-39](#s-39) | `backend/src/admin/media/media.controller.ts:32`, `backend/src/admin/media/media-cleanup.worker.ts:20`, `backend/src/admin/media/media-assets.controller.ts:7` | MediaAsset, MediaFolder, Lesson | B2 S3 hoặc filesystem local | 🟡 Dở dang |
| F-34 | **Site settings và i18n.** Đổi thiết lập và nạp cấu hình public, đồng bộ HTML lang, dịch form bài legacy và giữ title từng trang | [S-44](#s-44), [S-11](#s-11) | `backend/src/admin/settings/site-settings.controller.ts:38`, `frontend/lib/site-settings-context.tsx:47`, `frontend/components/layout/main-nav.tsx:23` | SiteSettings và ba bộ dictionary | — | ❓ Cần xác nhận |
| F-35 | **Báo cáo quản trị và audit.** Tổng quan, lọc, năm nhóm báo cáo, audit và export CSV | [S-27](#s-27), [S-36](#s-36) | `backend/src/admin/overview/admin-overview.controller.ts:16`, `backend/src/audit/audit.controller.ts:11`, `backend/src/app.module.ts:51` | AuditLog, Enrollment, VideoProgress, AssessmentAttempt, CourseReview, CourseSurveyResponse | — | ❓ Cần xác nhận |
| F-36 | **Workspace tổ chức cũ.** Tạo org, mời bằng link/email, phân vai trò, phòng ban và team. Frontend giới hạn thời gian và hủy request tải cũ | [S-21](#s-21), [S-23](#s-23), [S-22](#s-22) | `backend/src/organizations/organizations.service.ts:60`, `backend/src/organizations/organizations.service.ts:183`, `backend/src/organizations/organization-access.service.ts:10` | Organization, Membership, Invitation, Department, Team, TeamMember | SMTP tùy cấu hình | ❓ Cần xác nhận |
| F-37 | **Soạn và giao đào tạo tổ chức.** Nội dung riêng, workspace course, giao học lặp an toàn, snapshot, hủy | [S-23](#s-23) | `backend/src/organizations/organizations.service.ts:392`, `backend/src/organizations/training.service.ts:32` | Course, Lesson, TrainingAssignment, TrainingCycle | — | ❓ Cần xác nhận |
| F-38 | **Học, quiz, chứng chỉ và báo cáo tổ chức.** Hoàn thành lesson, quiz, cấp/gia hạn, xem báo cáo CSV | [S-23](#s-23), [S-24](#s-24) | `backend/src/organizations/training.service.ts:94`, `backend/src/organizations/training.service.ts:105`, `backend/src/organizations/training.service.ts:174` | TrainingCycle, QuizAttempt, Certificate, Membership | — | ❓ Cần xác nhận |
| F-39 | **Team Center scope và báo cáo.** Tổng hợp theo cây đơn vị quản lý, báo cáo đơn vị, xem lại, hài lòng, export | [S-25](#s-25) | `backend/src/team-center/team-scope.service.ts:56`, `backend/src/team-center/team-center.controller.ts:67` | OrgUnit, User, Enrollment, VideoProgress, CourseReview | — | ❓ Cần xác nhận |
| F-40 | **Duyệt chứng chỉ Team Center.** Xem chứng chỉ theo phạm vi manager, duyệt/từ chối kèm audit | [S-25](#s-25) | `backend/src/team-center/team-center.controller.ts:146`, `frontend/components/team-center/team-certificate-dialog.tsx:18` | Certificate, User, OrgUnit, AuditLog | — | ❓ Cần xác nhận |
| F-41 | **Buổi offline và danh sách tham gia.** Tạo buổi, đổi thứ tự, gán học viên/giám thị, đăng ký/hủy và roster | [S-31](#s-31), [S-10](#s-10) | `backend/src/attendance/offline-sessions.service.ts:282`, `backend/src/admin/courses/offline-sessions-admin.controller.ts:38` | OfflineSession, OfflineAttendance, Enrollment, OrgUnit | — | ❓ Cần xác nhận |
| F-42 | **Chuyển pha và điểm danh.** QR có thời hạn, check-in/out, chữ ký, thao tác tay, hủy và bản in qua admin | [S-25](#s-25), [S-26](#s-26), [S-31](#s-31) | `backend/src/team-center/team-attendance.service.ts:81`, `backend/src/learner/learner-attendance.service.ts:110`, `backend/src/attendance/attendance-access.service.ts:67` | OfflineSession, OfflineAttendance, AuditLog | Trình duyệt/canvas, media storage | ❓ Cần xác nhận |
| F-43 | **AI Study Coach.** Tư vấn theo thông tin khóa và tiến độ, gọi OpenRouter khi cấu hình | [S-10](#s-10), [S-11](#s-11), [S-23](#s-23) | `backend/src/ai/ai.controller.ts:14`, `backend/src/ai/ai.service.ts:39`, `backend/src/organizations/organizations.controller.ts:118` | Enrollment, Course, Lesson, ngữ cảnh request | OpenRouter | 🟡 Dở dang |
| F-44 | **AI tạo khóa.** Sinh outline, nội dung, quiz, finalize và ghi log sử dụng | [S-30](#s-30), [S-31](#s-31) | `backend/src/admin/courses/ai-wizard.controller.ts:12`, `frontend/components/admin/courses/ai-wizard/AiCourseWizard.tsx:45` | Course, Lesson, Assessment, Question, AiUsageLog | OpenRouter | ❓ Cần xác nhận |
| F-45 | **Vector hóa khóa.** Đếm snapshot/token, lưu contentHash và vectorizedAt, ghi AiUsageLog, không tạo embedding | [S-31](#s-31) | `backend/src/admin/courses/course-builder.service.ts:213`, `backend/src/admin/courses/course-builder.controller.ts:121` | Lesson, AiUsageLog | — | ❌ Stub / TODO / chưa nối |
| F-46 | **Khởi động, health và migration.** Bootstrap migration, kết nối DB, Swagger, health | — | `backend/src/main.ts:14`, `backend/src/prisma/auto-migrate.ts:99`, `backend/src/app.controller.ts:44` | PostgreSQL và bảng migration | Prisma CLI | ❓ Cần xác nhận |
| F-47 | **Suspend khi nghỉ và dọn tệp bài tập.** Worker phát hiện ngày nghỉ và chạy hàng đợi xóa tệp | — | `backend/src/admin/enterprise-users/leave-date.service.ts:16`, `backend/src/homework/homework-file-purge.worker.ts:24` | User, HomeworkFileDeletion và media | Filesystem/B2 | ❓ Cần xác nhận |
| F-48 | **Seed và công cụ xác minh.** Tạo admin, seed/demo, fixtures, schema kiểm thử, script ảnh và verify | — | `backend/package.json:29`, `backend/test/postgres-test-db.ts:9`, `frontend/package.json:12` | DB hoặc thư mục ảnh theo script | Playwright, PostgreSQL | ❓ Cần xác nhận |
| F-49 | **Controller auth trùng đường dẫn.** AuthController không đăng ký trong module, AppController đang cung cấp các route tương ứng | — | `backend/src/auth/auth.controller.ts:5`, `backend/src/auth/auth.module.ts:11`, `backend/src/app.module.ts:47` | — | — | 💀 Code chết |

## 6. Sơ đồ điều hướng toàn app và các flow

```mermaid
flowchart TD
  nav["MainNav và Footer"]
  tabs["Các tab trung tâm học"]
  subnav["Menu quản trị"]
  error["Trạng thái Next Router"]
  invite["Link lời mời"]
  qr["Link QR điểm danh"]
  subgraph G1["Auth và thông tin"]
    S01["/"]
    S07["/auth/signin"]
    S08["/auth/signup"]
    S02["/about"]
    S03["/help"]
    S04["/contact"]
    S05["/privacy"]
    S06["/terms"]
    S20["/profile"]
  end
  subgraph G2["Học viên"]
    S09["/courses"]
    S10["/courses/[id]"]
    S11["/courses/[id]/lessons/[lessonId]"]
    S12["/courses/[id]/certificate"]
    S13["/programs/[id]"]
    S14["/dashboard"]
    S15["/dashboard/courses"]
    S16["/dashboard/assessments"]
    S17["/dashboard/assessments/[id]"]
    S18["/dashboard/certificates"]
    S19["/dashboard/notifications"]
  end
  subgraph G3["Đơn vị và workspace"]
    S21["/organizations"]
    S22["/organizations/join"]
    S23["/organizations/[id]"]
    S24["/organizations/[id]/certificates/[certificateId]"]
    S25["/team-center"]
    S26["/attendance/scan"]
  end
  subgraph G4["Quản trị"]
    S27["/admin"]
    S28["/admin/courses"]
    S29["/admin/courses/new"]
    S30["/admin/courses/ai-wizard"]
    S31["/admin/courses/[id]"]
    S32["/admin/lessons"]
    S33["/admin/assessments"]
    S34["/admin/assessments/import"]
    S35["/admin/announcements"]
    S36["/admin/audit-logs"]
    S37["/admin/certificates"]
    S38["/admin/email-logs"]
    S39["/admin/media"]
    S40["/admin/notification-settings"]
    S41["/admin/org-units"]
    S42["/admin/roles"]
    S43["/admin/roles/[id]"]
    S44["/admin/settings"]
    S45["/admin/tags"]
    S46["/admin/users"]
    S47["/admin/users/[id]"]
  end
  subgraph G5["Trạng thái lỗi và tải"]
    S48["loading"]
    S49["error"]
    S50["not-found"]
  end
  nav --> S01
  nav --> S07
  nav --> S08
  nav --> S20
  nav --> S21
  nav --> S25
  nav --> S27
  nav --> S02
  nav --> S03
  nav --> S04
  nav --> S05
  nav --> S06
  nav --> S09
  nav --> S14
  S01 --> S09
  S01 --> S08
  S01 --> S14
  S01 --> S04
  S08 --> S07
  S07 --> S14
  S07 --> S27
  S02 --> S09
  S02 --> S08
  S03 --> S04
  S04 --> S03
  S05 --> S04
  S06 --> S04
  S14 --> tabs
  tabs --> S15
  tabs --> S16
  tabs --> S18
  tabs --> S19
  tabs --> S09
  S09 --> S10
  S09 --> S13
  S13 --> S10
  S13 --> S15
  S15 --> S10
  S15 --> S13
  S15 --> S12
  S10 --> S11
  S10 --> S17
  S11 --> S12
  S11 --> S17
  S16 --> S17
  S16 --> S10
  S18 --> S12
  S20 --> S10
  invite --> S22
  S21 --> S23
  S22 --> S08
  S22 --> S07
  S22 --> S23
  S23 --> S24
  S23 --> S14
  qr --> S26
  S26 --> S07
  S25 --> S14
  S27 --> subnav
  subnav --> S28
  subnav --> S33
  subnav --> S35
  subnav --> S36
  subnav --> S37
  subnav --> S38
  subnav --> S39
  subnav --> S40
  subnav --> S41
  subnav --> S42
  subnav --> S44
  subnav --> S45
  subnav --> S46
  S28 --> S31
  S28 --> S29
  S28 --> S30
  S29 --> S31
  S30 --> S31
  S32 --> S28
  S31 --> S33
  S33 --> S34
  S33 --> S31
  S42 --> S43
  S46 --> S47
  error --> S48
  error --> S49
  error --> S50
```

`MainNav` và `Footer` tạo lối vào chung, `LearningCenterShell` cung cấp các tab học, `AdminLayout` gắn menu admin, và link mời/QR được tạo trong backend. `frontend/hooks/useWorkspaceNav.ts:46`, `frontend/components/layout/footer.tsx:20`, `frontend/components/learner/LearningCenterShell.tsx:31`, `frontend/lib/admin-nav.ts:10`, `backend/src/organizations/organizations.service.ts:153`, `backend/src/team-center/team-attendance.service.ts:158`.

| Flow | Tên | Màn hình | Entry point có bằng chứng |
| --- | --- | --- | --- |
| [FL-01](flows/FL-01-auth.md) | Đăng ký, đăng nhập và đăng xuất | [S-08](#s-08), [S-07](#s-07) | `frontend/components/auth/sign-up-form.tsx:37` |
| [FL-02](flows/FL-02-catalog.md) | Danh mục và chi tiết khóa | [S-01](#s-01), [S-09](#s-09), [S-10](#s-10) | `frontend/components/learner/RegistrationCenterView.tsx:40` |
| [FL-03](flows/FL-03-enrollment.md) | Đăng ký học và duyệt yêu cầu | [S-10](#s-10), [S-28](#s-28) | `frontend/components/courses/course-detail-content.tsx:78` |
| [FL-04](flows/FL-04-program.md) | Lộ trình và Khóa học của tôi | [S-13](#s-13), [S-15](#s-15) | `frontend/components/learner/ProgramDetailView.tsx:33` |
| [FL-05](flows/FL-05-dashboard-profile.md) | Dashboard học tập và hồ sơ | [S-14](#s-14), [S-20](#s-20) | `frontend/components/learner/LearnerDashboardView.tsx:35` |
| [FL-06](flows/FL-06-lesson.md) | Đọc nội dung và tiến độ video | [S-11](#s-11), [S-10](#s-10) | `frontend/components/courses/video-player.tsx:122` |
| [FL-07](flows/FL-07-homework.md) | Giao, nộp, chấm, mở lại bài tập | [S-31](#s-31), [S-11](#s-11), [S-16](#s-16) | `backend/src/homework/homework.service.ts:2106` |
| [FL-08](flows/FL-08-assessment.md) | Làm bài kiểm tra và cấp thêm lượt | [S-16](#s-16), [S-17](#s-17), [S-33](#s-33) | `backend/src/learner/learner-work.service.ts:525` |
| [FL-09](flows/FL-09-assessment-admin.md) | Soạn đề, ngân hàng câu hỏi và import | [S-33](#s-33), [S-34](#s-34), [S-31](#s-31) | `frontend/components/admin/assessments/AssessmentsTab.tsx:75` |
| [FL-10](flows/FL-10-certificates.md) | Cấp, duyệt và xem chứng chỉ | [S-12](#s-12), [S-18](#s-18), [S-37](#s-37), [S-25](#s-25) | `backend/src/progress/course-completion.service.ts:26` |
| [FL-11](flows/FL-11-external-certs.md) | Tải lên và xóa chứng chỉ bên ngoài | [S-18](#s-18) | `frontend/components/learner/CertificatesCenterView.tsx:58` |
| [FL-12](flows/FL-12-feedback.md) | Đánh giá khóa và trả lời khảo sát | [S-10](#s-10), [S-11](#s-11), [S-31](#s-31), [S-37](#s-37) | `backend/src/learner/course-review.service.ts:49` |
| [FL-13](flows/FL-13-notifications.md) | Thông báo realtime, gửi email và lịch phát | [S-19](#s-19), [S-35](#s-35), [S-38](#s-38), [S-40](#s-40) | `backend/src/admin/announcements/announcements.service.ts:56` |
| [FL-14](flows/FL-14-accounts-rbac.md) | Người dùng, vai trò và phân quyền | [S-46](#s-46), [S-47](#s-47), [S-42](#s-42), [S-43](#s-43) | `backend/src/admin/admin.controller.ts:71` |
| [FL-15](flows/FL-15-orgunits.md) | Cây đơn vị và chuyển nhân sự | [S-41](#s-41), [S-47](#s-47) | `backend/src/admin/org-units/org-units.controller.ts:26` |
| [FL-16](flows/FL-16-course-admin.md) | Vòng đời khóa và builder | [S-28](#s-28), [S-29](#s-29), [S-31](#s-31), [S-32](#s-32) | `backend/src/admin/admin.controller.ts:127` |
| [FL-17](flows/FL-17-training-rules.md) | Quản lý chương trình, gắn nhãn và giao khóa | [S-28](#s-28), [S-45](#s-45), [S-14](#s-14) | `backend/src/admin/programs/programs.controller.ts:23` |
| [FL-18](flows/FL-18-media.md) | Media, tệp và thu gom | [S-39](#s-39), [S-31](#s-31) | `backend/src/admin/media/media.controller.ts:60` |
| [FL-19](flows/FL-19-site-config.md) | Cài đặt hiển thị và locale | [S-44](#s-44), [S-20](#s-20), [S-11](#s-11) | `backend/src/admin/settings/site-settings.controller.ts:18` |
| [FL-20](flows/FL-20-admin-reports.md) | Báo cáo quản trị, audit và xuất CSV | [S-27](#s-27), [S-36](#s-36) | `backend/src/admin/overview/admin-overview.controller.ts:13` |
| [FL-21](flows/FL-21-workspace.md) | Tạo tổ chức, mời, tài khoản và team | [S-21](#s-21), [S-22](#s-22), [S-23](#s-23) | `backend/src/organizations/organizations.service.ts:60` |
| [FL-22](flows/FL-22-org-training.md) | Giao học, quiz, chứng chỉ và báo cáo tổ chức | [S-23](#s-23), [S-24](#s-24) | `backend/src/organizations/organizations.service.ts:392` |
| [FL-23](flows/FL-23-team.md) | Báo cáo Team Center | [S-25](#s-25) | `frontend/app/team-center/page.tsx:18` |
| [FL-24](flows/FL-24-offline-sessions.md) | Lập buổi và đăng ký học offline | [S-31](#s-31), [S-10](#s-10) | `backend/src/attendance/offline-sessions.service.ts:40` |
| [FL-25](flows/FL-25-attendance.md) | Check-in/check-out, chữ ký và hủy điểm danh | [S-25](#s-25), [S-26](#s-26), [S-31](#s-31) | `backend/src/attendance/attendance-access.service.ts:67` |
| [FL-26](flows/FL-26-ai.md) | AI tư vấn và sinh nội dung | [S-10](#s-10), [S-11](#s-11), [S-30](#s-30), [S-33](#s-33) | `backend/src/ai/ai.controller.ts:14` |
| [FL-27](flows/FL-27-startup-jobs.md) | Khởi động, migration và tác vụ nền | — | `backend/src/main.ts:14` |
| [FL-28](flows/FL-28-support.md) | Điều hướng hỗ trợ và liên hệ | [S-01](#s-01), [S-02](#s-02), [S-03](#s-03), [S-04](#s-04), [S-05](#s-05), [S-06](#s-06) | `frontend/components/layout/footer.tsx:35` |
| [FL-29](flows/FL-29-personality-assessment.md) | Khảo sát tính cách tự nguyện trong Academic Learning | Hồ sơ, `/personality`, `/admin/personality` | `backend/src/personality/`, `frontend/app/personality/`, `frontend/app/admin/personality/` |

Mục **Khảo sát tính cách** mở **Ngân hàng câu hỏi** khi người dùng có quyền xem. Các vai trò khác mở tab đầu tiên được cấp quyền. [FL-29](flows/FL-29-personality-assessment.md)

Bộ khảo sát tính cách mặc định Q01–Q28 được tạo dưới dạng bản nháp khi chạy Prisma Migrate. Admin có quyền tạo câu hỏi cũng có thể nhập thêm câu từ Excel vào ngân hàng. Danh sách Bộ khảo sát đánh dấu phiên bản đang được chọn làm mặc định. [FL-29](flows/FL-29-personality-assessment.md)

## 7. Mô hình dữ liệu

Prisma schema khai báo PostgreSQL và các quan hệ dưới đây. Sơ đồ vẽ phía có FK. Bảng mô hình ghi thuộc tính scalar, khóa, index Prisma và hành vi xóa nếu được khai báo. `backend/prisma/schema.prisma:1`.

```mermaid
erDiagram
  User
  OrgUnit
  OrgUnitTransfer
  Role
  UserRole
  TenantConfig
  Course
  Lesson
  HomeworkAssignment
  HomeworkAssignmentAttachment
  HomeworkSubmission
  HomeworkSubmissionAttempt
  HomeworkFileDeletion
  LearningProgram
  LearningProgramCourse
  CourseAssignmentRule
  EnrollmentRequest
  AiUsageLog
  Enrollment
  VideoProgress
  Organization
  Membership
  Department
  Team
  TeamMember
  Invitation
  TrainingAssignment
  TrainingCycle
  QuizAttempt
  Certificate
  Notification
  AuditLog
  Tag
  CourseTag
  MediaFolder
  MediaAsset
  Question
  QuestionTag
  Assessment
  AssessmentQuestion
  CourseAssessmentLink
  AssessmentAssignment
  AssessmentAttempt
  AssessmentAttemptGrant
  SiteSettings
  NotificationSettings
  CertificateTemplate
  SurveyTemplate
  CourseReview
  CourseSurveyResponse
  Announcement
  OfflineSession
  OfflineAttendance
  OrgUnit |o..o{ User : orgUnit
  OrgUnit |o..o{ OrgUnit : parent
  User |o..o{ OrgUnit : manager
  User ||..o{ OrgUnitTransfer : user
  OrgUnit |o..o{ OrgUnitTransfer : fromOrgUnit
  OrgUnit ||..o{ OrgUnitTransfer : toOrgUnit
  User ||..o{ UserRole : user
  Role ||..o{ UserRole : role
  Organization ||..o{ Course : organization
  User ||..o{ Course : author
  Course ||..o{ Lesson : course
  Course ||..o{ HomeworkAssignment : course
  Lesson |o..o{ HomeworkAssignment : lesson
  OfflineSession |o..o{ HomeworkAssignment : session
  HomeworkAssignment ||..o{ HomeworkAssignmentAttachment : assignment
  User |o..o{ HomeworkAssignmentAttachment : uploader
  HomeworkAssignment ||..o{ HomeworkSubmission : assignment
  User ||..o{ HomeworkSubmission : user
  HomeworkSubmission ||..o{ HomeworkSubmissionAttempt : submission
  User |o..o{ HomeworkSubmissionAttempt : reviewer
  LearningProgram ||..o{ LearningProgramCourse : program
  Course ||..o{ LearningProgramCourse : course
  Course |o..o{ CourseAssignmentRule : course
  LearningProgram |o..o{ CourseAssignmentRule : program
  User ||..o{ EnrollmentRequest : user
  Course |o..o{ EnrollmentRequest : course
  LearningProgram |o..o{ EnrollmentRequest : program
  User |o..o{ EnrollmentRequest : reviewer
  User |o..o{ AiUsageLog : user
  Course |o..o{ AiUsageLog : course
  User ||..o{ Enrollment : user
  Course ||..o{ Enrollment : course
  CourseAssignmentRule |o..o{ Enrollment : assignmentRule
  User ||..o{ VideoProgress : user
  Lesson ||..o{ VideoProgress : lesson
  Course ||..o{ VideoProgress : course
  Organization ||..o{ Membership : organization
  User ||..o{ Membership : user
  Department |o..o{ Membership : department
  Organization ||..o{ Department : organization
  Organization ||..o{ Team : organization
  Department |o..o{ Team : department
  Team ||..o{ TeamMember : team
  Membership ||..o{ TeamMember : membership
  Organization ||..o{ Invitation : organization
  Organization ||..o{ TrainingAssignment : organization
  Course ||..o{ TrainingAssignment : course
  TrainingAssignment ||..o{ TrainingCycle : assignment
  TrainingCycle ||..o{ QuizAttempt : cycle
  Organization ||..o{ Certificate : organization
  User ||..o{ Certificate : user
  TrainingCycle |o..o| Certificate : cycle
  Organization ||..o{ Notification : organization
  Course ||..o{ CourseTag : course
  Tag ||..o{ CourseTag : tag
  MediaFolder |o..o{ MediaFolder : parent
  MediaFolder |o..o{ MediaAsset : folder
  Question ||..o{ QuestionTag : question
  Tag ||..o{ QuestionTag : tag
  Assessment ||..o{ AssessmentQuestion : assessment
  Question ||..o{ AssessmentQuestion : question
  Assessment ||..o{ CourseAssessmentLink : assessment
  Course ||..o{ CourseAssessmentLink : course
  Lesson |o..o{ CourseAssessmentLink : chapter
  OfflineSession |o..o{ CourseAssessmentLink : session
  Assessment ||..o{ AssessmentAssignment : assessment
  Assessment ||..o{ AssessmentAttempt : assessment
  Assessment ||..o{ AssessmentAttemptGrant : assessment
  User ||..o{ AssessmentAttemptGrant : user
  User |o..o{ AssessmentAttemptGrant : lastGrantedBy
  Course ||..o{ CourseReview : course
  User ||..o{ CourseReview : user
  SurveyTemplate |o..o{ CourseReview : surveyTemplate
  Course ||..o{ CourseSurveyResponse : course
  User ||..o{ CourseSurveyResponse : user
  SurveyTemplate ||..o{ CourseSurveyResponse : surveyTemplate
  Course ||..o{ OfflineSession : course
  User ||..o{ OfflineSession : proctor
  OfflineSession ||..o{ OfflineAttendance : session
  User ||..o{ OfflineAttendance : user
```

| Model | Thuộc tính scalar | Khóa và index | Quan hệ phía có FK | Bằng chứng |
| --- | --- | --- | --- | --- |
| `User` | `password String`, `firstName String?`, `lastName String?`, `role String`, `createdAt DateTime`, `updatedAt DateTime`, `jobTitle String?`, `phone String?`, `hireDate DateTime?`, `birthDate DateTime?`, `leaveDate DateTime?`, `contentLanguage String`, `mbtiType String?`, `canAccessConsole Boolean`, `active Boolean`, `notes String?`, `orgUnitId String?` | `id String PK`, `username String UNIQUE`, `email String UNIQUE`, `employeeCode String? UNIQUE`, `@@index([orgUnitId])` | `orgUnitId → OrgUnit (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:10` |
| `OrgUnit` | `nameI18n Json`, `type OrgUnitType`, `parentId String?`, `address String?`, `phone String?`, `active Boolean`, `sortOrder Int`, `managerUserId String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `code String UNIQUE`, `@@index([parentId, sortOrder])`, `@@index([managerUserId])` | `parentId → OrgUnit (tùy chọn) (Restrict)`, `managerUserId → User (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:63` |
| `OrgUnitTransfer` | `userId String`, `fromOrgUnitId String?`, `toOrgUnitId String`, `startDate DateTime`, `endDate DateTime?`, `status OrgUnitTransferStatus`, `note String?`, `createdById String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([userId, status])`, `@@index([status, startDate])`, `@@index([status, endDate])`, `@@index([toOrgUnitId])` | `userId → User (Cascade)`, `fromOrgUnitId → OrgUnit (tùy chọn) (SetNull)`, `toOrgUnitId → OrgUnit (Restrict)` | `backend/prisma/schema.prisma:93` |
| `Role` | `nameI18n Json`, `level Int`, `isSystemAdmin Boolean`, `isDefault Boolean`, `permissions Json`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `code String UNIQUE` | — | `backend/prisma/schema.prisma:115` |
| `UserRole` | `userId String`, `roleId String` | `@@id([userId, roleId])`, `@@index([roleId])` | `userId → User (Cascade)`, `roleId → Role (Cascade)` | `backend/prisma/schema.prisma:128` |
| `TenantConfig` | `maxActiveUsers Int`, `updatedAt DateTime` | `id String PK` | — | `backend/prisma/schema.prisma:137` |
| `Course` | `trainingHours Float?`, `requireAttendanceForCompletion Boolean`, `deliveryMode CourseDeliveryMode`, `enrollmentMode CourseEnrollmentMode`, `creationMethod CourseCreationMethod`, `primaryLanguage String`, `certificateTemplateId String?`, `surveyTemplateId String?`, `learnerDisplayOrder Int`, `publishedAt DateTime?`, `homeworkEnabled Boolean`, `homeworkPrompt String?`, `homeworkDueAt DateTime?`, `homeworkRequiredForCompletion Boolean`, `homeworkAllowResubmitBeforeReview Boolean`, `homeworkResubmitDays Int`, `homeworkGraderIds Json`, `status CourseStatus`, `imageUrl String?`, `organizationId String`, `isPublic Boolean`, `quizJson String`, `certificationEnabled Boolean`, `validityMonths Int?`, `renewalMode String`, `title String`, `description String?`, `price Float`, `authorId String`, `createdAt DateTime`, `updatedAt DateTime` | `code String? UNIQUE`, `id String PK`, `@@index([organizationId, status, updatedAt])` | `organizationId → Organization`, `authorId → User` | `backend/prisma/schema.prisma:177` |
| `Lesson` | `description String?`, `minReadMinutes Int`, `videoCompletionPercent Int`, `videoDurationSeconds Int?`, `glossaryJson Json`, `primaryMediaId String?`, `attachmentMediaIds Json`, `vectorizedAt DateTime?`, `contentHash String?`, `title String`, `content String?`, `videoUrl String?`, `order Int`, `courseId String`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK` | `courseId → Course (Cascade)` | `backend/prisma/schema.prisma:231` |
| `HomeworkAssignment` | `courseId String`, `lessonId String?`, `sessionId String?`, `assignmentKey String?`, `title String`, `prompt String`, `status HomeworkAssignmentStatus`, `availableFrom DateTime?`, `dueAt DateTime?`, `requiredForCompletion Boolean`, `allowResubmitBeforeReview Boolean`, `resubmitDays Int`, `graderIds Json`, `maxAttempts Int?`, `sortOrder Int`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([courseId, assignmentKey])`, `@@index([courseId, status, sortOrder])`, `@@index([lessonId, status])`, `@@index([sessionId])` | `courseId → Course (Cascade)`, `lessonId → Lesson (tùy chọn) (SetNull)`, `sessionId → OfflineSession (tùy chọn) (NoAction)` | `backend/prisma/schema.prisma:255` |
| `HomeworkAssignmentAttachment` | `assignmentId String`, `displayName String`, `originalName String`, `mimeType String`, `size Int`, `storageDriver String`, `storageKey String`, `uploaderId String?`, `createdAt DateTime` | `id String PK`, `@@index([assignmentId, createdAt])` | `assignmentId → HomeworkAssignment (Cascade)`, `uploaderId → User (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:286` |
| `HomeworkSubmission` | `assignmentId String`, `userId String`, `currentStatus HomeworkSubmissionStatus`, `currentAttemptNumber Int`, `revision Int`, `additionalAttemptsGranted Int`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([assignmentId, userId])`, `@@index([assignmentId, currentStatus])`, `@@index([userId])` | `assignmentId → HomeworkAssignment (Cascade)`, `userId → User (Cascade)` | `backend/prisma/schema.prisma:303` |
| `HomeworkSubmissionAttempt` | `submissionId String`, `attemptNumber Int`, `status HomeworkSubmissionAttemptStatus`, `storageDriver String`, `storageKey String`, `originalName String`, `mimeType String`, `size Int`, `learnerNote String?`, `submittedAt DateTime`, `resubmitDueAt DateTime?`, `reviewerId String?`, `reviewedAt DateTime?`, `reviewNote String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([submissionId, attemptNumber])`, `@@index([submissionId, status])` | `submissionId → HomeworkSubmission (Cascade)`, `reviewerId → User (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:322` |
| `HomeworkFileDeletion` | `storageDriver String`, `storageKey String`, `ownerType String`, `ownerId String`, `status HomeworkFileDeletionStatus`, `attempts Int`, `nextAttemptAt DateTime`, `lastError String?`, `completedAt DateTime?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([status, nextAttemptAt])`, `@@index([ownerType, ownerId])` | — | `backend/prisma/schema.prisma:347` |
| `LearningProgram` | `title String`, `description String?`, `coverUrl String?`, `status CourseStatus`, `enrollmentMode CourseEnrollmentMode`, `certificateTemplateId String?`, `staged Boolean`, `electiveCreditsRequired Int`, `pinned Boolean`, `learnerOrder Int`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `code String? UNIQUE`, `@@index([pinned, learnerOrder, updatedAt])` | — | `backend/prisma/schema.prisma:399` |
| `LearningProgramCourse` | `programId String`, `courseId String`, `order Int`, `isRequired Boolean` | `@@id([programId, courseId])`, `@@index([courseId])` | `programId → LearningProgram (Cascade)`, `courseId → Course (Cascade)` | `backend/prisma/schema.prisma:419` |
| `CourseAssignmentRule` | `courseId String?`, `programId String?`, `targetType AssignmentTargetType`, `orgUnitIds Json`, `roleIds Json`, `userIds Json`, `policy AssignmentPolicy`, `dueAt DateTime?`, `note String?`, `createdById String?`, `createdAt DateTime` | `id String PK`, `@@index([courseId])`, `@@index([programId])` | `courseId → Course (tùy chọn) (Restrict)`, `programId → LearningProgram (tùy chọn) (Restrict)` | `backend/prisma/schema.prisma:429` |
| `EnrollmentRequest` | `userId String`, `courseId String?`, `programId String?`, `status EnrollmentRequestStatus`, `reason String?`, `reviewedById String?`, `reviewedAt DateTime?`, `reviewNote String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([status, createdAt])`, `@@index([courseId])`, `@@index([programId])` | `userId → User (Cascade)`, `courseId → Course (tùy chọn) (SetNull)`, `programId → LearningProgram (tùy chọn) (SetNull)`, `reviewedById → User (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:448` |
| `AiUsageLog` | `userId String?`, `courseId String?`, `feature AiFeatureType`, `model String`, `promptTokens Int`, `completionTokens Int`, `totalTokens Int`, `points Float`, `createdAt DateTime` | `id String PK`, `@@index([courseId, createdAt])` | `userId → User (tùy chọn) (SetNull)`, `courseId → Course (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:468` |
| `Enrollment` | `userId String`, `courseId String`, `status EnrollmentStatus`, `progress Float`, `dueAt DateTime?`, `assignmentRuleId String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([userId, courseId])`, `@@index([courseId, status])`, `@@index([dueAt])` | `userId → User (Cascade)`, `courseId → Course (Cascade)`, `assignmentRuleId → CourseAssignmentRule (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:489` |
| `VideoProgress` | `viewCount Int`, `userId String`, `lessonId String`, `courseId String`, `completed Boolean`, `watchTime Int`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([userId, lessonId])` | `userId → User (Cascade)`, `lessonId → Lesson (Cascade)`, `courseId → Course (Cascade)` | `backend/prisma/schema.prisma:508` |
| `Organization` | `name String`, `mode String`, `timezone String`, `modules String`, `createdAt DateTime` | `id String PK` | — | `backend/prisma/schema.prisma:526` |
| `Membership` | `organizationId String`, `userId String`, `role String`, `active Boolean`, `departmentId String?` | `id String PK`, `@@unique([organizationId, userId])` | `organizationId → Organization`, `userId → User (Cascade)`, `departmentId → Department (tùy chọn)` | `backend/prisma/schema.prisma:543` |
| `Department` | `organizationId String`, `name String` | `id String PK`, `@@unique([organizationId, name])` | `organizationId → Organization` | `backend/prisma/schema.prisma:557` |
| `Team` | `organizationId String`, `name String`, `departmentId String?` | `id String PK`, `@@unique([organizationId, name])` | `organizationId → Organization`, `departmentId → Department (tùy chọn)` | `backend/prisma/schema.prisma:567` |
| `TeamMember` | `teamId String`, `membershipId String`, `isManager Boolean` | `@@id([teamId, membershipId])` | `teamId → Team (Cascade)`, `membershipId → Membership (Cascade)` | `backend/prisma/schema.prisma:578` |
| `Invitation` | `organizationId String`, `email String`, `role String`, `expiresAt DateTime`, `acceptedAt DateTime?`, `createdAt DateTime` | `id String PK`, `tokenHash String UNIQUE` | `organizationId → Organization` | `backend/prisma/schema.prisma:587` |
| `TrainingAssignment` | `organizationId String`, `courseId String`, `userId String`, `sourceTeamId String?`, `createdAt DateTime`, `cancelledAt DateTime?` | `id String PK`, `@@index([organizationId, userId])` | `organizationId → Organization`, `courseId → Course` | `backend/prisma/schema.prisma:599` |
| `TrainingCycle` | `assignmentId String`, `sequence Int`, `snapshot String`, `completedLessons String`, `mode String`, `dueAt DateTime?`, `openedAt DateTime`, `completedAt DateTime?` | `id String PK`, `renewalOfId String? UNIQUE`, `@@unique([assignmentId, sequence])` | `assignmentId → TrainingAssignment` | `backend/prisma/schema.prisma:613` |
| `QuizAttempt` | `cycleId String`, `answers String`, `score Float`, `passed Boolean`, `createdAt DateTime` | `id String PK` | `cycleId → TrainingCycle` | `backend/prisma/schema.prisma:630` |
| `Certificate` | `approvalStatus CertificateApprovalStatus`, `approvedById String?`, `reviewedAt DateTime?`, `reviewNote String?`, `source CertificateSource`, `issuerName String?`, `fileStorageKey String?`, `fileName String?`, `fileMimeType String?`, `fileSizeBytes Int?`, `organizationId String`, `userId String`, `courseId String?`, `courseTitle String`, `issuedAt DateTime?`, `expiresAt DateTime?`, `legacy Boolean`, `createdAt DateTime` | `id String PK`, `cycleId String? UNIQUE`, `@@index([organizationId, userId])`, `@@index([organizationId, userId, source])` | `organizationId → Organization`, `userId → User`, `cycleId → TrainingCycle (tùy chọn)` | `backend/prisma/schema.prisma:640` |
| `Notification` | `smtpResponse String?`, `deliveryStatus String?`, `organizationId String`, `userId String?`, `recipient String`, `kind String`, `cycleId String?`, `invitationId String?`, `subject String`, `message String`, `readAt DateTime?`, `emailStatus String`, `attempts Int`, `nextAttemptAt DateTime`, `lockedAt DateTime?`, `lastError String?`, `createdAt DateTime` | `id String PK`, `dedupeKey String UNIQUE`, `@@index([organizationId, createdAt])`, `@@index([emailStatus, nextAttemptAt])` | `organizationId → Organization` | `backend/prisma/schema.prisma:668` |
| `AuditLog` | `actorId String?`, `actorEmail String?`, `action String`, `resourceType String`, `resourceId String?`, `resourceName String?`, `source AuditSource`, `httpMethod String?`, `path String?`, `ipAddress String?`, `status AuditStatus`, `errorMessage String?`, `metadataJson Json?`, `createdAt DateTime` | `id String PK`, `@@index([createdAt])`, `@@index([actorEmail])`, `@@index([resourceType, createdAt])`, `@@index([action, status, createdAt])` | — | `backend/prisma/schema.prisma:704` |
| `Tag` | `nameI18n Json`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK` | — | `backend/prisma/schema.prisma:727` |
| `CourseTag` | `courseId String`, `tagId String` | `@@id([courseId, tagId])`, `@@index([tagId])` | `courseId → Course (Cascade)`, `tagId → Tag (Cascade)` | `backend/prisma/schema.prisma:736` |
| `MediaFolder` | `name String`, `parentId String?`, `isLocked Boolean`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([parentId])` | `parentId → MediaFolder (tùy chọn) (Restrict)` | `backend/prisma/schema.prisma:753` |
| `MediaAsset` | `folderId String?`, `originalName String`, `storageDriver String`, `mimeType String`, `sizeBytes BigInt`, `category MediaCategory`, `ownerCourseId String?`, `scheduledDeleteAt DateTime?`, `createdById String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `storageKey String UNIQUE`, `@@index([folderId, createdAt])`, `@@index([category])`, `@@index([scheduledDeleteAt])` | `folderId → MediaFolder (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:766` |
| `Question` | `type QuestionType`, `prompt String`, `optionsJson Json`, `correctIndicesJson Json`, `explanation String?`, `language String`, `createdById String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([language, type])` | — | `backend/prisma/schema.prisma:806` |
| `QuestionTag` | `questionId String`, `tagId String` | `@@id([questionId, tagId])`, `@@index([tagId])` | `questionId → Question (Cascade)`, `tagId → Tag (Cascade)` | `backend/prisma/schema.prisma:821` |
| `Assessment` | `title String`, `description String?`, `language String`, `status CourseStatus`, `availableFrom DateTime?`, `visibility AssessmentVisibility`, `timeLimitEnabled Boolean`, `timeLimitMinutes Int?`, `graded Boolean`, `passScore Float`, `answerRevealRule AnswerRevealRule`, `allowRetake Boolean`, `createdById String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([status, createdAt])` | — | `backend/prisma/schema.prisma:829` |
| `AssessmentQuestion` | `assessmentId String`, `questionId String`, `points Float`, `order Int` | `@@id([assessmentId, questionId])`, `@@index([questionId])` | `assessmentId → Assessment (Cascade)`, `questionId → Question (Cascade)` | `backend/prisma/schema.prisma:854` |
| `CourseAssessmentLink` | `assessmentId String`, `courseId String`, `chapterId String?`, `sessionId String?`, `placement AssessmentPlacement`, `order Int`, `requiredForCompletion Boolean`, `createdAt DateTime` | `id String PK`, `@@index([assessmentId])`, `@@index([courseId])`, `@@index([chapterId])`, `@@index([sessionId])` | `assessmentId → Assessment (Cascade)`, `courseId → Course (Cascade)`, `chapterId → Lesson (tùy chọn) (Cascade)`, `sessionId → OfflineSession (tùy chọn) (NoAction)` | `backend/prisma/schema.prisma:864` |
| `AssessmentAssignment` | `assessmentId String`, `targetType AssignmentTargetType`, `orgUnitIds Json`, `roleIds Json`, `userIds Json`, `dueAt DateTime?`, `note String?`, `createdById String?`, `createdAt DateTime` | `id String PK`, `@@index([assessmentId])` | `assessmentId → Assessment (Cascade)` | `backend/prisma/schema.prisma:883` |
| `AssessmentAttempt` | `assessmentId String`, `userId String`, `answersJson Json`, `score Float`, `maxScore Float`, `passed Boolean`, `submittedAt DateTime` | `id String PK`, `@@index([assessmentId, userId])` | `assessmentId → Assessment (Restrict)` | `backend/prisma/schema.prisma:897` |
| `AssessmentTimer` | `assessmentId String`, `userId String`, `sessionId String?`, `startedAt DateTime?`, `expiresAt DateTime?`, `expiredCount Int` | `@@id([assessmentId, userId])`, `@@index([userId])` | `assessmentId → Assessment (Cascade)`, `userId → User (Cascade)` | `backend/prisma/schema.prisma:910` |
| `AssessmentAttemptGrant` | `assessmentId String`, `userId String`, `additionalAttemptsGranted Int`, `lastReason String?`, `lastGrantedById String?`, `lastGrantedAt DateTime?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([assessmentId, userId])`, `@@index([assessmentId])`, `@@index([userId])` | `assessmentId → Assessment (Cascade)`, `userId → User (Cascade)`, `lastGrantedById → User (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:924` |
| `SiteSettings` | `showLegacyOrganizationsNav Boolean`, `siteName String`, `companySubdomain String?`, `showLogo Boolean`, `logoUrl String?`, `defaultCourseCoverUrl String?`, `defaultProgramCoverUrl String?`, `mbtiEnabled Boolean`, `myCoursesDefaultTab String`, `videoIdleTimeoutSeconds Int`, `watermarkEnabled Boolean`, `watermarkStyle WatermarkStyle`, `watermarkOpacity WatermarkOpacity`, `watermarkFields Json`, `watermarkCustomText String?`, `watermarkImageUrl String?`, `autoIssueCertificates Boolean`, `updatedAt DateTime` | `id String PK` | — | `backend/prisma/schema.prisma:983` |
| `NotificationSettings` | `courseExpiring Boolean`, `certificateExpiring Boolean`, `announcementPublished Boolean`, `homeworkRejected Boolean`, `enrollmentPending Boolean`, `enrollmentApproved Boolean`, `enrollmentRejected Boolean`, `courseReminderDaysBefore Int`, `certReminderDaysBefore Int`, `bccContactEmailEnabled Boolean`, `notificationEmails Json`, `updatedAt DateTime` | `id String PK` | — | `backend/prisma/schema.prisma:1004` |
| `CertificateTemplate` | `nameI18n Json`, `isDefault Boolean`, `status TemplateStatus`, `backgroundUrl String?`, `configJson Json`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK` | — | `backend/prisma/schema.prisma:1019` |
| `SurveyTemplate` | `nameI18n Json`, `isDefault Boolean`, `status TemplateStatus`, `questionsJson Json`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK` | — | `backend/prisma/schema.prisma:1029` |
| `CourseReview` | `courseId String`, `userId String`, `rating Int`, `comment String?`, `anonymous Boolean`, `surveyTemplateId String?`, `answersJson Json`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([userId, courseId])`, `@@index([courseId, createdAt])`, `@@index([courseId, rating])` | `courseId → Course (Cascade)`, `userId → User (Cascade)`, `surveyTemplateId → SurveyTemplate (tùy chọn) (SetNull)` | `backend/prisma/schema.prisma:1041` |
| `CourseSurveyResponse` | `courseId String`, `userId String`, `surveyTemplateId String`, `anonymous Boolean`, `answersJson Json`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([userId, courseId])`, `@@index([courseId, createdAt])`, `@@index([surveyTemplateId])` | `courseId → Course (Cascade)`, `userId → User (Cascade)`, `surveyTemplateId → SurveyTemplate (Cascade)` | `backend/prisma/schema.prisma:1061` |
| `Announcement` | `title String`, `contentHtml String`, `targetType AnnouncementTargetType`, `targetOrgUnitIds Json`, `targetRoleIds Json`, `targetUserIds Json`, `status AnnouncementStatus`, `scheduledAt DateTime?`, `expiresAt DateTime?`, `pinned Boolean`, `sendEmail Boolean`, `publishedAt DateTime?`, `createdById String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([status, scheduledAt])`, `@@index([pinned, publishedAt])` | — | `backend/prisma/schema.prisma:1078` |
| `OfflineSession` | `note String?`, `courseId String`, `title String`, `location String?`, `startsAt DateTime`, `displayOrder Int`, `endsAt DateTime`, `capacity Int?`, `proctorUserId String`, `requireLearnerSignature Boolean`, `requireCheckOut Boolean`, `status OfflineSessionStatus`, `qrSecret String`, `checkInOpenedAt DateTime?`, `checkOutOpenedAt DateTime?`, `closedAt DateTime?`, `proctorSignatureDriver String?`, `proctorSignatureKey String?`, `proctorSignedAt DateTime?`, `createdById String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@index([courseId, startsAt])`, `@@index([courseId, displayOrder])`, `@@index([proctorUserId, status, startsAt])`, `@@index([status, startsAt])` | `courseId → Course (Cascade)`, `proctorUserId → User (Restrict)` | `backend/prisma/schema.prisma:1118` |
| `OfflineAttendance` | `sessionId String`, `userId String`, `status AttendanceRecordStatus`, `checkedInAt DateTime?`, `checkedOutAt DateTime?`, `checkInMethod AttendanceMethod?`, `checkOutMethod AttendanceMethod?`, `learnerSignatureDriver String?`, `learnerSignatureKey String?`, `learnerSignedAt DateTime?`, `note String?`, `updatedById String?`, `createdAt DateTime`, `updatedAt DateTime` | `id String PK`, `@@unique([sessionId, userId])`, `@@index([sessionId, status])`, `@@index([userId, status])` | `sessionId → OfflineSession (Cascade)`, `userId → User (Cascade)` | `backend/prisma/schema.prisma:1152` |

<details>
<summary>Enum trong schema</summary>

| Enum | Giá trị | Bằng chứng |
| --- | --- | --- |
| `OrgUnitType` | `DEPARTMENT`, `BRANCH` | `backend/prisma/schema.prisma:58` |
| `OrgUnitTransferStatus` | `SCHEDULED`, `ACTIVE`, `COMPLETED`, `CANCELLED` | `backend/prisma/schema.prisma:86` |
| `CourseStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` | `backend/prisma/schema.prisma:143` |
| `HomeworkAssignmentStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` | `backend/prisma/schema.prisma:149` |
| `HomeworkSubmissionStatus` | `SUBMITTED`, `RETURNED`, `APPROVED`, `FAILED` | `backend/prisma/schema.prisma:155` |
| `HomeworkSubmissionAttemptStatus` | `SUBMITTED`, `RETURNED`, `APPROVED`, `FAILED`, `SUPERSEDED` | `backend/prisma/schema.prisma:162` |
| `HomeworkFileDeletionStatus` | `PENDING`, `PROCESSING`, `FAILED`, `COMPLETED` | `backend/prisma/schema.prisma:170` |
| `CourseDeliveryMode` | `ONLINE`, `OFFLINE` | `backend/prisma/schema.prisma:365` |
| `CourseEnrollmentMode` | `PUBLIC`, `ASSIGNED_ONLY`, `APPROVAL_REQUIRED` | `backend/prisma/schema.prisma:369` |
| `CourseCreationMethod` | `MANUAL`, `AI` | `backend/prisma/schema.prisma:374` |
| `AssignmentTargetType` | `GROUP`, `INDIVIDUAL` | `backend/prisma/schema.prisma:378` |
| `AssignmentPolicy` | `AUTO_ENROLL`, `SELF_ENROLL`, `APPROVAL_REQUIRED` | `backend/prisma/schema.prisma:382` |
| `EnrollmentRequestStatus` | `PENDING`, `APPROVED`, `REJECTED` | `backend/prisma/schema.prisma:387` |
| `AiFeatureType` | `COURSE_WIZARD`, `QUESTION_GEN`, `VECTORIZE`, `STUDY_COACH` | `backend/prisma/schema.prisma:392` |
| `EnrollmentStatus` | `ACTIVE`, `CANCELLED` | `backend/prisma/schema.prisma:484` |
| `AuditSource` | `HTTP`, `ANONYMOUS`, `SYSTEM` | `backend/prisma/schema.prisma:693` |
| `AuditStatus` | `SUCCESS`, `FAILED` | `backend/prisma/schema.prisma:699` |
| `MediaCategory` | `ATTENDANCE_SIGNATURE`, `MEDIA`, `VIDEO_TRANSCODE`, `HOMEWORK_SIGNATURE`, `EXPORT` | `backend/prisma/schema.prisma:745` |
| `QuestionType` | `SINGLE_CHOICE`, `MULTIPLE_CHOICE`, `BOOLEAN` | `backend/prisma/schema.prisma:785` |
| `AssessmentVisibility` | `PUBLIC`, `ASSIGNED_ONLY` | `backend/prisma/schema.prisma:790` |
| `AnswerRevealRule` | `ALWAYS`, `AFTER_PASS`, `AFTER_PERFECT`, `NEVER` | `backend/prisma/schema.prisma:794` |
| `AssessmentPlacement` | `PRE_COURSE`, `CHAPTER`, `SESSION`, `POST_COURSE` | `backend/prisma/schema.prisma:800` |
| `WatermarkStyle` | `DIAGONAL_TILE`, `CENTER`, `IMAGE` | `backend/prisma/schema.prisma:943` |
| `WatermarkOpacity` | `LIGHT`, `MEDIUM`, `DARK` | `backend/prisma/schema.prisma:949` |
| `TemplateStatus` | `ACTIVE`, `ARCHIVED` | `backend/prisma/schema.prisma:955` |
| `CertificateApprovalStatus` | `PENDING`, `APPROVED`, `REJECTED` | `backend/prisma/schema.prisma:960` |
| `CertificateSource` | `COURSE`, `EXTERNAL` | `backend/prisma/schema.prisma:966` |
| `AnnouncementTargetType` | `ALL`, `CUSTOM` | `backend/prisma/schema.prisma:971` |
| `AnnouncementStatus` | `DRAFT`, `SCHEDULED`, `PUBLISHED`, `UNPUBLISHED` | `backend/prisma/schema.prisma:976` |
| `OfflineSessionStatus` | `SCHEDULED`, `CHECK_IN_OPEN`, `CHECK_OUT_OPEN`, `CLOSED`, `CANCELLED` | `backend/prisma/schema.prisma:1100` |
| `AttendanceRecordStatus` | `REGISTERED`, `CHECKED_IN`, `CHECKED_OUT`, `ABSENT`, `CANCELLED` | `backend/prisma/schema.prisma:1107` |
| `AttendanceMethod` | `QR`, `MANUAL` | `backend/prisma/schema.prisma:1114` |

</details>

Các check SQL ngoài biểu diễn Prisma gồm target course/program của assignment và yêu cầu đăng ký, cùng giới hạn thời gian đọc/video của Lesson. Xem migration tương ứng trước khi thay đổi contract. `backend/prisma/migrations/20261207150001_course_builder_constraints/migration.sql:3`.

## 8. API & tích hợp bên ngoài

### API NestJS

312 route HTTP/SSE đăng ký qua các module từ `AppModule` được liệt kê theo controller. `Input` ghi binding hoặc DTO, `Output` ghi projection từ code, lược các shape dài bằng `…`. Mã lỗi lấy từ guard, pipe và nhánh throw liên kết qua lời gọi nội bộ. Dấu `—` nghĩa là chưa định danh ngoại lệ trực tiếp trong giới hạn phân tích tĩnh. Với handler tự ghi response, status và headers lấy tại file đính kèm. Lỗi Prisma hoặc provider ngoài có thể do runtime quyết định. `backend/src/app.module.ts:25`, `backend/src/main.ts:29`, `backend/src/rbac/permissions.guard.ts:17`.

#### AdminController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/dashboard` | `JwtAuthGuard`, `PermissionsGuard` | — | 200 mặc định · `{ users, courses, lessons, enrollments }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/admin.controller.ts:38`<br>`adminService.getDashboardStats` `backend/src/admin/admin.service.ts:570` |
| GET | `/admin/users` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'view'` | `Query → UsersQueryDto` | 200 mặc định · `Danh sách { username, email, firstName, lastName, employeeCode, id, role, createdAt, updatedAt, jobTitle, … } / { items, pagination, quota, mbti }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/admin.controller.ts:43`<br>`users.list` `backend/src/admin/enterprise-users/enterprise-users.service.ts:51` |
| POST | `/admin/users` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'create'` | `Body → CreateUserDto` | 201 mặc định · `{ username, email, firstName, lastName, employeeCode, id, role, createdAt, updatedAt, jobTitle, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/enterprise-users/enterprise-users.service.ts:134`<br>403 `backend/src/rbac/rbac.service.ts:115`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:49`<br>`users.create` `backend/src/admin/enterprise-users/enterprise-users.service.ts:190` |
| PATCH | `/admin/users/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'update'` | `Param 'id' → string`, `Body → UpdateUserDto` | 200 mặc định · `{ username, email, firstName, lastName, employeeCode, id, role, createdAt, updatedAt, jobTitle, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/rbac/rbac.service.ts:109`<br>403 `backend/src/rbac/rbac.service.ts:60`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:55`<br>`users.update` `backend/src/admin/enterprise-users/enterprise-users.service.ts:211` |
| DELETE | `/admin/users/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'delete'` | `Param 'id' → string` | 200 mặc định · `void` | 401<br>403 theo guard/phạm vi<br>403 `backend/src/rbac/rbac.service.ts:60`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:65`<br>`users.remove` `backend/src/admin/enterprise-users/enterprise-users.service.ts:284` |
| GET | `/admin/users/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'view'` | `Query → UsersQueryDto` | 200 mặc định · `string` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/admin.controller.ts:71`<br>`users.export` `backend/src/admin/enterprise-users/enterprise-users.service.ts:339` |
| GET | `/admin/users/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'view'` | `Param 'id' → string` | 200 mặc định · `{ username, email, firstName, lastName, employeeCode, id, role, createdAt, updatedAt, jobTitle, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/enterprise-users/enterprise-users.service.ts:128` | `backend/src/admin/admin.controller.ts:79`<br>`users.profile` `backend/src/admin/enterprise-users/enterprise-users.service.ts:123` |
| POST | `/admin/users/import` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'create'` | `Body → ImportDto` | 201 mặc định · `{ results, created, failed }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/enterprise-users/enterprise-users.service.ts:134`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:85`<br>`users.import` `backend/src/admin/enterprise-users/enterprise-users.service.ts:370` |
| PATCH | `/admin/users/:id/status` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'update'` | `Param 'id' → string`, `Body → UserStatusDto` | 200 mặc định · `{ username, email, firstName, lastName, employeeCode, id, role, createdAt, updatedAt, jobTitle, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/rbac/rbac.service.ts:109`<br>403 `backend/src/rbac/rbac.service.ts:60`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:91`<br>`users.update` `backend/src/admin/enterprise-users/enterprise-users.service.ts:211` |
| POST | `/admin/users/:id/transfer-admin` | `JwtAuthGuard`, `PermissionsGuard`, `'employee', 'update'` | `Param 'id' → string` | 201 mặc định · `{ transferred, userId }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/enterprise-users/enterprise-users.service.ts:301`<br>403 `backend/src/admin/enterprise-users/enterprise-users.service.ts:299`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:97`<br>`users.transferAdmin` `backend/src/admin/enterprise-users/enterprise-users.service.ts:294` |
| GET | `/admin/courses` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Query → AdminCoursesQueryDto` | 200 mặc định · `Course[] nếu bỏ tham số phân trang / { items, pagination, counts }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/admin.controller.ts:103`<br>`adminService.getAllCourses` `backend/src/admin/admin.service.ts:151` |
| GET | `/admin/courses/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ offlineSessions, lessons, unvectorizedCount, _count, courseTags, author, id, createdAt, updatedAt, code, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/admin.service.ts:249` | `backend/src/admin/admin.controller.ts:109`<br>`adminService.getCourseById` `backend/src/admin/admin.service.ts:239` |
| POST | `/admin/courses` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | `Body → CreateCourseDto` | 201 mặc định · `{ _count, courseTags, author, id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/admin.service.ts:279`<br>404 `backend/src/admin/admin.service.ts:272`<br>409 `backend/src/admin/admin.service.ts:131` | `backend/src/admin/admin.controller.ts:115`<br>`adminService.createCourse` `backend/src/admin/admin.service.ts:258` |
| PATCH | `/admin/courses/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → UpdateCourseDto` | 200 mặc định · `{ _count, courseTags, author, id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/admin.service.ts:341`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:121`<br>`adminService.updateCourse` `backend/src/admin/admin.service.ts:325` |
| PATCH | `/admin/courses/:id/status` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → UpdateCourseStatusDto` | 200 mặc định · `{ _count, courseTags, author, id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/admin.service.ts:408`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:127`<br>`adminService.updateCourseStatus` `backend/src/admin/admin.service.ts:408` |
| POST | `/admin/courses/:id/duplicate` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | `Param 'id' → string` | 201 mặc định · `{ _count, courseTags, author, id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/admin.service.ts:430` | `backend/src/admin/admin.controller.ts:136`<br>`adminService.duplicateCourse` `backend/src/admin/admin.service.ts:421` |
| DELETE | `/admin/courses/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'delete'`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `void` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/admin.controller.ts:142`<br>`adminService.deleteCourse` `backend/src/admin/admin.service.ts:465` |
| GET | `/admin/lessons` | `JwtAuthGuard`, `PermissionsGuard`, xem interceptor trong mục 3 | — | 200 mặc định · `Danh sách { course, id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, … }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/admin.controller.ts:148`<br>`adminService.getAllLessons` `backend/src/admin/admin.service.ts:469` |
| POST | `/admin/lessons` | `JwtAuthGuard`, `PermissionsGuard`, xem interceptor trong mục 3 | `Body → CreateLessonDto` | 201 mặc định · `{ course, id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/admin.service.ts:490` | `backend/src/admin/admin.controller.ts:153`<br>`adminService.createLesson` `backend/src/admin/admin.service.ts:483` |
| PATCH | `/admin/lessons/:id` | `JwtAuthGuard`, `PermissionsGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → UpdateLessonDto` | 200 mặc định · `{ course, id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/admin.service.ts:524` | `backend/src/admin/admin.controller.ts:158`<br>`adminService.updateLesson` `backend/src/admin/admin.service.ts:518` |
| DELETE | `/admin/lessons/:id` | `JwtAuthGuard`, `PermissionsGuard`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `void` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/admin.service.ts:562` | `backend/src/admin/admin.controller.ts:163`<br>`adminService.deleteLesson` `backend/src/admin/admin.service.ts:556` |

#### AnnouncementsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/announcements/target-options` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'view'` | `Query → TargetOptionsQueryDto` | 200 mặc định · `{ orgUnits, roles, users }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/announcements/announcements.controller.ts:30`<br>`service.targetOptions` `backend/src/admin/announcements/announcements.service.ts:209` |
| GET | `/admin/announcements` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'view'` | `Query → AnnouncementsQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/announcements/announcements.controller.ts:36`<br>`service.list` `backend/src/admin/announcements/announcements.service.ts:95` |
| POST | `/admin/announcements` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'create'` | `Body → AnnouncementDto` | 201 mặc định · `{ id, createdAt, updatedAt, publishedAt, status, title, createdById, contentHtml, targetType, targetOrgUnitIds, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/announcements/announcements.service.ts:88`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/announcements/announcements.controller.ts:41`<br>`service.create` `backend/src/admin/announcements/announcements.service.ts:249` |
| PATCH | `/admin/announcements/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'update'` | `Param 'id' → string`, `Body → UpdateAnnouncementDto` | 200 mặc định · `{ id, createdAt, updatedAt, publishedAt, status, title, createdById, contentHtml, targetType, targetOrgUnitIds, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/announcements/announcements.service.ts:88`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/announcements/announcements.controller.ts:47`<br>`service.update` `backend/src/admin/announcements/announcements.service.ts:273` |
| POST | `/admin/announcements/:id/publish` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'update'` | `Param 'id' → string` | 201 mặc định · `{ id, createdAt, updatedAt, publishedAt, status, title, createdById, contentHtml, targetType, targetOrgUnitIds, … }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assignments/enrollment-targets.service.ts:111`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/announcements/announcements.controller.ts:53`<br>`service.publish` `backend/src/admin/announcements/announcements.service.ts:320` |
| POST | `/admin/announcements/:id/unpublish` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'update'` | `Param 'id' → string` | 201 mặc định · `{ id, createdAt, updatedAt, publishedAt, status, title, createdById, contentHtml, targetType, targetOrgUnitIds, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/announcements/announcements.controller.ts:58`<br>`service.unpublish` `backend/src/admin/announcements/announcements.service.ts:326` |
| POST | `/admin/announcements/:id/duplicate` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'create'` | `Param 'id' → string` | 201 mặc định · `{ id, createdAt, updatedAt, publishedAt, status, title, createdById, contentHtml, targetType, targetOrgUnitIds, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/announcements/announcements.controller.ts:63`<br>`service.duplicate` `backend/src/admin/announcements/announcements.service.ts:347` |
| DELETE | `/admin/announcements/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'announcement', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/announcements/announcements.controller.ts:68`<br>`service.remove` `backend/src/admin/announcements/announcements.service.ts:456` |

#### AssessmentsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/assessments` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'view'` | `Query → AssessmentsQueryDto` | 200 mặc định · `{ items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/assessments/assessments.controller.ts:38`<br>`service.list` `backend/src/admin/assessments/assessments.service.ts:67` |
| GET | `/admin/assessments/course-options` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'view'` | — | 200 mặc định · `Danh sách { id, deliveryMode, title, offlineSessions, lessons }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/assessments/assessments.controller.ts:43`<br>`service.courseOptions` `backend/src/admin/assessments/assessments.service.ts:47` |
| GET | `/admin/assessments/assignment-options` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz_assignment', 'view'` | — | 200 mặc định · `{ orgUnits, roles, users }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/assessments/assessments.controller.ts:48`<br>`assignments.options` `backend/src/admin/assessments/assessment-assignments.service.ts:27` |
| GET | `/admin/assessments/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'view'` | `Param 'id' → string` | 200 mặc định · `{ questions, courseLinks, assignments, questionCount, totalPoints, linkedCourseCount, assignmentCount, id, createdAt, updatedAt, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/assessments/assessments.service.ts:135` | `backend/src/admin/assessments/assessments.controller.ts:53`<br>`service.detail` `backend/src/admin/assessments/assessments.service.ts:120`<br>`rbac.user` `backend/src/rbac/rbac.service.ts:44` |
| POST | `/admin/assessments` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'create'` | `Body → CreateAssessmentDto` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, description, createdById, availableFrom, language, visibility, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:65`<br>`service.create` `backend/src/admin/assessments/assessments.service.ts:152` |
| PATCH | `/admin/assessments/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'` | `Param 'id' → string`, `Body → UpdateAssessmentDto` | 200 mặc định · `{ id, createdAt, updatedAt, status, title, description, createdById, availableFrom, language, visibility, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:70`<br>`service.update` `backend/src/admin/assessments/assessments.service.ts:172` |
| DELETE | `/admin/assessments/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:75`<br>`service.remove` `backend/src/admin/assessments/assessments.service.ts:196` |
| PUT | `/admin/assessments/:id/questions` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'` | `Param 'id' → string`, `Body → AssessmentQuestionsDto` | 200 mặc định · `{ items, totalPoints }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/assessments.service.ts:214`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:80`<br>`service.replaceQuestions` `backend/src/admin/assessments/assessments.service.ts:204` |
| POST | `/admin/assessments/:id/course-links` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'` | `Param 'id' → string`, `Body → CourseLinkDto` | 201 mặc định · `{ course, session, chapter, id, createdAt, order, courseId, placement, requiredForCompletion, assessmentId, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/assessments.service.ts:233`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:85`<br>`service.addCourseLink` `backend/src/admin/assessments/assessments.service.ts:227` |
| DELETE | `/admin/assessments/:id/course-links/:linkId` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'` | `Param 'id' → string`, `Param 'linkId' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:90`<br>`service.removeCourseLink` `backend/src/admin/assessments/assessments.service.ts:281` |
| GET | `/admin/assessments/:id/assignments` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz_assignment', 'view'` | `Param 'id' → string` | 200 mặc định · `Danh sách { targets, matchedUserCount, id, createdAt, roleIds, note, createdById, assessmentId, dueAt, targetType, … }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/assessments/assessments.controller.ts:95`<br>`assignments.list` `backend/src/admin/assessments/assessment-assignments.service.ts:30` |
| POST | `/admin/assessments/:id/assignments` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz_assignment', 'create'` | `Param 'id' → string`, `Body → AssessmentAssignmentDto` | 201 mặc định · `{ targets, matchedUserCount, id, createdAt, roleIds, note, createdById, assessmentId, dueAt, targetType, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/assessment-assignments.service.ts:65`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:100`<br>`assignments.create` `backend/src/admin/assessments/assessment-assignments.service.ts:49` |
| DELETE | `/admin/assessments/:id/assignments/:assignmentId` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz_assignment', 'delete'` | `Param 'id' → string`, `Param 'assignmentId' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/assessments.controller.ts:109`<br>`assignments.remove` `backend/src/admin/assessments/assessment-assignments.service.ts:82` |
| GET | `/admin/assessments/:id/attempts` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'view'` | `Param 'id' → string`, `Query 'search' → string` | 200 mặc định · `{ assessment, items }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/assessments/assessments.controller.ts:117`<br>`service.listLearnerAttempts` `backend/src/admin/assessments/assessments.service.ts:295` |
| POST | `/admin/assessments/:id/attempt-grants` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'` | `Param 'id' → string`, `Body → GrantAssessmentAttemptsDto` | 201 mặc định · `{ id, assessmentId, userId, additionalAttemptsGranted, attemptCount, maxAttempts, remainingAttempts, lastReason, lastGrantedAt }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/assessments.service.ts:442`<br>404 `backend/src/admin/assessments/assessments.service.ts:451` | `backend/src/admin/assessments/assessments.controller.ts:122`<br>`service.grantAdditionalAttempts` `backend/src/admin/assessments/assessments.service.ts:434` |

#### QuestionsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/questions` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'view'` | `Query → QuestionsQueryDto` | 200 mặc định · `{ items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/assessments/questions.controller.ts:40`<br>`service.list` `backend/src/admin/assessments/questions.service.ts:34` |
| POST | `/admin/questions` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'create'` | `Body → CreateQuestionDto` | 201 mặc định · `{ options, correctIndices, tags, assessmentCount, id, createdAt, updatedAt, type, createdById, prompt, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/questions.controller.ts:45`<br>`service.create` `backend/src/admin/assessments/questions.service.ts:58` |
| PATCH | `/admin/questions/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'` | `Param 'id' → string`, `Body → UpdateQuestionDto` | 200 mặc định · `{ options, correctIndices, tags, assessmentCount, id, createdAt, updatedAt, type, createdById, prompt, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/questions.controller.ts:50`<br>`service.update` `backend/src/admin/assessments/questions.service.ts:70` |
| DELETE | `/admin/questions/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'delete'` | `Param 'id' → string`, `Query 'force' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/questions.controller.ts:55`<br>`service.remove` `backend/src/admin/assessments/questions.service.ts:101` |
| GET | `/admin/questions/import-template` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'view'` | `Query 'locale' → string \\| undefined` | Response tự ghi, xem header/file/stream tại handler | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/assessments/questions.controller.ts:60`<br>`importer.templateXlsx` `backend/src/admin/assessments/question-import.service.ts:258` |
| POST | `/admin/questions/import/preview` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'create'` | `Body → ImportQuestionsDto` | 201 mặc định · `{ totalRows, validCount, errorCount, duplicateCount, rows }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/question-import.service.ts:555` | `backend/src/admin/assessments/questions.controller.ts:71`<br>`importer.preview` `backend/src/admin/assessments/question-import.service.ts:471` |
| POST | `/admin/questions/import/preview-file` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'create'` | `multipart:file → StorageFile` | 201 mặc định · `{ totalRows, validCount, errorCount, duplicateCount, rows }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/question-import.service.ts:555` | `backend/src/admin/assessments/questions.controller.ts:76`<br>`importer.previewFile` `backend/src/admin/assessments/question-import.service.ts:475` |
| POST | `/admin/questions/import/commit` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'create'` | `Body → ImportQuestionsDto` | 201 mặc định · `{ imported, skippedDuplicates, failed }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/question-import.service.ts:555`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/questions.controller.ts:86`<br>`importer.commit` `backend/src/admin/assessments/question-import.service.ts:479` |
| POST | `/admin/questions/import/commit-file` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'create'` | `multipart:file → StorageFile`, `Body 'skipDuplicates' → string` | 201 mặc định · `{ imported, skippedDuplicates, failed }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assessments/question-import.service.ts:466`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assessments/questions.controller.ts:91`<br>`importer.commitFile` `backend/src/admin/assessments/question-import.service.ts:484` |
| POST | `/admin/questions/ai-generate` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'create'` | `Body → GenerateQuestionsDto` | 201 mặc định · `{ questions, usage }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82`<br>502 `backend/src/ai/ai-json.service.ts:80`<br>503 `backend/src/ai/ai-json.service.ts:26` | `backend/src/admin/assessments/questions.controller.ts:109`<br>`service.generate` `backend/src/admin/assessments/questions.service.ts:128` |

#### AssignmentsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/course-assignments/options` | `JwtAuthGuard`, `PermissionsGuard`, `'course_assignment', 'view'` | `Query → AssignmentOptionsQueryDto` | 200 mặc định · `{ courses, orgUnits, roles, users } / { programs, orgUnits, roles, users }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/assignments/assignments.controller.ts:25`<br>`service.options` `backend/src/admin/assignments/assignments.service.ts:23` |
| GET | `/admin/course-assignments` | `JwtAuthGuard`, `PermissionsGuard`, `'course_assignment', 'view'` | `Query → AssignmentsQueryDto` | 200 mặc định · `{ items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/assignments/assignments.controller.ts:30`<br>`service.list` `backend/src/admin/assignments/assignments.service.ts:173` |
| POST | `/admin/course-assignments` | `JwtAuthGuard`, `PermissionsGuard`, `'course_assignment', 'create'` | `Body → CreateAssignmentDto` | 201 mặc định · `{ rules, createdCount, matchedUserCount, enrolledCount, rule }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assignments/assignments.service.ts:235`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assignments/assignments.controller.ts:35`<br>`service.create` `backend/src/admin/assignments/assignments.service.ts:229` |
| DELETE | `/admin/course-assignments/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'course_assignment', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assignments/enrollment-targets.service.ts:83`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assignments/assignments.controller.ts:41`<br>`service.remove` `backend/src/admin/assignments/assignments.service.ts:293` |

#### EnrollmentRequestsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/enrollment-requests` | `JwtAuthGuard`, `PermissionsGuard`, `'course_assignment', 'view'` | `Query → RequestsQueryDto` | 200 mặc định · `{ items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/assignments/enrollment-requests.controller.ts:20`<br>`service.list` `backend/src/admin/assignments/enrollment-requests.service.ts:25` |
| POST | `/admin/enrollment-requests/:id/approve` | `JwtAuthGuard`, `PermissionsGuard`, `'course_assignment', 'update'` | `Param 'id' → string`, `Body → ReviewRequestDto` | 201 mặc định · `{ user, course, program, reviewer, id, createdAt, updatedAt, userId, status, courseId, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assignments/enrollment-targets.service.ts:83`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assignments/enrollment-requests.controller.ts:25`<br>`service.review` `backend/src/admin/assignments/enrollment-requests.service.ts:79` |
| POST | `/admin/enrollment-requests/:id/reject` | `JwtAuthGuard`, `PermissionsGuard`, `'course_assignment', 'update'` | `Param 'id' → string`, `Body → ReviewRequestDto` | 201 mặc định · `{ user, course, program, reviewer, id, createdAt, updatedAt, userId, status, courseId, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/assignments/enrollment-targets.service.ts:83`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/assignments/enrollment-requests.controller.ts:30`<br>`service.review` `backend/src/admin/assignments/enrollment-requests.service.ts:79` |

#### CertificatesAdminTemplatesController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/certificates/templates` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'view'` | — | 200 mặc định · `Danh sách { id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / Danh sách { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/certificates/certificate-templates.controller.ts:26`<br>`service.list` `backend/src/admin/certificates/templates.service.ts:28` |
| POST | `/admin/certificates/templates` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Body → CertificateTemplateDto` | 201 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificate-templates.controller.ts:29`<br>`service.create` `backend/src/admin/certificates/templates.service.ts:45` |
| PATCH | `/admin/certificates/templates/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string`, `Body → UpdateCertificateTemplateDto` | 200 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificate-templates.controller.ts:34`<br>`service.update` `backend/src/admin/certificates/templates.service.ts:70` |
| PATCH | `/admin/certificates/templates/:id/set-default` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificate-templates.controller.ts:40`<br>`service.setDefault` `backend/src/admin/certificates/templates.service.ts:106` |
| PATCH | `/admin/certificates/templates/:id/archive` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificate-templates.controller.ts:45`<br>`service.archive` `backend/src/admin/certificates/templates.service.ts:131` |
| DELETE | `/admin/certificates/templates/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificate-templates.controller.ts:50`<br>`service.remove` `backend/src/admin/certificates/templates.service.ts:146` |

#### CertificatesAdminController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/certificates/settings` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'view'` | — | 200 mặc định · `{ autoIssueCertificates }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/certificates/certificates-admin.controller.ts:30`<br>`settings.get` `backend/src/admin/settings/site-settings.service.ts:11` |
| PATCH | `/admin/certificates/settings` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Body → CertificateSettingsDto` | 200 mặc định · `{ autoIssueCertificates }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificates-admin.controller.ts:37`<br>`settings.update` `backend/src/admin/settings/site-settings.service.ts:23` |
| GET | `/admin/certificates/approvals` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'view'` | `Query → ApprovalsQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/certificates/certificates-admin.controller.ts:45`<br>`service.list` `backend/src/admin/certificates/certificates-admin.service.ts:39` |
| GET | `/admin/certificates/approvals/:id/preview` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'view'` | `Param 'id' → string` | 200 mặc định · `{ template, approvalStatus, values }` | 401<br>403 theo guard/phạm vi<br>403 `backend/src/admin/certificates/certificates-admin.service.ts:242`<br>404 `backend/src/admin/certificates/certificates-admin.service.ts:136` | `backend/src/admin/certificates/certificates-admin.controller.ts:50`<br>`service.preview` `backend/src/admin/certificates/certificates-admin.service.ts:122` |
| POST | `/admin/certificates/approvals/:id/approve` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string`, `Body → ReviewCertificateDto` | 201 mặc định · `{ id, createdAt, userId, organizationId, courseId, expiresAt, reviewedAt, reviewNote, approvalStatus, approvedById, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/admin/certificates/certificates-admin.service.ts:184`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificates-admin.controller.ts:55`<br>`service.review` `backend/src/admin/certificates/certificates-admin.service.ts:169` |
| POST | `/admin/certificates/approvals/:id/reject` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string`, `Body → ReviewCertificateDto` | 201 mặc định · `{ id, createdAt, userId, organizationId, courseId, expiresAt, reviewedAt, reviewNote, approvalStatus, approvedById, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/admin/certificates/certificates-admin.service.ts:184`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/certificates-admin.controller.ts:64`<br>`service.review` `backend/src/admin/certificates/certificates-admin.service.ts:169` |

#### SurveysAdminTemplatesController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/surveys/templates` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'view'` | — | 200 mặc định · `Danh sách { id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / Danh sách { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/certificates/survey-templates.controller.ts:23`<br>`service.list` `backend/src/admin/certificates/templates.service.ts:28` |
| POST | `/admin/surveys/templates` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Body → SurveyTemplateDto` | 201 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/survey-templates.controller.ts:26`<br>`service.create` `backend/src/admin/certificates/templates.service.ts:45` |
| PATCH | `/admin/surveys/templates/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string`, `Body → UpdateSurveyTemplateDto` | 200 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/survey-templates.controller.ts:31`<br>`service.update` `backend/src/admin/certificates/templates.service.ts:70` |
| PATCH | `/admin/surveys/templates/:id/set-default` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/survey-templates.controller.ts:37`<br>`service.setDefault` `backend/src/admin/certificates/templates.service.ts:106` |
| PATCH | `/admin/surveys/templates/:id/archive` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'create'` | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, nameI18n, isDefault, status, backgroundUrl, configJson } / { id, createdAt, updatedAt, nameI18n, isDefault, status, questionsJson }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/survey-templates.controller.ts:42`<br>`service.archive` `backend/src/admin/certificates/templates.service.ts:131` |
| DELETE | `/admin/surveys/templates/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'certificate', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/certificates/survey-templates.controller.ts:47`<br>`service.remove` `backend/src/admin/certificates/templates.service.ts:146` |

#### AiWizardController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/courses/ai-wizard/status` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | — | 200 mặc định · `{ configured, model }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/courses/ai-wizard.controller.ts:17`<br>`service.status` `backend/src/ai/ai-course-wizard.service.ts:34` |
| POST | `/admin/courses/ai-wizard/outline` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | `Body → WizardOutlineDto` | 201 mặc định · `{ outline, usage }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/media/media-files.service.ts:176`<br>404 `backend/src/ai/ai-course-wizard.service.ts:44`<br>502 `backend/src/ai/ai-json.service.ts:80`<br>503 `backend/src/ai/ai-json.service.ts:26` | `backend/src/admin/courses/ai-wizard.controller.ts:20`<br>`service.outline` `backend/src/ai/ai-course-wizard.service.ts:37` |
| POST | `/admin/courses/ai-wizard/generate-content` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | `Body → WizardContentDto` | 201 mặc định · `{ chapters, usage }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>502 `backend/src/ai/ai-json.service.ts:80`<br>503 `backend/src/ai/ai-json.service.ts:39` | `backend/src/admin/courses/ai-wizard.controller.ts:23`<br>`service.content` `backend/src/ai/ai-course-wizard.service.ts:105` |
| POST | `/admin/courses/ai-wizard/generate-quiz` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | `Body → WizardQuizDto` | 201 mặc định · `{ questions, usage }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/ai/ai-course-wizard.service.ts:158`<br>502 `backend/src/ai/ai-json.service.ts:80`<br>503 `backend/src/ai/ai-json.service.ts:39` | `backend/src/admin/courses/ai-wizard.controller.ts:26`<br>`service.quiz` `backend/src/ai/ai-course-wizard.service.ts:128` |
| POST | `/admin/courses/ai-wizard/finalize` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | `Body → WizardFinalizeDto` | 201 mặc định · `{ id, title, status, chapterCount, questionCount }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/ai/ai-course-wizard.service.ts:158`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/ai-wizard.controller.ts:29`<br>`service.finalize` `backend/src/ai/ai-course-wizard.service.ts:160` |

#### CourseBuilderController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| PUT | `/admin/courses/learner-order` | `JwtAuthGuard`, `PermissionsGuard`, xem interceptor trong mục 3 | `Body → OrderedIdsDto` | 200 mặc định · `{ orderedIds }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:49`<br>`service.learnerOrder` `backend/src/admin/courses/course-builder.service.ts:73` |
| POST | `/admin/courses/:id/chapters` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → CreateChapterDto` | 201 mặc định · `{ id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, glossaryJson, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/courses/course-builder.service.ts:117`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:53`<br>`service.create` `backend/src/admin/courses/course-builder.service.ts:138` |
| PATCH | `/admin/courses/:id/chapters/:chapterId` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'chapterId' → string`, `Body → UpdateChapterDto` | 200 mặc định · `{ id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, glossaryJson, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/courses/course-builder.service.ts:117`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:58`<br>`service.update` `backend/src/admin/courses/course-builder.service.ts:161` |
| DELETE | `/admin/courses/:id/chapters/:chapterId` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'chapterId' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:67`<br>`service.remove` `backend/src/admin/courses/course-builder.service.ts:185` |
| PUT | `/admin/courses/:id/chapters/reorder` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → OrderedIdsDto` | 200 mặc định · `{ orderedIds }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/courses/course-builder.service.ts:207`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:72`<br>`service.reorder` `backend/src/admin/courses/course-builder.service.ts:196` |
| GET | `/admin/courses/:id/chapters/import/template` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Query 'locale' → string \\| undefined` | Response tự ghi tại handler | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/courses/course-builder.controller.ts:77`<br>`chapterImport.template` `backend/src/admin/courses/chapter-import.service.ts:240` |
| POST | `/admin/courses/:id/chapters/import/folders` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string` | 201 mặc định · `CourseMediaFoldersResult` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:91`<br>`chapterImport.ensureCourseMediaFolders` `backend/src/admin/courses/chapter-import.service.ts:402` |
| POST | `/admin/courses/:id/chapters/import/preview` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `multipart:file → StorageFile` | 201 mặc định · `ChapterImportPreviewResult` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/courses/chapter-import.service.ts:412`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:96`<br>`chapterImport.preview` `backend/src/admin/courses/chapter-import.service.ts:606` |
| POST | `/admin/courses/:id/chapters/import/commit` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `multipart:file → StorageFile` | 201 mặc định · `{ createdCount, chapters }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/courses/chapter-import.service.ts:412`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:106`<br>`chapterImport.commit` `backend/src/admin/courses/chapter-import.service.ts:610` |
| POST | `/admin/courses/:id/analyze-content` | `JwtAuthGuard`, `PermissionsGuard`, `course:update` | Param id | 201 · `{ analyzedCount, estimatedTokens, estimatedPoints }` | 401/403/404 | `backend/src/admin/courses/course-builder.controller.ts:121` |
| POST | `/admin/courses/:id/vectorize` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string` | 201 · alias tương thích của analyze-content · `{ vectorizedCount, totalTokens, points }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:121`<br>`backend/src/admin/courses/course-builder.service.ts:213` |
| GET | `/admin/courses/:id/ai-usage` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ totalTokens, totalPoints, byFeature, logs }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/courses/course-builder.controller.ts:128`<br>`service.usage` `backend/src/admin/courses/course-builder.service.ts:248` |
| GET | `/admin/courses/:id/reviews` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Query → AdminCourseReviewsQueryDto` | 200 mặc định · `{ summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/courses/course-builder.controller.ts:134`<br>`reviews.getAdminCourseReviews` `backend/src/learner/course-review.service.ts:145` |
| GET | `/admin/courses/:id/survey-responses` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Query → AdminCourseSurveyQueryDto` | 200 mặc định · `{ attachedTemplate, summary, questionStats, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/courses/course-builder.controller.ts:143`<br>`surveys.getAdminCourseSurveyReport` `backend/src/learner/course-survey.service.ts:438` |
| GET | `/admin/courses/:id/assessment-links` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'view'`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ links, counts }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/courses/course-builder.controller.ts:152`<br>`service.assessmentLinks` `backend/src/admin/courses/course-builder.service.ts:274` |
| PUT | `/admin/courses/:id/assessment-links/reorder` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → AssessmentLinksReorderDto` | 200 mặc định · `{ orderedLinkIds }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/courses/course-builder.service.ts:350`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:158`<br>`service.reorderAssessmentLinks` `backend/src/admin/courses/course-builder.service.ts:342` |
| PATCH | `/admin/courses/:id/assessment-links/:linkId` | `JwtAuthGuard`, `PermissionsGuard`, `'quiz', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'linkId' → string`, `Body → UpdateAssessmentLinkDto` | 200 mặc định · `{ id, requiredForCompletion }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/courses/course-builder.controller.ts:167`<br>`service.updateAssessmentLink` `backend/src/admin/courses/course-builder.service.ts:384` |

#### OfflineSessionsAdminController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| PUT | `/admin/courses/:courseId/sessions/reorder` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Body → ReorderOfflineSessionsDto` | 200 mặc định · `{ orderedIds }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/offline-sessions.service.ts:172`<br>404 `backend/src/attendance/offline-sessions.service.ts:170`<br>409 `backend/src/attendance/offline-sessions.service.ts:188` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:45`<br>`sessions.reorder` `backend/src/attendance/offline-sessions.service.ts:174` |
| GET | `/admin/courses/:courseId/sessions/:sessionId/qr` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string` | 200 mặc định · `{ token, phase, expiresAt, refreshAfterSeconds, scanUrl }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/team-center/team-attendance.service.ts:154`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:53`<br>`attendance.qr` `backend/src/team-center/team-attendance.service.ts:140` |
| GET | `/admin/courses/:courseId/sessions/:sessionId/roster` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `Query → AttendanceRosterQuery` | 200 mặc định · `{ summary, sessionMeta, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:63`<br>`attendance.roster` `backend/src/team-center/team-attendance.service.ts:217` |
| GET | `/admin/courses/:courseId/sessions/:sessionId/attendance-sheet` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string` | 200 mặc định · `{ summary, sessionMeta, items, pagination }` | 401<br>403 theo guard/phạm vi<br>403 `backend/src/attendance/attendance-access.service.ts:41`<br>404 `backend/src/attendance/attendance-access.service.ts:38` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:73`<br>`attendance.sheet` `backend/src/team-center/team-attendance.service.ts:286` |
| PATCH | `/admin/courses/:courseId/sessions/:sessionId/roster/:userId` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `Param 'userId' → string`, `Body → ManualAttendanceDto` | 200 mặc định · `{ id, status }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:334` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:83`<br>`attendance.manual` `backend/src/team-center/team-attendance.service.ts:312` |
| PATCH | `/admin/courses/:courseId/sessions/:sessionId/roster/:userId/cancel` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `Param 'userId' → string`, `Body → CancelAttendanceDto` | 200 mặc định · `{ id, status }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:407` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:94`<br>`attendance.cancel` `backend/src/team-center/team-attendance.service.ts:390` |
| POST | `/admin/courses/:courseId/sessions/:sessionId/start-checkin` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/team-center/team-attendance.service.ts:99`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:103` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:105`<br>`attendance.transition` `backend/src/team-center/team-attendance.service.ts:81` |
| POST | `/admin/courses/:courseId/sessions/:sessionId/start-checkout` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/team-center/team-attendance.service.ts:99`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:103` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:119`<br>`attendance.transition` `backend/src/team-center/team-attendance.service.ts:81` |
| POST | `/admin/courses/:courseId/sessions/:sessionId/close` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/team-center/team-attendance.service.ts:99`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:103` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:133`<br>`attendance.transition` `backend/src/team-center/team-attendance.service.ts:81` |
| POST | `/admin/courses/:courseId/sessions/:sessionId/proctor-signature` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `multipart:file → StorageFile` | 201 mặc định · `{ signed }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/attendance-signatures.service.ts:28`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:185` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:142`<br>`attendance.sign` `backend/src/team-center/team-attendance.service.ts:168` |
| GET | `/admin/courses/:courseId/sessions/:sessionId/roster/:userId/signature` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `Param 'userId' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>403 theo guard/phạm vi<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:156`<br>`attendance.learnerSignature` `backend/src/team-center/team-attendance.service.ts:295` |
| GET | `/admin/courses/:courseId/sessions/:sessionId/proctor-signature` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>403 theo guard/phạm vi<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:180`<br>`sessions.signature` `backend/src/attendance/offline-sessions.service.ts:31` |
| GET | `/admin/courses/:courseId/sessions/options` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'courseId' → string` | 200 mặc định · `{ permissions, users, units }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/offline-sessions.service.ts:91`<br>404 `backend/src/attendance/offline-sessions.service.ts:89` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:197`<br>`sessions.options` `backend/src/attendance/offline-sessions.service.ts:40` |
| GET | `/admin/courses/:courseId/sessions` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'`, xem interceptor trong mục 3 | `Param 'courseId' → string` | 200 mặc định · `Danh sách { serverNow, registeredCount, remainingSeats, myStatus, course, checkedInCount, checkedOutCount, presentCount, absentCount, canStartCheckIn, … }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/offline-sessions.service.ts:91`<br>403 `backend/src/attendance/attendance-access.service.ts:88`<br>404 `backend/src/attendance/offline-sessions.service.ts:89` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:202`<br>`sessions.list` `backend/src/attendance/offline-sessions.service.ts:94` |
| POST | `/admin/courses/:courseId/sessions` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Body → CreateOfflineSessionDto` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/offline-sessions.service.ts:91`<br>403 `backend/src/attendance/attendance-access.service.ts:88`<br>404 `backend/src/attendance/offline-sessions.service.ts:89` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:207`<br>`sessions.create` `backend/src/attendance/offline-sessions.service.ts:197` |
| PATCH | `/admin/courses/:courseId/sessions/:sessionId` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `Body → UpdateOfflineSessionDto` | 200 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/offline-sessions.service.ts:162`<br>403 `backend/src/attendance/attendance-access.service.ts:88`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/attendance/offline-sessions.service.ts:228` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:216`<br>`sessions.update` `backend/src/attendance/offline-sessions.service.ts:222` |
| DELETE | `/admin/courses/:courseId/sessions/:sessionId` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'delete'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string` | 200 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … } / { deleted }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/offline-sessions.service.ts:172`<br>404 `backend/src/attendance/offline-sessions.service.ts:170`<br>409 `backend/src/attendance/offline-sessions.service.ts:255` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:225`<br>`sessions.remove` `backend/src/attendance/offline-sessions.service.ts:244` |
| POST | `/admin/courses/:courseId/sessions/:sessionId/roster` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `Body → SessionRosterDto` | 201 mặc định · `{ registeredCount, addedCount, alreadyRegisteredCount }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/attendance/offline-sessions.service.ts:394`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/attendance/offline-sessions.service.ts:291` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:230`<br>`sessions.roster` `backend/src/attendance/offline-sessions.service.ts:355` |
| DELETE | `/admin/courses/:courseId/sessions/:sessionId/roster/:userId` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Param 'sessionId' → string`, `Param 'userId' → string` | 200 mặc định · `{ removed }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/attendance/offline-sessions.service.ts:407` | `backend/src/admin/courses/offline-sessions-admin.controller.ts:239`<br>`sessions.unassign` `backend/src/attendance/offline-sessions.service.ts:401` |

#### AdminLogsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/email-logs` | `JwtAuthGuard`, `PermissionsGuard`, `'email_log', 'view'` | `Query → EmailLogsQueryDto` | 200 mặc định · `{ summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/logs/admin-logs.service.ts:27` | `backend/src/admin/logs/admin-logs.controller.ts:20`<br>`service.list` `backend/src/admin/logs/admin-logs.service.ts:48` |
| GET | `/admin/email-logs/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'email_log', 'view'` | `Query → EmailLogsQueryDto` | 200 mặc định · `string` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/logs/admin-logs.service.ts:27` | `backend/src/admin/logs/admin-logs.controller.ts:23`<br>`service.exportCsv` `backend/src/admin/logs/admin-logs.service.ts:80` |
| POST | `/admin/email-logs/:id/retry` | `JwtAuthGuard`, `PermissionsGuard`, `'email_log', 'view'` | `Param 'id' → string` | 201 mặc định · `{ id, createdAt, userId, organizationId, attempts, cycleId, smtpResponse, deliveryStatus, recipient, kind, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/logs/admin-logs.controller.ts:29`<br>`service.retry` `backend/src/admin/logs/admin-logs.service.ts:96` |

#### MediaAssetsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/media/assets/:id` | Không có guard khai báo | `Param 'id', ParseUUIDPipe → string` | Tệp local hoặc 302 sang URL ký | 400 nếu validation áp dụng<br>400 `backend/src/media-storage/media-storage.service.ts:171`<br>404 `backend/src/admin/media/media.service.ts:36`<br>503 `backend/src/media-storage/media-storage.service.ts:63` | `backend/src/admin/media/media-assets.controller.ts:13`<br>`media.get` `backend/src/admin/media/media.service.ts:34`<br>`files.signedUrl` `backend/src/admin/media/media-files.service.ts:151` |

#### MediaController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/media` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'view'` | `Query → MediaQueryDto` | 200 mặc định · `{ breadcrumbs, currentFolder, folders, assets, storageSummary }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/media/media-folders.service.ts:16` | `backend/src/admin/media/media.controller.ts:39`<br>`service.list` `backend/src/admin/media/media.service.ts:132` |
| POST | `/admin/media/folders` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'create'` | `Body → CreateFolderDto` | 201 mặc định · `{ id, createdAt, updatedAt, name, parentId, isLocked }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/media/media-folders.service.ts:24`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/media/media.controller.ts:44`<br>`folders.create` `backend/src/admin/media/media-folders.service.ts:29` |
| PATCH | `/admin/media/folders/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'update'` | `Param 'id', ParseUUIDPipe → string`, `Body → UpdateFolderDto` | 200 mặc định · `{ id, createdAt, updatedAt, name, parentId, isLocked }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/media/media-folders.service.ts:24`<br>403 `backend/src/admin/media/media-folders.service.ts:41`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/media/media.controller.ts:49`<br>`folders.update` `backend/src/admin/media/media-folders.service.ts:37` |
| DELETE | `/admin/media/folders/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'delete'` | `Param 'id', ParseUUIDPipe → string` | 200 mặc định · `{ deleted, id }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/media/media.controller.ts:55`<br>`folders.remove` `backend/src/admin/media/media-folders.service.ts:46` |
| POST | `/admin/media/upload` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'create'` | `multipart:file → StorageFile`, `Body → UploadMediaDto` | 201 mặc định · `{ sizeBytes, url, inUse, id, createdAt, updatedAt, createdById, folderId, originalName, storageDriver, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/media-storage/media-storage.service.ts:97`<br>404 `backend/src/admin/media/media-folders.service.ts:16`<br>409 `backend/src/rbac/rbac.service.ts:82`<br>503 `backend/src/media-storage/media-storage.service.ts:118` | `backend/src/admin/media/media.controller.ts:60`<br>`service.upload` `backend/src/admin/media/media.service.ts:204` |
| POST | `/admin/media/assets/move` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'update'` | `Body → TransferAssetsDto` | 201 mặc định · `{ moved, assetIds, targetFolderId }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/media/media.controller.ts:74`<br>`service.move` `backend/src/admin/media/media.service.ts:229` |
| POST | `/admin/media/assets/copy` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'create'` | `Body → TransferAssetsDto` | 201 mặc định · `{ items }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/media/media-files.service.ts:65`<br>404 `backend/src/admin/media/media-folders.service.ts:16`<br>409 `backend/src/rbac/rbac.service.ts:82`<br>503 `backend/src/media-storage/media-storage.service.ts:165` | `backend/src/admin/media/media.controller.ts:79`<br>`service.copy` `backend/src/admin/media/media.service.ts:248` |
| DELETE | `/admin/media/assets/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'media', 'delete'` | `Param 'id', ParseUUIDPipe → string` | 200 mặc định · `{ deleted, id }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/media/media-files.service.ts:144`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82`<br>503 `backend/src/media-storage/media-storage.service.ts:129` | `backend/src/admin/media/media.controller.ts:85`<br>`service.remove` `backend/src/admin/media/media.service.ts:292` |

#### OrgUnitsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/org-units/:id/members` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'view'` | `Param 'id' → string` | 200 mặc định · `{ orgUnitId, mbtiEnabled, mbtiSummary, members }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:33`<br>`service.members` `backend/src/admin/org-units/org-units.service.ts:86` |
| POST | `/admin/org-units/transfers` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'update'` | `Body → CreateOrgUnitTransferDto` | 201 mặc định · `{ id, createdAt, updatedAt, userId, status, note, createdById, fromOrgUnitId, toOrgUnitId, startDate, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/org-units/org-unit-transfer.service.ts:101`<br>403 `backend/src/admin/org-units/org-unit-transfer.service.ts:114`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:38`<br>`transfers.create` `backend/src/admin/org-units/org-unit-transfer.service.ts:92` |
| GET | `/admin/org-units` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'view'` | `Query → UsersQueryDto` | 200 mặc định · `{ tree, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:44`<br>`service.list` `backend/src/admin/org-units/org-units.service.ts:32` |
| POST | `/admin/org-units/import` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'create'` | `Body → ImportDto` | 201 mặc định · `{ results, succeeded, failed }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/org-units/org-units.service.ts:257`<br>403 `backend/src/admin/org-units/org-units.service.ts:265`<br>404 `backend/src/rbac/rbac.service.ts:49`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:49`<br>`service.import` `backend/src/admin/org-units/org-units.service.ts:240` |
| POST | `/admin/org-units` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'create'` | `Body → CreateOrgUnitDto` | 201 mặc định · `{ id, createdAt, updatedAt, phone, active, code, nameI18n, type, parentId, address, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/org-units/org-units.service.ts:166`<br>403 `backend/src/admin/org-units/org-units.service.ts:175`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:55`<br>`service.create` `backend/src/admin/org-units/org-units.service.ts:165` |
| PATCH | `/admin/org-units/:id/reorder` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'update'` | `Param 'id' → string`, `Body → ReorderOrgUnitDto` | 200 mặc định · `{ id, createdAt, updatedAt, phone, active, code, nameI18n, type, parentId, address, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:61`<br>`service.reorder` `backend/src/admin/org-units/org-units.service.ts:210` |
| PATCH | `/admin/org-units/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'update'` | `Param 'id' → string`, `Body → UpdateOrgUnitDto` | 200 mặc định · `{ id, createdAt, updatedAt, phone, active, code, nameI18n, type, parentId, address, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/org-units/org-units.service.ts:158`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:67`<br>`service.update` `backend/src/admin/org-units/org-units.service.ts:199` |
| DELETE | `/admin/org-units/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'org_unit', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, phone, active, code, nameI18n, type, parentId, address, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/org-units/org-units.controller.ts:73`<br>`service.remove` `backend/src/admin/org-units/org-units.service.ts:229` |

#### AdminOverviewController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/overview/summary` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → OverviewQueryDto` | 200 mặc định · `OverviewSummary` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/overview/admin-overview.controller.ts:24`<br>`service.summary` `backend/src/admin/overview/admin-overview.service.ts:104` |
| GET | `/admin/overview/reports/progress` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:28`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/progress/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:31`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/assessments` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:37`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/assessments/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:40`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/units` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:46`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/units/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:49`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/repeat-views` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:55`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/repeat-views/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:58`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/satisfaction` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:64`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |
| GET | `/admin/overview/reports/satisfaction/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'dashboard', 'view'` | `Query → ReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/admin/overview/admin-overview.controller.ts:67`<br>`reports.report` `backend/src/admin/overview/report-data.service.ts:95` |

#### ProgramsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/programs/course-options` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'` | — | 200 mặc định · `Danh sách { tags, id, code, status, title }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/programs/programs.controller.ts:27`<br>`service.courseOptions` `backend/src/admin/programs/programs.service.ts:115` |
| PATCH | `/admin/programs/reorder` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'` | `Body → ProgramReorderDto` | 200 mặc định · `{ orderedIds }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/programs/programs.service.ts:157`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/programs/programs.controller.ts:30`<br>`service.reorder` `backend/src/admin/programs/programs.service.ts:154` |
| GET | `/admin/programs` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'` | `Query → ProgramsQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/programs/programs.controller.ts:35`<br>`service.list` `backend/src/admin/programs/programs.service.ts:44` |
| GET | `/admin/programs/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'view'` | `Param 'id' → string` | 200 mặc định · `{ courses, _count, id, createdAt, updatedAt, code, enrollmentMode, certificateTemplateId, status, title, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/programs/programs.service.ts:220` | `backend/src/admin/programs/programs.controller.ts:40`<br>`service.get` `backend/src/admin/programs/programs.service.ts:215` |
| POST | `/admin/programs` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'` | `Body → CreateProgramDto` | 201 mặc định · `{ courses, _count, id, createdAt, updatedAt, code, enrollmentMode, certificateTemplateId, status, title, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/programs/programs.service.ts:235`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/programs/programs.controller.ts:45`<br>`service.save` `backend/src/admin/programs/programs.service.ts:223` |
| PATCH | `/admin/programs/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'` | `Param 'id' → string`, `Body → UpdateProgramDto` | 200 mặc định · `{ courses, _count, id, createdAt, updatedAt, code, enrollmentMode, certificateTemplateId, status, title, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/programs/programs.service.ts:235`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/programs/programs.controller.ts:50`<br>`service.save` `backend/src/admin/programs/programs.service.ts:223` |
| PATCH | `/admin/programs/:id/pin` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'update'` | `Param 'id' → string`, `Body → ProgramPinDto` | 200 mặc định · `{ id, createdAt, updatedAt, code, enrollmentMode, certificateTemplateId, status, title, description, pinned, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/programs/programs.controller.ts:56`<br>`service.pin` `backend/src/admin/programs/programs.service.ts:139` |
| POST | `/admin/programs/:id/duplicate` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'create'` | `Param 'id' → string` | 201 mặc định · `{ courses, _count, id, createdAt, updatedAt, code, enrollmentMode, certificateTemplateId, status, title, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/programs/programs.controller.ts:62`<br>`service.duplicate` `backend/src/admin/programs/programs.service.ts:178` |
| DELETE | `/admin/programs/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'course', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ deleted }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/programs/programs.controller.ts:67`<br>`service.remove` `backend/src/admin/programs/programs.service.ts:294` |

#### RolesController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/roles` | `JwtAuthGuard`, `PermissionsGuard`, `'role', 'view'` | — | 200 mặc định · `{ items, modules }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/roles/roles.controller.ts:21`<br>`service.list` `backend/src/admin/roles/roles.service.ts:42` |
| GET | `/admin/roles/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'role', 'view'` | `Param 'id' → string` | 200 mặc định · `{ userCount, modules, level, id, createdAt, updatedAt, code, nameI18n, isSystemAdmin, isDefault, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/admin/roles/roles.service.ts:60` | `backend/src/admin/roles/roles.controller.ts:24`<br>`service.findOne` `backend/src/admin/roles/roles.service.ts:55` |
| POST | `/admin/roles` | `JwtAuthGuard`, `PermissionsGuard`, `'role', 'create'` | `Body → CreateRoleDto` | 201 mặc định · `{ level, id, createdAt, updatedAt, code, nameI18n, isSystemAdmin, isDefault, permissions }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/roles/roles.service.ts:70`<br>403 `backend/src/rbac/rbac.service.ts:60`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/roles/roles.controller.ts:29`<br>`service.create` `backend/src/admin/roles/roles.service.ts:93` |
| PATCH | `/admin/roles/reorder` | `JwtAuthGuard`, `PermissionsGuard`, `'role', 'update'` | `Body → ReorderRolesDto` | 200 mặc định · `{ orderedIds }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/roles/roles.service.ts:120`<br>403 `backend/src/rbac/rbac.service.ts:60`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/roles/roles.controller.ts:35`<br>`service.reorder` `backend/src/admin/roles/roles.service.ts:112` |
| PATCH | `/admin/roles/:id/set-default` | `JwtAuthGuard`, `PermissionsGuard`, `'role', 'update'` | `Param 'id' → string` | 200 mặc định · `{ level, id, createdAt, updatedAt, code, nameI18n, isSystemAdmin, isDefault, permissions }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/roles/roles.service.ts:138`<br>403 `backend/src/rbac/rbac.service.ts:60`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/roles/roles.controller.ts:41`<br>`service.setDefault` `backend/src/admin/roles/roles.service.ts:133` |
| PATCH | `/admin/roles/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'role', 'update'` | `Param 'id' → string`, `Body → UpdateRoleDto` | 200 mặc định · `{ level, id, createdAt, updatedAt, code, nameI18n, isSystemAdmin, isDefault, permissions }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/admin/roles/roles.service.ts:70`<br>403 `backend/src/admin/roles/roles.service.ts:106`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/roles/roles.controller.ts:47`<br>`service.update` `backend/src/admin/roles/roles.service.ts:100` |
| DELETE | `/admin/roles/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'role', 'delete'` | `Param 'id' → string` | 200 mặc định · `{ level, id, createdAt, updatedAt, code, nameI18n, isSystemAdmin, isDefault, permissions }` | 401<br>403 theo guard/phạm vi<br>403 `backend/src/rbac/rbac.service.ts:60`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/roles/roles.controller.ts:54`<br>`service.remove` `backend/src/admin/roles/roles.service.ts:149` |

#### NotificationSettingsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/notification-settings` | `JwtAuthGuard`, `PermissionsGuard`, `'notification_settings', 'view'` | — | 200 mặc định · `{ id, updatedAt, courseExpiring, certificateExpiring, announcementPublished, homeworkRejected, enrollmentPending, enrollmentApproved, enrollmentRejected, courseReminderDaysBefore, … }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/settings/notification-settings.controller.ts:23`<br>`service.get` `backend/src/admin/settings/notification-settings.service.ts:11` |
| PATCH | `/admin/notification-settings` | `JwtAuthGuard`, `PermissionsGuard`, `'notification_settings', 'update'` | `Body → NotificationSettingsDto` | 200 mặc định · `{ id, updatedAt, courseExpiring, certificateExpiring, announcementPublished, homeworkRejected, enrollmentPending, enrollmentApproved, enrollmentRejected, courseReminderDaysBefore, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/settings/notification-settings.controller.ts:26`<br>`service.update` `backend/src/admin/settings/notification-settings.service.ts:18` |

#### SiteSettingsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/settings` | `JwtAuthGuard`, `PermissionsGuard`, `'site_settings', 'view'` | — | 200 mặc định · `{ id, updatedAt, showLegacyOrganizationsNav, siteName, companySubdomain, showLogo, logoUrl, defaultCourseCoverUrl, defaultProgramCoverUrl, mbtiEnabled, … }` | 401<br>403 theo guard/phạm vi | `backend/src/admin/settings/site-settings.controller.ts:23`<br>`service.get` `backend/src/admin/settings/site-settings.service.ts:11` |
| PATCH | `/admin/settings` | `JwtAuthGuard`, `PermissionsGuard`, `'site_settings', 'update'` | `Body → SiteSettingsDto` | 200 mặc định · `{ id, updatedAt, showLegacyOrganizationsNav, siteName, companySubdomain, showLogo, logoUrl, defaultCourseCoverUrl, defaultProgramCoverUrl, mbtiEnabled, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/settings/site-settings.controller.ts:26`<br>`service.update` `backend/src/admin/settings/site-settings.service.ts:23` |
| POST | `/admin/settings/reset-defaults` | `JwtAuthGuard`, `PermissionsGuard`, `'site_settings', 'update'` | — | 201 mặc định · `{ id, updatedAt, showLegacyOrganizationsNav, siteName, companySubdomain, showLogo, logoUrl, defaultCourseCoverUrl, defaultProgramCoverUrl, mbtiEnabled, … }` | 401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/settings/site-settings.controller.ts:31`<br>`service.reset` `backend/src/admin/settings/site-settings.service.ts:32` |

#### PublicSiteSettingsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/site-settings/public` | Không có guard khai báo | — | 200 mặc định · `{ showLegacyOrganizationsNav, siteName, companySubdomain, showLogo, logoUrl, defaultCourseCoverUrl, defaultProgramCoverUrl, mbtiEnabled, myCoursesDefaultTab, videoIdleTimeoutSeconds, … }` | — | `backend/src/admin/settings/site-settings.controller.ts:41`<br>`service.publicSettings` `backend/src/admin/settings/site-settings.service.ts:18` |

#### TagsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/tags` | `JwtAuthGuard`, `PermissionsGuard`, `'tag', 'view'` | `Query → TagsQueryDto` | 200 mặc định · `{ items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/admin/tags/tags.controller.ts:22`<br>`service.list` `backend/src/admin/tags/tags.service.ts:32` |
| POST | `/admin/tags` | `JwtAuthGuard`, `PermissionsGuard`, `'tag', 'create'` | `Body → TagDto` | 201 mặc định · `{ id, createdAt, updatedAt, nameI18n, courseCount, questionCount }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/tags/tags.controller.ts:25`<br>`service.create` `backend/src/admin/tags/tags.service.ts:77` |
| PATCH | `/admin/tags/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'tag', 'update'` | `Param 'id', ParseUUIDPipe → string`, `Body → TagDto` | 200 mặc định · `{ id, createdAt, updatedAt, nameI18n, courseCount, questionCount }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/tags/tags.controller.ts:28`<br>`service.update` `backend/src/admin/tags/tags.service.ts:86` |
| DELETE | `/admin/tags/:id` | `JwtAuthGuard`, `PermissionsGuard`, `'tag', 'delete'` | `Param 'id', ParseUUIDPipe → string` | 200 mặc định · `{ deleted, id }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/admin/tags/tags.controller.ts:34`<br>`service.remove` `backend/src/admin/tags/tags.service.ts:100` |

#### AiController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/ai/study-coach` | `JwtAuthGuard` | `Body → StudyCoachDto` | 201 mặc định · `{ content, model, generationId, usage }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/ai/ai.service.ts:111`<br>502 lỗi provider<br>504 hết hạn provider<br>503 `backend/src/ai/ai.service.ts:42` | `backend/src/ai/ai.controller.ts:14`<br>`aiService.createStudyCoachResponse` `backend/src/ai/ai.service.ts:39` |

#### AppController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/auth/login` | `LocalAuthGuard` | — | 201 mặc định · `{ access_token, user }` | 401 | `backend/src/app.controller.ts:23`<br>`authService.login` `backend/src/auth/auth.service.ts:23` |
| POST | `/auth/register` | Không có guard khai báo | `Body → RegisterDto` | 201 mặc định · `User bỏ password` | 400 nếu validation áp dụng<br>409 trùng username/email | `backend/src/app.controller.ts:28`<br>`authService.register` `backend/src/auth/auth.service.ts:44` |
| GET | `/profile` | `JwtAuthGuard` | — | 200 mặc định · `req.user đã qua JwtStrategy` | 401 | `backend/src/app.controller.ts:34` |
| GET | `/` | Không có guard khai báo | — | 200 mặc định · `Chuỗi` | — | `backend/src/app.controller.ts:39`<br>`appService.getHello` `backend/src/app.service.ts:5` |
| GET | `/health` | Không có guard khai báo | — | 200 mặc định · `{ status }` | — | `backend/src/app.controller.ts:44` |

#### AuditController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/audit-logs` | `JwtAuthGuard`, `PermissionsGuard`, `'audit_log', 'view'` | `Query → AuditLogsQueryDto` | 200 mặc định · `{ items, pagination, distinctActions }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/audit/audit.controller.ts:17`<br>`auditService.query` `backend/src/audit/audit.service.ts:161` |
| GET | `/admin/audit-logs/export.csv` | `JwtAuthGuard`, `PermissionsGuard`, `'audit_log', 'view'` | `Query → AuditLogsQueryDto` | 200 mặc định · `string` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi | `backend/src/audit/audit.controller.ts:22`<br>`auditService.exportCsv` `backend/src/audit/audit.service.ts:195` |

#### CoursesController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/courses` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Body → any` | 201 mặc định · `{ author, id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, deliveryMode, enrollmentMode, … }` | 401 | `backend/src/courses/courses.controller.ts:24`<br>`coursesService.create` `backend/src/courses/courses.service.ts:18` |
| GET | `/courses` | Không có guard khai báo, xem interceptor trong mục 3 | — | 200 mặc định · `Danh sách { _count, courseTags, author, id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, … }` | — | `backend/src/courses/courses.controller.ts:29`<br>`coursesService.findAll` `backend/src/courses/courses.service.ts:44` |
| GET | `/courses/:id` | `OptionalJwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ assessmentLinks, lessons, _count, courseTags, author, homeworkAssignments, id, createdAt, updatedAt, code, … }` | — | `backend/src/courses/courses.controller.ts:35`<br>`coursesService.findOne` `backend/src/courses/courses.service.ts:76` |
| PATCH | `/courses/:id` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body gồm status hoặc isPublished và các trường legacy được phép` | 200 mặc định · `{ id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, deliveryMode, enrollmentMode, creationMethod, … }` | 401<br>400 `backend/src/courses/courses.service.ts:279` | `backend/src/courses/courses.controller.ts:41`<br>`coursesService.update` `backend/src/courses/courses.service.ts:277` |
| DELETE | `/courses/:id` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, deliveryMode, enrollmentMode, creationMethod, … }` | 401/403/404<br>409 khi còn phụ thuộc | `backend/src/courses/courses.controller.ts:47`<br>`coursesService.remove` `backend/src/courses/courses.service.ts:300` |

#### EnrollmentsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/enrollments` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Body → EnrollCourseDto` | 201 mặc định · `{ course, id, createdAt, updatedAt, userId, status, courseId, dueAt, progress, assignmentRuleId } / { pendingApproval, requestStatus, courseId }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/enrollments/enrollments.service.ts:42`<br>404 `backend/src/enrollments/enrollments.service.ts:38`<br>409 `backend/src/enrollments/enrollments.service.ts:29` | `backend/src/enrollments/enrollments.controller.ts:11`<br>`enrollmentsService.enroll` `backend/src/enrollments/enrollments.service.ts:18` |
| GET | `/enrollments/my-courses` | `JwtAuthGuard`, xem interceptor trong mục 3 | — | 200 mặc định · `Danh sách { course, id, createdAt, updatedAt, userId, status, courseId, dueAt, progress, assignmentRuleId, completedLessonCount }` | 401 | `backend/src/enrollments/enrollments.controller.ts:17`<br>`enrollmentsService.getUserEnrollments` `backend/src/enrollments/enrollments.service.ts:92` |
| PUT | `/enrollments/progress` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Body → UpdateProgressDto` | 200 mặc định · `{ id, createdAt, updatedAt, userId, status, courseId, dueAt, progress, assignmentRuleId }` | 400 nếu validation áp dụng<br>401<br>404 `backend/src/enrollments/enrollments.service.ts:117` | `backend/src/enrollments/enrollments.controller.ts:23`<br>`enrollmentsService.updateProgress` `backend/src/enrollments/enrollments.service.ts:108` |
| GET | `/enrollments/:courseId/certificate` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'courseId' → string` | 200 mặc định · `{ id, createdAt, userId, organizationId, courseId, expiresAt, reviewedAt, reviewNote, approvalStatus, approvedById, … }` | 401<br>404 `backend/src/enrollments/enrollments.service.ts:130` | `backend/src/enrollments/enrollments.controller.ts:36`<br>`enrollmentsService.certificate` `backend/src/enrollments/enrollments.service.ts:126` |
| DELETE | `/enrollments/:courseId` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'courseId' → string` | 200 mặc định · `{ id, createdAt, updatedAt, userId, status, courseId, dueAt, progress, assignmentRuleId }` | 401<br>404 `backend/src/enrollments/enrollments.service.ts:143` | `backend/src/enrollments/enrollments.controller.ts:40`<br>`enrollmentsService.unenroll` `backend/src/enrollments/enrollments.service.ts:134` |
| GET | `/enrollments/:courseId/status` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'courseId' → string` | 200 mặc định · `{ isEnrolled, enrollment, requestStatus }` | 401 | `backend/src/enrollments/enrollments.controller.ts:46`<br>`enrollmentsService.getEnrollmentStatus` `backend/src/enrollments/enrollments.service.ts:67` |

#### AdminHomeworkController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| PATCH | `/admin/courses/:id/homework` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → HomeworkDto` | 200 mặc định · `{ id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, deliveryMode, enrollmentMode, creationMethod, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/homework/homework.service.ts:954`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/homework/admin-homework.controller.ts:54`<br>`homework.updateLegacySettings` `backend/src/homework/homework.service.ts:2326` |
| GET | `/admin/courses/:id/homework/assignments` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'view'`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ items }` | 401<br>403 theo guard/phạm vi | `backend/src/homework/admin-homework.controller.ts:65`<br>`homework.listAssignments` `backend/src/homework/homework.service.ts:1092` |
| POST | `/admin/courses/:id/homework/assignments` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → CreateHomeworkAssignmentDto` | 201 mặc định · `{ id, createdAt, updatedAt, sortOrder, status, title, courseId, requiredForCompletion, sessionId, lessonId, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/homework/homework.service.ts:2114`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/homework/admin-homework.controller.ts:75`<br>`homework.createAssignment` `backend/src/homework/homework.service.ts:2106` |
| PATCH | `/admin/courses/:id/homework/assignments/:assignmentId` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'assignmentId' → string`, `Body → UpdateHomeworkAssignmentDto` | 200 mặc định · `{ id, createdAt, updatedAt, sortOrder, status, title, courseId, requiredForCompletion, sessionId, lessonId, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/homework/homework.service.ts:2182`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/homework/admin-homework.controller.ts:86`<br>`homework.updateAssignment` `backend/src/homework/homework.service.ts:2168` |
| POST | `/admin/courses/:id/homework/assignments/:assignmentId/archive` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'assignmentId' → string` | 201 mặc định · `{ id, createdAt, updatedAt, sortOrder, status, title, courseId, requiredForCompletion, sessionId, lessonId, … }` | 401<br>403 theo guard/phạm vi<br>400 `backend/src/homework/homework.service.ts:2304`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/homework/admin-homework.controller.ts:103`<br>`homework.archiveAssignment` `backend/src/homework/homework.service.ts:2295` |
| POST | `/admin/courses/:id/homework/assignments/:assignmentId/attachments` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'assignmentId' → string`, `multipart:file → StorageFile`, `Body → CreateHomeworkAttachmentDto` | 201 mặc định · `{ id, createdAt, originalName, mimeType, assignmentId, displayName, size }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>400 `backend/src/media-storage/media-storage.service.ts:97`<br>404 `backend/src/homework/homework.service.ts:759`<br>409 `backend/src/homework/homework.service.ts:769`<br>503 `backend/src/media-storage/media-storage.service.ts:118` | `backend/src/homework/admin-homework.controller.ts:114`<br>`homework.addAssignmentAttachment` `backend/src/homework/homework.service.ts:745` |
| DELETE | `/admin/courses/:id/homework/assignments/:assignmentId/attachments/:attachmentId` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'update'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'assignmentId' → string`, `Param 'attachmentId' → string`, `Body → DeleteHomeworkAttachmentDto` | 200 mặc định · `{ id, status }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/homework/admin-homework.controller.ts:138`<br>`homework.deleteAssignmentAttachment` `backend/src/homework/homework.service.ts:817` |
| GET | `/admin/courses/:id/homework/assignments/:assignmentId/attachments/:attachmentId/file` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'assignmentId' → string`, `Param 'attachmentId' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>400 `backend/src/media-storage/media-storage.service.ts:171`<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/rbac/rbac.service.ts:49`<br>503 `backend/src/media-storage/media-storage.service.ts:63` | `backend/src/homework/admin-homework.controller.ts:157`<br>`homework.assignmentAttachmentFile` `backend/src/homework/homework.service.ts:883`<br>`media.signedUrl` `backend/src/admin/media/media-files.service.ts:151` |

#### HomeworkReviewController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/admin/courses/:id/homework/submissions` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Query → HomeworkSubmissionsQueryDto` | 200 mặc định · `{ items, counts, orgUnits, pagination }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/rbac/rbac.service.ts:49` | `backend/src/homework/admin-homework.controller.ts:196`<br>`homework.listSubmissionReports` `backend/src/homework/homework.service.ts:1187` |
| GET | `/admin/courses/:id/homework/grader-options` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'view'`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ items }` | 401<br>403 theo guard/phạm vi | `backend/src/homework/admin-homework.controller.ts:205`<br>`homework.graderOptions` `backend/src/homework/homework.service.ts:1150` |
| POST | `/admin/courses/:id/homework/submissions/:submissionId/review` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'submissionId' → string`, `Body → ReviewHomeworkDto` | 201 mặc định · `{ id, assignmentId, userId, currentStatus, currentAttemptNumber, revision, currentAttempt }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/rbac/rbac.service.ts:49`<br>409 `backend/src/homework/homework.service.ts:1434` | `backend/src/homework/admin-homework.controller.ts:215`<br>`homework.reviewSubmission` `backend/src/homework/homework.service.ts:1398` |
| POST | `/admin/courses/:id/homework/submissions/:submissionId/reopen` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'submissionId' → string`, `Body → ReopenHomeworkDto` | 201 mặc định · `{ id, assignmentId, currentStatus, currentAttemptNumber, revision, additionalAttemptsGranted, currentAttempt }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/homework/homework.service.ts:1552`<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/rbac/rbac.service.ts:49`<br>409 `backend/src/homework/homework.service.ts:1580` | `backend/src/homework/admin-homework.controller.ts:230`<br>`homework.reopenSubmission` `backend/src/homework/homework.service.ts:1543` |
| POST | `/admin/courses/:id/homework/submissions/:submissionId/extend-deadline` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'submissionId' → string`, `Body → ExtendHomeworkDeadlineDto` | 201 mặc định · `{ id, revision, resubmitDueAt }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/homework/homework.service.ts:1704`<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/rbac/rbac.service.ts:49`<br>409 `backend/src/homework/homework.service.ts:1727` | `backend/src/homework/admin-homework.controller.ts:245`<br>`homework.extendSubmissionDeadline` `backend/src/homework/homework.service.ts:1695` |
| DELETE | `/admin/courses/:id/homework/submissions/:submissionId` | `JwtAuthGuard`, `PermissionsGuard`, `'course_homework', 'delete'`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'submissionId' → string`, `Body → DeleteHomeworkSubmissionDto` | 200 mặc định · `{ id, status, queuedCount }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/rbac/rbac.service.ts:49`<br>409 `backend/src/homework/homework.service.ts:1836` | `backend/src/homework/admin-homework.controller.ts:260`<br>`homework.deleteSubmission` `backend/src/homework/homework.service.ts:1805` |
| GET | `/admin/courses/:id/homework/submissions/export` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Query → HomeworkSubmissionsQueryDto` | Response tự ghi, xem header/file/stream tại handler | 400 nếu validation áp dụng<br>401<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/homework/homework.service.ts:1196` | `backend/src/homework/admin-homework.controller.ts:277`<br>`homework.exportSubmissionCsv` `backend/src/homework/homework.service.ts:1905` |
| GET | `/admin/courses/:id/homework/submissions/download-bulk` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Query → HomeworkSubmissionsQueryDto` | Response tự ghi, xem header/file/stream tại handler | 400 nếu validation áp dụng<br>401<br>400 `backend/src/homework/homework.service.ts:2039`<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/homework/homework.service.ts:1196`<br>503 `backend/src/media-storage/media-storage.service.ts:165` | `backend/src/homework/admin-homework.controller.ts:300`<br>`homework.bulkSubmissionFiles` `backend/src/homework/homework.service.ts:1967`<br>`homework.readHomeworkZipFile` `backend/src/homework/homework.service.ts:2059` |
| GET | `/admin/courses/:id/homework/submissions/:submissionId/file` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'submissionId' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>400 `backend/src/media-storage/media-storage.service.ts:171`<br>403 `backend/src/homework/homework.service.ts:102`<br>404 `backend/src/rbac/rbac.service.ts:49`<br>503 `backend/src/media-storage/media-storage.service.ts:63` | `backend/src/homework/admin-homework.controller.ts:330`<br>`homework.adminSubmissionFile` `backend/src/homework/homework.service.ts:649`<br>`media.signedUrl` `backend/src/admin/media/media-files.service.ts:151` |

#### LearnerHomeworkController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/courses/:id/homework` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ homeworkEnabled, items }` | 401<br>404 `backend/src/homework/homework.service.ts:155` | `backend/src/homework/learner-homework.controller.ts:35`<br>`homework.learnerAssignments` `backend/src/homework/homework.service.ts:240` |
| POST | `/courses/:id/homework/assignments/:assignmentId/submissions` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'assignmentId' → string`, `multipart:file → StorageFile`, `Body → SubmitHomeworkDto` | 201 mặc định · `{ submissionId, assignmentId, currentStatus, currentAttemptNumber, revision, submittedAt }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/media-storage/media-storage.service.ts:97`<br>403 `backend/src/homework/homework.service.ts:208`<br>404 `backend/src/homework/homework.service.ts:155`<br>409 `backend/src/homework/homework.service.ts:183`<br>503 `backend/src/media-storage/media-storage.service.ts:118` | `backend/src/homework/learner-homework.controller.ts:40`<br>`homework.submit` `backend/src/homework/homework.service.ts:349` |
| GET | `/courses/:id/homework/attempts/:attemptId/file` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'attemptId' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>400 `backend/src/media-storage/media-storage.service.ts:171`<br>404 `backend/src/homework/homework.service.ts:155`<br>503 `backend/src/media-storage/media-storage.service.ts:63` | `backend/src/homework/learner-homework.controller.ts:56`<br>`homework.learnerAttemptFile` `backend/src/homework/homework.service.ts:565`<br>`media.signedUrl` `backend/src/admin/media/media-files.service.ts:151` |
| GET | `/courses/:id/homework/submissions/:submissionId/file` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'submissionId' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>400 `backend/src/media-storage/media-storage.service.ts:171`<br>404 `backend/src/homework/homework.service.ts:155`<br>503 `backend/src/media-storage/media-storage.service.ts:63` | `backend/src/homework/learner-homework.controller.ts:83`<br>`homework.learnerSubmissionFile` `backend/src/homework/homework.service.ts:615`<br>`media.signedUrl` `backend/src/admin/media/media-files.service.ts:151` |
| GET | `/courses/:id/homework/attachments/:attachmentId/file` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Param 'attachmentId' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>400 `backend/src/media-storage/media-storage.service.ts:171`<br>404 `backend/src/homework/homework.service.ts:155`<br>503 `backend/src/media-storage/media-storage.service.ts:63` | `backend/src/homework/learner-homework.controller.ts:110`<br>`homework.learnerAttachmentFile` `backend/src/homework/homework.service.ts:701`<br>`media.signedUrl` `backend/src/admin/media/media-files.service.ts:151` |

#### LearnerAttendanceController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/learner/attendance/resolve` | `JwtAuthGuard` | `Query → AttendanceTokenDto` | 200 mặc định · `{ session, phase, requireLearnerSignature, status }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/learner/learner-attendance.service.ts:41`<br>403 `backend/src/attendance/attendance-access.service.ts:105`<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/learner/learner-attendance.controller.ts:32`<br>`attendance.resolve` `backend/src/learner/learner-attendance.service.ts:59` |
| POST | `/learner/attendance/submit` | `JwtAuthGuard` | `Body → AttendanceTokenDto`, `multipart:file → StorageFile` | 201 mặc định · `{ status, alreadyRecorded }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/attendance/attendance-signatures.service.ts:28`<br>403 `backend/src/attendance/attendance-access.service.ts:105`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/learner/learner-attendance.service.ts:130` | `backend/src/learner/learner-attendance.controller.ts:50`<br>`attendance.submit` `backend/src/learner/learner-attendance.service.ts:110` |
| GET | `/learner/courses/:courseId/sessions` | `JwtAuthGuard` | `Param 'courseId' → string` | 200 mặc định · `Danh sách { serverNow, registeredCount, remainingSeats, myStatus, course, checkedInCount, checkedOutCount, presentCount, absentCount, canStartCheckIn, … }` | 401<br>400 `backend/src/attendance/offline-sessions.service.ts:91`<br>403 `backend/src/attendance/attendance-access.service.ts:88`<br>404 `backend/src/attendance/offline-sessions.service.ts:89` | `backend/src/learner/learner-attendance.controller.ts:62`<br>`sessions.list` `backend/src/attendance/offline-sessions.service.ts:94` |
| POST | `/learner/offline-sessions/:id/register` | `JwtAuthGuard` | `Param 'id' → string` | 201 mặc định · `{ registeredCount, addedCount, alreadyRegisteredCount }` | 401<br>400 `backend/src/attendance/offline-sessions.service.ts:303`<br>403 `backend/src/attendance/attendance-access.service.ts:88`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/attendance/offline-sessions.service.ts:291` | `backend/src/learner/learner-attendance.controller.ts:66`<br>`sessions.register` `backend/src/attendance/offline-sessions.service.ts:327` |
| DELETE | `/learner/offline-sessions/:id/register` | `JwtAuthGuard` | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, userId, status, note, sessionId, checkedInAt, checkedOutAt, checkInMethod, … }` | 401<br>403 `backend/src/attendance/attendance-access.service.ts:88`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/attendance/offline-sessions.service.ts:342` | `backend/src/learner/learner-attendance.controller.ts:70`<br>`sessions.cancel` `backend/src/attendance/offline-sessions.service.ts:334` |

#### LearnerDashboardController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/learner/catalog` | `OptionalJwtAuthGuard` | `Query → CatalogQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng | `backend/src/learner/learner-dashboard.controller.ts:60`<br>`catalog.getCatalog` `backend/src/learner/learner-catalog.service.ts:41` |
| GET | `/learner/programs/:id` | `OptionalJwtAuthGuard` | `Param 'id' → string` | 200 mặc định · `{ id, code, title, description, coverUrl, enrollmentMode, requestStatus, staged, electiveCreditsRequired, courseCount, … }` | 404 `backend/src/learner/learner-catalog.service.ts:254` | `backend/src/learner/learner-dashboard.controller.ts:69`<br>`catalog.getProgramDetail` `backend/src/learner/learner-catalog.service.ts:211` |
| POST | `/learner/programs/:id/enroll` | `JwtAuthGuard` | `Param 'id' → string` | 201 · `{ programId, status, totalCourses, enrolledCourseCount? }`, xử lý từng chính sách khóa nếu chương trình cho phép | 401<br>403 `backend/src/learner/learner-catalog.service.ts:435`<br>404 `backend/src/enrollments/program-registration.ts:23` | `backend/src/learner/learner-dashboard.controller.ts:78`<br>`catalog.enrollInProgram` `backend/src/learner/learner-catalog.service.ts:430` |
| GET | `/learner/my-courses` | `JwtAuthGuard` | `Query → MyCoursesQueryDto` | 200 mặc định · `{ kind, items, pagination, counts }` | 400 nếu validation áp dụng<br>401 | `backend/src/learner/learner-dashboard.controller.ts:87`<br>`catalog.getMyCourses` `backend/src/learner/learner-catalog.service.ts:485` |
| GET | `/learner/dashboard` | `JwtAuthGuard` | — | 200 mặc định · `LearnerDashboard` | 401<br>404 `backend/src/learner/learner-dashboard.service.ts:132` | `backend/src/learner/learner-dashboard.controller.ts:96`<br>`dashboard.getDashboard` `backend/src/learner/learner-dashboard.service.ts:82` |
| GET (SSE) | `/learner/notifications/stream` | `JwtAuthGuard` | — | 200, stream SSE | 401 | `backend/src/learner/learner-dashboard.controller.ts:102`<br>`realtime.subscribeForUser` `backend/src/learner/notification-realtime.service.ts:39` |
| GET | `/learner/notifications` | `JwtAuthGuard` | `Query → NotificationsQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401 | `backend/src/learner/learner-dashboard.controller.ts:108`<br>`dashboard.getNotifications` `backend/src/learner/learner-dashboard.service.ts:1094` |
| POST | `/learner/notifications/:id/read` | `JwtAuthGuard` | `Param 'id' → string` | 201 mặc định · `{ updated }` | 401 | `backend/src/learner/learner-dashboard.controller.ts:117`<br>`dashboard.markNotificationRead` `backend/src/learner/learner-dashboard.service.ts:1281` |
| POST | `/learner/notifications/read-all` | `JwtAuthGuard` | — | 201 mặc định · `{ updated }` | 401 | `backend/src/learner/learner-dashboard.controller.ts:126`<br>`dashboard.markAllNotificationsRead` `backend/src/learner/learner-dashboard.service.ts:1294` |
| GET | `/learner/certificates` | `JwtAuthGuard` | `Query → CertificatesQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401 | `backend/src/learner/learner-dashboard.controller.ts:132`<br>`certificates.list` `backend/src/learner/learner-certificates.service.ts:45` |
| POST | `/learner/certificates/external` | `JwtAuthGuard` | `Body → CreateExternalCertificateDto`, `multipart:file → UploadedCertFile` | 201 mặc định · `{ id, source, approvalStatus, title, issuerName, issuedAt, expiresAt, fileName, fileMimeType }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/learner/learner-certificates.service.ts:134` | `backend/src/learner/learner-dashboard.controller.ts:141`<br>`certificates.createExternal` `backend/src/learner/learner-certificates.service.ts:128` |
| GET | `/learner/certificates/:id/file` | `JwtAuthGuard` | `Param 'id' → string` | 200 mặc định · `StreamableFile` | 401<br>403 `backend/src/learner/learner-certificates.service.ts:218`<br>404 `backend/src/learner/learner-certificates.service.ts:215` | `backend/src/learner/learner-dashboard.controller.ts:156`<br>`certificates.getFile` `backend/src/learner/learner-certificates.service.ts:199` |
| DELETE | `/learner/certificates/:id` | `JwtAuthGuard` | `Param 'id' → string` | 200 mặc định · `{ deleted }` | 401<br>403 `backend/src/learner/learner-certificates.service.ts:251`<br>404 `backend/src/learner/learner-certificates.service.ts:248` | `backend/src/learner/learner-dashboard.controller.ts:172`<br>`certificates.removeExternal` `backend/src/learner/learner-certificates.service.ts:238` |
| GET | `/learner/assessments` | `JwtAuthGuard` | `Query → LearnerAssessmentsQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401 | `backend/src/learner/learner-dashboard.controller.ts:181`<br>`work.listAssessments` `backend/src/learner/learner-work.service.ts:39` |
| GET | `/learner/assessments/:id` | `JwtAuthGuard` | `Param 'id' → string` | 200 mặc định · `{ id, title, description, graded, passScore, totalPoints, allowRetake, additionalAttemptsGranted, maxAttempts, remainingAttempts, session, serverTime, … }` | 401<br>403 `backend/src/learner/learner-work.service.ts:1032`<br>404 `backend/src/learner/learner-work.service.ts:1007` | `backend/src/learner/learner-dashboard.controller.ts:190`<br>`work.getAssessmentForLearner` `backend/src/learner/learner-work.service.ts:525` |
| GET | `/learner/assessments/:id/attempts/:attemptId` | `JwtAuthGuard` | `Param 'id' → string`, `Param 'attemptId' → string` | 200 mặc định · `{ attemptId, score, maxScore, percent, passed, passScore, graded, allowRetake, canRetake, remainingAttempts, … }` | 401<br>403 `backend/src/learner/learner-work.service.ts:1032`<br>404 `backend/src/learner/learner-work.service.ts:1007` | `backend/src/learner/learner-dashboard.controller.ts:199`<br>`work.getAttemptReview` `backend/src/learner/learner-work.service.ts:652` |
| POST | `/learner/assessments/:id/start` | `JwtAuthGuard` và eligibility theo đề | Param id | 201 · detail và phiên timed đang hiệu lực | 401/403/404 | `backend/src/learner/learner-work.service.ts:530` |
| POST | `/learner/assessments/:id/submit` | `JwtAuthGuard` | `Param 'id' → string`, `Body → SubmitAssessmentDto gồm sessionId cho đề timed` | 201 mặc định · `{ attemptId, score, maxScore, percent, passed, passScore, graded, allowRetake, canRetake, remainingAttempts, … }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/learner/learner-work.service.ts:1032`<br>404 `backend/src/learner/learner-work.service.ts:1007`<br>403 khi phiên hết hạn hoặc sai mã | `backend/src/learner/learner-dashboard.controller.ts:218`<br>`work.submitAssessment` `backend/src/learner/learner-work.service.ts:737` |
| GET | `/learner/homework` | `JwtAuthGuard` | `Query → LearnerHomeworkQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401 | `backend/src/learner/learner-dashboard.controller.ts:228`<br>`work.listHomework` `backend/src/learner/learner-work.service.ts:356` |
| GET | `/learner/courses/:courseId/review` | `JwtAuthGuard` | `Param 'courseId' → string` | 200 mặc định · `{ eligible, courseCompleted, reason, review }` | 401<br>404 `backend/src/learner/course-review.service.ts:67` | `backend/src/learner/learner-dashboard.controller.ts:237`<br>`reviews.getLearnerReviewState` `backend/src/learner/course-review.service.ts:49` |
| PUT | `/learner/courses/:courseId/review` | `JwtAuthGuard` | `Param 'courseId' → string`, `Body → UpsertCourseReviewDto` | 200 mặc định · `{ id, courseId, rating, comment, anonymous, createdAt, updatedAt }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/learner/course-review.service.ts:112`<br>404 `backend/src/learner/course-review.service.ts:101` | `backend/src/learner/learner-dashboard.controller.ts:246`<br>`reviews.upsertLearnerReview` `backend/src/learner/course-review.service.ts:87` |
| GET | `/learner/courses/:courseId/survey` | `JwtAuthGuard` | `Param 'courseId' → string` | 200 mặc định · `{ attached, eligible, courseCompleted, surveyTemplate, response }` | 401<br>404 `backend/src/learner/course-survey.service.ts:306` | `backend/src/learner/learner-dashboard.controller.ts:256`<br>`surveys.getLearnerSurveyState` `backend/src/learner/course-survey.service.ts:293` |
| PUT | `/learner/courses/:courseId/survey` | `JwtAuthGuard` | `Param 'courseId' → string`, `Body → UpsertCourseSurveyDto` | 200 mặc định · `{ id, courseId, surveyTemplateId, anonymous, answers, createdAt, updatedAt }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/learner/course-survey.service.ts:405`<br>403 `backend/src/learner/course-survey.service.ts:396`<br>404 `backend/src/learner/course-survey.service.ts:369` | `backend/src/learner/learner-dashboard.controller.ts:265`<br>`surveys.upsertLearnerSurveyResponse` `backend/src/learner/course-survey.service.ts:352` |

#### LessonsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| POST | `/lessons` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Body → any` | 201 mặc định · `{ id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, glossaryJson, … }` | 401 | `backend/src/lessons/lessons.controller.ts:22`<br>`lessonsService.create` `backend/src/lessons/lessons.service.ts:17` |
| GET | `/lessons` | `OptionalJwtAuthGuard`, xem interceptor trong mục 3 | `Query 'courseId' → string` | 200 mặc định · `Danh sách { hasVideo, locked, id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, … }` | — | `backend/src/lessons/lessons.controller.ts:28`<br>`lessonsService.findAll` `backend/src/lessons/lessons.service.ts:35` |
| GET | `/lessons/:id` | `OptionalJwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, glossaryJson, … }` | 403 `backend/src/lessons/lessons.service.ts:141`<br>404 `backend/src/lessons/lessons.service.ts:136` | `backend/src/lessons/lessons.controller.ts:37`<br>`lessonsService.findOne` `backend/src/lessons/lessons.service.ts:113` |
| PATCH | `/lessons/:id` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → any` | 200 mặc định · `{ id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, glossaryJson, … }` | 401 | `backend/src/lessons/lessons.controller.ts:46`<br>`lessonsService.update` `backend/src/lessons/lessons.service.ts:169` |
| DELETE | `/lessons/:id` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ id, createdAt, updatedAt, title, description, order, minReadMinutes, videoCompletionPercent, videoDurationSeconds, glossaryJson, … }` | 401 | `backend/src/lessons/lessons.controller.ts:52`<br>`lessonsService.remove` `backend/src/lessons/lessons.service.ts:176` |

#### OrganizationsController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/organizations` | `JwtAuthGuard`, scope ở service | — | 200 mặc định · `Danh sách { modules, role, id, createdAt, name, mode, timezone }` | 401 | `backend/src/organizations/organizations.controller.ts:18`<br>`service.list` `backend/src/organizations/organizations.service.ts:49` |
| POST | `/organizations` | `JwtAuthGuard`, scope ở service | `Body → OrganizationDto` | 201 mặc định · `{ modules, id, createdAt, name, mode, timezone }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:42`<br>403 `backend/src/organizations/organizations.service.ts:62` | `backend/src/organizations/organizations.controller.ts:19`<br>`service.create` `backend/src/organizations/organizations.service.ts:60` |
| POST | `/organizations/invitations/accept` | `JwtAuthGuard`, scope ở service | `Body → AcceptInvitationDto` | 201 mặc định · `{ organizationId }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:189`<br>403 `backend/src/organizations/organizations.service.ts:193` | `backend/src/organizations/organizations.controller.ts:20`<br>`service.accept` `backend/src/organizations/organizations.service.ts:183` |
| GET | `/organizations/:orgId` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `{ modules, role, email, id, createdAt, name, mode, timezone }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:21`<br>`service.details` `backend/src/organizations/organizations.service.ts:87`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| PATCH | `/organizations/:orgId` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Body → SettingsDto` | 200 mặc định · `{ modules, role, email, id, createdAt, name, mode, timezone }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:42`<br>403 `backend/src/organizations/organization-access.service.ts:12`<br>409 `backend/src/organizations/organizations.service.ts:132` | `backend/src/organizations/organizations.controller.ts:22`<br>`service.settings` `backend/src/organizations/organizations.service.ts:98`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/invitations` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Body → InvitationDto` | 201 mặc định · `{ id, email, role, expiresAt, invitationUrl }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:23`<br>`service.invite` `backend/src/organizations/organizations.service.ts:150`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/members` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { user, department, teams, id, role, active, userId, organizationId, departmentId }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:24`<br>`service.members` `backend/src/organizations/organizations.service.ts:224`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| PATCH | `/organizations/:orgId/members/:memberId` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'memberId' → string`, `Body → MembershipDto` | 200 mặc định · `{ id, role, active, userId, organizationId, departmentId }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:257`<br>403 `backend/src/organizations/organizations.service.ts:245`<br>404 `backend/src/organizations/organizations.service.ts:250`<br>409 `backend/src/organizations/organizations.service.ts:271` | `backend/src/organizations/organizations.controller.ts:25`<br>`service.updateMember` `backend/src/organizations/organizations.service.ts:243`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/departments` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { id, name, organizationId }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:26`<br>`service.departments` `backend/src/organizations/organizations.service.ts:292`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/departments` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Body → DepartmentDto` | 201 mặc định · `{ id, name, organizationId }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:27`<br>`service.createDepartment` `backend/src/organizations/organizations.service.ts:298`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/teams` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { department, members, id, name, organizationId, departmentId }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:28`<br>`service.teams` `backend/src/organizations/organizations.service.ts:303`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/teams` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Body → TeamDto` | 201 mặc định · `{ members, id, name, organizationId, departmentId }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:321`<br>403 `backend/src/organizations/organization-access.service.ts:12`<br>404 `backend/src/organizations/organizations.service.ts:354` | `backend/src/organizations/organizations.controller.ts:29`<br>`service.saveTeam` `backend/src/organizations/organizations.service.ts:314`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| PATCH | `/organizations/:orgId/teams/:teamId` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'teamId' → string`, `Body → TeamDto` | 200 mặc định · `{ members, id, name, organizationId, departmentId }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:321`<br>403 `backend/src/organizations/organization-access.service.ts:12`<br>404 `backend/src/organizations/organizations.service.ts:354` | `backend/src/organizations/organizations.controller.ts:30`<br>`service.saveTeam` `backend/src/organizations/organizations.service.ts:314`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/courses` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { canEdit, quiz, lessons, id, createdAt, updatedAt, code, organizationId, trainingHours, requireAttendanceForCompletion, … }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:31`<br>`service.courses` `backend/src/organizations/organizations.service.ts:369`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/courses` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Body → OrganizationCourseDto` | 201 mặc định · `{ id }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:403`<br>403 `backend/src/organizations/organization-access.service.ts:21`<br>404 `backend/src/organizations/organization-access.service.ts:20` | `backend/src/organizations/organizations.controller.ts:32`<br>`service.saveCourse` `backend/src/organizations/organizations.service.ts:392`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| PATCH | `/organizations/:orgId/courses/:courseId` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'courseId' → string`, `Body → OrganizationCourseDto` | 200 mặc định · `{ id }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/organizations.service.ts:403`<br>403 `backend/src/organizations/organization-access.service.ts:21`<br>404 `backend/src/organizations/organization-access.service.ts:20` | `backend/src/organizations/organizations.controller.ts:33`<br>`service.saveCourse` `backend/src/organizations/organizations.service.ts:392`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/courses/:courseId/enroll` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'courseId' → string` | 201 mặc định · `Danh sách { id, userId, existing }` | 401<br>400 `backend/src/organizations/training.service.ts:34`<br>403 `backend/src/organizations/organization-access.service.ts:21`<br>404 `backend/src/organizations/organization-access.service.ts:20` | `backend/src/organizations/organizations.controller.ts:34`<br>`training.assign` `backend/src/organizations/training.service.ts:32`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/assignments` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { id, userId, course, cancelledAt, cycles }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:35`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10`<br>`access.visibleUserIds` `backend/src/organizations/organization-access.service.ts:24` |
| POST | `/organizations/:orgId/assignments` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Body → AssignmentDto` | 201 mặc định · `Danh sách { id, userId, existing }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/training.service.ts:34`<br>403 `backend/src/organizations/organization-access.service.ts:21`<br>404 `backend/src/organizations/organization-access.service.ts:20` | `backend/src/organizations/organizations.controller.ts:40`<br>`training.assign` `backend/src/organizations/training.service.ts:32`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/assignments/:assignmentId/cancel` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'assignmentId' → string` | 201 mặc định · `{ cancelled }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12`<br>404 `backend/src/organizations/training.service.ts:70` | `backend/src/organizations/organizations.controller.ts:41`<br>`training.cancel` `backend/src/organizations/training.service.ts:67`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/training` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách any` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:42`<br>`training.myTraining` `backend/src/organizations/training.service.ts:78`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/training/:cycleId/lessons` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'cycleId' → string`, `Body → LessonCompletionDto` | 201 mặc định · `{ completedLessons }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/training.service.ts:98`<br>403 `backend/src/organizations/training.service.ts:29`<br>404 `backend/src/organizations/training.service.ts:89`<br>409 `backend/src/organizations/training.service.ts:90` | `backend/src/organizations/organizations.controller.ts:43`<br>`training.completeLesson` `backend/src/organizations/training.service.ts:94`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| POST | `/organizations/:orgId/training/:cycleId/attempts` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'cycleId' → string`, `Body → AnswersDto` | 201 mặc định · `{ id, createdAt, score, passed, cycleId, answers }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/organizations/training.service.ts:109`<br>403 `backend/src/organizations/training.service.ts:29`<br>404 `backend/src/organizations/training.service.ts:89`<br>409 `backend/src/organizations/training.service.ts:90` | `backend/src/organizations/organizations.controller.ts:44`<br>`training.attempt` `backend/src/organizations/training.service.ts:105`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/certificates` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { user, id, createdAt, userId, organizationId, courseId, expiresAt, reviewedAt, reviewNote, approvalStatus, … }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:45`<br>`training.certificates` `backend/src/organizations/training.service.ts:151`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/reports` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Query → Record<string, string>` | 200 mặc định · `{ rows, summary }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:46`<br>`training.report` `backend/src/organizations/training.service.ts:155`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/reports.csv` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Query → Record<string, string>` | 200 mặc định · `string` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:47`<br>`training.csv` `backend/src/organizations/training.service.ts:174`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10` |
| GET | `/organizations/:orgId/notifications` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { id, createdAt, subject, message, readAt }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:49`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10`<br>`db.notification.findMany` `node_modules/.pnpm/@prisma+client@6.19.3_prism_4ffd11c130385b632f1988f146a90b26/node_modules/.prisma/client/index.d.ts:44449` |
| POST | `/organizations/:orgId/notifications/:notificationId/read` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'notificationId' → string` | 201 mặc định · `Prisma.BatchPayload` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:106`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10`<br>`db.notification.updateMany` `node_modules/.pnpm/@prisma+client@6.19.3_prism_4ffd11c130385b632f1988f146a90b26/node_modules/.prisma/client/index.d.ts:44565` |
| GET | `/organizations/:orgId/deliveries` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string` | 200 mặc định · `Danh sách { id, createdAt, attempts, recipient, subject, emailStatus, lastError }` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:110`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10`<br>`db.notification.findMany` `node_modules/.pnpm/@prisma+client@6.19.3_prism_4ffd11c130385b632f1988f146a90b26/node_modules/.prisma/client/index.d.ts:44449` |
| POST | `/organizations/:orgId/deliveries/:notificationId/retry` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Param 'notificationId' → string` | 201 mặc định · `Prisma.BatchPayload` | 401<br>403 `backend/src/organizations/organization-access.service.ts:12` | `backend/src/organizations/organizations.controller.ts:114`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10`<br>`db.notification.updateMany` `node_modules/.pnpm/@prisma+client@6.19.3_prism_4ffd11c130385b632f1988f146a90b26/node_modules/.prisma/client/index.d.ts:44565` |
| POST | `/organizations/:orgId/ai/study-coach` | `JwtAuthGuard`, scope ở service | `Param 'orgId' → string`, `Body → StudyCoachDto` | 201 mặc định · `{ content, model, generationId, usage }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/ai/ai.service.ts:111`<br>403 `backend/src/organizations/organization-access.service.ts:12`<br>500 `backend/src/ai/ai.service.ts:84`<br>503 `backend/src/ai/ai.service.ts:42` | `backend/src/organizations/organizations.controller.ts:118`<br>`access.context` `backend/src/organizations/organization-access.service.ts:10`<br>`ai.createStudyCoachResponse` `backend/src/ai/ai.service.ts:39` |

#### ProgressController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/progress/course/:courseId` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'courseId' → string` | 200 mặc định · `{ progress, lastAccessed }` | 401<br>404 `backend/src/progress/progress.service.ts:31` | `backend/src/progress/progress.controller.ts:14`<br>`progressService.getUserProgress` `backend/src/progress/progress.service.ts:22` |
| PUT | `/progress/course/:courseId` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'courseId' → string`, `Body → { progress: number }` | 200 mặc định · `{ id, createdAt, updatedAt, userId, status, courseId, dueAt, progress, assignmentRuleId }` | 400 nếu validation áp dụng<br>401<br>404 `backend/src/progress/progress.service.ts:49` | `backend/src/progress/progress.controller.ts:21`<br>`progressService.updateProgress` `backend/src/progress/progress.service.ts:40` |
| GET | `/progress` | `JwtAuthGuard`, xem interceptor trong mục 3 | — | 200 mặc định · `Danh sách { courseId, courseTitle, progress, lastAccessed }` | 401 | `backend/src/progress/progress.controller.ts:36`<br>`progressService.getCoursesProgress` `backend/src/progress/progress.service.ts:58` |
| GET | `/progress/video/:courseId` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'courseId' → string` | 200 mặc định · `{ overallProgress, lessons, passedAssessmentIds }` | 401<br>404 `backend/src/progress/progress.service.ts:354` | `backend/src/progress/progress.controller.ts:43`<br>`progressService.getCourseVideosProgress` `backend/src/progress/progress.service.ts:345` |
| GET | `/progress/video/lesson/:lessonId` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'lessonId' → string` | 200 mặc định · `{ id, createdAt, updatedAt, userId, courseId, viewCount, completed, watchTime, lessonId }` | 401 | `backend/src/progress/progress.controller.ts:50`<br>`progressService.getVideoProgress` `backend/src/progress/progress.service.ts:334` |
| PUT | `/progress/video` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Body → UpdateVideoProgressDto` | 200 mặc định · `{ id, createdAt, updatedAt, userId, courseId, viewCount, completed, watchTime, lessonId }` | 400 nếu validation áp dụng<br>401<br>400 `backend/src/progress/progress.service.ts:245`<br>404 `backend/src/progress/progress.service.ts:89` | `backend/src/progress/progress.controller.ts:57`<br>`progressService.updateVideoProgress` `backend/src/progress/progress.service.ts:82` |

#### TeamAttendanceController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/team-center/attendance/sessions` | `JwtAuthGuard`, scope ở service | — | 200 mặc định · `Danh sách { course, serverNow, registeredCount, remainingSeats, presentCount, checkedInCount, checkedOutCount, absentCount, canStartCheckIn, expired, … }` | 401<br>403 `backend/src/attendance/attendance-access.service.ts:88` | `backend/src/team-center/team-attendance.controller.ts:34`<br>`service.list` `backend/src/team-center/team-attendance.service.ts:29` |
| POST | `/team-center/attendance/sessions/:id/start-checkin` | `JwtAuthGuard`, scope ở service | `Param 'id' → string` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 401<br>400 `backend/src/team-center/team-attendance.service.ts:99`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:103` | `backend/src/team-center/team-attendance.controller.ts:37`<br>`service.transition` `backend/src/team-center/team-attendance.service.ts:81` |
| POST | `/team-center/attendance/sessions/:id/start-checkout` | `JwtAuthGuard`, scope ở service | `Param 'id' → string` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 401<br>400 `backend/src/team-center/team-attendance.service.ts:99`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:103` | `backend/src/team-center/team-attendance.controller.ts:43`<br>`service.transition` `backend/src/team-center/team-attendance.service.ts:81` |
| POST | `/team-center/attendance/sessions/:id/close` | `JwtAuthGuard`, scope ở service | `Param 'id' → string` | 201 mặc định · `{ id, createdAt, updatedAt, status, title, courseId, note, location, startsAt, displayOrder, … }` | 401<br>400 `backend/src/team-center/team-attendance.service.ts:99`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:103` | `backend/src/team-center/team-attendance.controller.ts:49`<br>`service.transition` `backend/src/team-center/team-attendance.service.ts:81` |
| GET | `/team-center/attendance/sessions/:id/qr` | `JwtAuthGuard`, scope ở service | `Param 'id' → string` | 200 mặc định · `{ token, phase, expiresAt, refreshAfterSeconds, scanUrl }` | 401<br>400 `backend/src/team-center/team-attendance.service.ts:154`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/team-center/team-attendance.controller.ts:52`<br>`service.qr` `backend/src/team-center/team-attendance.service.ts:140` |
| POST | `/team-center/attendance/sessions/:id/proctor-signature` | `JwtAuthGuard`, scope ở service | `Param 'id' → string`, `multipart:file → StorageFile` | 201 mặc định · `{ signed }` | 401<br>400 `backend/src/attendance/attendance-signatures.service.ts:28`<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:185` | `backend/src/team-center/team-attendance.controller.ts:57`<br>`service.sign` `backend/src/team-center/team-attendance.service.ts:168` |
| GET | `/team-center/attendance/sessions/:id/proctor-signature` | `JwtAuthGuard`, scope ở service | `Param 'id' → string` | Response tự ghi, xem header/file/stream tại handler | 401<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/team-center/team-attendance.controller.ts:69`<br>`service.signature` `backend/src/team-center/team-attendance.service.ts:210` |
| GET | `/team-center/attendance/sessions/:id/roster` | `JwtAuthGuard`, scope ở service | `Param 'id' → string`, `Query → AttendanceRosterQuery` | 200 mặc định · `{ summary, sessionMeta, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64` | `backend/src/team-center/team-attendance.controller.ts:86`<br>`service.roster` `backend/src/team-center/team-attendance.service.ts:217` |
| PATCH | `/team-center/attendance/sessions/:id/roster/:userId` | `JwtAuthGuard`, scope ở service | `Param 'id' → string`, `Param 'userId' → string`, `Body → ManualAttendanceDto` | 200 mặc định · `{ id, status }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:334` | `backend/src/team-center/team-attendance.controller.ts:93`<br>`service.manual` `backend/src/team-center/team-attendance.service.ts:312` |
| PATCH | `/team-center/attendance/sessions/:id/roster/:userId/cancel` | `JwtAuthGuard`, scope ở service | `Param 'id' → string`, `Param 'userId' → string`, `Body → CancelAttendanceDto` | 200 mặc định · `{ id, status }` | 400 nếu validation áp dụng<br>401<br>403 `backend/src/attendance/attendance-access.service.ts:75`<br>404 `backend/src/attendance/attendance-access.service.ts:64`<br>409 `backend/src/team-center/team-attendance.service.ts:407` | `backend/src/team-center/team-attendance.controller.ts:101`<br>`service.cancel` `backend/src/team-center/team-attendance.service.ts:390` |

#### TeamCenterController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| GET | `/team-center/scope` | `JwtAuthGuard`, scope ở service | — | 200 mặc định · `TeamScopeSummary` | 401 | `backend/src/team-center/team-center.controller.ts:35`<br>`scope.getScopeSummary` `backend/src/team-center/team-scope.service.ts:78` |
| GET | `/team-center/filters` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | — | 200 mặc định · `{ units, courses }` | 401<br>403 theo guard/phạm vi | `backend/src/team-center/team-center.controller.ts:40`<br>`db.orgUnit.findMany` `node_modules/.pnpm/@prisma+client@6.19.3_prism_4ffd11c130385b632f1988f146a90b26/node_modules/.prisma/client/index.d.ts:9477`<br>`db.course.findMany` `node_modules/.pnpm/@prisma+client@6.19.3_prism_4ffd11c130385b632f1988f146a90b26/node_modules/.prisma/client/index.d.ts:15463` |
| GET | `/team-center/reports/units` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Query → TeamUnitsQueryDto` | 200 mặc định · `UnitReportResult` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/team-center/team-scope.service.ts:138` | `backend/src/team-center/team-center.controller.ts:67`<br>`unitTree.buildUnitReport` `backend/src/admin/overview/unit-tree-report.service.ts:80`<br>`unitParams` `backend/src/team-center/team-center.controller.ts:118` |
| GET | `/team-center/reports/units/export.csv` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Query → TeamUnitsQueryDto` | 200 mặc định · `string` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/team-center/team-scope.service.ts:138` | `backend/src/team-center/team-center.controller.ts:73`<br>`unitTree.buildUnitReport` `backend/src/admin/overview/unit-tree-report.service.ts:80`<br>`unitParams` `backend/src/team-center/team-center.controller.ts:118` |
| GET | `/team-center/reports/repeat-views` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Query → TeamReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/team-center/team-scope.service.ts:138`<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/team-center/team-center.controller.ts:90`<br>`scoped` `backend/src/team-center/team-center.controller.ts:168` |
| GET | `/team-center/reports/repeat-views/export.csv` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Query → TeamReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/team-center/team-scope.service.ts:138`<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/team-center/team-center.controller.ts:96`<br>`scoped` `backend/src/team-center/team-center.controller.ts:168` |
| GET | `/team-center/reports/satisfaction` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Query → TeamReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/team-center/team-scope.service.ts:138`<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/team-center/team-center.controller.ts:104`<br>`scoped` `backend/src/team-center/team-center.controller.ts:168` |
| GET | `/team-center/reports/satisfaction/export.csv` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Query → TeamReportQueryDto` | 200 mặc định · `string / { summary, items, pagination, tree } / { summary, items, pagination }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/team-center/team-scope.service.ts:138`<br>413 `backend/src/admin/overview/report-data.service.ts:108` | `backend/src/team-center/team-center.controller.ts:110`<br>`scoped` `backend/src/team-center/team-center.controller.ts:168` |
| GET | `/team-center/certificates` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Query → ApprovalsQueryDto` | 200 mặc định · `{ items, pagination, counts }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/team-center/team-scope.service.ts:138` | `backend/src/team-center/team-center.controller.ts:134`<br>`certificates.list` `backend/src/admin/certificates/certificates-admin.service.ts:39`<br>`certificateScope` `backend/src/team-center/team-center.controller.ts:160` |
| GET | `/team-center/certificates/:id/preview` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Param 'id' → string`, `Query → ApprovalsQueryDto` | 200 mặc định · `{ template, approvalStatus, values }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/admin/certificates/certificates-admin.service.ts:242`<br>404 `backend/src/admin/certificates/certificates-admin.service.ts:136` | `backend/src/team-center/team-center.controller.ts:140`<br>`certificates.preview` `backend/src/admin/certificates/certificates-admin.service.ts:122`<br>`certificateScope` `backend/src/team-center/team-center.controller.ts:160` |
| POST | `/team-center/certificates/:id/approve` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Param 'id' → string`, `Body → ReviewCertificateDto`, `Query → ApprovalsQueryDto` | 200 · `{ id, createdAt, userId, organizationId, courseId, expiresAt, reviewedAt, reviewNote, approvalStatus, approvedById, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/admin/certificates/certificates-admin.service.ts:184`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/team-center/team-center.controller.ts:146`<br>`certificates.review` `backend/src/admin/certificates/certificates-admin.service.ts:169`<br>`certificateScope` `backend/src/team-center/team-center.controller.ts:160` |
| POST | `/team-center/certificates/:id/reject` | `JwtAuthGuard`, `TeamManagerGuard`, scope ở service | `Param 'id' → string`, `Body → ReviewCertificateDto`, `Query → ApprovalsQueryDto` | 200 · `{ id, createdAt, userId, organizationId, courseId, expiresAt, reviewedAt, reviewNote, approvalStatus, approvedById, … }` | 400 nếu validation áp dụng<br>401<br>403 theo guard/phạm vi<br>403 `backend/src/admin/certificates/certificates-admin.service.ts:184`<br>404 `backend/src/rbac/rbac.service.ts:88`<br>409 `backend/src/rbac/rbac.service.ts:82` | `backend/src/team-center/team-center.controller.ts:153`<br>`certificates.review` `backend/src/admin/certificates/certificates-admin.service.ts:169`<br>`certificateScope` `backend/src/team-center/team-center.controller.ts:160` |

#### UsersController

| Method | Path | Auth / permission | Input | Output | Mã lỗi tĩnh | Handler / service |
| --- | --- | --- | --- | --- | --- | --- |
| PUT | `/users/profile` | `JwtAuthGuard`, lấy ID từ JWT | `UpdateProfileDto` gồm firstName, lastName | 200 · thông tin chủ phiên | 400/401 | `backend/src/users/users.controller.ts:17` |
| GET | `/users/profile` | `JwtAuthGuard`, xem interceptor trong mục 3 | — | 200 mặc định · `req.user đã qua JwtStrategy` | 401 | `backend/src/users/users.controller.ts:11` |
| GET | `/users/:id` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string` | 200 mặc định · `{ username, email, firstName, lastName, id, role }` | 401 | `backend/src/users/users.controller.ts:26`<br>`usersService.findOne` `backend/src/users/users.service.ts:22` |
| GET | `/users` | `JwtAuthGuard`, xem interceptor trong mục 3 | — | 200 mặc định · `Danh sách { username, email, firstName, lastName, id, role }` | 401 | `backend/src/users/users.controller.ts:32`<br>`usersService.findAll` `backend/src/users/users.service.ts:9` |
| PUT | `/users/:id` | `JwtAuthGuard`, xem interceptor trong mục 3 | `Param 'id' → string`, `Body → any` | 200 mặc định · `{ username, email, firstName, lastName, id, role }` | 401 | `backend/src/users/users.controller.ts:38`<br>`usersService.update` `backend/src/users/users.service.ts:36` |

### NextAuth, Swagger và khai báo chưa mount

| Method | Path | Auth và input | Output / lỗi | Bằng chứng |
| --- | --- | --- | --- | --- |
| GET, POST | `/api/auth/[...nextauth]` trên frontend | Catch-all NextAuth, Credentials cho đăng nhập | Session, redirect hoặc lỗi theo NextAuth handler | `frontend/app/api/auth/[...nextauth]/route.ts:5`, `frontend/lib/auth.ts:25` |
| GET | `/api`, `/api/`, `/api/index.html` trên backend | Swagger setup tại bootstrap | Swagger UI | `backend/src/main.ts:36`, `backend/src/main.ts:44` |
| GET | `/api-json`, `/api-yaml` trên backend | Swagger setup tại bootstrap | OpenAPI JSON hoặc YAML | `backend/src/main.ts:43`, `backend/src/main.ts:44` |
| POST | `/auth/register`, `/auth/login` trong `AuthController` | Hai decorator trong controller chưa đăng ký | Hai URL active được phục vụ qua `AppController` | `backend/src/auth/auth.controller.ts:5`, `backend/src/auth/auth.module.ts:11`, `backend/src/app.controller.ts:22` |

Swagger còn tự mount `/api/swagger-ui-init.js`, `/api/api/swagger-ui-init.js` và `/api/LICENSE` khi gọi cùng cấu hình `SwaggerModule.setup`. Đây là tài nguyên của giao diện tài liệu, được quan sát trong router Express lúc kiểm kê. `backend/src/main.ts:44`.

### Tích hợp ngoài

| Dịch vụ | Mục đích / dữ liệu gửi | Timeout, retry và lỗi | Bằng chứng |
| --- | --- | --- | --- |
| OpenRouter | Coach gửi prompt, learner context, nhánh JSON tạo cấu trúc dự thảo/câu hỏi | Coach trả 503 nếu chưa cấu hình và 500 theo lỗi upstream. Nhánh JSON dùng AbortSignal.timeout và xử lý parse. Coach chưa đặt thời hạn cuộc gọi trong service. | `backend/src/ai/ai.service.ts:39`, `backend/src/ai/ai.service.ts:51`, `backend/src/ai/ai.service.ts:82`, `backend/src/ai/ai-json.service.ts:52` |
| SMTP/Nodemailer | Gửi thông báo đến recipient, subject và message trong queue | Timeout connect/greeting 10 giây, socket 15 giây. Claim theo trạng thái, ghi thất bại/retry, và phục hồi sending bị treo. | `backend/src/organizations/notifications.service.ts:66`, `backend/src/organizations/notifications.service.ts:84`, `backend/src/organizations/notifications.service.ts:89` |
| Backblaze B2 qua S3 SDK | Lưu, ký URL đọc và xóa media. Có driver filesystem local cho lớp MediaFilesService. | Các luồng fetch URL ký dùng AbortSignal 30 giây tại nơi gọi. Kiểm version/config SDK để xác định chính sách retry của SDK. | `backend/src/media-storage/media-storage.service.ts:56`, `backend/src/media-storage/media-storage.service.ts:87`, `backend/src/media-storage/media-storage.service.ts:133`, `backend/src/admin/media/media-files.service.ts:118` |
| YouTube IFrame API | Nạp player cho Lesson chứa video YouTube, lấy thông tin phát video. | Loader timeout 15 giây và reject khi script lỗi. Kiểm hạn chế mạng, nhúng và codec bằng trình duyệt. | `frontend/lib/youtube-player.ts:35`, `frontend/lib/youtube-player.ts:48`, `frontend/components/courses/video-player.tsx:122` |
| Trình duyệt và email client | Canvas/chữ ký, tải ảnh chứng chỉ, in và mailto. | Fallback theo UI khi tạo ảnh/in lỗi. mailto mở ứng dụng mặc định và phía web không nhận xác nhận gửi. | `frontend/components/courses/certificate.tsx:45`, `frontend/app/contact/contact-form.tsx:69`, `frontend/components/ui/signature-canvas.tsx:6` |
| PostgreSQL / Prisma CLI | Lưu dữ liệu và chạy migrations khi bootstrap. | Auto-migrate có số lần thử và khoảng chờ cấu hình riêng. Xem `schema` của DB test khi chạy CI. | `backend/prisma/schema.prisma:5`, `backend/src/prisma/auto-migrate.ts:123`, `backend/test/postgres-test-db.ts:43` |

## 9. Checklist rà soát theo từng flow

Mỗi file có checklist riêng về đường chính, validation, timeout, quyền, thao tác lặp, dữ liệu cũ hoặc rỗng và các ca riêng của flow. Trạng thái ô phản ánh kế hoạch QA cho lần rà soát này. Kết quả các lệnh đã chạy nằm ở mục 12.

| Flow | Checklist |
| --- | --- |
| [FL-01](flows/FL-01-auth.md#checklist-qa) | Đăng ký, đăng nhập và đăng xuất |
| [FL-02](flows/FL-02-catalog.md#checklist-qa) | Danh mục và chi tiết khóa |
| [FL-03](flows/FL-03-enrollment.md#checklist-qa) | Đăng ký học và duyệt yêu cầu |
| [FL-04](flows/FL-04-program.md#checklist-qa) | Lộ trình và Khóa học của tôi |
| [FL-05](flows/FL-05-dashboard-profile.md#checklist-qa) | Dashboard học tập và hồ sơ |
| [FL-06](flows/FL-06-lesson.md#checklist-qa) | Đọc nội dung và tiến độ video |
| [FL-07](flows/FL-07-homework.md#checklist-qa) | Giao, nộp, chấm, mở lại bài tập |
| [FL-08](flows/FL-08-assessment.md#checklist-qa) | Làm bài kiểm tra và cấp thêm lượt |
| [FL-09](flows/FL-09-assessment-admin.md#checklist-qa) | Soạn đề, ngân hàng câu hỏi và import |
| [FL-10](flows/FL-10-certificates.md#checklist-qa) | Cấp, duyệt và xem chứng chỉ |
| [FL-11](flows/FL-11-external-certs.md#checklist-qa) | Tải lên và xóa chứng chỉ bên ngoài |
| [FL-12](flows/FL-12-feedback.md#checklist-qa) | Đánh giá khóa và trả lời khảo sát |
| [FL-13](flows/FL-13-notifications.md#checklist-qa) | Thông báo realtime, gửi email và lịch phát |
| [FL-14](flows/FL-14-accounts-rbac.md#checklist-qa) | Người dùng, vai trò và phân quyền |
| [FL-15](flows/FL-15-orgunits.md#checklist-qa) | Cây đơn vị và chuyển nhân sự |
| [FL-16](flows/FL-16-course-admin.md#checklist-qa) | Vòng đời khóa và builder |
| [FL-17](flows/FL-17-training-rules.md#checklist-qa) | Quản lý chương trình, gắn nhãn và giao khóa |
| [FL-18](flows/FL-18-media.md#checklist-qa) | Media, tệp và thu gom |
| [FL-19](flows/FL-19-site-config.md#checklist-qa) | Cài đặt hiển thị và locale |
| [FL-20](flows/FL-20-admin-reports.md#checklist-qa) | Báo cáo quản trị, audit và xuất CSV |
| [FL-21](flows/FL-21-workspace.md#checklist-qa) | Tạo tổ chức, mời, tài khoản và team |
| [FL-22](flows/FL-22-org-training.md#checklist-qa) | Giao học, quiz, chứng chỉ và báo cáo tổ chức |
| [FL-23](flows/FL-23-team.md#checklist-qa) | Báo cáo Team Center |
| [FL-24](flows/FL-24-offline-sessions.md#checklist-qa) | Lập buổi và đăng ký học offline |
| [FL-25](flows/FL-25-attendance.md#checklist-qa) | Check-in/check-out, chữ ký và hủy điểm danh |
| [FL-26](flows/FL-26-ai.md#checklist-qa) | AI tư vấn và sinh nội dung |
| [FL-27](flows/FL-27-startup-jobs.md#checklist-qa) | Khởi động, migration và tác vụ nền |
| [FL-28](flows/FL-28-support.md#checklist-qa) | Điều hướng hỗ trợ và liên hệ |
| [FL-29](flows/FL-29-personality-assessment.md#checklist-qa) | Lời mời, lưu tiến độ, kết quả riêng tư và thống kê tổng hợp |

## 10. Bảng bug đã phát hiện

[Bảng phát hiện và ca hồi quy](BUGS.md). Mỗi mục có mức độ, màn hình/flow, bằng chứng, tác động và hướng sửa.

🔴 Critical 1 · 🟠 High 5 · 🟡 Medium 15 · 🟢 Low 4.

## 11. Đề xuất cải tiến theo ưu tiên

1. **Ưu tiên trước release tại snapshot.** Trạng thái hiện tại và kiểm chứng theo ID nằm trong bảng bug. [B-001](BUGS.md#b-001), [B-002](BUGS.md#b-002), [B-004](BUGS.md#b-004), [B-006](BUGS.md#b-006).
2. **Kiến trúc và code.** Đường đăng ký và duyệt chương trình dùng chung chính sách đăng ký cấp khóa. Xử lý tính lặp ở ghi dữ liệu. Batch tiến độ hồ sơ và đưa pagination danh mục xuống DB. Chuẩn hóa timeout, scope và lỗi của API. [B-005](BUGS.md#b-005), [B-010](BUGS.md#b-010), [B-011](BUGS.md#b-011), [B-012](BUGS.md#b-012), [B-013](BUGS.md#b-013), [B-015](BUGS.md#b-015), [B-016](BUGS.md#b-016).
3. **Hoàn thiện flow.** Nối lưu hồ sơ cho trường được cấp quyền, tách retry khỏi 404, thực thi i18n cho labels còn sót. Quyết định hợp đồng vector hóa và cờ hoàn thành attendance trước khi đưa thành hành vi người dùng. [B-007](BUGS.md#b-007), [B-008](BUGS.md#b-008), [B-017](BUGS.md#b-017), [B-018](BUGS.md#b-018), [B-021](BUGS.md#b-021).
4. **Test và CI.** Đồng bộ fixture migration, media, RBAC và eligibility chứng chỉ. [B-022](BUGS.md#b-022), [B-024](BUGS.md#b-024). Bổ sung gate build/lint/E2E Node 24 trên PostgreSQL tách biệt. Ưu tiên ma trận RBAC/tenant/proctor và regression thao tác song song, cùng smoke test theo route cho ba locale. Nền hiện có gồm lệnh lint/build, Jest, các script verify schema riêng và bộ test Team Center. `frontend/package.json:7`, `backend/package.json:18`, `backend/test/postgres-test-db.ts:43`, `backend/test/team-scope.verify.cjs:1`.

## 12. Phụ lục

### Biến môi trường

Chỉ ghi tên biến. Biến có thể xuất hiện ở template, code runtime, script hoặc test. Một số giá trị phụ thuộc driver và môi trường chạy.

| Tên biến | Nơi khai báo hoặc đọc |
| --- | --- |
| `ANNOUNCEMENT_WORKER_ENABLED` | Runtime `backend/src/admin/announcements/announcements.service.ts:57` |
| `AUTO_MIGRATE` | Template `backend/.env.example:9`, Tác vụ/test `backend/scripts/verify-team-center-phase1.cjs:14` |
| `AUTO_MIGRATE_RETRIES` | Runtime `backend/src/prisma/auto-migrate.ts:123`, Template `backend/.env.example:11` |
| `AUTO_MIGRATE_RETRY_DELAY_MS` | Runtime `backend/src/prisma/auto-migrate.ts:125`, Template `backend/.env.example:12` |
| `B2_APPLICATION_KEY` | Runtime `backend/src/media-storage/media-storage.service.ts:75`, Template `backend/.env.example:37` |
| `B2_BUCKET_NAME` | Runtime `backend/src/media-storage/media-storage.service.ts:58`, Template `backend/.env.example:35` |
| `B2_ENDPOINT` | Runtime `backend/src/media-storage/media-storage.service.ts:56`, Template `backend/.env.example:33` |
| `B2_KEY_ID` | Runtime `backend/src/media-storage/media-storage.service.ts:74`, Template `backend/.env.example:36` |
| `B2_REGION` | Runtime `backend/src/media-storage/media-storage.service.ts:57`, Template `backend/.env.example:34` |
| `DATABASE_URL` | Runtime `backend/prisma/schema.prisma:7`, Template `backend/.env.example:6`, Tác vụ/test `backend/scripts/audit-completion-change.ts:159` |
| `DEMO_PASSWORD` | Tác vụ/test `backend/scripts/seed-demo.cjs:21` |
| `EMAIL_ENABLED` | Runtime `backend/src/admin/announcements/announcements.service.ts:431`, Template `backend/.env.example:24`, Tác vụ/test `backend/scripts/preview-organizations.cjs:12` |
| `ENTERPRISE_USER_WORKER_ENABLED` | Runtime `backend/src/admin/enterprise-users/leave-date.service.ts:17`, Tác vụ/test `backend/scripts/verify-phase1.cjs:15` |
| `FRONTEND_URL` | Runtime `backend/src/ai/ai.service.ts:57`, Template `backend/.env.example:2`, Tác vụ/test `backend/scripts/team-center-browser.verify.cjs:19` |
| `HOMEWORK_FILE_PURGE_WORKER_ENABLED` | Runtime `backend/src/homework/homework-file-purge.worker.ts:25`, Tác vụ/test `backend/test/homework.e2e-spec.ts:192` |
| `JWT_SECRET` | Runtime `backend/src/auth/constants.ts:2`, Template `backend/.env.example:3`, Tác vụ/test `frontend/scripts/capture-readme.mjs:78` |
| `MEDIA_CLEANUP_WORKER_ENABLED` | Runtime `backend/src/admin/media/media-cleanup.worker.ts:21`, Template `backend/.env.example:44`, Tác vụ/test `backend/scripts/verify-phase2.cjs:18` |
| `MEDIA_LOCAL_DIR` | Runtime `backend/src/admin/media/media-files.service.ts:39`, Tác vụ/test `backend/scripts/seed-team-center-demo.ts:952` |
| `MEDIA_STORAGE_DRIVER` | Runtime `backend/src/admin/media/media-files.service.ts:44`, Template `backend/.env.example:41`, Tác vụ/test `backend/scripts/verify-phase2.cjs:15` |
| `NEXTAUTH_SECRET` | Runtime `frontend/lib/auth.ts:117`, Template `frontend/.env.example:3`, Tác vụ/test `frontend/scripts/capture-readme.mjs:90` |
| `NEXTAUTH_URL` | Template `frontend/.env.example:2` |
| `NEXT_BUILD_DIR` | Runtime `frontend/next.config.ts:4` |
| `NEXT_PUBLIC_API_URL` | Runtime `frontend/app/organizations/[id]/page.tsx:293`, Template `frontend/.env.example:1` |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Runtime `frontend/lib/site-config.ts:2`, Template `frontend/.env.example:6` |
| `NODE_ENV` | Runtime `frontend/lib/auth.ts:117`, Tác vụ/test `backend/scripts/seed-team-center-demo.ts:16` |
| `OPENROUTER_API_KEY` | Runtime `backend/src/ai/ai-json.service.ts:18`, Template `backend/.env.example:18`, Tác vụ/test `backend/scripts/verify-phase4.cjs:87` |
| `OPENROUTER_MODEL` | Runtime `backend/src/ai/ai-json.service.ts:20`, Template `backend/.env.example:19` |
| `ORG_UNIT_TRANSFER_WORKER_ENABLED` | Runtime `backend/src/admin/org-units/org-unit-transfer.service.ts:34`, Tác vụ/test `backend/test/org-unit-transfers.e2e-spec.ts:21` |
| `PLAYWRIGHT_CHANNEL` | Tác vụ/test `frontend/scripts/verify-org-unit-transfers.mjs:51` |
| `PORT` | Runtime `backend/src/main.ts:46`, Template `backend/.env.example:1` |
| `POSTGRES_DB` | Runtime `docker-compose.yml:9` |
| `POSTGRES_PASSWORD` | Runtime `docker-compose.yml:8` |
| `POSTGRES_PORT` | Runtime `docker-compose.yml:11` |
| `POSTGRES_USER` | Runtime `docker-compose.yml:7` |
| `PREVIEW_DATABASE_URL` | Tác vụ/test `backend/scripts/preview-organizations.cjs:25` |
| `PREVIEW_FRONTEND_URL` | Tác vụ/test `backend/scripts/preview-organizations.cjs:10` |
| `PREVIEW_PASSWORD` | Tác vụ/test `backend/scripts/preview-organizations.cjs:38` |
| `PREVIEW_PORT` | Tác vụ/test `backend/scripts/preview-organizations.cjs:79` |
| `SCREENSHOT_BASE_URL` | Tác vụ/test `frontend/scripts/capture-readme.mjs:33` |
| `SCREENSHOT_ORG_URL` | Tác vụ/test `frontend/scripts/capture-readme.mjs:35` |
| `SMTP_FROM` | Runtime `backend/src/organizations/notifications.service.ts:17`, Template `backend/.env.example:27`, Tác vụ/test `backend/test/admin-phase6.scenarios.cjs:482` |
| `SMTP_HOST` | Runtime `backend/src/organizations/notifications.service.ts:17`, Template `backend/.env.example:25`, Tác vụ/test `backend/test/admin-phase6.scenarios.cjs:481` |
| `SMTP_PASSWORD` | Runtime `backend/src/organizations/notifications.service.ts:84`, Template `backend/.env.example:29` |
| `SMTP_PORT` | Runtime `backend/src/organizations/notifications.service.ts:83`, Template `backend/.env.example:26` |
| `SMTP_REQUIRE_TLS` | Runtime `backend/src/organizations/notifications.service.ts:84`, Template `backend/.env.example:30` |
| `SMTP_USER` | Runtime `backend/src/organizations/notifications.service.ts:84`, Template `backend/.env.example:28` |
| `TEAM_CENTER_BROWSER_VERIFY` | Tác vụ/test `backend/scripts/verify-team-center-phase2.cjs:899` |
| `TEAM_UI_BROWSER` | Tác vụ/test `backend/scripts/team-center-browser.verify.cjs:88` |
| `TEST_DATABASE_URL` | Tác vụ/test `backend/scripts/verify-phase1.cjs:10` |
| `TRAINING_WORKER_ENABLED` | Runtime `backend/src/organizations/notifications.service.ts:19`, Template `backend/.env.example:22`, Tác vụ/test `backend/scripts/preview-organizations.cjs:11` |

### Lệnh hữu ích, migration và script

| Lệnh | Công dụng | Nguồn |
| --- | --- | --- |
| `pnpm install`, `pnpm dev` | Cài workspace và chạy dev | `package.json:10` |
| `pnpm db:up`, `pnpm db:migrate`, `pnpm db:migrate:status` | PostgreSQL dev, deploy và xem trạng thái migration | `package.json:14`, `backend/package.json:10` |
| `pnpm --filter lets-learn admin:create`, `pnpm db:seed` | Tạo quản trị viên và nạp dữ liệu demo | `backend/package.json:29`, `package.json:21` |
| `pnpm --filter lets-learn seed:offline`, `pnpm --filter lets-learn seed:sample` | Tạo fixture offline và dữ liệu mẫu theo script | `backend/package.json:31` |
| `pnpm --filter lets-learn preview:organizations` | Chạy preview organization theo script của backend | `backend/package.json:33` |
| `pnpm --filter lets-learn test:e2e --runInBand --watchman=false` | Chạy Jest E2E | `backend/package.json:28`, `backend/test/jest-e2e.json:1` |
| `pnpm --filter lets-learn-web-frontend screenshots:readme` | Tạo ảnh minh họa bằng script frontend | `frontend/package.json:12` |

Có 29 file `migration.sql` trực thuộc `backend/prisma/migrations`. Migration cơ sở dựng PostgreSQL, có migration seed workspace mặc định. `backend/prisma/migrations/20261207000000_init_postgresql/migration.sql:1`, `backend/prisma/migrations/20261207000000_init_postgresql/migration.sql:343`.

<details>
<summary>Chỉ mục công cụ trong backend/scripts và frontend/scripts</summary>

| Script | Nhóm | Entry point |
| --- | --- | --- |
| `audit-completion-change.ts` | Kiểm tra kịch bản | `backend/scripts/audit-completion-change.ts:147` |
| `create-admin.cjs` | Công cụ dev | `backend/scripts/create-admin.cjs:6` |
| `preview-organizations.cjs` | Công cụ dev | `backend/scripts/preview-organizations.cjs:24` |
| `seed-demo.cjs` | Seed hoặc fixtures | `backend/scripts/seed-demo.cjs:886` |
| `seed-enterprise.cjs` | Seed hoặc fixtures | `backend/scripts/seed-enterprise.cjs:1` |
| `seed-offline-sessions.cjs` | Seed hoặc fixtures | `backend/scripts/seed-offline-sessions.cjs:120` |
| `seed-sample-data.cjs` | Seed hoặc fixtures | `backend/scripts/seed-sample-data.cjs:72` |
| `seed-tags.cjs` | Seed hoặc fixtures | `backend/scripts/seed-tags.cjs:1` |
| `seed-team-center-demo.ts` | Seed hoặc fixtures | `backend/scripts/seed-team-center-demo.ts:948` |
| `seed-team-center-fixtures.cjs` | Seed hoặc fixtures | `backend/scripts/seed-team-center-fixtures.cjs:1` |
| `team-center-browser.verify.cjs` | Kiểm tra kịch bản | `backend/scripts/team-center-browser.verify.cjs:1` |
| `verify-announcements.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-announcements.cjs:10` |
| `verify-certificate-studio.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-certificate-studio.cjs:5` |
| `verify-live-site-settings.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-live-site-settings.cjs:8` |
| `verify-offline-course-admin.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-offline-course-admin.cjs:1` |
| `verify-org-unit-transfers.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-org-unit-transfers.cjs:9` |
| `verify-overview.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-overview.cjs:10` |
| `verify-phase1.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-phase1.cjs:7` |
| `verify-phase2.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-phase2.cjs:8` |
| `verify-phase3a.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-phase3a.cjs:8` |
| `verify-phase4.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-phase4.cjs:444` |
| `verify-phase5.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-phase5.cjs:10` |
| `verify-phase6.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-phase6.cjs:10` |
| `verify-team-center-phase1.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-team-center-phase1.cjs:66` |
| `verify-team-center-phase2.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-team-center-phase2.cjs:21` |
| `verify-training-overview-seed.cjs` | Kiểm tra kịch bản | `backend/scripts/verify-training-overview-seed.cjs:48` |
| `capture-readme.mjs` | Công cụ dev | `frontend/scripts/capture-readme.mjs:1` |
| `capture-screenshots.mjs` | Công cụ dev | `frontend/scripts/capture-screenshots.mjs:1` |
| `launch-slides.mjs` | Công cụ dev | `frontend/scripts/launch-slides.mjs:1` |
| `verify-certificate-studio.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-certificate-studio.mjs:1` |
| `verify-offline-course-admin-ui.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-offline-course-admin-ui.mjs:114` |
| `verify-org-unit-transfers.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-org-unit-transfers.mjs:1` |
| `verify-role-permissions.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-role-permissions.mjs:1` |
| `verify-roles-ui.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-roles-ui.mjs:1` |
| `verify-site-settings.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-site-settings.mjs:1` |
| `verify-team-attendance-ui.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-team-attendance-ui.mjs:77` |
| `verify-team-center-ui.mjs` | Kiểm tra kịch bản | `frontend/scripts/verify-team-center-ui.mjs:53` |

</details>

### Kết quả kiểm tra

Rà nguồn ban đầu dùng Node `22.16.0` và pnpm `10.28.2`. Chạy kiểm tra tại bản sao tạm. Dùng Node `24.24.0` trực tiếp cho lần build frontend và Jest cuối, phù hợp `.nvmrc:1`. CJS chạy Node 24 trực tiếp. Shell của các lệnh pnpm ban đầu nhận Node 24 và pnpm `10.28.2`. Một lệnh postinstall lồng gọi Node 22 qua shim, nên không dùng lần đó làm bằng chứng Node 24.

| Hạng mục | Lệnh | Kết quả |
| --- | --- | --- |
| Backend build | `pnpm --filter lets-learn build` | PASS |
| Backend TypeScript | `pnpm exec tsc --noEmit` tại backend | PASS |
| Frontend lint | `pnpm --filter lets-learn-web-frontend lint` | PASS, 0 errors và 23 warnings |
| Frontend TypeScript | `pnpm exec tsc --noEmit` tại frontend | PASS |
| Frontend build | `pnpm --filter lets-learn-web-frontend build` qua `node24 pnpm.cjs` | PASS, Turbopack xuất route manifest |
| Jest qua shim pnpm | `pnpm test:e2e --runInBand --watchman=false` tại backend | FAIL lúc load ESM NestJS, 0 test chạy |
| Jest qua Node 24 trực tiếp | `node --experimental-vm-modules node_modules/jest/bin/jest.js --config ./test/jest-e2e.json --runInBand --watchman=false` | 4/10 suite pass, 23/31 ca pass, 8 fail |
| Cửa học và chứng chỉ | `node test/course-gates-completion.verify.cjs` tại backend | PASS, 9 ca |
| Thời lượng video và migration | `node test/video-duration.verify.cjs` tại backend | PASS, 6 ca |
| Cài đặt live | `node scripts/verify-live-site-settings.cjs` tại backend | PASS, 87 kiểm tra API/DB |
| Sơ đồ | Parse Mermaid chính thức qua Node và jsdom | PASS, 31 sơ đồ |
| Route runtime | Đọc route stack Express từ `AppModule` trên PostgreSQL riêng host port 62307 | PASS, 312/312 cặp method/path khớp chỉ mục tĩnh |
| Bản đồ tài liệu | Đối chiếu bảng với AST route, schema, đường dẫn và số dòng Git | PASS cho cấu trúc và liên kết đã kiểm |

Ba script CJS chạy trên PostgreSQL 16 riêng cổng host 52841. Jest Node 24 dùng container riêng cổng host 54945. Lần chạy Jest qua shim dùng host port 64480. Các script tạo schema tạm. Không dùng PostgreSQL trên cổng 5432 của host.

Tám ca thất bại gồm 3 kịch bản homework, 1 migration, 1 media, 1 RBAC, 1 course assignment và 1 OrgUnit transfer. Ca OrgUnit transfer báo hai object MBTI có cùng nội dung hiển thị nhưng không deepStrictEqual. Chưa kiểm chứng nguyên nhân của phép so sánh này. `backend/test/homework.e2e-spec.ts:1154`, `backend/test/homework.e2e-spec.ts:1299`, `backend/test/homework.e2e-spec.ts:1446`, `backend/test/migration.e2e-spec.ts:162`, `backend/test/admin-tags-media.scenarios.cjs:159`, `backend/test/admin-org-rbac.scenarios.cjs:305`, `backend/test/admin-phase3.scenarios.cjs:662`, `backend/test/org-unit-transfers.scenarios.cjs:88`.

### Hành vi bổ sung trên worktree

- `AssessmentTimer` theo cặp assessmentId/userId lưu mã phiên, thời điểm bắt đầu, hết hạn và số lượt timed đã hết hạn. Dữ liệu `AssessmentAttempt` cũ giữ nguyên. Mã phiên đã chấm là ID của `AssessmentAttempt`. [B-004](BUGS.md#b-004).
- API admin từ chối bật `requireAttendanceForCompletion`. Sửa hồ sơ chỉ đổi tên của chủ phiên. Chứng chỉ vẫn cần bật trên khóa và workspace. [B-017](BUGS.md#b-017), [B-007](BUGS.md#b-007), [B-024](BUGS.md#b-024).
- Frontend quản trị phân biệt lỗi quyền và lỗi hạ tầng. Trang chi tiết workspace cấp thời hạn 15 giây cho API và hủy các lần tải cũ. [B-014](BUGS.md#b-014), [B-015](BUGS.md#b-015).
- Danh mục audit snapshot bên trên giữ số liệu ban đầu. Worktree thêm ba API POST start assessment, POST analyze-content và PUT profile, cùng bảng/migration `AssessmentTimer`. Bảng lỗi hiện có 27 mục và giữ ID của từng phát hiện. [Bảng bug](BUGS.md).

### ❓ CẦN XÁC NHẬN

- **Môi trường triển khai.** Cấu hình production, dịch vụ ngoài và quyền hạ tầng chưa được cung cấp. Không thấy Dockerfile ứng dụng hay CI được Git theo dõi tại commit này. Dùng `git ls-files -- '.github/*' '*Dockerfile*'` để đối chiếu. Tích hợp thực thi nằm ở mục 8.

### Phạm vi đọc và các phần chưa rà thủ công toàn bộ

- Đã đối chiếu toàn bộ 47 file `page.tsx` và 3 trạng thái framework với bảng mục 4, 314 khai báo HTTP/SSE với module registration, 53 model và 29 migration. Snapshot gồm 778 đường dẫn Git.
- Bộ chỉ mục TypeScript đã phân tích cú pháp 642 file TS/TSX/CJS/MJS/JS dưới frontend/backend, tổng 135,869 dòng vật lý. Quét văn bản cho tổng 703 file Git dạng text trong phạm vi, gồm schema, SQL và config. Chỉ mục dùng decorator, AST, import và lời gọi để hỗ trợ lần theo nguồn.
- Chưa đọc thủ công từng dòng của toàn bộ component con, dictionary i18n, file test, script fixture, CSS, lockfile và mọi SQL migration. Các chi tiết read/write và lỗi qua đường gọi sâu, JSON động, alias, app runtime, dữ liệu từ provider hoặc cấu hình ngoài repo có thể thiếu. Những file này có trong chỉ mục hoặc quét văn bản theo loại, không có lỗi giải mã văn bản trong tập đã chọn.
- Bỏ qua tài liệu Markdown cũ làm bằng chứng thực thi. README được khảo sát theo bước 1. Bỏ qua ảnh tĩnh, dependency cài đặt, build output, file môi trường thật và dữ liệu triển khai vì nằm ngoài source cần lập bản đồ hoặc có thể chứa thông tin riêng.
- Chưa chạy toàn bộ checklist UI, test trình duyệt, provider thật và các ca lặp/cross-tenant của từng flow. Điều kiện xác nhận nằm trong từng file flow và bảng bug.

## 13. Changelog

- 2026-12-10 · Tạo bản kiểm kê đầu tiên tại `d4b7c9255545fcfea20b2dc0fabe2cff0fd73749`, kèm catalog route, mô hình dữ liệu, flow QA và phát hiện.

- 2026-12-10 · B-001, B-002, B-004, B-006, B-007–B-028 · Sửa vòng đời khóa, cấu hình auth, phiên thi, hồ sơ, phân trang, xử lý lỗi UI, yêu cầu duyệt/giao học đồng thời và fixture. Bản sửa trong worktree. Jest PASS 10 suite/39 ca, Playwright với upstream giả lập và Mermaid 31 sơ đồ. Mức kiểm chứng và ca còn thiếu theo từng ID trong [BUGS.md](BUGS.md).

- 2026-12-10 · B-005 · Đăng ký và duyệt chương trình giữ chính sách cấp khóa. Phân công theo gói dùng quyền tạo phân công. Jest PASS 40/40 và Playwright với API mock PASS. Bản sửa trong worktree. [Bảng bug](BUGS.md#b-005).
