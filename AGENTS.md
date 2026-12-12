# AGENTS.md — Let's Learn LMS

Working rules for Antigravity, Codex, and any coding agent operating in this repository.

## Domain & Architecture Invariants

- **Workspace isolation:** The platform separates the public catalog (`organizationId = 'default-academic'`) from private multi-tenant `Organization` workspaces. Keep `LegacyAccessInterceptor` enforcing `organizationId: 'default-academic'` on `/admin/courses*` and `/admin/lessons*` so private organization courses remain isolated (`404`).
- **Course lifecycle:** `Course.status` (`DRAFT` | `PUBLISHED` | `ARCHIVED`) is the source of truth for publication state. Keep `isPublic` synchronized to `status === 'PUBLISHED'` for `'default-academic'` courses. Public learner routes (`GET /courses`) expose only `PUBLISHED` courses.
- **Data preservation:** Reject hard deletion of courses (`409 Conflict`) when `_count.enrollments > 0 || _count.assignments > 0`; transition to `ARCHIVED` instead.
- **Admin API compatibility:** `GET /admin/courses` returns `{ items, pagination, counts }` when `paginated=true` (or `page`/`pageSize` is supplied), and returns a plain array when called without pagination params (required by `/admin/lessons`).
- **UUID identifiers:** Prisma uses `String @id @default(uuid())` everywhere. Use `string` (never `number`) for entity IDs across frontend types and components.

## Database & Migrations

- **PostgreSQL only:** `backend/prisma/schema.prisma` targets PostgreSQL via `env("DATABASE_URL")`. Manage schema changes exclusively through Prisma Migrate (`backend/prisma/migrations/`).
- **Default workspace invariant:** `'default-academic'` (`Academic Learning`) must exist for auth registration, public courses, enrollments, and progress flows.
- **Auto-migration:** `backend/src/prisma/auto-migrate.ts` runs `prisma migrate deploy` in `bootstrap()` before `NestFactory.create(AppModule)` when `AUTO_MIGRATE=true` (default).
- **Isolated testing:** Run database tests against temporary PostgreSQL schemas (`?schema=e2e_<random>`) via `backend/test/postgres-test-db.ts` and drop them with `DROP SCHEMA ... CASCADE` on teardown.
- **Migration safety:** Make new columns nullable, apply migrations to both an empty schema and a seeded schema, and commit each migration separately.

## Frontend & Multilingual UI (`vi` / `zh-TW` / `en`)

- **Lean, clean, readable code:** Keep files, components, and functions small, single-responsibility, and easy to read. Prefer early returns, direct composition, and shared primitives over over-abstraction or duplicated boilerplate.
- **Design system:** Reuse existing Radix primitives and components under `frontend/components/ui/` and `frontend/components/admin/` (and shared helpers in `frontend/components/admin/shared/`). Keep enterprise admin views restrained, responsive, keyboard-accessible, and free of placeholder/non-functional controls.
- **UI color and interaction:** Before changing colors, themes, hover, focus, or shared UI styles, read [DESIGN.md](DESIGN.md). Use semantic color utilities from the shared theme. For theme rollout, use `/courses` as the visual reference and update the shared token source once. Keep color literals in the token source and limit migration to the requested routes.
- **Zero hardcoded UI text (per-locale i18n):** Never hardcode user-facing copy (labels, placeholders, `aria-label`s, options, validation errors, dialogs, toasts, loading/empty states) inside `.tsx` components. Add typed keys to `frontend/lib/i18n/types.ts` and provide complete translations in separate per-locale files: `frontend/lib/i18n/locales/vi.ts`, `frontend/lib/i18n/locales/zh-TW.ts`, and `frontend/lib/i18n/locales/en.ts`, consumed via `const { t } = useLocale()`.
- **Cover image URLs:** Support both `https://` URLs and local `/images/...` paths in frontend validation, backend DTOs, and interceptors.
- **UI states:** New screens include loading, error, and empty states.

## Engineering Workflow

- **Code comments:** Do not add comments or docstrings to source code or tests, including TODOs and commented-out code. Use clear names and structure, and put explanations in the relevant project documentation.

1. **Audit first:** Read the real Prisma schema, DTOs, guards/interceptors, services, and frontend pages before proposing or writing code. Ground every field, route, and permission in actual files.
2. **Scoped execution:** Implement only the requested module or phase; preserve unrelated modules and existing security checks.
3. **Verify before reporting done:**
   - Backend: `pnpm --filter lets-learn build` and `tsc --noEmit` in `backend/`.
   - Frontend: `pnpm --filter lets-learn-web-frontend lint`, `tsc --noEmit` in `frontend/`, and `pnpm --filter lets-learn-web-frontend build`.
   - Live API/DB: verify changed endpoints against PostgreSQL (note: Jest 30 + NestJS 12 ESM requires Node `>=24.9` per `.nvmrc`; on Node 22 verify live flows with isolated PostgreSQL schema scripts).
   - Report exact commands run, pass/fail results, and any unverified gaps honestly.
   - Report PASS only for checks you ran. Mark checks you could not run as "chưa kiểm chứng".
   - Do not use a running database on port 5432 for database tests.
   - Record the Node and pnpm versions used and compare Node with `.nvmrc`.

## Cập nhật tài liệu bắt buộc

Mỗi thay đổi sửa bug hoặc thêm tính năng phải cập nhật cả hai nơi sau trong cùng bộ thay đổi:

1. [`docs/PROJECT_OVERVIEW.md`](docs/PROJECT_OVERVIEW.md). Cập nhật mục liên quan trong tổng quan, ghi ngắn gọn hành vi sau thay đổi và dẫn đến tài liệu luồng. Với luồng mới, thêm vào danh mục luồng và bảng checklist QA.
2. [`docs/flows/`](docs/flows/). Cập nhật file `FL-xx-*.md` của từng luồng bị ảnh hưởng. Khi chưa có luồng tương ứng, tạo file với mã FL kế tiếp và liên kết ngược về tổng quan. Với bug, ghi điều kiện tái hiện, hành vi đúng sau khi sửa và ca kiểm tra hồi quy. Với tính năng mới, ghi điểm vào, điều kiện và quyền, các bước chính, kết quả, nhánh lỗi và checklist QA.

Trước khi báo hoàn thành, đối chiếu mô tả với code, kiểm tra liên kết giữa tổng quan và tài liệu luồng, rồi nêu các tệp đã cập nhật trong phần bàn giao.

## Project Skills

- When turning a `.docx` specification or UI screenshots into an implementation plan, load `.agents/skills/docx-visual-spec/SKILL.md`.

## Skills nội bộ
- Load `.agents/skills/lms-business-rules/SKILL.md` when changing or reviewing course gates, completion, certificates, homework, assessments, attempt grants, Team Center reporting, or attendance.
- Load `.agents/skills/seed-and-fixtures/SKILL.md` when generating Team Center seed data or checking reports against fixtures.
- Load `.agents/skills/permission-and-leak-audit/SKILL.md` when auditing or changing LMS endpoint access or OrgUnit, Manager, or Proctor data scope.
