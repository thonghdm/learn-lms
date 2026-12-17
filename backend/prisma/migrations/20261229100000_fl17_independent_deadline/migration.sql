ALTER TABLE "Enrollment" ADD COLUMN "independentDueAt" TIMESTAMP(3);

UPDATE "Enrollment" e
SET "independentDueAt" = e."dueAt"
FROM "Course" c
WHERE c.id = e."courseId" AND c."organizationId" = 'default-academic'
  AND e."dueAt" IS NOT NULL
  AND (
    EXISTS (
      SELECT FROM "CourseAssignmentRule" r
      WHERE r.id = e."assignmentRuleId" AND r.policy <> 'AUTO_ENROLL'
    )
    OR (e."assignmentRuleId" IS NULL AND NOT EXISTS (
      SELECT FROM "EnrollmentSource" s
      WHERE s."enrollmentId" = e.id AND s."sourceType" IN ('COURSE_ASSIGNMENT', 'PROGRAM_ASSIGNMENT')
    ))
  );
