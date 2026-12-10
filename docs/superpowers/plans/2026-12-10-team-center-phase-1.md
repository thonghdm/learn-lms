# Team Center (Trung tâm nhóm) — Phase 1 Implementation Plan

> **For agentic workers:** This plan is executed natively in the current session; no commit is created.

**Date:** 2026-12-10  
**Target Route:** `/team-center`  
**Goal:** Xây dựng cổng **Trung tâm nhóm** (`/team-center`) dành cho quản lý đơn vị (`OrgUnit.managerUserId`) trên dữ liệu `default-academic` (`OrgUnit` + `Enrollment`), gồm Tab 1 **Bảng điều khiển nhóm** (3 sub-tab: *Thống kê theo đơn vị*, *Thống kê xem*, *Mức độ hài lòng sau khóa học*) và Tab 3 **Chứng chỉ nhân viên** (tìm kiếm, lọc, xem trước, duyệt/từ chối theo phạm vi nhóm và chặn tự duyệt), đồng thời thực hiện migration nền cho `Enrollment`.

**Architecture:** Thêm module `TeamCenterModule` tại backend (`backend/src/team-center/`) dùng chung `computeCourseProgress`, `ReportDataService` (đã refactor hỗ trợ `allowedOrgUnitIds`), và `CertificatesAdminService` (hỗ trợ scope đơn vị và chặn tự duyệt). Scope quản lý được tính bằng PostgreSQL `WITH RECURSIVE ... UNION` từ tất cả `OrgUnit` có `managerUserId = user.id`, gộp cây con và loại trùng nhân viên. Frontend dựng `/team-center` theo thiết kế Radix UI + semantic Light/Dark tokens + i18n `vi`/`en`/`zh-TW`, giữ nguyên `/organizations` và `LegacyAccessInterceptor`.

**Tech Stack:** NestJS, Prisma ORM, PostgreSQL, Next.js App Router, TypeScript, Radix UI primitives, `useLocale` (`vi` / `en` / `zh-TW`).

---

## 1. Kết quả Audit thực tế Codebase (Grounded Findings & Pitfalls)

Các phát hiện dưới đây được kiểm chứng trực tiếp từ mã nguồn hiện tại của repository:

### 1.1. `backend/src/admin/overview/report-data.service.ts`
- **Báo cáo mức độ hài lòng đang là stub (Line 136):** `if (name === 'satisfaction') return [];` — mặc dù `backend/prisma/schema.prisma` đã có `CourseReview` (lines 998–1016) và `CourseSurveyResponse` (lines 1018–1034), cùng service `backend/src/learner/course-survey.service.ts`. Phase 1 cần hiện thực hóa truy vấn thật cho `satisfaction` (hỗ trợ cả `/admin/overview/reports/satisfaction` và `/team-center/reports/satisfaction`).
- **Báo cáo `units` đang phẳng và sai logic hoàn thành (Lines 330–374):**
  - Chỉ đọc danh sách `OrgUnit` phẳng, không có cây cha–con, không roll-up số liệu cấp con lên cấp cha, không có dòng ảo `(trực thuộc)` cho nhân viên gắn trực tiếp vào đơn vị cha.
  - Thiếu `distinctEmployees`, `notCompletedEnrollments`, `overdueEnrollments`, và chỉ đọc thô `e.progress >= 100` (line 366) thay vì dùng `computeCourseProgress`.
- **Hàm `users(q)` (Lines 45–64):** Chỉ hỗ trợ lọc một `orgUnitId` đơn lẻ, chưa có bộ lọc phạm vi `allowedOrgUnitIds?: string[]` để tái sử dụng an toàn cho Manager.

### 1.2. `backend/src/admin/org-units/org-units.service.ts`
- **Chống vòng lặp cây đã có sẵn ở service (Lines 149–164):** Hàm `checkParent(db, id, parentId)` đã duyệt chuỗi tổ tiên và ném `BadRequestException('Circular org-unit ancestry')` trong cả `create` (line 169), `update` (line 206), và `import` (gọi qua `create`/`update`).
- **Hành động ở Phase 1:** Giữ nguyên `checkParent`, đồng thời bổ sung test hồi quy cho vòng lặp (`A -> B -> A`, tự tham chiếu `A -> A`) và gắn lớp bảo vệ chống lặp vô hạn ngay trong SQL `WITH RECURSIVE` (`depth <= 20` và `NOT (o.id = ANY(tree.path))`).

### 1.3. `Enrollment.status` — Pitfall nghiêm trọng cần xử lý đúng
- Trong `backend/prisma/schema.prisma` (line 476), `Enrollment.status` đang là `String @default("active")`.
- **Lưu ý quan trọng:** Giá trị `'active'` hiện tại biểu thị **vòng đời ghi danh (enrollment membership lifecycle)**, **KHÔNG PHẢI** tiến độ hoàn thành khóa học (`NOT_STARTED` / `IN_PROGRESS` / `COMPLETED`).
- Qua audit toàn bộ backend, có **23 vị trí across 8 file** yêu cầu `enrollment.status === 'active'` ngay cả sau khi học viên đã học xong hoặc để xét điều kiện cấp chứng chỉ:
  1. `backend/src/courses/courses.service.ts`: line `161`
  2. `backend/src/homework/homework.service.ts`: lines `170`, `391`, `976`, `996`, và **raw SQL** `Prisma.sql\`e."status" = 'active'\`` tại line `1209`
  3. `backend/src/learner/course-survey.service.ts`: lines `334`, `392`
  4. `backend/src/learner/learner-catalog.service.ts`: lines `127`, `330`, `550`, `578`
  5. `backend/src/learner/learner-dashboard.service.ts`: line `103`
  6. `backend/src/learner/learner-work.service.ts`: lines `43`, `335`, `765`, `884`
  7. `backend/src/lessons/lessons.service.ts`: lines `70`, `151`
  8. `backend/src/progress/course-completion.service.ts`: lines `72`, `221`
  9. `backend/src/admin/assignments/enrollment-targets.service.ts`: lines `267`, `268`
- **Quyết định kỹ thuật:** Chuẩn hóa `Enrollment.status` thành `enum EnrollmentStatus { ACTIVE, CANCELLED }` (migrate `'active'` → `'ACTIVE'`), cập nhật toàn bộ 23 vị trí (kể cả cast `'ACTIVE'::"EnrollmentStatus"` trong raw SQL ở `homework.service.ts:1209`). Trạng thái tiến độ học tập (`NOT_STARTED | IN_PROGRESS | COMPLETED`) chỉ tính thông qua `computeCourseProgress` (`backend/src/learner/learning-progress.util.ts:51`).

