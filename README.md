# Let's Learn — Nền tảng quản lý học tập

Let's Learn là hệ thống quản lý học tập (LMS) tự host, phục vụ học cá nhân và đào tạo nội bộ theo tổ chức. Dự án kết hợp Next.js, NestJS, Prisma và PostgreSQL để quản lý khóa học, bài học, tiến độ, bài kiểm tra và chứng chỉ hoàn thành.

Dự án có hai luồng học tập: danh mục công khai trong workspace mặc định **Academic Learning** và đào tạo riêng trong từng tổ chức. Khóa học nội bộ được loại khỏi các API danh mục công khai.

## Mục lục

- [Tính năng](#tính-năng)
- [Kiến trúc và công nghệ](#kiến-trúc-và-công-nghệ)
- [Cài đặt và chạy local](#cài-đặt-và-chạy-local)
- [Tạo quản trị viên và dữ liệu mẫu](#tạo-quản-trị-viên-và-dữ-liệu-mẫu)
- [Đào tạo theo tổ chức](#đào-tạo-theo-tổ-chức)
- [Worker và email](#worker-và-email)
- [API](#api)
- [Kiểm tra dự án](#kiểm-tra-dự-án)
- [Tạo lại ảnh minh họa](#tạo-lại-ảnh-minh-họa)
- [Triển khai](#triển-khai)
- [Giới hạn và phần đang hoàn thiện](#giới-hạn-và-phần-đang-hoàn-thiện)
- [Giấy phép](#giấy-phép)

## Tính năng

Bảng dưới mô tả các chức năng có trong source. Những điểm chưa hoàn thiện và vấn đề tích hợp đã nhận diện được ghi riêng ở cuối tài liệu.

### Học viên và khóa học công khai

| Nhóm | Chức năng |
| --- | --- |
| Tài khoản | Đăng ký, đăng nhập bằng username/password, đăng xuất; mật khẩu được hash bằng bcrypt |
| Danh mục khóa học | Ảnh bìa, thông tin tác giả, số bài và lượt đăng ký; tìm theo tên, mô tả hoặc tác giả |
| Lọc và sắp xếp | Lọc theo số bài; sắp xếp theo lượt đăng ký, số bài hoặc tên khóa |
| Đăng ký học | Đăng ký khóa, kiểm tra trạng thái, API hủy đăng ký và xem các khóa đã đăng ký |
| Không gian học | Nội dung chữ, video YouTube, danh sách bài có thứ tự, chuyển bài và đánh dấu hoàn thành |
| Tiến độ | Lưu trạng thái từng bài, tính phần trăm hoàn thành; API lưu và đọc thời gian xem |
| Dashboard | Khóa đang học, bài tiếp theo, số bài hoàn thành, thời gian đã ghi nhận và tiến độ trung bình |
| Chứng chỉ | Lưu hồ sơ hoàn thành, xem chứng chỉ, tải PNG hoặc dùng phương án in |
| AI study coach | Tư vấn dựa trên mô tả khóa, tên bài và tiến độ; gọi OpenRouter khi có API key |
| Trang hỗ trợ | Giới thiệu, FAQ có tìm kiếm, liên hệ qua ứng dụng email, điều khoản và quyền riêng tư |
| Giao diện | Responsive, dark/light mode, trạng thái tải, dữ liệu rỗng và lỗi |

### Quản trị nền tảng

- Dashboard thống kê người dùng, khóa học, bài học và lượt đăng ký.
- Giao diện và API tạo, sửa, xóa người dùng, khóa học và bài học.
- Phân quyền quản trị bằng JWT và role; quyền sửa nội dung có kiểm tra tác giả.
- Script tạo quản trị viên đầu tiên và nạp dữ liệu học tập mẫu.

### Đào tạo nội bộ

| Nhóm | Chức năng |
| --- | --- |
| Tổ chức | Workspace Academic hoặc Professional, thành viên và vai trò riêng cho từng tổ chức |
| Module | Bật/tắt Teams, Assessments, Certifications, Reminders và Reports |
| Thành viên | Mời bằng link/email, phân vai trò, gán phòng ban, kích hoạt hoặc vô hiệu hóa membership |
| Đội nhóm | Tạo phòng ban, tạo/sửa team, chọn thành viên và người quản lý |
| Nội dung | Soạn khóa học, bài học, quiz và chính sách chứng chỉ |
| Giao đào tạo | Giao cho cá nhân hoặc team, đặt deadline, hủy assignment và giữ lịch sử |
| Phiên bản nội dung | Lưu snapshot yêu cầu học tại thời điểm giao khóa |
| Quiz | Trắc nghiệm một đáp án, đúng/sai, điểm đạt, giới hạn lượt làm và chấm tự động |
| Chứng chỉ | Lịch sử cấp, ngày hết hạn, chu kỳ gia hạn toàn bộ khóa hoặc chỉ làm quiz |
| Báo cáo | Lọc theo người, phòng ban, team, khóa và trạng thái; xuất CSV |
| Nhắc việc | Thông báo trong ứng dụng, nhắc deadline, quá hạn và gia hạn |
| Email | SMTP tùy chọn, trạng thái gửi, retry tự động và thao tác gửi lại bản ghi thất bại |

## Kiến trúc và công nghệ

```mermaid
flowchart LR
  Browser[Trình duyệt] --> Web[Next.js BFF / NextAuth]
  Web -->|X-Internal-API-Key| API[NestJS REST API]
  API --> DB[(Prisma / PostgreSQL)]
  API --> AI[OpenRouter - tùy chọn]
  API --> SMTP[SMTP - tùy chọn]
```

| Thành phần | Công nghệ |
| --- | --- |
| Frontend | Next.js 16, React 19, TypeScript 6, Tailwind CSS 4, Radix UI |
| Xác thực | NextAuth Credentials, Passport JWT, bcrypt |
| Backend | NestJS 12, TypeScript 6, Swagger/OpenAPI |
| Database | Prisma 6.19, PostgreSQL 16 |
| Email | Nodemailer, SMTP |
| Kiểm tra | Jest, Supertest, Playwright cho quy trình chụp ảnh |

```text
backend/
  prisma/              Schema, migrations và database local
  scripts/             Tạo admin, seed mẫu, preview tổ chức
  src/
    auth/              Đăng ký, đăng nhập, JWT và role guard
    users/             Người dùng và hồ sơ
    courses/           Khóa học công khai
    lessons/           Bài học
    enrollments/       Đăng ký học và chứng chỉ Academic
    progress/          Hoàn thành bài và thời gian xem
    admin/             Quản trị nền tảng
    organizations/     Thành viên, team, đào tạo, quiz, chứng chỉ, email
    ai/                Tích hợp study coach qua OpenRouter
  test/                Kiểm thử tích hợp và migration
frontend/
  app/                 Các trang Next.js App Router và route xác thực
  components/          Giao diện học viên, admin và tổ chức
  lib/                 API client, cấu hình auth và logic dùng chung
  public/images/       Ảnh bìa khóa học mẫu
  scripts/             Quy trình chụp ảnh tài liệu
docs/
  screenshots/         Ảnh sinh bởi script, không đưa vào Git
  image-credits.md     Nguồn ảnh Unsplash
```

Mô hình dữ liệu nằm trong [schema.prisma](backend/prisma/schema.prisma). Các nhóm chính gồm người dùng, khóa/bài học, enrollment, tiến độ; tổ chức, membership, phòng ban, team; assignment, chu kỳ đào tạo, lượt làm quiz, chứng chỉ và thông báo.

## Cài đặt và chạy local

### Yêu cầu

- **Node.js 24**, theo `.nvmrc` và cấu hình engines của dự án.
- **pnpm** cho cả backend và frontend.
- **Docker** (khuyến nghị, dùng `docker-compose.yml` đi kèm) hoặc một instance **PostgreSQL 16+**.
- API key OpenRouter nếu cần phản hồi AI thực tế.
- SMTP nếu cần gửi email; không bắt buộc để dùng link mời và thông báo trong ứng dụng.

Dùng Node phù hợp kiến trúc CPU của máy. Nếu dependencies native đã được cài bằng runtime hoặc kiến trúc khác, cần cài lại.

### Chuẩn bị môi trường

Chạy tại thư mục gốc. Nếu dùng nvm, chọn Node 24 trước khi cài dependencies; cú pháp chọn phiên bản tùy công cụ nvm đang sử dụng.

Ví dụ PowerShell cho checkout mới:

```powershell
Copy-Item backend/.env.example backend/.env
```

Nếu đã có `backend/.env`, giữ cấu hình hiện tại. Copy `frontend/.env.example` sang `frontend/.env.local` và đặt các giá trị riêng:

```dotenv
BACKEND_INTERNAL_URL=http://localhost:3001
INTERNAL_API_KEY=
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=replace-with-your-own-random-secret
TRUST_PROXY=false
NEXT_PUBLIC_SUPPORT_EMAIL=
```

Các biến backend nằm trong `backend/.env`:

| Biến | Mục đích |
| --- | --- |
| `PORT=3001` | Cổng API |
| `FRONTEND_URL=http://localhost:3000` | Origin CORS và địa chỉ gốc của link mời |
| `JWT_SECRET` | Secret ký JWT của backend |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL (`postgresql://postgres:postgres@localhost:5432/lets_learn?schema=public`) |
| `AUTO_MIGRATE=true` | Tự động chạy `prisma migrate deploy` khi backend khởi động (mặc định bật; đặt `false` để tắt) |
| `AUTO_MIGRATE_RETRIES=5` | Số lần tự thử lại khi DB mới khởi động trong Docker/CI-CD (mỗi lần cách `AUTO_MIGRATE_RETRY_DELAY_MS`, mặc định `2000`ms) |
| `TEST_DATABASE_URL` | Tùy chọn cho E2E test (mặc định dùng `DATABASE_URL` với schema tạm tách biệt) |
| `OPENROUTER_API_KEY` | API key tùy chọn cho study coach |
| `OPENROUTER_MODEL=openrouter/auto` | Model gửi tới OpenRouter |
| `TRAINING_WORKER_ENABLED=true` | Chạy worker gia hạn, nhắc việc và gửi email |
| `EMAIL_ENABLED=false` | Tắt gửi email mặc định |

Thay các secret mẫu bằng giá trị riêng. Không commit file chứa thông tin xác thực.

### Cài dependencies và database

```powershell
pnpm install
pnpm db:up
pnpm db:migrate
```

Prisma client được tạo tự động sau khi cài đặt. `pnpm db:up` khởi động PostgreSQL 16 qua `docker-compose.yml`, và `pnpm db:migrate` áp dụng migration (bao gồm khởi tạo workspace mặc định `default-academic`). Khi thay đổi `backend/prisma/schema.prisma`, dùng `pnpm db:migrate:dev -- --name <ten_migration>` để tạo migration mới. Dependencies của cả hai ứng dụng dùng chung workspace và lockfile ở thư mục gốc.

### Chạy đồng thời frontend và backend

Chạy tại thư mục gốc:

```powershell
pnpm dev
```

Turborepo chạy Next.js và NestJS song song, hiển thị log của từng ứng dụng và giữ hot reload. Backend áp dụng migration trước khi khởi động. Nhấn `Ctrl+C` để dừng cả hai. Trên Windows, nếu Turbo vẫn chờ tắt task, nhấn `Ctrl+C` thêm một lần để buộc dừng.

Để chạy riêng từng ứng dụng:

```powershell
pnpm dev:fe
pnpm dev:be
```

| Dịch vụ | Địa chỉ local |
| --- | --- |
| Ứng dụng | http://localhost:3000 |
| Backend | http://localhost:3001 |
| Swagger | http://localhost:3001/api |
| Health check | http://localhost:3001/health |

Khi `AUTO_MIGRATE=true` (mặc định), backend tự động gọi `runAutoMigrations()` trước khi khởi tạo NestJS app (áp dụng cho cả `pnpm dev`, `pnpm start:prod`, `node dist/main`, Docker hay CI/CD) và dừng ngay nếu migration lỗi. Đặt `AUTO_MIGRATE=false` nếu muốn tắt tự động migrate trên các replica phụ hoặc tách riêng bước migrate trong pipeline CI/CD. Sau khi sửa schema, generate lại Prisma client và khởi động lại backend.

## Tạo quản trị viên và dữ liệu mẫu

### Quản trị viên đầu tiên

Từ thư mục gốc, đặt biến môi trường và chạy script bằng PowerShell:

```powershell
cd backend
$env:ADMIN_EMAIL = 'admin@example.com'
$env:ADMIN_USERNAME = 'platform.admin'
$env:ADMIN_PASSWORD = 'replace-with-a-unique-password'
pnpm admin:create
Remove-Item Env:ADMIN_PASSWORD
```

Mật khẩu phải có ít nhất 12 ký tự. Script tạo tài khoản mới và membership admin trong Academic Learning; từ chối ghi đè tài khoản đã tồn tại. Ứng dụng không tự tạo tài khoản admin mặc định.

### Dữ liệu học tập mẫu

Đăng ký một tài khoản học viên qua `/auth/signup`, sau đó chạy từ thư mục `backend`:

```powershell
pnpm seed:sample demo.learner
```

Thay `demo.learner` bằng username đã đăng ký. Script yêu cầu có sẵn học viên và quản trị viên nền tảng; tạo sáu khóa miễn phí, mỗi khóa bốn bài chữ và ghi tiến độ mẫu qua progress service.

| Khóa học | Tiến độ mẫu ban đầu |
| --- | --- |
| Modern Web Development | 2/4 bài — 50% |
| Data Analysis Essentials | 4/4 bài — 100% |
| Product Design Foundations | 1/4 bài — 25% |
| Leading Collaborative Teams | 3/4 bài — 75% |
| Visual Storytelling & Photography | 0/4 bài — 0% |
| Python for Everyday Automation | 2/4 bài — 50% |

Lần seed ban đầu tạo 12 bài hoàn thành, 186 phút hoạt động và một chứng chỉ. Chạy lại tái sử dụng khóa/bài mẫu, giữ tiến độ đã có và thông tin đăng nhập. Chỉ dùng dữ liệu này trong môi trường phát triển; đây là hoạt động minh họa.

Ảnh bìa mẫu nằm tại `frontend/public/images/courses` và được phục vụ local. Nguồn ảnh được ghi trong [image-credits.md](docs/image-credits.md).

## Đào tạo theo tổ chức

Đăng nhập và mở `/organizations`. Chỉ quản trị viên nền tảng được tạo tổ chức; các thao tác bên trong dựa trên membership đang hoạt động, vai trò và module được bật.

| Vai trò trong tổ chức | Trách nhiệm chính |
| --- | --- |
| Admin | Cấu hình workspace/module, mời và quản lý thành viên, tổ chức team, quản lý đào tạo và trạng thái email |
| Instructor | Tạo khóa và quiz, sửa nội dung do mình phụ trách |
| Manager | Giao đào tạo và xem báo cáo trong phạm vi team mình quản lý |
| Learner | Học bài được giao, làm quiz và xem chứng chỉ của mình |

Vai trò toàn nền tảng và vai trò membership được lưu riêng. Một tài khoản có thể tham gia nhiều tổ chức với vai trò khác nhau. Tổ chức phải giữ ít nhất một admin đang hoạt động.

- **Academic:** cấu hình mặc định tập trung vào học tập và chứng chỉ.
- **Professional:** cấu hình mặc định bật các module đào tạo nhóm, quiz, chứng chỉ, nhắc việc và báo cáo.
- Module Reports yêu cầu Teams. Không thể tắt module mà assignment đang hoạt động hoặc đào tạo định kỳ còn phụ thuộc.
- Link mời có hạn bảy ngày, dùng một lần và yêu cầu tài khoản có email khớp lời mời.

### Vòng đời đào tạo

1. Admin hoặc instructor soạn khóa, bài, quiz và chính sách chứng chỉ.
2. Admin hoặc manager giao khóa cho người học hoặc team và chọn deadline.
3. Hệ thống lưu snapshot nội dung, câu hỏi, điểm đạt và chính sách chứng chỉ.
4. Học viên hoàn thành bài; nếu khóa có quiz thì cần đạt điểm yêu cầu.
5. Hệ thống ghi hoàn thành và cấp chứng chỉ nếu được cấu hình.
6. Worker mở chu kỳ gia hạn từ 30 ngày trước khi chứng chỉ hết hạn.

Sửa khóa áp dụng cho assignment mới; assignment và chu kỳ gia hạn hiện có giữ yêu cầu đã chụp. Giao cho team lấy các thành viên đang hoạt động tại thời điểm giao; cần giao lại để bổ sung người mới. Giao lại khóa có assignment đang hoạt động giữ tiến độ. Hủy assignment giữ lịch sử và dừng các chu kỳ gia hạn tiếp theo.

Gia hạn sớm nối tiếp ngày hết hạn cũ; gia hạn muộn tính từ ngày hoàn thành mới. Phép cộng tháng giới hạn ngày vào cuối tháng đích nếu cần. Báo cáo phân biệt trạng thái hoàn thành đào tạo với hiệu lực chứng chỉ.

## Worker và email

Worker chạy mỗi phút. Trong code hiện tại, worker **mặc định hoạt động nếu không đặt biến môi trường**; đặt `TRAINING_WORKER_ENABLED=false` để tắt. Chỉ nên bật worker trên một instance backend để tránh chạy trùng lịch.

Nhắc việc gồm cửa sổ còn một ngày, bảy ngày, chu kỳ quá hạn theo tuần và cửa sổ gia hạn 30 ngày. Sau thời gian dừng, hệ thống chỉ tạo nhắc việc thuộc cửa sổ hiện tại.

Email tắt mặc định. Cấu hình trong `backend/.env` để bật:

| Biến | Mục đích |
| --- | --- |
| `EMAIL_ENABLED=true` | Cho phép gửi email |
| `SMTP_HOST` | Máy chủ SMTP |
| `SMTP_PORT=587` | Cổng SMTP |
| `SMTP_FROM` | Địa chỉ người gửi |
| `SMTP_USER`, `SMTP_PASSWORD` | Thông tin đăng nhập nếu SMTP yêu cầu |
| `SMTP_REQUIRE_TLS=true` | Yêu cầu STARTTLS với cổng không dùng implicit TLS |

Cổng 465 dùng implicit TLS. Chỉ tắt `SMTP_REQUIRE_TLS` cho máy chủ thử nghiệm local. Khi không có SMTP, vẫn có thể dùng link mời và thông báo trong ứng dụng.

Email thất bại được thử lại tối đa năm lần với thời gian chờ tăng dần. Admin xem và thử gửi lại trong **Settings → Email delivery**. Thông báo tạo khi email bị tắt không được tự gửi bù khi bật lại.

Cơ chế gửi có thể tạo email trùng nếu tiến trình dừng sau khi SMTP đã nhận thư nhưng trước khi database ghi nhận thành công; các lần gửi dùng cùng Message-ID.

## API

Swagger tại `/api` cung cấp tài liệu endpoint. Các nhóm chính:

| Nhóm | Route tiêu biểu |
| --- | --- |
| Xác thực | `POST /auth/register`, `POST /auth/login` |
| Người dùng | `/users/profile`, `/users/:id` |
| Khóa và bài học | `/courses`, `/courses/:id`, `/lessons` |
| Đăng ký học | `/enrollments`, `/enrollments/my-courses` |
| Tiến độ | `GET /progress/video/:courseId`, `PUT /progress/video` |
| Chứng chỉ Academic | `GET /enrollments/:courseId/certificate` |
| AI | `POST /ai/study-coach` |
| Quản trị | `/admin/dashboard`, `/admin/users`, `/admin/courses`, `/admin/lessons` |
| Tổ chức | `/organizations`, `/organizations/:orgId` |
| Đào tạo tổ chức | Các tài nguyên `courses`, `teams`, `assignments`, `training`, `certificates`, `reports`, `notifications` dưới `/organizations/:orgId` |

Request được bảo vệ dùng header `Authorization: Bearer <access_token>`. API tổ chức kiểm tra thêm membership, vai trò, module và phạm vi quản lý. Đáp án quiz được loại khỏi dữ liệu trả cho học viên.

## Kiểm tra dự án

Chạy từ thư mục gốc với môi trường đã cài dependencies:

```powershell
cd backend
pnpm test --runInBand
pnpm test:e2e --runInBand --watchman=false
pnpm build

cd ../frontend
pnpm lint
pnpm build
```

Bộ test tích hợp sử dụng schema PostgreSQL tạm tách biệt (tự động xóa sau khi chạy) và bao phủ migration, cách ly tổ chức, lời mời, phạm vi manager, snapshot nội dung, chấm quiz, giới hạn lượt làm, gia hạn, nhắc việc, retry email và CSV. Test không gửi email thực tế hoặc sửa dữ liệu schema `public`.

Frontend có script Playwright phục vụ chụp ảnh và kiểm tra ảnh lỗi, API lỗi, tràn ngang trên mobile; chưa có script test giao diện tổng quát trong `package.json`. Các lệnh trên là hướng dẫn xác minh, không phải cam kết rằng checkout hiện tại đã vượt qua mọi kiểm tra.

## Tạo lại ảnh minh họa

Chuẩn bị tài khoản demo, seed dữ liệu và chạy cả backend/frontend. Từ thư mục `frontend`:

```powershell
pnpm exec playwright install chromium
pnpm screenshots:readme demo.learner
```

Script đọc database phát triển đã cấu hình, tạo session tạm cho tài khoản được chọn mà không đổi mật khẩu và không ghi session ra đĩa. Ảnh chứa tên và dữ liệu của tài khoản đó. Bố cục ảnh nằm trong `frontend/scripts/launch-slides.mjs`; đầu ra là ảnh 1270×760 ở tỷ lệ 2x.

Để có thêm ảnh tổ chức, mở backend preview với database tạm và frontend riêng. Các terminal dưới đây bắt đầu từ thư mục gốc:

```powershell
# Terminal backend preview
cd backend
$env:PREVIEW_PORT = '3012'
$env:PREVIEW_FRONTEND_URL = 'http://localhost:3013'
pnpm preview:organizations
```

```powershell
# Terminal frontend preview
cd frontend
$env:NEXT_BUILD_DIR = '.next-readme'
$env:NEXT_PUBLIC_API_URL = 'http://localhost:3012'
$env:NEXTAUTH_URL = 'http://localhost:3013'
pnpm dev -p 3013
```

```powershell
# Terminal chụp ảnh; ứng dụng chính vẫn chạy ở cổng 3000/3001
cd frontend
$env:SCREENSHOT_ORG_URL = 'http://localhost:3013'
pnpm screenshots:readme demo.learner
```

Biến `$env:` chỉ áp dụng trong terminal tương ứng. Đóng terminal preview hoặc xóa các biến đã đặt trước khi dùng lại cho môi trường khác.

## Triển khai

1. Cài dependencies và build hai ứng dụng bằng Node 24 phù hợp kiến trúc CPU máy chủ.
2. Thiết lập `JWT_SECRET`, `NEXTAUTH_SECRET` và `INTERNAL_API_KEY` riêng biệt (tối thiểu 256-bit / 32 byte ngẫu nhiên trong production, không đưa vào `NEXT_PUBLIC_*`), URL nội bộ `BACKEND_INTERNAL_URL` cho Next.js BFF và `TRUST_PROXY=true` phía sau reverse proxy HTTPS.
3. Thiết lập và sao lưu định kỳ cơ sở dữ liệu PostgreSQL (cấu hình qua biến `DATABASE_URL` trong `backend/.env`). Trong Docker production (`docker-compose.prod.yml`), giữ `postgres` chỉ nằm trong mạng nội bộ `backend_net` (`internal: true`), gắn `backend` vào cả `backend_net` và `egress_net` (không mở cổng ra host, vẫn cho phép gọi outbound tới SMTP, OpenRouter AI và Backblaze B2), và chỉ công bố cổng `frontend` (`3000` qua `public_net`).
4. Trong `backend`, chạy `pnpm exec prisma generate` và `pnpm run db:migrate` (hoặc bật `AUTO_MIGRATE=true` như trong `docker-compose.prod.yml`). Giữ Prisma CLI nếu dùng startup hook để migrate.
5. Chạy `pnpm start:prod` trong backend và `pnpm start` trong frontend, phía sau reverse proxy HTTPS.
6. Chỉ bật worker trên một instance; kiểm tra SMTP bằng hộp thư thử nghiệm trước khi gửi email thật.
7. Kiểm chứng các luồng học, quiz, chứng chỉ và gia hạn, bao gồm các điểm tích hợp bên dưới.

Migration khởi tạo PostgreSQL tự động tạo workspace mặc định **Academic Learning** (`default-academic`) để các luồng đăng ký, danh mục khóa học và chứng chỉ công khai hoạt động ngay sau khi deploy.

## Giới hạn và phần đang hoàn thiện

### Phạm vi sản phẩm

- Có trường giá khóa học nhưng chưa có thanh toán, subscription hoặc kiểm tra quyền mua khóa.
- Chưa có xác minh email, quên mật khẩu hay đăng nhập mạng xã hội trong luồng xác thực hiện tại.
- Chỉnh sửa hồ sơ trên frontend chưa lưu; tùy chọn thông báo và quyền riêng tư còn ở trạng thái “Coming soon”. Ngày tham gia trên profile đang dùng giá trị mẫu.
- Skill plan dùng track có sẵn và từ khóa trong tên khóa; learner health dùng ngưỡng tiến độ. Đây là quy tắc ứng dụng, chưa phải mô hình dự đoán AI.
- Chỉ số momentum chưa dựa trên nhật ký ngày học thực tế. Microlearning drills là gợi ý thực hành, chưa lưu và chấm bài làm.
- Mentor/cohort mới có nội dung gợi ý; chưa có hệ thống ghép mentor, chat hoặc thảo luận nhóm.
- Study coach nhận ngữ cảnh khóa và tiến độ, chưa nhận toàn bộ nội dung bài học.
- Player hiện nhúng YouTube và cho đánh dấu hoàn thành; chưa tự ghi thời gian xem dù backend có API tương ứng.
- Form liên hệ dùng `mailto:`, chưa có hệ thống ticket. Chứng chỉ là hồ sơ hoàn thành nội bộ, chưa có tích hợp công nhận bên ngoài.

### Các điểm tích hợp cần xử lý

Những điểm sau được nhận diện bằng đọc source; cần sửa và kiểm tra lại bằng luồng thực tế trước khi triển khai:

| Điểm cần xử lý | Tham chiếu |
| --- | --- |
| NextAuth ghi `session.accessToken`, trong khi trang chi tiết khóa và player đọc `session.user.accessToken`; có thể thiếu token khi gọi API | [Auth](frontend/lib/auth.ts), [chi tiết khóa](frontend/components/courses/course-detail-content.tsx), [player](frontend/components/courses/video-player.tsx) |
| `UpdateUserDto` chưa có decorator validation, có thể bị global `whitelist` loại trường khi cập nhật qua API admin | [DTO cập nhật user](backend/src/users/dto/update-user.dto.ts), [cấu hình validation](backend/src/main.ts) |
| Interceptor lọc request khóa học chưa cho qua `imageUrl` và `isPublished` dù admin service có xử lý | [Legacy access interceptor](backend/src/organizations/legacy-access.interceptor.ts) |
| Profile chưa đọc mảng `lessons` từ response tiến độ, có thể hiển thị sai số bài hoàn thành | [Profile](frontend/app/profile/page.tsx), [Progress service](backend/src/progress/progress.service.ts) |
| Session frontend có hạn 30 ngày, JWT backend có hạn một ngày; chưa có luồng refresh token | [NextAuth](frontend/lib/auth.ts), [JWT](backend/src/auth/constants.ts) |

## Chuẩn bị source để đưa lên Git

- Chỉ đưa `.env.example` lên repo; tạo `.env` và `.env.local` riêng trên từng máy.
- `NEXT_PUBLIC_SUPPORT_EMAIL` là địa chỉ liên hệ công khai tùy chọn. Để trống thì form liên hệ không gửi thư.
- Dữ liệu minh họa dùng tài khoản `demo.*` và email thuộc `example.test`; không có tài khoản người thật được nạp sẵn.
- Bộ ảnh chụp tài khoản cũ đã được gỡ. Ảnh tạo lại, database, session trình duyệt và khóa bí mật được loại khỏi Git.
- Một bản source mới không chứa thư mục `.git` cũ sẽ không mang theo lịch sử tác giả, remote hoặc file từng commit. Sửa file trong working tree không xóa dữ liệu khỏi lịch sử Git hiện có.
- Giữ thông báo bản quyền trong `LICENSE` và nguồn ảnh trong `docs/image-credits.md` khi phân phối lại phần source và tài nguyên tương ứng.

## Giấy phép

Source code phát hành theo [MIT License](LICENSE). Ảnh khóa học mẫu tuân theo Unsplash License; xem [nguồn ảnh](docs/image-credits.md).
