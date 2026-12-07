-- CreateEnum
CREATE TYPE "OrgUnitType" AS ENUM ('DEPARTMENT', 'BRANCH');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "birthDate" TIMESTAMP(3),
ADD COLUMN     "canAccessConsole" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "contentLanguage" TEXT NOT NULL DEFAULT 'ALL',
ADD COLUMN     "employeeCode" TEXT,
ADD COLUMN     "hireDate" TIMESTAMP(3),
ADD COLUMN     "jobTitle" TEXT,
ADD COLUMN     "leaveDate" TIMESTAMP(3),
ADD COLUMN     "mbtiType" TEXT,
ADD COLUMN     "notes" TEXT,
ADD COLUMN     "orgUnitId" TEXT,
ADD COLUMN     "phone" TEXT;

-- CreateTable
CREATE TABLE "OrgUnit" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameI18n" JSONB NOT NULL,
    "type" "OrgUnitType" NOT NULL DEFAULT 'DEPARTMENT',
    "parentId" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "managerUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrgUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "nameI18n" JSONB NOT NULL,
    "level" INTEGER NOT NULL,
    "isSystemAdmin" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "permissions" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "userId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "TenantConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "maxActiveUsers" INTEGER NOT NULL DEFAULT 100,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TenantConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OrgUnit_code_key" ON "OrgUnit"("code");

-- CreateIndex
CREATE INDEX "OrgUnit_parentId_sortOrder_idx" ON "OrgUnit"("parentId", "sortOrder");

