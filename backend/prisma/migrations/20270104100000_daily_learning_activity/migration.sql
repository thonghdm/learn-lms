CREATE TABLE "DailyLearningActivity" (
  id text PRIMARY KEY,
  "userId" text NOT NULL,
  "organizationId" text NOT NULL,
  "businessDay" date NOT NULL,
  "occurredAt" timestamp(3) NOT NULL,
  category text NOT NULL,
  "orgUnitId" text,
  "orgUnitName" jsonb
);
CREATE UNIQUE INDEX activity_daily_key ON "DailyLearningActivity"
  ("organizationId", "businessDay", "userId", category, "orgUnitId") NULLS NOT DISTINCT;
CREATE INDEX "DailyLearningActivity_organizationId_occurredAt_idx"
  ON "DailyLearningActivity" ("organizationId", "occurredAt");

CREATE FUNCTION record_learning_activity() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
  learner text;
  event_time timestamp;
BEGIN
  IF TG_TABLE_NAME = 'VideoProgress' THEN
    IF NEW."watchTime" <= 0 OR (TG_OP = 'UPDATE' AND NEW."watchTime" <= OLD."watchTime") THEN RETURN NEW; END IF;
    IF NOT EXISTS (SELECT FROM "Course" WHERE id = NEW."courseId" AND "organizationId" = 'default-academic') THEN RETURN NEW; END IF;
    learner := NEW."userId";
    event_time := NEW."updatedAt";
  ELSIF TG_TABLE_NAME = 'AssessmentAttempt' THEN
    IF EXISTS (SELECT FROM "CourseAssessmentLink" l JOIN "Course" c ON c.id = l."courseId"
      WHERE l."assessmentId" = NEW."assessmentId" AND c."organizationId" <> 'default-academic') THEN RETURN NEW; END IF;
    learner := NEW."userId";
    event_time := NEW."submittedAt";
  ELSE
    SELECT s."userId" INTO learner FROM "HomeworkSubmission" s
      JOIN "HomeworkAssignment" a ON a.id = s."assignmentId"
      JOIN "Course" c ON c.id = a."courseId"
      WHERE s.id = NEW."submissionId" AND c."organizationId" = 'default-academic';
    event_time := NEW."submittedAt";
  END IF;
  INSERT INTO "DailyLearningActivity"
    SELECT gen_random_uuid()::text, u.id, 'default-academic',
      (event_time AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
      event_time, TG_TABLE_NAME, u."orgUnitId", o."nameI18n"
    FROM "User" u LEFT JOIN "OrgUnit" o ON o.id = u."orgUnitId"
    WHERE u.id = learner
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER daily_video AFTER INSERT OR UPDATE OF "watchTime" ON "VideoProgress"
  FOR EACH ROW EXECUTE FUNCTION record_learning_activity();
CREATE TRIGGER daily_homework AFTER INSERT ON "HomeworkSubmissionAttempt"
  FOR EACH ROW EXECUTE FUNCTION record_learning_activity();
CREATE TRIGGER daily_assessment AFTER INSERT ON "AssessmentAttempt"
  FOR EACH ROW EXECUTE FUNCTION record_learning_activity();