### 1.4. `backend/src/admin/assignments/enrollment-targets.service.ts`
- Hàm `users()` (lines 128–145) đã thực hiện mở rộng `orgUnitIds` từ đơn vị cha xuống toàn bộ đơn vị con.
- Hàm `enroll(db, users, courses)` (lines 261–273) hiện chỉ upsert `{ userId, courseId, status: 'active' }`, **chưa ghi `dueAt` và `assignmentRuleId`**. Cần mở rộng để lưu `dueAt` và `assignmentRuleId` từ `CourseAssignmentRule` khi tạo/cập nhật enrollment (giữ `dueAt` sớm hơn nếu user nhận nhiều rule cho cùng khóa học).

### 1.5. `backend/src/progress/course-completion.service.ts` & `backend/src/learner/learner-certificates.service.ts`
- `reconcileEnrollment()` (`course-completion.service.ts:318–330`) đang tạo `Certificate` (`id: \`academic-\${enrollment.id}\``) với mặc định `approvalStatus = APPROVED` và `issuedAt = new Date()`, **chưa kiểm tra `SiteSettings.autoIssueCertificates`**.
- `LearnerCertificatesService.createExternal()` (`learner-certificates.service.ts:168–184`) tạo chứng chỉ ngoài hệ thống với `source = EXTERNAL`, `approvalStatus = PENDING`.
- Ở Task 5, chỉ chỉnh tối thiểu phần tạo `Certificate` cuối `reconcileEnrollment()` để đọc `SiteSettings.autoIssueCertificates`: nếu `true` thì `APPROVED` + `issuedAt = now`, nếu `false` thì `PENDING` + `issuedAt = null`. **Không** thay đổi điều kiện xét hoàn thành khóa học trong `reconcileEnrollment`.

### 1.6. `frontend/components/layout/main-nav.tsx` & `frontend/lib/auth.ts`
- NextAuth JWT session (`frontend/lib/auth.ts:62–82`) chỉ lưu `{ id, email, name, role, accessToken }`, không có thông tin `OrgUnit.managerUserId`.
- Không nhồi thêm claim dễ cũ vào JWT; thay vào đó cung cấp `GET /team-center/scope` trả về `{ hasAccess: boolean, ... }` (status `200`, không ném `403`) để `MainNav` chỉ hiển thị mục điều hướng `/team-center` cho người đang quản lý ít nhất 1 `OrgUnit` active.

---

## 2. Bảng 10 Quyết định Kiến trúc đã chốt

| # | Quyết định | Chốt thực thi | Lý do & Chi tiết triển khai |
|---|---|---|---|
| 1 | Route | **`/team-center` mới**, giữ nguyên `/organizations` | Hai hệ dữ liệu độc lập (`OrgUnit` vs `Organization/Department/Team`), rollback an toàn |
| 2 | Nguồn dữ liệu | `OrgUnit` + `Enrollment` của `default-academic` | Khớp mô hình cây đơn vị, bài tập, khảo sát, chứng chỉ enterprise |
| 3 | Phạm vi Manager | Cây con của **mọi** `OrgUnit` có `managerUserId = user`, gộp và loại trùng | Một user có thể làm trưởng nhiều đơn vị; dùng `WITH RECURSIVE ... UNION` |
| 4 | Đơn vị nhân viên | Theo `User.orgUnitId` hiện tại, **bỏ qua `OrgUnitTransfer`** ở Phase 1 | Nhất quán mỗi nhân viên thuộc 1 đơn vị tại thời điểm thống kê |
| 5 | Hạn hoàn thành | Thêm `Enrollment.dueAt` + `Enrollment.assignmentRuleId` (nullable) | `CourseAssignmentRule` lưu JSON targets, không join trực tiếp được; cần index để tính KPI "Quá hạn" nhanh |
| 6 | Rule gán cho cha | **Áp xuống đơn vị con** | `EnrollmentTargetsService.users()` đã expand đơn vị con; kết hợp ghi `dueAt` xuống `Enrollment` |
| 7 | `Enrollment.status` | Chuẩn hóa thành `enum EnrollmentStatus { ACTIVE, CANCELLED }` | Tránh string tự do; tách bạch trạng thái ghi danh (`ACTIVE`/`CANCELLED`) với trạng thái học tập |
| 8 | Hoàn thành khóa học | Dùng chung `computeCourseProgress`, không đọc `Enrollment.progress` thô | Đảm bảo số liệu khớp 100% với Learner Dashboard (xét cả lesson, homework bắt buộc, assessment bắt buộc) |
| 9 | Duyệt chứng chỉ | Chỉ duyệt nhân sự trong phạm vi nhóm, **chặn tự duyệt chứng chỉ của chính mình** | Tránh xung đột lợi ích kể cả khi Manager là học viên thuộc chính đơn vị mình quản lý |
| 10 | Điểm danh offline | Làm ở **Phase 2**, chưa nối vào điều kiện hoàn thành khóa | Không chạm vùng `reconcileEnrollment` đang ổn định |

---

## 3. Global Constraints & Architecture Invariants

- **Workspace isolation:** Mọi truy vấn trong `/team-center` khóa chặt `organizationId = 'default-academic'`. Không thay đổi `LegacyAccessInterceptor` hay các route `/organizations*`.
- **UUID identifiers:** Mọi ID thực thể (`userId`, `orgUnitId`, `courseId`, `enrollmentId`, `certificateId`) là `string` UUID ở cả backend và frontend.
- **No query-in-loop (N+1):** Các hàm tổng hợp báo cáo (`course-progress-batch.service.ts`, `unit-tree-report.service.ts`, `report-data.service.ts`) phải truy vấn theo lô (`in: [...]`), tuyệt đối không query Prisma bên trong vòng lặp từng nhân viên/khóa học.
- **Zero hardcoded UI text:** Toàn bộ nhãn, cột bảng, tooltip, filter, status badge, aria-label, modal, thông báo lỗi/rỗng/toast phải đặt trong `frontend/lib/i18n/types.ts` và dịch đủ 3 file `vi.ts`, `en.ts`, `zh-TW.ts` qua `useLocale()`.
- **UI & Accessibility:** Tái sử dụng Radix UI primitives và semantic color tokens (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `Badge`, `Button`, `SelectField`, `EmptyState`, `ErrorState`) hỗ trợ cả Light/Dark mode và điều hướng bàn phím.
- **No commit:** Không tạo git commit trong quá trình thực thi.

---

## 4. Chi tiết từng Task (Phase 1)

### Task 1: Migration nền (`Enrollment.dueAt`, `Enrollment.assignmentRuleId`, `enum EnrollmentStatus`, Indexes & Assignment Rule Sync)

