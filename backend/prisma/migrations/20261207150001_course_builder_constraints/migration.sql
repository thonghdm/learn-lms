
UPDATE "Course" SET "publishedAt" = "createdAt" WHERE "status" = 'PUBLISHED';
ALTER TABLE "CourseAssignmentRule" ADD CONSTRAINT "assignment_exactly_one_target" CHECK (num_nonnulls("courseId", "programId") = 1);
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "request_target" CHECK (num_nonnulls("courseId", "programId") <= 1 AND ("status" <> 'PENDING' OR num_nonnulls("courseId", "programId") = 1));
ALTER TABLE "Lesson" ADD CONSTRAINT "chapter_completion_range" CHECK ("minReadMinutes" >= 0 AND "videoCompletionPercent" BETWEEN 0 AND 100);
ALTER TABLE "Course" ADD CONSTRAINT "homework_resubmit_days_range" CHECK ("homeworkResubmitDays" >= 0);
