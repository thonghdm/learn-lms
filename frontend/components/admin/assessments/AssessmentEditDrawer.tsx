"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import {
  tabListClass,
  tabTriggerClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AssessmentDetail } from "@/types/admin-assessments";
import { AssessmentBasicSettingsForm } from "./AssessmentBasicSettingsForm";
import {
  DrawerAssignmentsTab,
  DrawerCourseLinksTab,
  DrawerQuestionsTab,
} from "./AssessmentDrawerTabs";
import { DrawerAttemptsTab } from "./DrawerAttemptsTab";

function SaveRequiredNotice({
  message,
  actionLabel,
  onBack,
}: {
  message: string;
  actionLabel: string;
  onBack: () => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-dashed bg-muted/25 p-6 text-center">
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={onBack}
        className="rounded-xl"
      >
        {actionLabel}
      </Button>
    </div>
  );
}

function DetailTabPanel({
  value,
  isNew,
  skeletonVariant,
  saveRequiredHint,
  backToBasicButton,
  onBack,
  loading,
  error,
  retry,
  detail,
  children,
}: {
  value: string;
  isNew: boolean;
  skeletonVariant: "list" | "detail";
  saveRequiredHint: string;
  backToBasicButton: string;
  onBack: () => void;
  loading: boolean;
  error: unknown;
  retry: () => void;
  detail: AssessmentDetail | null;
  children: (detail: AssessmentDetail) => ReactNode;
}) {
  return (
    <TabsContent value={value} className="mt-0">
      {isNew ? (
        <SaveRequiredNotice
          message={saveRequiredHint}
          actionLabel={backToBasicButton}
          onBack={onBack}
        />
      ) : (
        <EnterpriseState
          skeletonVariant={skeletonVariant}
          loading={loading}
          error={error}
          retry={retry}
        >
          {detail ? children(detail) : null}
        </EnterpriseState>
      )}
    </TabsContent>
  );
}

export function AssessmentEditDrawer({
  assessmentId,
  onClose,
  onSaved,
  onCreated,
  onManageAssignments,
}: {
  assessmentId: string | "new";
  onClose: () => void;
  onSaved: () => void;
  onCreated?: (assessmentId: string) => void;
  onManageAssignments: (assessmentId: string) => void;
}) {
  const { t } = useLocale();
  const d = t.assessments.drawer;
  const [activeId, setActiveId] = useState<string | null>(
    assessmentId === "new" ? null : assessmentId,
  );
  const [tab, setTab] = useState("basic");
  const isNew = activeId === null;

  const resource = useAdminResource<AssessmentDetail>(
    activeId ? `/admin/assessments/${activeId}` : null,
  );
  const detail = resource.data;

  const handleSavedDetail = () => {
    resource.reload();
    onSaved();
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        closeLabel={t.common.admin.close}
        className="sm:max-w-2xl"
      >
        <SheetHeader>
          <SheetTitle>{isNew ? d.createTitle : d.editTitle}</SheetTitle>
          <SheetDescription>
            {isNew ? d.createDescription : d.editDescription}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 pb-6">
          <Tabs
            value={tab}
            onValueChange={setTab}
            className="flex min-h-0 flex-1 flex-col"
          >
            <TabsList className={tabListClass} aria-label={d.editTitle}>
              <TabsTrigger className={tabTriggerClass} value="basic">
                {d.tabs.basic}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="questions">
                {d.tabs.questions}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="links">
                {d.tabs.links}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="assignments">
                {d.tabs.assignments}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="attempts">
                {d.tabs.attempts}
              </TabsTrigger>
            </TabsList>

            <div className="min-h-0 flex-1 overflow-y-auto pt-4 pr-1">
              <TabsContent value="basic" className="mt-0">
                {isNew ? (
                  <AssessmentBasicSettingsForm
                    detail={null}
                    isNew
                    onSubmitted={(createdId) => {
                      onCreated?.(createdId);
                      setActiveId(createdId);
                      setTab("questions");
                      onSaved();
                    }}
                  />
                ) : (
                  <EnterpriseState
                    skeletonVariant="form"
                    loading={resource.loading && !detail}
                    error={resource.error}
                    retry={resource.reload}
                  >
                    {detail ? (
                      <AssessmentBasicSettingsForm
                        key={`${detail.id}-${detail.updatedAt}`}
                        detail={detail}
                        isNew={false}
                        onSubmitted={() => handleSavedDetail()}
                      />
                    ) : null}
                  </EnterpriseState>
                )}
              </TabsContent>

              <DetailTabPanel
                value="questions"
                isNew={isNew}
                skeletonVariant="list"
                saveRequiredHint={d.saveRequiredHint}
                backToBasicButton={d.backToBasicButton}
                onBack={() => setTab("basic")}
                loading={resource.loading && !detail}
                error={resource.error}
                retry={resource.reload}
                detail={detail}
              >
                {(resolvedDetail) => (
                  <DrawerQuestionsTab
                    key={`${resolvedDetail.id}-${resolvedDetail.updatedAt}-${resolvedDetail.questions.length}`}
                    assessment={resolvedDetail}
                    onSaved={handleSavedDetail}
                  />
                )}
              </DetailTabPanel>

              <DetailTabPanel
                value="links"
                isNew={isNew}
                skeletonVariant="list"
                saveRequiredHint={d.saveRequiredHint}
                backToBasicButton={d.backToBasicButton}
                onBack={() => setTab("basic")}
                loading={resource.loading && !detail}
                error={resource.error}
                retry={resource.reload}
                detail={detail}
              >
                {(resolvedDetail) => (
                  <DrawerCourseLinksTab
                    assessment={resolvedDetail}
                    onSaved={handleSavedDetail}
                  />
                )}
              </DetailTabPanel>

              <DetailTabPanel
                value="assignments"
                isNew={isNew}
                skeletonVariant="list"
                saveRequiredHint={d.saveRequiredHint}
                backToBasicButton={d.backToBasicButton}
                onBack={() => setTab("basic")}
                loading={resource.loading && !detail}
                error={resource.error}
                retry={resource.reload}
                detail={detail}
              >
                {(resolvedDetail) => (
                  <DrawerAssignmentsTab
                    assessment={resolvedDetail}
                    onManageAssignments={(id) => {
                      onClose();
                      onManageAssignments(id);
                    }}
                  />
                )}
              </DetailTabPanel>

              <DetailTabPanel
                value="attempts"
                isNew={isNew}
                skeletonVariant="detail"
                saveRequiredHint={d.saveRequiredHint}
                backToBasicButton={d.backToBasicButton}
                onBack={() => setTab("basic")}
                loading={resource.loading && !detail}
                error={resource.error}
                retry={resource.reload}
                detail={detail}
              >
                {(resolvedDetail) => (
                  <DrawerAttemptsTab assessment={resolvedDetail} />
                )}
              </DetailTabPanel>
            </div>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
