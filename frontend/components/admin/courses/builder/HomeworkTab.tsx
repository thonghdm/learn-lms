"use client";

import { useState } from "react";
import { ClipboardCheck, Settings2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import type { AdminHomeworkSubmissionsResponse } from "@/types/course-homework";
import { HomeworkSettingsStudio } from "./homework/HomeworkSettingsStudio";
import { HomeworkSubmissionsPanel } from "./homework/HomeworkSubmissionsPanel";

type HomeworkSubTab = "settings" | "submissions";

export function HomeworkTab({
  course,
  onSaved,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const [subTab, setSubTab] = useState<HomeworkSubTab>("settings");
  const [livePending, setLivePending] = useState<number | null>(null);
  const [focusAssignmentId, setFocusAssignmentId] = useState<string>("ALL");

  const summaryResource = useAdminResource<AdminHomeworkSubmissionsResponse>(
    `/admin/courses/${course.id}/homework/submissions?page=1&pageSize=1`,
  );
  const pendingCount =
    livePending ?? summaryResource.data?.counts.SUBMITTED ?? 0;

  return (
    <Tabs
      value={subTab}
      onValueChange={(next) => {
        if (next === "settings" || next === "submissions") {
          setSubTab(next);
          if (next === "submissions") onDirtyChange(false);
        }
      }}
      className="space-y-5"
    >
      <TabsList className="grid h-10 w-full grid-cols-2 sm:w-auto sm:min-w-[340px]">
        <TabsTrigger value="settings" className="gap-1.5">
          <Settings2 aria-hidden="true" className="size-4" />
          {hw.tabs.settings}
        </TabsTrigger>
        <TabsTrigger value="submissions" className="gap-1.5">
          <ClipboardCheck aria-hidden="true" className="size-4" />
          <span>{hw.tabs.submissions}</span>
          {pendingCount > 0 ? (
            <Badge variant="info" className="ml-0.5 px-1.5 py-0 text-[11px]">
              {pendingCount}
            </Badge>
          ) : null}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="settings" className="mt-0">
        <HomeworkSettingsStudio
          course={course}
          onSaved={onSaved}
          onDirtyChange={onDirtyChange}
          onInspectSubmissions={(assignmentId) => {
            setFocusAssignmentId(assignmentId);
            onDirtyChange(false);
            setSubTab("submissions");
          }}
        />
      </TabsContent>

      <TabsContent value="submissions" className="mt-0">
        <HomeworkSubmissionsPanel
          key={focusAssignmentId}
          course={course}
          initialAssignmentId={focusAssignmentId}
          onCountsChange={setLivePending}
        />
      </TabsContent>
    </Tabs>
  );
}
