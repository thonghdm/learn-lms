ALTER TABLE "OfflineSession" ADD COLUMN "displayOrder" INTEGER NOT NULL DEFAULT 0;

WITH ranked AS (
  SELECT "id", ROW_NUMBER() OVER (
    PARTITION BY "courseId" ORDER BY "startsAt", "createdAt", "id"
  ) - 1 AS position
  FROM "OfflineSession"
)
UPDATE "OfflineSession" AS session
SET "displayOrder" = ranked.position
FROM ranked
WHERE session."id" = ranked."id";

CREATE INDEX "OfflineSession_courseId_displayOrder_idx"
ON "OfflineSession"("courseId", "displayOrder");
