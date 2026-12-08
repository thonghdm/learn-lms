ALTER TABLE "HomeworkAssignment" ADD COLUMN "availableFrom" TIMESTAMP(3);
ALTER TABLE "Assessment" ADD COLUMN "availableFrom" TIMESTAMP(3);

CREATE INDEX "HomeworkAssignment_status_availableFrom_idx" ON "HomeworkAssignment"("status", "availableFrom");
CREATE INDEX "Assessment_status_availableFrom_idx" ON "Assessment"("status", "availableFrom");
