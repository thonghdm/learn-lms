-- CreateEnum
CREATE TYPE "OfflineSessionStatus" AS ENUM ('SCHEDULED', 'CHECK_IN_OPEN', 'CHECK_OUT_OPEN', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AttendanceRecordStatus" AS ENUM ('REGISTERED', 'CHECKED_IN', 'CHECKED_OUT', 'ABSENT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AttendanceMethod" AS ENUM ('QR', 'MANUAL');

-- AlterEnum
ALTER TYPE "MediaCategory" ADD VALUE 'ATTENDANCE_SIGNATURE';

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "requireAttendanceForCompletion" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "SiteSettings" ADD COLUMN     "showLegacyOrganizationsNav" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "OfflineSession" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "location" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "capacity" INTEGER,
    "proctorUserId" TEXT NOT NULL,
    "requireLearnerSignature" BOOLEAN NOT NULL DEFAULT true,
    "requireCheckOut" BOOLEAN NOT NULL DEFAULT true,
    "status" "OfflineSessionStatus" NOT NULL DEFAULT 'SCHEDULED',
    "qrSecret" TEXT NOT NULL,
    "checkInOpenedAt" TIMESTAMP(3),
    "checkOutOpenedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "proctorSignatureDriver" TEXT,
    "proctorSignatureKey" TEXT,
    "proctorSignedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfflineSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OfflineAttendance" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "AttendanceRecordStatus" NOT NULL DEFAULT 'REGISTERED',
    "checkedInAt" TIMESTAMP(3),
    "checkedOutAt" TIMESTAMP(3),
    "checkInMethod" "AttendanceMethod",
    "checkOutMethod" "AttendanceMethod",
    "learnerSignatureDriver" TEXT,
    "learnerSignatureKey" TEXT,
    "learnerSignedAt" TIMESTAMP(3),
    "note" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OfflineAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OfflineSession_courseId_startsAt_idx" ON "OfflineSession"("courseId", "startsAt");

-- CreateIndex
CREATE INDEX "OfflineSession_proctorUserId_status_startsAt_idx" ON "OfflineSession"("proctorUserId", "status", "startsAt");

-- CreateIndex
CREATE INDEX "OfflineSession_status_startsAt_idx" ON "OfflineSession"("status", "startsAt");

-- CreateIndex
CREATE INDEX "OfflineAttendance_sessionId_status_idx" ON "OfflineAttendance"("sessionId", "status");

-- CreateIndex
CREATE INDEX "OfflineAttendance_userId_status_idx" ON "OfflineAttendance"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OfflineAttendance_sessionId_userId_key" ON "OfflineAttendance"("sessionId", "userId");

-- AddForeignKey
ALTER TABLE "OfflineSession" ADD CONSTRAINT "OfflineSession_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfflineSession" ADD CONSTRAINT "OfflineSession_proctorUserId_fkey" FOREIGN KEY ("proctorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfflineAttendance" ADD CONSTRAINT "OfflineAttendance_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "OfflineSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OfflineAttendance" ADD CONSTRAINT "OfflineAttendance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
