"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { BasicSettingsTab } from "@/components/admin/courses/builder/BasicSettingsTab";
import { OfflineSessionsTab } from "@/components/admin/courses/builder/OfflineSessionsTab";
import { ChaptersTab } from "@/components/admin/courses/builder/ChaptersTab";
import { AssessmentsLinkTab } from "@/components/admin/courses/builder/AssessmentsLinkTab";
import { HomeworkTab } from "@/components/admin/courses/builder/HomeworkTab";
import { CourseReviewsTab } from "@/components/admin/courses/builder/CourseReviewsTab";
import { CourseSurveyTab } from "@/components/admin/courses/builder/CourseSurveyTab";
import { AiUsageTab } from "@/components/admin/courses/builder/AiUsageTab";
import {
  tabListClass,
  tabTriggerClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { displayCourseCode } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";

const tabs = [
  "basic",
  "chapters",
  "assessments",
  "homework",
  "reviews",
  "surveys",
  "aiUsage",
] as const;

export default function CourseBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useLocale();
  const b = t.courseBuilder;
  const resource = useAdminResource<CourseBuilderDetail>(
    `/admin/courses/${id}`,
  );
  const course = resource.data;
  const [tab, setTab] = useState("basic");
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const { reload } = resource;

  useEffect(() => {
    setTab("basic");
    setDirty(false);
    setPending(null);
  }, [id]);

  const saved = useCallback(() => {
    setDirty(false);
    reload();
  }, [reload]);

  const leave = (work: () => void) => {
    if (dirty) setPending(() => work);
    else work();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <Link
          href="/admin/courses"
          onClick={(e) => {
            if (dirty) {
              e.preventDefault();
              leave(() => router.push("/admin/courses"));
            }
          }}
          className="inline-flex items-center gap-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          {b.backToCourses}
        </Link>
        <span className="rounded-md bg-muted/70 px-2.5 py-1 font-mono text-[11px] font-medium text-muted-foreground">
          {b.courseIdLabel}: {displayCourseCode(course?.code, id)}
        </span>
      </div>

      <EnterpriseState
        skeletonVariant="detail"
        loading={resource.loading && !course}
        error={resource.error}
        retry={resource.reload}
      >
        {course ? (
          <>
            <header className="space-y-1">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                {b.detailTitle}
              </h1>
              <p className="text-sm text-muted-foreground">
                {course.deliveryMode === "OFFLINE"
                  ? t.offlineCourseAdmin.configurationHint
                  : b.detailSubtitle}
              </p>
            </header>

            <Tabs
              value={tab}
              onValueChange={(value) => leave(() => setTab(value))}
            >
              <TabsList
                className={tabListClass}
                aria-label={t.courses.page.title}
              >
                {tabs.map((key) => (
                  <TabsTrigger
                    key={key}
                    value={key}
                    className={tabTriggerClass}
                  >
                    {key === "chapters" && course.deliveryMode === "OFFLINE"
                      ? b.sessions
                      : b[key]}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="basic" className="pt-6">
                <BasicSettingsTab
                  key={course.updatedAt}
                  course={course}
                  onSaved={saved}
                  onClose={() => leave(() => router.push("/admin/courses"))}
                  onDirtyChange={setDirty}
                />
              </TabsContent>
              <TabsContent value="chapters" className="pt-5">
                {course.deliveryMode === "OFFLINE" ? (
                  <OfflineSessionsTab courseId={id} onSaved={saved} />
                ) : (
                  <ChaptersTab
                    key={course.id}
                    course={course}
                    onSaved={saved}
                    onDirtyChange={setDirty}
                  />
                )}
              </TabsContent>
              <TabsContent value="assessments" className="pt-5">
                <AssessmentsLinkTab course={course} onSaved={saved} />
              </TabsContent>
              <TabsContent value="homework" className="pt-5">
                <HomeworkTab
                  key={course.updatedAt}
                  course={course}
                  onSaved={saved}
                  onDirtyChange={setDirty}
                />
              </TabsContent>
              <TabsContent value="reviews" className="pt-5">
                <CourseReviewsTab courseId={id} />
              </TabsContent>
              <TabsContent value="surveys" className="pt-5">
                <CourseSurveyTab courseId={id} />
              </TabsContent>
              <TabsContent value="aiUsage" className="pt-5">
                <AiUsageTab courseId={id} />
              </TabsContent>
            </Tabs>
          </>
        ) : null}
      </EnterpriseState>

      <ConfirmActionDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={b.unsavedTitle}
        description={b.unsavedHint}
        confirmLabel={b.discard}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          setDirty(false);
          pending?.();
        }}
      />
    </div>
  );
}
