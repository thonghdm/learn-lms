# Prompt bàn giao: Team Center Phase 1 — làm tiếp Task 5 → 8

Sao chép toàn bộ nội dung dưới đây vào AI mới.

---

Bạn đang làm việc trong repo `d:\HUIYI\lets-learn-lms` (NestJS + Prisma/PostgreSQL ở `backend/`, Next.js ở `frontend/`, Windows + PowerShell 5.1: không dùng `&&`, `grep`, `head`).

## Việc cần làm
Thực hiện **Task 5, 6, 7, 8** của plan `docs/superpowers/plans/2026-12-10-team-center-phase-1.md` (đọc toàn bộ file này trước, nhất là Mục 1–3 và Task tương ứng). Làm **tuần tự từng task**. Xong mỗi task: chạy verify, **commit riêng** (`git add backend frontend` — không add file plan/docs), rồi báo cáo ngắn: đã làm gì, lệnh đã chạy + kết quả pass/fail, phần chưa kiểm thử. Trả lời bằng tiếng Việt.

Bắt buộc đọc `AGENTS.md` ở root (quy tắc repo). Điểm chính: workspace `default-academic`, ID là `string` UUID, không hardcode text UI (khai báo key trong `frontend/lib/i18n/types.ts` + đủ 3 file `locales/vi.ts`, `en.ts`, `zh-TW.ts`, dùng `useLocale()`), tái dùng component Radix trong `frontend/components/ui/` và `components/admin/`, code gọn và nhỏ.

## Đã xong (đã commit, đừng làm lại)
| Task | Commit | Nội dung |
|---|---|---|
| 1 | `66e7baa` | `enum EnrollmentStatus {ACTIVE, CANCELLED}`, `Enrollment.dueAt`, `Enrollment.assignmentRuleId`, migration `20261216100000_team_center_enrollment_foundation`, đổi mọi `'active'` → `'ACTIVE'`, `enroll()` ghi `dueAt`/`assignmentRuleId` |
| 2 | `91d0dc1` | `backend/src/team-center/`: `TeamScopeService` (`getManagedOrgUnitIds`, `getScopeSummary`, `assertOrgUnitInScope(userId, orgUnitId, managedUnitIds?)`), `TeamManagerGuard` (gắn `req.managedOrgUnitIds`, `req.managedRootUnits`), `GET /team-center/scope`, `TeamCenterModule` trong `AppModule` |
| 3 | `9e60de7` | `AdminOverviewModule` (`backend/src/admin/overview/admin-overview.module.ts`) export `ReportDataService`, `CourseProgressBatchService`, `UnitTreeReportService` |
| 4 | `67d2023` | `/team-center/filters`, `/reports/units`, `/reports/repeat-views`, `/reports/satisfaction` (+ `export.csv`), `satisfaction` thật, `ReportDataService.report(name, q, exportCsv, scope?)` |

Mẫu code để bám theo: `backend/src/team-center/team-center.controller.ts` (guard, `TeamRequest` trong `team-center.dto.ts`, helper `scoped`).

## Task 5 — Chứng chỉ nhân viên (backend)
Files: `backend/src/progress/course-completion.service.ts`, `backend/src/admin/certificates/certificates-admin.service.ts`, `backend/src/admin/certificates/template.dto.ts`, `backend/src/team-center/team-center.controller.ts`, `team-center.module.ts` (cần import module chứa `CertificatesAdminService` hoặc provide nó; hiện nó được provide trong `AdminModule`, nên có thể phải chuyển/export sang module dùng chung giống cách đã làm với `AdminOverviewModule`).
1. `reconcileEnrollment` (khoảng line 318–330): trước `tx.certificate.createMany`, đọc `tx.siteSettings.findUnique({ where:{id:'default'}, select:{autoIssueCertificates:true} })` (mặc định `true` nếu chưa có). `true` → `APPROVED` + `issuedAt=now`; `false` → `PENDING` + `issuedAt=null`. **Không** đổi điều kiện hoàn thành khóa học phía trên.
2. `CertificatesAdminService`: thêm `scope?: { allowedOrgUnitIds?: string[]; actorId?: string; enforceNonSelfReview?: boolean }` cho list/preview/review. Lọc `user.orgUnitId in allowedOrgUnitIds`; filter `source` (`ALL|COURSE|EXTERNAL`), `status`, `search` (tên NV, `employeeCode`, `courseTitle`, `certificate.id`); select thêm `user.employeeCode`, `user.orgUnit.nameI18n`, `source`, `courseId`, `createdAt`, `issuedAt`, `expiresAt`, `approvalStatus`; mỗi item có `canReview = approvalStatus==='PENDING' && userId!==actorId` và `isSelf`. `preview`/`review` ngoài phạm vi → `ForbiddenException`; tự duyệt khi `enforceNonSelfReview` → `ForbiddenException('Managers cannot approve or reject their own certificate')`; đã duyệt rồi → `ConflictException('Certificate is already reviewed')`. Route `/admin/certificates` hiện có phải giữ nguyên hành vi.
3. Endpoints (đều `TeamManagerGuard`): `GET /team-center/certificates`, `GET /team-center/certificates/:id/preview`, `POST /team-center/certificates/:id/approve`, `POST /team-center/certificates/:id/reject`. Khi có query `orgUnitId` phải gọi `scope.assertOrgUnitInScope(req.user.id, orgUnitId, req.managedOrgUnitIds)` (403 nếu ngoài phạm vi).
PASS khi: tự duyệt → 403; duyệt NV ngoài phạm vi → 403; duyệt PENDING trong nhánh con → `APPROVED`, `approvedById = manager`, `issuedAt` được gán; `autoIssueCertificates=false` thì hoàn thành khóa tạo chứng chỉ `PENDING`.

