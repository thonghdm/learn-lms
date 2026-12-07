ALTER TABLE "Notification" ADD COLUMN "smtpResponse" TEXT, ADD COLUMN "deliveryStatus" TEXT;
ALTER TABLE "VideoProgress" ADD COLUMN "viewCount" INTEGER NOT NULL DEFAULT 1;
CREATE INDEX "Notification_organizationId_createdAt_idx" ON "Notification"("organizationId", "createdAt");
