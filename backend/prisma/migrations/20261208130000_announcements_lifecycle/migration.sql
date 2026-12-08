ALTER TYPE "AnnouncementStatus" ADD VALUE 'SCHEDULED';
ALTER TYPE "AnnouncementStatus" ADD VALUE 'UNPUBLISHED';

ALTER TABLE "Announcement"
ADD COLUMN "scheduledAt" TIMESTAMP(3),
ADD COLUMN "expiresAt" TIMESTAMP(3),
ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "sendEmail" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "Announcement_status_scheduledAt_idx"
ON "Announcement"("status", "scheduledAt");

CREATE INDEX "Announcement_pinned_publishedAt_idx"
ON "Announcement"("pinned", "publishedAt");
