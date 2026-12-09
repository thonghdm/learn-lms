-- CreateTable
CREATE TABLE "CourseSurveyResponse" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "surveyTemplateId" TEXT NOT NULL,
    "anonymous" BOOLEAN NOT NULL DEFAULT false,
    "answersJson" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseSurveyResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourseSurveyResponse_userId_courseId_key" ON "CourseSurveyResponse"("userId", "courseId");

-- CreateIndex
CREATE INDEX "CourseSurveyResponse_courseId_createdAt_idx" ON "CourseSurveyResponse"("courseId", "createdAt");

-- CreateIndex
CREATE INDEX "CourseSurveyResponse_surveyTemplateId_idx" ON "CourseSurveyResponse"("surveyTemplateId");

-- AddForeignKey
ALTER TABLE "CourseSurveyResponse" ADD CONSTRAINT "CourseSurveyResponse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseSurveyResponse" ADD CONSTRAINT "CourseSurveyResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseSurveyResponse" ADD CONSTRAINT "CourseSurveyResponse_surveyTemplateId_fkey" FOREIGN KEY ("surveyTemplateId") REFERENCES "SurveyTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
