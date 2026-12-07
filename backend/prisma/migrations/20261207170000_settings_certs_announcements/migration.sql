-- CreateEnum
CREATE TYPE "WatermarkStyle" AS ENUM ('DIAGONAL_TILE', 'CENTER', 'IMAGE');

-- CreateEnum
CREATE TYPE "WatermarkOpacity" AS ENUM ('LIGHT', 'MEDIUM', 'DARK');

-- CreateEnum
CREATE TYPE "TemplateStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CertificateApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AnnouncementTargetType" AS ENUM ('ALL', 'CUSTOM');

-- CreateEnum
CREATE TYPE "AnnouncementStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- AlterTable
ALTER TABLE "Certificate" ADD COLUMN     "approvalStatus" "CertificateApprovalStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "reviewNote" TEXT,
ADD COLUMN     "reviewedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SiteSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "siteName" TEXT NOT NULL DEFAULT 'Let''s Learn LMS',
    "companySubdomain" TEXT,
    "showLogo" BOOLEAN NOT NULL DEFAULT true,
    "logoUrl" TEXT,
    "defaultCourseCoverUrl" TEXT,
    "defaultProgramCoverUrl" TEXT,
    "mbtiEnabled" BOOLEAN NOT NULL DEFAULT true,
    "videoIdleTimeoutSeconds" INTEGER NOT NULL DEFAULT 900,
    "watermarkEnabled" BOOLEAN NOT NULL DEFAULT false,
    "watermarkStyle" "WatermarkStyle" NOT NULL DEFAULT 'DIAGONAL_TILE',
    "watermarkOpacity" "WatermarkOpacity" NOT NULL DEFAULT 'MEDIUM',
    "watermarkFields" JSONB NOT NULL DEFAULT '["employeeCode","fullName","viewDate"]',
    "watermarkCustomText" TEXT,
    "watermarkImageUrl" TEXT,
    "autoIssueCertificates" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationSettings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "courseExpiring" BOOLEAN NOT NULL DEFAULT true,
    "certificateExpiring" BOOLEAN NOT NULL DEFAULT true,
    "announcementPublished" BOOLEAN NOT NULL DEFAULT true,
    "homeworkRejected" BOOLEAN NOT NULL DEFAULT true,
    "enrollmentPending" BOOLEAN NOT NULL DEFAULT true,
    "enrollmentApproved" BOOLEAN NOT NULL DEFAULT true,
    "enrollmentRejected" BOOLEAN NOT NULL DEFAULT true,
    "courseReminderDaysBefore" INTEGER NOT NULL DEFAULT 3,
    "certReminderDaysBefore" INTEGER NOT NULL DEFAULT 30,
    "bccContactEmailEnabled" BOOLEAN NOT NULL DEFAULT false,
    "notificationEmails" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CertificateTemplate" (
    "id" TEXT NOT NULL,
    "nameI18n" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" "TemplateStatus" NOT NULL DEFAULT 'ACTIVE',
    "backgroundUrl" TEXT,
    "configJson" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CertificateTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyTemplate" (
    "id" TEXT NOT NULL,
    "nameI18n" JSONB NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" "TemplateStatus" NOT NULL DEFAULT 'ACTIVE',
    "questionsJson" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SurveyTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "contentHtml" TEXT NOT NULL,
    "targetType" "AnnouncementTargetType" NOT NULL DEFAULT 'ALL',
    "targetOrgUnitIds" JSONB NOT NULL DEFAULT '[]',
    "targetRoleIds" JSONB NOT NULL DEFAULT '[]',
    "targetUserIds" JSONB NOT NULL DEFAULT '[]',
    "status" "AnnouncementStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

INSERT INTO "SiteSettings" ("id","updatedAt") VALUES ('default',CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "NotificationSettings" ("id","updatedAt") VALUES ('default',CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "CertificateTemplate" ("id","nameI18n","isDefault","updatedAt")
VALUES ('a7cc1c59-ed27-40ec-b5b8-b8c166c76f01','{"en":"Default certificate"}',true,CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
INSERT INTO "SurveyTemplate" ("id","nameI18n","isDefault","updatedAt")
VALUES ('a7cc1c59-ed27-40ec-b5b8-b8c166c76f02','{"en":"Default survey"}',true,CURRENT_TIMESTAMP) ON CONFLICT ("id") DO NOTHING;
CREATE UNIQUE INDEX "CertificateTemplate_single_default" ON "CertificateTemplate" ("isDefault") WHERE "isDefault" = true;
CREATE UNIQUE INDEX "SurveyTemplate_single_default" ON "SurveyTemplate" ("isDefault") WHERE "isDefault" = true;
