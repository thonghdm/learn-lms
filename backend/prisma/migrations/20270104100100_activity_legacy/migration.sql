INSERT INTO "DailyLearningActivity"
SELECT gen_random_uuid()::text, legacy."userId", 'default-academic',
  (legacy."activityAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
  legacy."activityAt", 'legacy', NULL, NULL
FROM (
          SELECT vp."userId" AS "userId", vp."updatedAt" AS "activityAt"
          FROM "VideoProgress" vp
          JOIN "Course" c ON c.id = vp."courseId" AND c."organizationId" = 'default-academic'
          WHERE vp."watchTime" > 0 AND vp."updatedAt" >= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - interval '24 months'
          UNION ALL
          SELECT aa."userId" AS "userId", aa."submittedAt" AS "activityAt"
          FROM "AssessmentAttempt" aa
          WHERE aa."submittedAt" >= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - interval '24 months'
            AND NOT EXISTS (
              SELECT 1 FROM "CourseAssessmentLink" cal
              JOIN "Course" c ON c.id = cal."courseId"
              WHERE cal."assessmentId" = aa."assessmentId"
                AND c."organizationId" <> 'default-academic'
            )
          UNION ALL
          SELECT hs."userId" AS "userId", hsa."submittedAt" AS "activityAt"
          FROM "HomeworkSubmissionAttempt" hsa
          JOIN "HomeworkSubmission" hs ON hs.id = hsa."submissionId"
          JOIN "HomeworkAssignment" ha ON ha.id = hs."assignmentId"
          JOIN "Course" c ON c.id = ha."courseId" AND c."organizationId" = 'default-academic'
          WHERE hsa."submittedAt" >= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC') - interval '24 months'
) legacy
WHERE NOT EXISTS (SELECT FROM "DailyLearningActivity" d
  WHERE d."userId" = legacy."userId" AND d."occurredAt" = legacy."activityAt")
ON CONFLICT DO NOTHING;
