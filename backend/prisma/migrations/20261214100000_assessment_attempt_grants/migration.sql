-- CreateTable
CREATE TABLE "AssessmentAttemptGrant" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "additionalAttemptsGranted" INTEGER NOT NULL DEFAULT 0,
    "lastReason" TEXT,
    "lastGrantedById" TEXT,
    "lastGrantedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssessmentAttemptGrant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentAttemptGrant_assessmentId_userId_key" ON "AssessmentAttemptGrant"("assessmentId", "userId");

-- CreateIndex
CREATE INDEX "AssessmentAttemptGrant_assessmentId_idx" ON "AssessmentAttemptGrant"("assessmentId");

-- CreateIndex
CREATE INDEX "AssessmentAttemptGrant_userId_idx" ON "AssessmentAttemptGrant"("userId");

-- AddForeignKey
ALTER TABLE "AssessmentAttemptGrant" ADD CONSTRAINT "AssessmentAttemptGrant_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAttemptGrant" ADD CONSTRAINT "AssessmentAttemptGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAttemptGrant" ADD CONSTRAINT "AssessmentAttemptGrant_lastGrantedById_fkey" FOREIGN KEY ("lastGrantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
