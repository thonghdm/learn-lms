CREATE TABLE "AssessmentTimer" (
  "assessmentId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "sessionId" TEXT,
  "startedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "expiredCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "AssessmentTimer_pkey" PRIMARY KEY ("assessmentId", "userId"),
  CONSTRAINT "AssessmentTimer_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AssessmentTimer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "AssessmentTimer_userId_idx" ON "AssessmentTimer"("userId");
