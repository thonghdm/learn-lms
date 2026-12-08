-- AlterTable
ALTER TABLE "LearningProgram"
ADD COLUMN "staged" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "electiveCreditsRequired" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "learnerOrder" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "LearningProgram_pinned_learnerOrder_updatedAt_idx"
ON "LearningProgram"("pinned", "learnerOrder", "updatedAt");
