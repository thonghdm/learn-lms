"use client";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdminPageHeader, TableSkeleton } from "@/components/admin/admin-ui";
import { AssessmentsTab } from "@/components/admin/assessments/AssessmentsTab";
import { QuestionBankTab } from "@/components/admin/assessments/QuestionBankTab";
import { AiQuestionGeneratorTab } from "@/components/admin/assessments/AiQuestionGeneratorTab";
import { AssessmentAssignmentsTab } from "@/components/admin/assessments/AssessmentAssignmentsTab";
import {
  tabListClass,
  tabTriggerClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  ASSESSMENT_TABS,
  type AssessmentTabKey,
} from "@/types/admin-assessments";

function AssessmentsContent() {
  const { t } = useLocale();
  const a = t.assessments;
  const router = useRouter();
  const params = useSearchParams();
  const rawTab = params.get("tab");
  const tab: AssessmentTabKey =
    ASSESSMENT_TABS.find((value) => value === rawTab) ?? "assessments";
  const selectedAssessmentId = params.get("assessmentId");

  const navigateTab = (nextTab: string, assessmentId?: string) => {
    const query = new URLSearchParams();
    query.set("tab", nextTab);
    if (assessmentId) query.set("assessmentId", assessmentId);
    router.replace(`/admin/assessments?${query}`, { scroll: false });
  };

  return (
    <div className="space-y-5">
      <AdminPageHeader
        eyebrow={a.page.eyebrow}
        title={a.page.title}
        description={a.page.description}
      />

      <Tabs value={tab} onValueChange={(value) => navigateTab(value)}>
        <TabsList className={tabListClass} aria-label={a.page.title}>
          {ASSESSMENT_TABS.map((key) => (
            <TabsTrigger className={tabTriggerClass} key={key} value={key}>
              {a.tabs[key]}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="assessments" className="pt-4">
          <AssessmentsTab
            onManageAssignments={(assessmentId) =>
              navigateTab("assignments", assessmentId)
            }
          />
        </TabsContent>

        <TabsContent value="questions" className="pt-4">
          <QuestionBankTab />
        </TabsContent>

        <TabsContent value="ai-generate" className="pt-4">
          <AiQuestionGeneratorTab />
        </TabsContent>

        <TabsContent value="assignments" className="pt-4">
          <AssessmentAssignmentsTab
            key={selectedAssessmentId ?? "default"}
            initialAssessmentId={selectedAssessmentId}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Loading() {
  const { t } = useLocale();
  return <TableSkeleton label={t.common.admin.loading} columns={6} />;
}

export default function AssessmentsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <AssessmentsContent />
    </Suspense>
  );
}
