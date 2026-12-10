ALTER TYPE "AssessmentPlacement" ADD VALUE 'SESSION';

ALTER TABLE "CourseAssessmentLink" ADD COLUMN "sessionId" TEXT;
ALTER TABLE "HomeworkAssignment" ADD COLUMN "sessionId" TEXT;

CREATE INDEX "CourseAssessmentLink_sessionId_idx" ON "CourseAssessmentLink"("sessionId");
CREATE INDEX "HomeworkAssignment_sessionId_idx" ON "HomeworkAssignment"("sessionId");

ALTER TABLE "CourseAssessmentLink" ADD CONSTRAINT "CourseAssessmentLink_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "OfflineSession"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "HomeworkAssignment" ADD CONSTRAINT "HomeworkAssignment_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "OfflineSession"("id") ON DELETE NO ACTION ON UPDATE CASCADE;