**Mục tiêu:** Thiết lập schema chuẩn cho `Enrollment` trước khi xây dựng báo cáo và kiểm tra quá hạn.

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/<timestamp>_team_center_enrollment_foundation/migration.sql`
- Modify: `backend/src/courses/courses.service.ts`
- Modify: `backend/src/homework/homework.service.ts`
- Modify: `backend/src/learner/course-survey.service.ts`
- Modify: `backend/src/learner/learner-catalog.service.ts`
- Modify: `backend/src/learner/learner-dashboard.service.ts`
- Modify: `backend/src/learner/learner-work.service.ts`
- Modify: `backend/src/lessons/lessons.service.ts`
- Modify: `backend/src/progress/course-completion.service.ts`
- Modify: `backend/src/admin/assignments/enrollment-targets.service.ts`
- Modify: `backend/src/admin/assignments/assignments.service.ts`
- Modify: `backend/src/admin/assignments/enrollment-requests.service.ts`

**Schema & Migration Details:**
1. Thêm enum và relation trong `backend/prisma/schema.prisma`:
   ```prisma
   enum EnrollmentStatus {
     ACTIVE
     CANCELLED
   }
   ```
2. Cập nhật `User`: thêm `@@index([orgUnitId])`.
3. Cập nhật `CourseAssignmentRule`: thêm relation `enrollments Enrollment[]`.
4. Cập nhật `Enrollment`:
   - `status EnrollmentStatus @default(ACTIVE)`
   - `dueAt DateTime?`
   - `assignmentRuleId String?`
   - `assignmentRule CourseAssignmentRule? @relation(fields: [assignmentRuleId], references: [id], onDelete: SetNull)`
   - `@@index([courseId, status])`
   - `@@index([dueAt])`
5. Viết SQL migration an toàn dữ liệu trong `migration.sql`:
   - Tạo `CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'CANCELLED');`
   - `ALTER TABLE "Enrollment" ALTER COLUMN "status" DROP DEFAULT;`
   - `ALTER TABLE "Enrollment" ALTER COLUMN "status" TYPE "EnrollmentStatus" USING (CASE WHEN UPPER("status") = 'CANCELLED' THEN 'CANCELLED'::"EnrollmentStatus" ELSE 'ACTIVE'::"EnrollmentStatus" END);`
   - `ALTER TABLE "Enrollment" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';`
   - Thêm cột `"dueAt"` (`TIMESTAMP(3)`), `"assignmentRuleId"` (`TEXT`), FK `ON DELETE SET NULL`, và các index `User_orgUnitId_idx`, `Enrollment_courseId_status_idx`, `Enrollment_dueAt_idx`.
   - **Data backfill:** Với các `Enrollment` đã có và `CourseAssignmentRule` có `policy = 'AUTO_ENROLL'` kèm `dueAt IS NOT NULL`, khớp `userIds`, `roleIds`, và cây `orgUnitIds` (mở rộng xuống đơn vị con) để điền `dueAt` (ưu tiên hạn sớm nhất) và `assignmentRuleId` nếu `Enrollment.dueAt` đang null.

**Code Updates:**
- [ ] Đổi toàn bộ 23 vị trí `'active'` sang `EnrollmentStatus.ACTIVE` (hoặc `'ACTIVE'`) ở 9 file backend đã liệt kê ở Mục 1.3; đặc biệt sửa raw SQL tại `backend/src/homework/homework.service.ts:1209` thành `Prisma.sql\`e."status" = 'ACTIVE'::"EnrollmentStatus"\``.
- [ ] Mở rộng `EnrollmentTargetsService.enroll(db, users, courses, options?: { dueAt?: Date | null; assignmentRuleId?: string | null })`:
  - Khi `create`: ghi `status: EnrollmentStatus.ACTIVE`, `dueAt`, `assignmentRuleId`.
  - Khi `update` (đã tồn tại enrollment): cập nhật `status: EnrollmentStatus.ACTIVE`, giữ `dueAt` sớm hơn nếu cả cũ và mới đều có `dueAt` (hoặc gán `dueAt` mới nếu cũ đang `null`), cập nhật `assignmentRuleId` tương ứng.
- [ ] Truyền `{ dueAt: rule.dueAt, assignmentRuleId: rule.id }` từ `AssignmentsService.create()` (`assignments.service.ts:277`) khi `policy === 'AUTO_ENROLL'`.
- [ ] Trong `EnrollmentRequestsService.review()`, nếu `approve === true`, tìm các `CourseAssignmentRule` khớp user + course/program để truyền `dueAt` sớm nhất (nếu có) vào `targets.enroll()`.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu `npx prisma migrate deploy` chạy sạch trên PostgreSQL trống và DB có sẵn dữ liệu `'active'`; toàn bộ `tsc --noEmit` & build backend pass; kiểm tra query `SELECT DISTINCT status FROM "Enrollment"` chỉ còn `'ACTIVE'` / `'CANCELLED'`.
- `FAIL` nếu còn bất kỳ chuỗi `'active'` nào so sánh với `Enrollment.status` hoặc raw SQL báo lỗi mismatch type `text = "EnrollmentStatus"`.

---

### Task 2: Team Scope Service (`getManagedOrgUnitIds`), Guard & Kiểm tra chống vòng lặp cây

**Mục tiêu:** Cung cấp tầng xác thực phạm vi quản lý chính xác tuyệt đối, chống rò dữ liệu chéo đơn vị và chống vòng lặp cây `OrgUnit`.

**Files:**
- Create: `backend/src/team-center/team-scope.service.ts`
- Create: `backend/src/team-center/team-manager.guard.ts`
- Create: `backend/src/team-center/team-center.controller.ts` (khởi tạo trước route `GET /team-center/scope`)
- Create: `backend/src/team-center/team-center.module.ts`
- Modify: `backend/src/app.module.ts`
- Modify / Add test: `backend/src/admin/org-units/org-units.service.spec.ts` (hoặc script test tích hợp)

**Interfaces (`TeamScopeService`):**
```ts
export interface TeamScopeSummary {
  hasAccess: boolean;
  managedRootUnits: {
    id: string;
    code: string;
    nameI18n: unknown;
    type: OrgUnitType;
    parentId: string | null;
  }[];
  managedUnitIds: string[];
  totalUnits: number;
  totalEmployees: number; // distinct active users in default-academic inside managedUnitIds
}
```
- `getManagedRootUnits(userId: string)` — lấy tất cả `OrgUnit` có `managerUserId = userId` và `active = true`.
- `getManagedOrgUnitIds(userId: string): Promise<string[]>` — chạy SQL `WITH RECURSIVE` dùng `UNION` trên PostgreSQL:
  ```sql
  WITH RECURSIVE tree AS (
    SELECT id, ARRAY[id] AS path, 1 AS depth
    FROM "OrgUnit"
    WHERE "managerUserId" = $1 AND "active" = TRUE
    UNION
    SELECT o.id, tree.path || o.id, tree.depth + 1
    FROM "OrgUnit" o
    INNER JOIN tree ON o."parentId" = tree.id
    WHERE o."active" = TRUE
      AND tree.depth < 20
      AND NOT (o.id = ANY(tree.path))
  )
  SELECT DISTINCT id FROM tree;
  ```
- `getScopeSummary(userId: string): Promise<TeamScopeSummary>` — tính `totalUnits = managedUnitIds.length` và `totalEmployees` đếm distinct user (`active = true`, `memberships` thuộc `default-academic`, `orgUnitId IN managedUnitIds`).
- `assertOrgUnitInScope(userId: string, orgUnitId: string): Promise<string[]>` — nếu `orgUnitId` không nằm trong `managedUnitIds`, ném `ForbiddenException`. Nếu hợp lệ, trả về danh sách ID gồm chính `orgUnitId` và toàn bộ đơn vị con của nó (để lọc cây).

