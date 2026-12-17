"use client";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminPageHeader, TableSkeleton } from "@/components/admin/admin-ui";
import { CourseListTab } from "@/components/admin/courses/CourseListTab";
import { ProgramsTab } from "@/components/admin/courses/ProgramsTab";
import { CourseAssignmentsTab } from "@/components/admin/courses/CourseAssignmentsTab";
import { EnrollmentRequestsTab } from "@/components/admin/courses/EnrollmentRequestsTab";
import { EnrollmentsTab } from "@/components/admin/courses/EnrollmentsTab";
import { CreateCourseMenu } from "@/components/admin/courses/CreateCourseMenu";
import {
  tabListClass,
  tabTriggerClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { courseListTabs } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
function CoursesContent() {
  const { t } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("tab");
  const tab = courseListTabs.find((value) => value === raw) ?? "courses";
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={t.courses.page.title}
        description={t.courses.page.description}
        action={tab === "courses" ? <CreateCourseMenu /> : undefined}
      />
      <Tabs
        value={tab}
        onValueChange={(value) => {
          const query = new URLSearchParams();
          query.set("tab", value);
          router.replace(`/admin/courses?${query}`, { scroll: false });
        }}
      >
        <TabsList className={tabListClass} aria-label={t.courses.page.title}>
          {courseListTabs.map((key) => (
            <TabsTrigger className={tabTriggerClass} key={key} value={key}>
              {t.courseBuilder.listTabs[key]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="courses">
          <CourseListTab />
        </TabsContent>
        <TabsContent value="programs">
          <ProgramsTab />
        </TabsContent>
        <TabsContent value="course-assignments">
          <CourseAssignmentsTab mode="course" />
        </TabsContent>
        <TabsContent value="program-assignments">
          <CourseAssignmentsTab mode="program" />
        </TabsContent>
        <TabsContent value="enrollment-requests">
          <EnrollmentRequestsTab />
        </TabsContent>
        <TabsContent value="enrollments">
          <EnrollmentsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
function Loading() {
  const { t } = useLocale();
  return <TableSkeleton label={t.common.admin.loading} columns={6} />;
}
export default function CoursesPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CoursesContent />
    </Suspense>
  );
}
