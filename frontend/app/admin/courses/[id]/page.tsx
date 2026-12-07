"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { CourseStatusBadge } from "@/components/admin/courses/CourseStatusBadge";
import { BasicSettingsTab } from "@/components/admin/courses/builder/BasicSettingsTab";
import { ChaptersTab } from "@/components/admin/courses/builder/ChaptersTab";
import { AssessmentsLinkTab } from "@/components/admin/courses/builder/AssessmentsLinkTab";
import { HomeworkTab } from "@/components/admin/courses/builder/HomeworkTab";
import { AiUsageTab } from "@/components/admin/courses/builder/AiUsageTab";
import {
  tabListClass,
  tabTriggerClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
const tabs = [
  "basic",
  "chapters",
  "assessments",
  "homework",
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
  const { busy, run } = useBuilderMutation();
  const { reload } = resource;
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
      <Button asChild variant="ghost">
        <Link
          href="/admin/courses"
          onClick={(e) => {
            if (dirty) {
              e.preventDefault();
              leave(() => router.push("/admin/courses"));
            }
          }}
        >
          {b.backToCourses}
        </Link>
      </Button>
      <EnterpriseState
        loading={resource.loading && !course}
        error={resource.error}
        retry={resource.reload}
      >
        {course ? (
          <>
            <header className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-3">
                <h1 className="break-words text-2xl font-semibold tracking-tight">
                  {course.title}
                </h1>
                <div className="flex flex-wrap gap-2">
                  <CourseStatusBadge status={course.status} dict={t.courses} />
                  <Badge variant="secondary">
                    {b.delivery[course.deliveryMode]}
                  </Badge>
                </div>
              </div>
              <Button
                disabled={busy || dirty}
                onClick={async () => {
                  if (
                    await run(() =>
                      api.patch(`/admin/courses/${id}/status`, {
                        status:
                          course.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED",
                      }),
                    )
                  )
                    saved();
                }}
              >
                {course.status === "PUBLISHED"
                  ? t.courses.actions.moveToDraft
                  : t.courses.actions.publish}
              </Button>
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
              <TabsContent value="chapters">
                <ChaptersTab
                  course={course}
                  onSaved={saved}
                  onDirtyChange={setDirty}
                />
              </TabsContent>
              <TabsContent value="assessments">
                <AssessmentsLinkTab />
              </TabsContent>
              <TabsContent value="homework">
                <HomeworkTab
                  key={course.updatedAt}
                  course={course}
                  onSaved={saved}
                  onDirtyChange={setDirty}
                />
              </TabsContent>
              <TabsContent value="aiUsage">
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