**Routes & Guard:**
- `GET /team-center/scope` (`@UseGuards(JwtAuthGuard)` — **không** gắn `TeamManagerGuard`): trả `TeamScopeSummary` cho mọi user đã đăng nhập (`hasAccess: false` nếu không quản lý đơn vị nào).
- `TeamManagerGuard`: gắn trên toàn bộ các endpoint dữ liệu còn lại của `TeamCenterController`; đọc `getManagedOrgUnitIds(req.user.id)`, nếu mảng rỗng ném `ForbiddenException('User does not manage any active organization unit')`, ngược lại gắn `req.managedOrgUnitIds` và `req.managedRootUnits`.

**Steps:**
- [ ] Tạo `TeamScopeService`, `TeamManagerGuard`, `TeamCenterController` (route `scope`), `TeamCenterModule` và đăng ký vào `AppModule`.
- [ ] Viết test kiểm tra rò dữ liệu (chạy trên schema PostgreSQL cô lập):
  1. Manager A không thể thấy đơn vị/nhân viên của Manager B kể cả khi truyền trực tiếp `?orgUnitId=<unitB>` (nhận `403`).
  2. Manager đơn vị cha thấy được đơn vị con; Manager đơn vị con **không** thấy được đơn vị cha hay đơn vị anh em (nhận `403` khi truyền `orgUnitId` của cha/anh em).
  3. Manager quản lý 2 nhánh lồng nhau (hoặc 2 nhánh rời nhau) có `managedUnitIds` được loại trùng hoàn toàn.
  4. User bình thường không quản lý đơn vị nào gọi `/team-center/scope` nhận `{ hasAccess: false }` (`200`), gọi `/team-center/reports/units` nhận `403`.
  5. Test `OrgUnitsService.update` / `create` từ chối tạo vòng lặp cây `A -> B -> A` và `A -> A` với `BadRequestException`.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu tất cả 5 kịch bản test rò dữ liệu và vòng lặp pass trên PostgreSQL thật.
- `FAIL` nếu có bất kỳ endpoint nào trả dữ liệu ngoài `managedUnitIds` khi truyền query `orgUnitId` tùy ý, hoặc vòng lặp cây gây treo/stack overflow.

---

### Task 3: Shared Progress Batch Evaluator & Hierarchical Unit Report Aggregator

**Mục tiêu:** Dùng chung một bộ tính tiến độ chính xác (`computeCourseProgress`) và một bộ tổng hợp cây đơn vị cho cả `/admin` và `/team-center`, khớp số liệu và cấu trúc Hình 1 (*Bảng điều khiển nhóm*).

**Files:**
- Create: `backend/src/admin/overview/course-progress-batch.service.ts`
- Create: `backend/src/admin/overview/unit-tree-report.service.ts`
- Modify: `backend/src/admin/overview/admin-overview.module.ts` (export các service dùng chung)

**Interfaces & Aggregation Rules:**
1. **`CourseProgressBatchService.evaluateEnrollments(enrollments)`:**
   - Nhận danh sách `{ id, userId, courseId, progress, dueAt }` (`status = ACTIVE`).
   - Query theo lô (tối đa 5 query cố định, không query trong loop):
     - `Lesson` của `courseIds`
     - `VideoProgress` của `(userId, courseId)`
     - `HomeworkAssignment` (`status = PUBLISHED`, `requiredForCompletion = true`) + `HomeworkSubmission` (`currentStatus = APPROVED`)
     - `CourseAssessmentLink` (`requiredForCompletion = true`, `assessment.status = PUBLISHED`) + `AssessmentAttempt` (`passed = true`)
   - Gọi `computeCourseProgress(...)` cho từng enrollment để trả về `Map<enrollmentId, { progress, completed, status, overdue }>`:
     - `overdue = !completed && enrollment.dueAt != null && enrollment.dueAt < now`.
2. **`UnitTreeReportService.buildUnitReport(params)`:**
   - Đầu vào: `{ allowedOrgUnitIds?: string[]; rootOrgUnitId?: string; courseId?: string; search?: string }`.
   - Quy tắc tính số liệu cho mỗi node `OrgUnit` trong cây:
     - **Nhân viên trực thuộc đơn vị `U`:** users thuộc `default-academic` có `active = true` và `user.orgUnitId === U.id`.
     - **Nhân viên gộp (rolled-up) của node `U`:** hợp tất cả nhân viên trực thuộc `U` và toàn bộ các node con cháu thuộc phạm vi hiển thị, **loại trùng theo `userId`**.
     - **Các chỉ số của mỗi dòng:**
       - `employeeCount`: số nhân viên đã loại trùng.
       - `requiredEnrollments` (*Lượt cần học*): tổng số `Enrollment` (`status = ACTIVE`, lọc theo `courseId` nếu có) của tập nhân viên đó.
       - `completedEnrollments` (*Đã hoàn thành*): số lượt có `completed === true`.
       - `notCompletedEnrollments` (*Chưa hoàn thành*): `requiredEnrollments - completedEnrollments`.
       - `completionRate` (*Tỷ lệ hoàn thành*): `requiredEnrollments > 0 ? Math.round((completedEnrollments / requiredEnrollments) * 100) : 0`.
       - `overdueEnrollments` (*Quá hạn*): số lượt có `overdue === true`.
       - `averageProgress` (*Tiến độ TB*): trung bình cộng `progress` trên `requiredEnrollments` (làm tròn nguyên).
   - **Dòng ảo `(trực thuộc)`:**
     - Nếu đơn vị `U` **vừa có đơn vị con** (trong phạm vi) **vừa có ít nhất 1 nhân viên gắn trực tiếp `user.orgUnitId === U.id`**, chèn thêm 1 dòng con ảo `isDirectRow: true` (ID gợi ý `${U.id}::direct`, label gắn cờ `isDirectRow = true` để frontend hiển thị `<Tên đơn vị> (trực thuộc)`) nằm trong `children` của `U`.
   - **KPI tổng quan (Summary Card ở đầu Hình 1):**
     - `completionRate`, `distinctEmployees`, `totalEnrollments`, `completedEnrollments`, `overdueEnrollments`, `averageProgress` tính trên toàn bộ tập nhân viên đã loại trùng thuộc bộ lọc hiện hành (`rootOrgUnitId` hoặc toàn bộ `allowedOrgUnitIds`).
   - **Chế độ hiển thị cây & flatten CSV:**
     - API JSON trả về `summary` + `tree: UnitTreeRow[]` (đã loại trùng ở các root quản lý; khi lọc `rootOrgUnitId`, trả các con trực tiếp + dòng `(trực thuộc)` của node được chọn hoặc chính node đó làm root có thể mở rộng).
     - Hàm `flattenForCsv(tree)` xuất CSV UTF-8 BOM (`\ufeff`) giữ thứ tự phân cấp + cờ `(trực thuộc)` ở tên đơn vị.