-- CreateIndex
CREATE INDEX "OrgUnit_managerUserId_idx" ON "OrgUnit"("managerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Role_code_key" ON "Role"("code");

-- CreateIndex
CREATE INDEX "UserRole_roleId_idx" ON "UserRole"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeCode_key" ON "User"("employeeCode");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_orgUnitId_fkey" FOREIGN KEY ("orgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "OrgUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrgUnit" ADD CONSTRAINT "OrgUnit_managerUserId_fkey" FOREIGN KEY ("managerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Tenant defaults and enterprise backfill. Seeds can safely be replayed.
INSERT INTO "TenantConfig" ("id", "maxActiveUsers", "updatedAt") VALUES ('default', 100, CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "OrgUnit" ("id", "code", "nameI18n", "updatedAt") VALUES ('0e09494a-196e-4ff0-a65e-256eb8374f6b', 'HQ', '{"vi": "Trụ sở chính", "zh-TW": "總部", "en": "Headquarters"}'::jsonb, CURRENT_TIMESTAMP) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "Role" ("id","code","nameI18n","level","isSystemAdmin","isDefault","permissions","updatedAt") VALUES ('9c63f247-6d8a-4747-9c4c-4796f3de0af9','system_admin','{"vi": "Quản trị viên", "zh-TW": "系統管理員", "en": "System Administrator"}'::jsonb,1,true,false,'{"employee": {"view": true, "create": true, "update": true, "delete": true}, "org_unit": {"view": true, "create": true, "update": true, "delete": true}, "role": {"view": true, "create": true, "update": true, "delete": true}, "course": {"view": true, "create": true, "update": true, "delete": true}, "course_assignment": {"view": true, "create": true, "update": true, "delete": true}, "quiz": {"view": true, "create": true, "update": true, "delete": true}, "tag": {"view": true, "create": true, "update": true, "delete": true}, "media": {"view": true, "create": true, "update": true, "delete": true}, "announcement": {"view": true, "create": true, "update": true, "delete": true}, "course_homework": {"view": true, "update": true}, "quiz_assignment": {"view": true, "create": true, "delete": true}, "site_settings": {"view": true, "update": true}, "notification_settings": {"view": true, "update": true}, "audit_log": {"view": true}, "email_log": {"view": true}, "certificate": {"view": true, "create": true, "delete": true}, "dashboard": {"view": true}}'::jsonb,CURRENT_TIMESTAMP) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "Role" ("id","code","nameI18n","level","isSystemAdmin","isDefault","permissions","updatedAt") VALUES ('4502dfca-c299-4e3c-b107-0ab874cad2f7','hq_manager','{"vi": "Quản lý trụ sở", "zh-TW": "總部主管", "en": "HQ Manager"}'::jsonb,2,false,false,'{"employee": {"view": true, "create": true, "update": true, "delete": true}, "org_unit": {"view": true, "create": true, "update": true, "delete": true}, "role": {"view": false, "create": false, "update": false, "delete": false}, "course": {"view": true, "create": true, "update": true, "delete": true}, "course_assignment": {"view": true, "create": true, "update": true, "delete": true}, "quiz": {"view": true, "create": true, "update": true, "delete": true}, "tag": {"view": true, "create": true, "update": true, "delete": true}, "media": {"view": true, "create": true, "update": true, "delete": true}, "announcement": {"view": true, "create": true, "update": true, "delete": true}, "course_homework": {"view": true, "update": true}, "quiz_assignment": {"view": true, "create": true, "delete": true}, "site_settings": {"view": false, "update": false}, "notification_settings": {"view": true, "update": true}, "audit_log": {"view": true}, "email_log": {"view": true}, "certificate": {"view": true, "create": true, "delete": true}, "dashboard": {"view": true}}'::jsonb,CURRENT_TIMESTAMP) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "Role" ("id","code","nameI18n","level","isSystemAdmin","isDefault","permissions","updatedAt") VALUES ('27804389-73d6-4514-926e-794cd81d49f6','hr','{"vi": "Nhân sự", "zh-TW": "人資", "en": "Human Resources"}'::jsonb,3,false,false,'{"employee": {"view": true, "create": true, "update": true, "delete": true}, "org_unit": {"view": true, "create": true, "update": true, "delete": true}, "role": {"view": false, "create": false, "update": false, "delete": false}, "course": {"view": false, "create": false, "update": false, "delete": false}, "course_assignment": {"view": false, "create": false, "update": false, "delete": false}, "quiz": {"view": false, "create": false, "update": false, "delete": false}, "tag": {"view": false, "create": false, "update": false, "delete": false}, "media": {"view": false, "create": false, "update": false, "delete": false}, "announcement": {"view": false, "create": false, "update": false, "delete": false}, "course_homework": {"view": false, "update": false}, "quiz_assignment": {"view": false, "create": false, "delete": false}, "site_settings": {"view": false, "update": false}, "notification_settings": {"view": false, "update": false}, "audit_log": {"view": false}, "email_log": {"view": false}, "certificate": {"view": false, "create": false, "delete": false}, "dashboard": {"view": true}}'::jsonb,CURRENT_TIMESTAMP) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "Role" ("id","code","nameI18n","level","isSystemAdmin","isDefault","permissions","updatedAt") VALUES ('6d670aa4-3cf6-4e90-b335-afc3c598a1c8','franchise_manager','{"vi": "Quản lý nhượng quyền", "zh-TW": "加盟主管", "en": "Franchise Manager"}'::jsonb,4,false,false,'{"employee": {"view": true, "create": false, "update": false, "delete": false}, "org_unit": {"view": true, "create": false, "update": false, "delete": false}, "role": {"view": false, "create": false, "update": false, "delete": false}, "course": {"view": true, "create": false, "update": false, "delete": false}, "course_assignment": {"view": false, "create": false, "update": false, "delete": false}, "quiz": {"view": false, "create": false, "update": false, "delete": false}, "tag": {"view": false, "create": false, "update": false, "delete": false}, "media": {"view": false, "create": false, "update": false, "delete": false}, "announcement": {"view": false, "create": false, "update": false, "delete": false}, "course_homework": {"view": false, "update": false}, "quiz_assignment": {"view": false, "create": false, "delete": false}, "site_settings": {"view": false, "update": false}, "notification_settings": {"view": false, "update": false}, "audit_log": {"view": false}, "email_log": {"view": false}, "certificate": {"view": false, "create": false, "delete": false}, "dashboard": {"view": true}}'::jsonb,CURRENT_TIMESTAMP) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "Role" ("id","code","nameI18n","level","isSystemAdmin","isDefault","permissions","updatedAt") VALUES ('1afa7428-9a3e-4971-b5a1-b61fa33261c6','store_manager','{"vi": "Quản lý", "zh-TW": "門市主管", "en": "Store Manager"}'::jsonb,5,false,false,'{"employee": {"view": true, "create": false, "update": false, "delete": false}, "org_unit": {"view": true, "create": false, "update": false, "delete": false}, "role": {"view": false, "create": false, "update": false, "delete": false}, "course": {"view": true, "create": false, "update": false, "delete": false}, "course_assignment": {"view": false, "create": false, "update": false, "delete": false}, "quiz": {"view": false, "create": false, "update": false, "delete": false}, "tag": {"view": false, "create": false, "update": false, "delete": false}, "media": {"view": false, "create": false, "update": false, "delete": false}, "announcement": {"view": false, "create": false, "update": false, "delete": false}, "course_homework": {"view": false, "update": false}, "quiz_assignment": {"view": false, "create": false, "delete": false}, "site_settings": {"view": false, "update": false}, "notification_settings": {"view": false, "update": false}, "audit_log": {"view": false}, "email_log": {"view": false}, "certificate": {"view": false, "create": false, "delete": false}, "dashboard": {"view": true}}'::jsonb,CURRENT_TIMESTAMP) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "Role" ("id","code","nameI18n","level","isSystemAdmin","isDefault","permissions","updatedAt") VALUES ('5919d6f8-d11b-4bfe-bfd0-be20851b714a','employee','{"vi": "Nhân viên", "zh-TW": "員工", "en": "Employee"}'::jsonb,6,false,true,'{"employee": {"view": false, "create": false, "update": false, "delete": false}, "org_unit": {"view": false, "create": false, "update": false, "delete": false}, "role": {"view": false, "create": false, "update": false, "delete": false}, "course": {"view": false, "create": false, "update": false, "delete": false}, "course_assignment": {"view": false, "create": false, "update": false, "delete": false}, "quiz": {"view": false, "create": false, "update": false, "delete": false}, "tag": {"view": false, "create": false, "update": false, "delete": false}, "media": {"view": false, "create": false, "update": false, "delete": false}, "announcement": {"view": false, "create": false, "update": false, "delete": false}, "course_homework": {"view": false, "update": false}, "quiz_assignment": {"view": false, "create": false, "delete": false}, "site_settings": {"view": false, "update": false}, "notification_settings": {"view": false, "update": false}, "audit_log": {"view": false}, "email_log": {"view": false}, "certificate": {"view": false, "create": false, "delete": false}, "dashboard": {"view": false}}'::jsonb,CURRENT_TIMESTAMP) ON CONFLICT ("code") DO NOTHING;
INSERT INTO "UserRole" ("userId", "roleId") SELECT u."id", r."id" FROM "User" u JOIN "Role" r ON r."code" = CASE WHEN u."role" = 'admin' THEN 'system_admin' ELSE 'employee' END ON CONFLICT DO NOTHING;
UPDATE "User" SET "canAccessConsole" = true WHERE "role" = 'admin';
UPDATE "User" SET "orgUnitId" = (SELECT "id" FROM "OrgUnit" WHERE "code" = 'HQ') WHERE "orgUnitId" IS NULL;
CREATE UNIQUE INDEX "Role_single_default" ON "Role" (("isDefault")) WHERE "isDefault" = true;
ALTER TABLE "Role" ADD CONSTRAINT "Role_level_check" CHECK (("isSystemAdmin" AND "level" = 1 AND NOT "isDefault") OR (NOT "isSystemAdmin" AND "level" >= 2));
ALTER TABLE "TenantConfig" ADD CONSTRAINT "TenantConfig_quota_check" CHECK ("maxActiveUsers" >= 0);