## Task 6 — Frontend contracts, i18n, MainNav, Shell
Files: `frontend/types/team-center.ts`, `frontend/lib/team-center.ts`, `frontend/components/team-center/team-center-shell.tsx`, `frontend/lib/i18n/types.ts`, `locales/{vi,en,zh-TW}.ts`, `frontend/components/layout/main-nav.tsx`. Chi tiết: plan Task 6. Response shape thật của backend: xem `unit-tree-report.service.ts` (`UnitTreeRow`, `UnitReportSummary`), `report-data.service.ts` (`satisfaction`, `repeat-views` rows), `team-scope.service.ts` (`TeamScopeSummary`). Không dùng `any`. `MainNav` gọi `GET /team-center/scope` chỉ để hiện link `/team-center` khi `hasAccess`; không đụng link `/organizations`.

## Task 7 — UI `/team-center`
Files: `frontend/app/team-center/page.tsx` và các component trong `frontend/components/team-center/` (dashboard panel, unit tree table có expand/collapse, repeat-views tab, satisfaction tab, certificates panel). Chi tiết: plan Task 7. Không có control giả; hỗ trợ Light/Dark bằng semantic token; tải CSV bằng Blob helper.

## Task 8 — Fixture & verify
Files: `backend/scripts/seed-team-center-fixtures.cjs` (idempotent) và `backend/scripts/verify-team-center-phase1.cjs`. Chi tiết topology cây 4 cấp: plan Task 8. Tái dùng/gộp các kịch bản đã có: `backend/test/team-scope.verify.cjs`, `unit-tree-report.verify.cjs`, `team-reports.verify.cjs` (đây là mẫu: tạo schema `e2e_*` riêng, `prisma migrate deploy`, boot `AppModule` từ `dist/`, gọi HTTP bằng JWT ký bằng `jwtConstants.secret`, dọn bằng `DROP SCHEMA ... CASCADE`).

## Cách verify (chạy sau mỗi task liên quan)
- Backend: `cd backend; npx tsc --noEmit` → `pnpm --filter lets-learn build` → `node test/<script>.verify.cjs`
- Frontend: `pnpm --filter lets-learn-web-frontend lint`, `cd frontend; npx tsc --noEmit`, `pnpm --filter lets-learn-web-frontend build`
- Node 22 không chạy được Jest 30 + Nest ESM, nên verify bằng script `*.verify.cjs` trên PostgreSQL schema cô lập như trên.

## Lưu ý đã gặp (tránh lặp lại)
- PowerShell `-ne` / `-replace` **không phân biệt hoa/thường**: khi đổi `'active'`→`'ACTIVE'` phải dùng `-cne`/`.Replace()`.
- Đừng dùng `Set-Content` với chuỗi chứa `\n`/`\u` trong PowerShell để sửa file JS — dùng `edit_file` hoặc viết file `.ps1` rồi chạy.
- `fetch().text()` của Node tự bỏ BOM; kiểm BOM bằng `arrayBuffer()` (3 byte đầu `EF BB BF`).
- Prisma `Course` bắt buộc `price`, `authorId`; `User` cần membership `default-academic` mới được tính trong báo cáo.
- `Enrollment.status` là enum: luôn dùng `'ACTIVE'`; trong raw SQL dùng `'ACTIVE'::"EnrollmentStatus"`.
- Chỉ commit khi verify của task đó đã pass; không `git add` các file trong `docs/`. Báo trung thực phần nào chưa kiểm thử.