**Steps:**
- [ ] Tạo `CourseProgressBatchService` dùng `computeCourseProgress`.
- [ ] Tạo `UnitTreeReportService` tính KPI, roll-up cây, dòng `(trực thuộc)`, và CSV flatten.
- [ ] Export cả hai service từ `AdminOverviewModule`.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu:
  - Tổng số query cho 1 lần gọi `buildUnitReport` là hằng số (không phụ thuộc số user/đơn vị).
  - Một user có `enrollment.progress = 100` nhưng chưa qua bài tập/bài thi bắt buộc bị tính là **chưa hoàn thành** (`completed: false`), khớp với Learner Dashboard.
  - Đơn vị cha có 3 NV trực tiếp + 2 đơn vị con (mỗi đơn vị 5 NV) → dòng cha báo 13 NV, mở ra thấy 2 đơn vị con (5 NV) + 1 dòng `(trực thuộc)` (3 NV).
- `FAIL` nếu đếm trùng nhân viên khi gộp cây hoặc tổng hợp sai chỉ số `overdueEnrollments`.

---

### Task 4: Scoped Reports API (`units`, `repeat-views`, `satisfaction`) cho `/team-center` và `/admin`

**Mục tiêu:** Mở 3 báo cáo khớp 3 sub-tab của Hình 1 cho Manager tại `/team-center`, đồng thời vá stub `satisfaction` và nâng cấp `units` ở `/admin`.

**Files:**
- Modify: `backend/src/admin/overview/report-data.service.ts`
- Modify: `backend/src/admin/overview/overview.dto.ts`
- Modify: `backend/src/admin/overview/admin-overview.controller.ts`
- Modify: `backend/src/team-center/team-center.controller.ts`
- Modify: `backend/src/team-center/team-center.module.ts`
- Create: `backend/src/team-center/team-center.dto.ts`

**Interfaces & Endpoints (`TeamCenterController` — yêu cầu `JwtAuthGuard` + `TeamManagerGuard`):**
1. `GET /team-center/filters`
   - Trả về:
     - `units`: cây/danh sách `OrgUnit` trong `managedUnitIds` (để đổ vào dropdown *"Tất cả đơn vị"*).
     - `courses`: danh sách `Course` (`organizationId = 'default-academic'`, `status = PUBLISHED`, sắp xếp theo `title`) có học viên thuộc phạm vi hoặc toàn bộ khóa `PUBLISHED` để lọc *"Tất cả khóa học"*.
2. `GET /team-center/reports/units` & `GET /team-center/reports/units/export.csv`
   - Query DTO: `orgUnitId?`, `courseId?`, `search?`.
   - Nếu có `orgUnitId` (khác `'ALL'`): gọi `teamScope.assertOrgUnitInScope(user.id, orgUnitId)` (403 nếu ngoài phạm vi).
   - Gọi `UnitTreeReportService.buildUnitReport({ allowedOrgUnitIds, rootOrgUnitId, courseId, search })`.
3. `GET /team-center/reports/repeat-views` & `GET /team-center/reports/repeat-views/export.csv`
   - Query DTO: `orgUnitId?`, `courseId?`, `minViews` (default `2`), `search?`, `page`, `pageSize`.
   - Gọi `ReportDataService.report('repeat-views', q, exportCsv, { allowedOrgUnitIds })`.
4. `GET /team-center/reports/satisfaction` & `GET /team-center/reports/satisfaction/export.csv`
   - Query DTO: `orgUnitId?`, `courseId?`, `search?`, `page`, `pageSize`.
   - Hiện thực hóa thật trong `ReportDataService`:
     - Nguồn dữ liệu: `CourseReview` (cung cấp `rating`, `comment`, `anonymous`, `createdAt`, `updatedAt`) kết hợp `CourseSurveyResponse` (nếu có câu trả lời khảo sát chi tiết / câu hỏi kiểu `SCALE` 0–10 để tính `npsScore`, fallback từ `rating`: Promoter = rating 5, Passive = rating 4, Detractor = rating 1–3 nếu không có câu hỏi `SCALE`).
     - **Bảo mật ẩn danh:** Nếu `anonymous === true`, ẩn danh tính người học (`username`, `email`, `employeeCode` trả về `null`, đánh dấu `anonymous: true`).
     - `summary`: `{ averageRating, npsScore, totalResponses }`.

**Backwards Compatibility (`/admin/overview`):**
- Giữ nguyên contract phân trang `{ summary, items, pagination }` cho `repeat-views` và `satisfaction` ở `/admin/overview/reports/*`.
- Với `/admin/overview/reports/units`: giữ `items` phẳng (hoặc bổ sung thêm `summary` + `tree` mà không làm vỡ field cũ `unitId`, `unitNameI18n`, `totalUsers`, `totalEnrollments`, `completedEnrollments`, `averageProgress`).

**Steps:**
- [ ] Thêm `ReportScope { allowedOrgUnitIds?: string[] }` vào `ReportDataService.report()` và cập nhật `users()` để hỗ trợ `orgUnitId: { in: allowedOrgUnitIds }` (khi có `q.orgUnitId` đã được assert nằm trong `allowedOrgUnitIds`, thu hẹp về subtree của `q.orgUnitId`).
- [ ] Cài đặt logic báo cáo `satisfaction` trong `ReportDataService` (join `CourseReview` + `CourseSurveyResponse` + `Course` + `User`).
- [ ] Thêm các route `filters`, `reports/units`, `reports/repeat-views`, `reports/satisfaction` + `.csv` vào `TeamCenterController`.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu `GET /team-center/reports/satisfaction` trả về số liệu thật từ `CourseReview`/`CourseSurveyResponse` và ẩn danh người đánh giá khi `anonymous = true`; `GET /team-center/reports/repeat-views` chỉ trả về user trong cây quản lý; export CSV có BOM UTF-8 mở chuẩn tiếng Việt/Trung trên Excel.
- `FAIL` nếu Manager A lọc `orgUnitId` của Manager B mà không nhận `403`, hoặc `satisfaction` vẫn trả mảng rỗng khi DB có dữ liệu review.

---

### Task 5: Chứng chỉ nhân viên (Scoped API + Chặn tự duyệt + `autoIssueCertificates` Alignment)

**Mục tiêu:** Cung cấp đầy đủ API cho Tab 3 **Chứng chỉ nhân viên** (Hình 3) theo phạm vi quản lý và đảm bảo chặn tự duyệt.

**Files:**
- Modify: `backend/src/progress/course-completion.service.ts` (alignment nhỏ đọc `SiteSettings.autoIssueCertificates`)
- Modify: `backend/src/admin/certificates/certificates-admin.service.ts`
- Modify: `backend/src/admin/certificates/template.dto.ts`
- Modify: `backend/src/team-center/team-center.controller.ts`
- Modify: `backend/src/team-center/team-center.module.ts`

