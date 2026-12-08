CREATE TYPE "OrgUnitTransferStatus" AS ENUM ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED');

CREATE TABLE "OrgUnitTransfer" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fromOrgUnitId" TEXT,
    "toOrgUnitId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "status" "OrgUnitTransferStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OrgUnitTransfer_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrgUnitTransfer_date_range_check" CHECK ("endDate" IS NULL OR "endDate" >= "startDate")
);

CREATE INDEX "OrgUnitTransfer_userId_status_idx" ON "OrgUnitTransfer"("userId", "status");
CREATE INDEX "OrgUnitTransfer_status_startDate_idx" ON "OrgUnitTransfer"("status", "startDate");
CREATE INDEX "OrgUnitTransfer_status_endDate_idx" ON "OrgUnitTransfer"("status", "endDate");
CREATE INDEX "OrgUnitTransfer_toOrgUnitId_idx" ON "OrgUnitTransfer"("toOrgUnitId");

ALTER TABLE "OrgUnitTransfer" ADD CONSTRAINT "OrgUnitTransfer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrgUnitTransfer" ADD CONSTRAINT "OrgUnitTransfer_fromOrgUnitId_fkey" FOREIGN KEY ("fromOrgUnitId") REFERENCES "OrgUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "OrgUnitTransfer" ADD CONSTRAINT "OrgUnitTransfer_toOrgUnitId_fkey" FOREIGN KEY ("toOrgUnitId") REFERENCES "OrgUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
