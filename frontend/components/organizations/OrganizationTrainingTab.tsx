import { useLocale } from "@/lib/i18n/use-locale";
import Link from "next/link";
import { LearnerTraining } from "@/components/organizations/learner-training";
import type { ReadyOrganizationWorkspace } from "./useOrganizationWorkspace";

export function OrganizationTrainingTab({
  id,
  data,
  act,
  org,
  selectTab,
}: Pick<
  ReadyOrganizationWorkspace,
  "id" | "data" | "act" | "org" | "selectTab"
>) {
  const { t } = useLocale();
  const copy = t.organizationWorkspaceDetail;
  return (
    <>
      <LearnerTraining
        cycles={data.cycles}
        timezone={org.timezone}
        act={async (path, body) => {
          await act(path, body);
        }}
        browseCourses={() => selectTab("courses")}
      />
      {id === "default-academic" && (
        <p className="text-sm text-muted-foreground">
          {copy.academicEnrollmentPrefix}{" "}
          <Link className="link" href="/dashboard">
            {copy.learnerDashboard}
          </Link>
          .
        </p>
      )}
    </>
  );
}
