CREATE TYPE "AuditScope" AS ENUM ('PLATFORM', 'ACADEMIC', 'ORG');

ALTER TABLE "AuditLog"
  ADD COLUMN "auditScope" "AuditScope",
  ADD COLUMN "organizationId" TEXT;

CREATE INDEX "AuditLog_auditScope_createdAt_idx" ON "AuditLog"("auditScope", "createdAt");
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");