**Implementation Details:**
1. **`CourseCompletionService.reconcileEnrollment` (`course-completion.service.ts:318–330`):**
   - Trước khi `tx.certificate.createMany`, đọc `tx.siteSettings.findUnique({ where: { id: 'default' }, select: { autoIssueCertificates: true } })` (mặc định `true` nếu chưa có record).
   - Nếu `autoIssueCertificates === true`: `approvalStatus: 'APPROVED'`, `issuedAt: new Date()`.
   - Nếu `autoIssueCertificates === false`: `approvalStatus: 'PENDING'`, `issuedAt: null`.
   - Không sửa đổi bất kỳ điều kiện xét hoàn thành nào phía trên line 318.
2. **Mở rộng `CertificatesAdminService` (dùng chung cho `/admin/certificates` và `/team-center/certificates`):**
   - Thêm tham số tùy chọn `scope?: { allowedOrgUnitIds?: string[]; actorId?: string; enforceNonSelfReview?: boolean }`:
     - Khi có `allowedOrgUnitIds`: lọc `user: { orgUnitId: { in: allowedOrgUnitIds } }`.
     - Hỗ trợ filter `source` (`ALL | COURSE | EXTERNAL`) bên cạnh `status` (`ALL | PENDING | APPROVED | REJECTED`) và `search` (tìm theo tên nhân viên, `employeeCode`, `courseTitle`, `certificate.id`).
     - Select thêm `user.employeeCode`, `user.orgUnit` (`nameI18n`), `source`, `courseId`, `createdAt`, `issuedAt`, `expiresAt`, `approvalStatus`.
     - Trong từng item trả về cho `/team-center/certificates`, đính kèm cờ `canReview = item.approvalStatus === 'PENDING' && item.userId !== actorId` và `isSelf = item.userId === actorId`.
   - Trong `preview(id, scope)`: nếu có `allowedOrgUnitIds`, kiểm tra `certificate.user.orgUnitId` phải thuộc `allowedOrgUnitIds`, nếu không ném `ForbiddenException`.
   - Trong `review(id, actorId, status, dto, scope)`:
     - Kiểm tra tồn tại trong `default-academic`.
     - Nếu có `allowedOrgUnitIds`: kiểm tra `certificate.user.orgUnitId` thuộc `allowedOrgUnitIds` (`ForbiddenException` nếu ngoài phạm vi).
     - Nếu `scope?.enforceNonSelfReview` và `certificate.userId === actorId`: ném `ForbiddenException('Managers cannot approve or reject their own certificate')`.
     - Nếu `certificate.approvalStatus !== 'PENDING'`: ném `ConflictException('Certificate is already reviewed')`.
3. **Endpoints trong `TeamCenterController` (`TeamManagerGuard`):**
   - `GET /team-center/certificates`
   - `GET /team-center/certificates/:id/preview`
   - `POST /team-center/certificates/:id/approve`
   - `POST /team-center/certificates/:id/reject`

**Tiêu chí PASS/FAIL:**
- `PASS` nếu:
  - Manager gọi `POST /team-center/certificates/:id/approve` cho chứng chỉ của chính mình bị trả về `403`.
  - Manager gọi duyệt chứng chỉ của nhân viên ngoài `managedUnitIds` bị trả về `403`.
  - Manager duyệt thành công chứng chỉ `PENDING` của nhân viên trong nhánh con → `approvalStatus` chuyển sang `APPROVED`, `approvedById = manager.id`, `issuedAt` được gán ngày hiện tại.
  - Khi `SiteSettings.autoIssueCertificates = false`, hoàn thành khóa học tạo ra chứng chỉ `PENDING` xuất hiện ngay trong danh sách chờ cấp của Manager.
- `FAIL` nếu Manager tự duyệt được chứng chỉ của bản thân hoặc thấy chứng chỉ của đơn vị khác.

---

### Task 6: Frontend Contracts, i18n (`vi`/`en`/`zh-TW`) & Navigation (`MainNav` + `TeamCenterShell`)

**Mục tiêu:** Định nghĩa TypeScript contracts, từ điển đa ngôn ngữ đầy đủ 3 thứ tiếng, cập nhật thanh điều hướng chỉ hiện cho Manager, và tạo vỏ 2 tab cho `/team-center`.

**Files:**
- Create: `frontend/types/team-center.ts`
- Create: `frontend/lib/team-center.ts`
- Create: `frontend/components/team-center/team-center-shell.tsx`
- Modify: `frontend/lib/i18n/types.ts`
- Modify: `frontend/lib/i18n/locales/vi.ts`
- Modify: `frontend/lib/i18n/locales/en.ts`
- Modify: `frontend/lib/i18n/locales/zh-TW.ts`
- Modify: `frontend/components/layout/main-nav.tsx`

**Details:**
1. **`frontend/types/team-center.ts`:**
   - Typed interfaces cho `TeamScopeSummary`, `UnitTreeRow`, `UnitReportSummary`, `UnitReportResponse`, `RepeatViewsReportResponse`, `SatisfactionReportResponse`, `TeamCertificateItem`, `TeamCertificatesResponse`, `TeamCertificatePreview`.
   - Tất cả ID đều là `string`. Không dùng `any`.
2. **`frontend/lib/team-center.ts`:**
   - Client API helper dùng `session.accessToken` gọi `GET /team-center/scope`, `filters`, `reports/units`, `reports/repeat-views`, `reports/satisfaction`, `certificates`, `preview`, `approve`, `reject`, và helper tải CSV Blob (`exportTeamReportCsv`).
3. **i18n (`types.ts`, `vi.ts`, `en.ts`, `zh-TW.ts`):**
   - Thêm nhánh `teamCenter` vào `TranslationDictionary` (bao gồm nhãn nav *"Trung tâm nhóm"*, 2 tab *"Bảng điều khiển nhóm"* & *"Chứng chỉ nhân viên"*, 3 sub-tab *"Thống kê theo đơn vị"* / *"Thống kê xem"* / *"Mức độ hài lòng sau khóa học"*, toàn bộ KPI labels, bảng cây đơn vị, nhãn `(trực thuộc)`, bảng repeat views, bảng satisfaction, bảng chứng chỉ, modal xem trước & duyệt/từ chối, thông báo không thể tự duyệt, empty/loading/error/forbidden states, toast thành công/lỗi).
   - Bổ sung khóa `teamCenter` vào `learningUi` để `MainNav` hiển thị nhãn theo locale.
4. **`MainNav` (`frontend/components/layout/main-nav.tsx`):**
   - Khi `status === 'authenticated'` và có `session?.accessToken`, gọi `GET /team-center/scope` (cache nhẹ theo `session.user.id` trong memory/state để không spam khi đổi route).
   - Nếu `hasAccess === true`, chèn item `{ name: d.teamCenter, path: '/team-center' }` vào `navItems` (cả desktop nav và mobile menu).
   - **Không** xóa hoặc thay đổi link `/organizations`.
