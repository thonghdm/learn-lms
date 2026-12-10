-- CreateEnum
CREATE TYPE "PersonalityDimension" AS ENUM ('EI', 'SN', 'TF', 'JP');

-- CreateEnum
CREATE TYPE "PersonalityVersionStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PersonalityAttemptStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "PersonalityInvitationDecision" AS ENUM ('DEFERRED', 'DECLINED');

-- CreateTable
CREATE TABLE "PersonalityQuestion" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "prompt" JSONB NOT NULL,
    "dimension" "PersonalityDimension" NOT NULL,
    "trait" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonalityQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalityAssessment" (
    "id" TEXT NOT NULL,
    "key" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonalityAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalityVersion" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" JSONB NOT NULL,
    "description" JSONB NOT NULL,
    "minimumMinutes" INTEGER NOT NULL DEFAULT 5,
    "maximumMinutes" INTEGER NOT NULL DEFAULT 7,
    "scoringVersion" INTEGER NOT NULL DEFAULT 1,
    "status" "PersonalityVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonalityVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalityItem" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "prompt" JSONB,
    "dimension" "PersonalityDimension",
    "trait" TEXT,

    CONSTRAINT "PersonalityItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalityAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "status" "PersonalityAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "questionOrder" TEXT[],
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonalityAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalityAnswer" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonalityAnswer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalityResult" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "personalityType" TEXT NOT NULL,
    "eiScore" INTEGER NOT NULL,
    "snScore" INTEGER NOT NULL,
    "tfScore" INTEGER NOT NULL,
    "jpScore" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonalityResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PersonalityPreference" (
    "userId" TEXT NOT NULL,
    "firstLoginAt" TIMESTAMP(3),
    "invitedAt" TIMESTAMP(3),
    "decision" "PersonalityInvitationDecision",
    "decidedAt" TIMESTAMP(3),
    "shareAggregates" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "PersonalityPreference_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PersonalitySettings" (
    "id" TEXT NOT NULL DEFAULT 'default-academic',
    "rolloutAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "inviteOnLogin" BOOLEAN NOT NULL DEFAULT false,
    "targetOrgUnitIds" TEXT[],
    "defaultVersionId" TEXT,
    "allowRetake" BOOLEAN NOT NULL DEFAULT true,
    "retakeAfterDays" INTEGER,
    "remindAfterDays" INTEGER,
    "retentionDays" INTEGER,

    CONSTRAINT "PersonalitySettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityQuestion_code_key" ON "PersonalityQuestion"("code");

-- CreateIndex
CREATE INDEX "PersonalityQuestion_dimension_active_idx" ON "PersonalityQuestion"("dimension", "active");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityAssessment_key_key" ON "PersonalityAssessment"("key");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityVersion_assessmentId_number_key" ON "PersonalityVersion"("assessmentId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityItem_versionId_questionId_key" ON "PersonalityItem"("versionId", "questionId");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityItem_versionId_sortOrder_key" ON "PersonalityItem"("versionId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityItem_id_versionId_key" ON "PersonalityItem"("id", "versionId");

-- CreateIndex
CREATE INDEX "PersonalityAttempt_userId_completedAt_idx" ON "PersonalityAttempt"("userId", "completedAt");

-- CreateIndex
CREATE INDEX "PersonalityAttempt_versionId_completedAt_idx" ON "PersonalityAttempt"("versionId", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityAttempt_id_versionId_key" ON "PersonalityAttempt"("id", "versionId");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityAnswer_attemptId_itemId_key" ON "PersonalityAnswer"("attemptId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalityResult_attemptId_key" ON "PersonalityResult"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "PersonalitySettings_defaultVersionId_key" ON "PersonalitySettings"("defaultVersionId");

-- AddForeignKey
ALTER TABLE "PersonalityVersion" ADD CONSTRAINT "PersonalityVersion_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "PersonalityAssessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityItem" ADD CONSTRAINT "PersonalityItem_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PersonalityVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityItem" ADD CONSTRAINT "PersonalityItem_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "PersonalityQuestion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityAttempt" ADD CONSTRAINT "PersonalityAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityAttempt" ADD CONSTRAINT "PersonalityAttempt_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "PersonalityVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityAnswer" ADD CONSTRAINT "PersonalityAnswer_attemptId_versionId_fkey" FOREIGN KEY ("attemptId", "versionId") REFERENCES "PersonalityAttempt"("id", "versionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityAnswer" ADD CONSTRAINT "PersonalityAnswer_itemId_versionId_fkey" FOREIGN KEY ("itemId", "versionId") REFERENCES "PersonalityItem"("id", "versionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityResult" ADD CONSTRAINT "PersonalityResult_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PersonalityAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalityPreference" ADD CONSTRAINT "PersonalityPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PersonalitySettings" ADD CONSTRAINT "PersonalitySettings_defaultVersionId_fkey" FOREIGN KEY ("defaultVersionId") REFERENCES "PersonalityVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX "PersonalityAttempt_one_open_per_user"
ON "PersonalityAttempt" ("userId") WHERE "status" = 'IN_PROGRESS';

ALTER TABLE "PersonalityAnswer"
ADD CONSTRAINT "PersonalityAnswer_score_range" CHECK ("score" BETWEEN -3 AND 3);

ALTER TABLE "PersonalitySettings"
ADD CONSTRAINT "PersonalitySettings_singleton" CHECK ("id" = 'default-academic');

INSERT INTO "PersonalitySettings" ("id", "targetOrgUnitIds")
VALUES ('default-academic', ARRAY[]::TEXT[]);
