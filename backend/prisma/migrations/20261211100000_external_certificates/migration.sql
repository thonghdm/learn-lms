-- CreateEnum
CREATE TYPE "CertificateSource" AS ENUM ('COURSE', 'EXTERNAL');

-- AlterTable
ALTER TABLE "Certificate"
  ALTER COLUMN "courseId" DROP NOT NULL,
  ADD COLUMN "source" "CertificateSource" NOT NULL DEFAULT 'COURSE',
  ADD COLUMN "issuerName" TEXT,
  ADD COLUMN "fileStorageKey" TEXT,
  ADD COLUMN "fileName" TEXT,
  ADD COLUMN "fileMimeType" TEXT,
  ADD COLUMN "fileSizeBytes" INTEGER,
  ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "Certificate_organizationId_userId_source_idx"
  ON "Certificate"("organizationId", "userId", "source");