5. **`TeamCenterShell` (`frontend/components/team-center/team-center-shell.tsx`):**
   - Header hiển thị phạm vi: `NHÓM CỦA TÔI · {totalEmployees} NGƯỜI · {totalUnits} ĐƠN VỊ` (dịch theo locale).
   - Thanh 2 tab điều hướng chính (WAI-ARIA tabs pattern):
     - `dashboard`: *Bảng điều khiển nhóm*
     - `certificates`: *Chứng chỉ nhân viên* (có thể kèm badge số `PENDING` nếu > 0)
   - Thiết kế mảng `tabs` sạch sẽ để Phase 2 chỉ cần thêm 1 entry `attendance` (*Điểm danh lớp trực tiếp*).

**Tiêu chí PASS/FAIL:**
- `PASS` nếu `tsc --noEmit` và `pnpm --filter lets-learn-web-frontend lint` pass với 0 lỗi; chuyển đổi giữa `vi` / `en` / `zh-TW` cập nhật toàn bộ nhãn; user không quản lý đơn vị không thấy link `/team-center` trên `MainNav`.
- `FAIL` nếu có bất kỳ chuỗi UI nào hardcode trực tiếp trong `.tsx` hoặc thiếu key ở 1 trong 3 file locale.

---

### Task 7: Frontend UI `/team-center` (Bảng điều khiển nhóm + Chứng chỉ nhân viên)

**Mục tiêu:** Xây dựng giao diện hoàn chỉnh cho `/team-center` bám sát bố cục Hình 1 và Hình 3, dùng Radix UI primitives và semantic Light/Dark tokens.

**Files:**
- Create: `frontend/app/team-center/page.tsx`
- Create: `frontend/components/team-center/team-dashboard-panel.tsx`
- Create: `frontend/components/team-center/team-unit-tree-table.tsx`
- Create: `frontend/components/team-center/team-repeat-views-tab.tsx`
- Create: `frontend/components/team-center/team-satisfaction-tab.tsx`
- Create: `frontend/components/team-center/team-certificates-panel.tsx`

**UI Components & Behavior:**
1. **`frontend/app/team-center/page.tsx`:**
   - Kiểm tra session; nếu chưa đăng nhập hiển thị `EmptyState` mời đăng nhập (`callbackUrl=/team-center`).
   - Gọi `GET /team-center/scope`:
     - Nếu `loading`: render `Skeleton`.
     - Nếu `!scope.hasAccess` (user không quản lý đơn vị nào truy cập trực tiếp URL): render `EmptyState` / trạng thái không có quyền quản lý đơn vị kèm nút quay về `/dashboard`.
     - Nếu `scope.hasAccess`: render `TeamCenterShell`.
2. **Tab 1 — `TeamDashboardPanel` (khớp Hình 1):**
   - Khối *Báo cáo học tập* với 3 sub-tab:
     - **Sub-tab 1: Thống kê theo đơn vị:**
       - Card KPI tổng quan: Tỷ lệ hoàn thành (`%` kèm icon check xanh semantic), *Số nhân viên* (`distinctEmployees` + chú thích *"Số nhân viên đã loại trùng giữa các đơn vị"*), *Lượt cần học*, *Đã hoàn thành*, *Quá hạn*, *Tiến độ TB*.
       - Thanh filter: Dropdown *Tất cả đơn vị* (từ `/team-center/filters`), Dropdown *Tất cả khóa học*, và nút *Xuất thống kê theo đơn vị* (tải CSV từ `/team-center/reports/units/export.csv`).
       - Bảng `TeamUnitTreeTable`: các cột *Đơn vị*, *Số nhân viên*, *Lượt cần học*, *Đã hoàn thành*, *Chưa hoàn thành*, *Tỷ lệ hoàn thành* (highlight màu semantic khi 0% / thấp), *Quá hạn*, *Tiến độ TB*. Hỗ trợ mũi tên expand/collapse bên trái để mở rộng đơn vị con theo từng cấp (lưu `expandedIds: Set<string>`), hiển thị dòng `(trực thuộc)` thụt cấp cùng tên đơn vị cha.
     - **Sub-tab 2: `TeamRepeatViewsTab` (*Thống kê xem*):**
       - Bộ lọc đơn vị, khóa học, `minViews`, ô tìm kiếm nhân viên, nút xuất CSV, bảng dữ liệu phân trang (`employeeCode`, tên NV, đơn vị, khóa học, chương/bài học, `viewCount`, `watchTime`, trạng thái hoàn thành).
     - **Sub-tab 3: `TeamSatisfactionTab` (*Mức độ hài lòng sau khóa học*):**
       - KPI tóm tắt (`averageRating`, `npsScore`, `totalResponses`), bộ lọc đơn vị/khóa học, nút xuất CSV, bảng phản hồi phân trang (hiển thị nhãn ẩn danh nếu `anonymous = true`).
3. **Tab 2 — `TeamCertificatesPanel` (*Chứng chỉ nhân viên* — khớp Hình 3):**
   - Header với mô tả & tổng số bản ghi (`Tổng N`), ô tìm kiếm nhân viên/khóa học, dropdown lọc trạng thái (*Tất cả trạng thái* / *Chờ duyệt* / *Đã cấp* / *Từ chối*), nút *Làm mới*.
   - Bảng cột: *Nhân viên* (tên + UUID/mã NV bên dưới), *Khóa học*, *Ngày hoàn thành / Ngày cấp*, *Trạng thái* (badge semantic: xanh *Đã cấp*, vàng *Chờ duyệt*, đỏ *Từ chối*), *Thao tác*:
     - Nếu `APPROVED` / `REJECTED`: nút *Xem trước* (mở Dialog preview mẫu chứng chỉ).
     - Nếu `PENDING` và `canReview === true`: nút *Xem & Duyệt* (mở Dialog preview + nhập ghi chú + nút *Cấp chứng chỉ* / *Từ chối*).
     - Nếu `PENDING` và `isSelf === true`: hiển thị badge/nhãn giải thích *"Không thể tự duyệt"*, disable nút duyệt.
   - Footer phân trang (*Mỗi trang: 10 / 20 / 50*, `X–Y trên tổng Z`, nút trang trước/sau).

**Tiêu chí PASS/FAIL:**
- `PASS` nếu `pnpm --filter lets-learn-web-frontend build` pass; kiểm tra UI thực tế ở cả Light & Dark mode, responsive mobile/desktop, expand/collapse cây đơn vị, filter, export CSV, và modal duyệt chứng chỉ hoạt động mượt không lỗi console.
- `FAIL` nếu có lỗi TypeScript/ESLint, dùng màu hardcode hỏng trên Dark mode, hoặc xuất hiện control giả/nút bấm không hoạt động.

---

### Task 8: Fixture Seed (Cây 4 cấp) & Verification Suite

