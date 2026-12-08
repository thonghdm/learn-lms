ALTER TABLE "SiteSettings" ADD COLUMN "myCoursesDefaultTab" TEXT NOT NULL DEFAULT 'PROGRAMS';
ALTER TABLE "SiteSettings" ADD CONSTRAINT "SiteSettings_myCoursesDefaultTab_check" CHECK ("myCoursesDefaultTab" IN ('PROGRAMS', 'COURSES'));
ALTER TABLE "SiteSettings" ADD CONSTRAINT "SiteSettings_videoIdleTimeoutSeconds_check" CHECK ("videoIdleTimeoutSeconds" = 0 OR "videoIdleTimeoutSeconds" BETWEEN 60 AND 7200);