**Mục tiêu:** Tạo bộ dữ liệu mẫu chuẩn hóa (giữ lại trong repo cho test tự động) để kiểm thử toàn bộ edge case của Phase 1 trên schema PostgreSQL cô lập và môi trường dev.

**Files:**
- Create: `backend/scripts/seed-team-center-fixtures.cjs`
- Create: `backend/scripts/verify-team-center-phase1.cjs` (sử dụng `backend/test/postgres-test-db.ts` pattern `?schema=e2e_<random>` + `DROP SCHEMA ... CASCADE` khi dọn dẹp)

**Fixture Topology (Cây 4 cấp):**
- **Level 1 (Root):** `HQ` (*Trụ sở chính*) — Manager: `mgr_hq`. Có **3 nhân viên trực thuộc** gắn trực tiếp `orgUnitId = HQ.id` (trong đó có chính `mgr_hq` để test case tự duyệt chứng chỉ!).
- **Level 2:** `REGION_NORTH` (*Miền Bắc* — Manager: `mgr_north`), `REGION_SOUTH` (*Miền Nam* — Manager: `mgr_south`).
- **Level 3 (lệch nhánh):** Dưới `REGION_NORTH` có `AREA_HN` (2 cửa hàng) và `AREA_HP` (1 cửa hàng). Dưới `REGION_SOUTH` có `AREA_HCM` (không có manager riêng, 0 NV trực tiếp, có 1 cửa hàng con).
- **Level 4:** `STORE_01`, `STORE_02`, `STORE_03`, `STORE_04` với số lượng nhân viên lệch nhau (ví dụ 5, 2, 0, 4).
- **Multi-root Manager:** `mgr_multi` quản lý đồng thời `AREA_HN` và `STORE_04` (hoặc một cặp đơn vị lồng nhau `REGION_NORTH` + `STORE_01`) để test loại trùng nhân viên và gộp cây.
- **Non-manager user:** `staff_plain` không quản lý đơn vị nào.
- **Courses & Data:**
  - `COURSE_A`: có 2 lesson + 1 homework bắt buộc + `certificationEnabled = true`. Tạo trường hợp user đã xem 100% video nhưng homework `SUBMITTED` (chưa `APPROVED`) → đảm bảo báo cáo tính là **chưa hoàn thành** (`IN_PROGRESS`), không phải `COMPLETED`.
  - `COURSE_B`: có `CourseAssignmentRule` với `dueAt` quá khứ → kiểm tra `overdueEnrollments` > 0.
  - `VideoProgress`: có dòng `viewCount >= 3` cho *Thống kê xem*.
  - `CourseReview` + `CourseSurveyResponse`: có ít nhất 1 phản hồi thường và 1 phản hồi `anonymous = true`.
  - `Certificate`: có chứng chỉ `APPROVED`, `PENDING` của nhân viên trong nhánh, `PENDING` của `mgr_hq` (tự duyệt bị chặn `403`), và `PENDING` bên `REGION_SOUTH` (ngoài phạm vi `mgr_north`).

**Steps:**
- [ ] Viết `backend/scripts/seed-team-center-fixtures.cjs` idempotent (có thể chạy an toàn nhiều lần hoặc gọi vào schema test).
- [ ] Viết `backend/scripts/verify-team-center-phase1.cjs` chạy qua toàn bộ assertions:
  - Migration nền (`Enrollment.status` enum, `dueAt`, `assignmentRuleId` backfill).
  - Rò dữ liệu scope (`mgr_north` vs `mgr_south`, `AREA_HN` vs `HQ`, `staff_plain` 403, `mgr_multi` không trùng user).
  - Chống vòng lặp cây `OrgUnit`.
  - Số liệu roll-up cây 4 cấp + dòng `(trực thuộc)` + `computeCourseProgress` + `overdueEnrollments`.
  - `satisfaction` thật + ẩn danh + `repeat-views` + CSV BOM UTF-8.
  - Chứng chỉ `PENDING` khi `autoIssueCertificates = false`, chặn tự duyệt `403`, chặn duyệt chéo nhánh `403`, duyệt hợp lệ `200`.

**Tiêu chí PASS/FAIL:**
- `PASS` nếu script verify chạy trên schema PostgreSQL cô lập pass 100% các assertion và dọn sạch schema tạm sau khi chạy; toàn bộ lệnh build/lint/typecheck ở Mục 5 đều xanh.
- `FAIL` nếu có bất kỳ assertion nào lệch số liệu hoặc rò dữ liệu phạm vi.

---

## 5. Verification Commands Matrix (`AGENTS.md`)

Sau khi hoàn thành triển khai (và sau lần chỉnh sửa cuối cùng), bắt buộc chạy và xác nhận đầu ra thực tế cho tất cả các lệnh sau:

| Hạng mục | Lệnh kiểm tra | Ghi chú |
|---|---|---|
| Prisma migrate & generate | `cd backend; npx prisma generate; npx prisma migrate deploy` | Kiểm tra trên DB/schema test cô lập trước |
| Backend typecheck | `cd backend; npx tsc --noEmit` | 0 lỗi TypeScript |
| Backend build | `pnpm --filter lets-learn build` | Build NestJS thành công |
| Frontend lint | `pnpm --filter lets-learn-web-frontend lint` | 0 lỗi ESLint / hook / i18n |
| Frontend typecheck | `cd frontend; npx tsc --noEmit` | 0 lỗi TypeScript |
| Frontend build | `pnpm --filter lets-learn-web-frontend build` | Next.js production build thành công |
| Live API & DB verification | `node backend/scripts/verify-team-center-phase1.cjs` | Chạy với isolated PostgreSQL schema (`?schema=e2e_<random>`) và drop khi xong (Jest 30 + NestJS 12 ESM yêu cầu Node `>=24.9` theo `.nvmrc`; trên Node 22 bắt buộc verify bằng script PostgreSQL cô lập này) |

---

## 6. Phase 2 Handoff Notes (Điểm danh lớp trực tiếp — Chỉ lập kế hoạch sau khi Phase 1 xong)

- **Phạm vi Phase 1 không đụng chạm:** Tuyệt đối chưa tạo bảng/API cho `OfflineSession`, `OfflineAttendance`, QR check-in/out hay chữ ký tay trong Phase 1, và chưa nối điểm danh vào `CourseCompletionService.reconcileEnrollment`.
- **Hai câu hỏi cần chốt khi bước vào Phase 2** (sẽ rõ sau khi khung phân quyền `TeamScopeService` hoạt động ở Phase 1):
  1. Người phụ trách buổi học trực tiếp (`instructor` / `sessionManager`) có bắt buộc phải là `OrgUnit.managerUserId` hay cho phép gán bất kỳ thành viên/giảng viên nào trong đơn vị?
  2. Chữ ký tay học viên và chữ ký người phụ trách lưu dạng ảnh qua `MediaStorageModule` (`MediaCategory.HOMEWORK_SIGNATURE` hoặc thêm category riêng) hay base64/SVG payload, kèm cơ chế bảo mật token QR động chống quét hộ?
