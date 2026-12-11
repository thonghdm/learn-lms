import { Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLoading } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { displayDate, panel } from "@/lib/organizations";
import type { ReadyOrganizationWorkspace } from "./useOrganizationWorkspace";

export function OrganizationNoticesTab({
  t,
  actions,
  data,
  act,
  showError,
  org,
}: Pick<
  ReadyOrganizationWorkspace,
  "t" | "actions" | "data" | "act" | "showError" | "org"
>) {
  const copy = t.organizationWorkspaceDetail;
  return data.notices.length === 0 ? (
    <EmptyState
      icon={Inbox}
      title={copy.noReminders}
      description={copy.noRemindersHint}
    />
  ) : (
    <ul className="space-y-3">
      {data.notices.map((notice) => (
        <li key={notice.id}>
          <article
            className={`${panel} ${notice.readAt ? "" : "border-l-4 border-l-primary"}`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h2 className="flex items-center gap-2 font-semibold">
                {!notice.readAt && (
                  <Badge variant="info">{copy.newNotice}</Badge>
                )}
                {notice.subject}
              </h2>
              <time
                dateTime={notice.createdAt}
                className="text-xs text-muted-foreground"
              >
                {displayDate(notice.createdAt, org.timezone)}
              </time>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm leading-6">
              {notice.message}
            </p>
            {!notice.readAt && (
              <ButtonLoading
                size="sm"
                variant="outline"
                loading={actions.isBusy(notice.id)}
                loadingText={t.common.loading.saving}
                onClick={() =>
                  void actions
                    .runKeyed(notice.id, () =>
                      act(`/notifications/${notice.id}/read`, {}),
                    )
                    .catch(showError)
                }
                aria-label={copy.markReadLabel(notice.subject)}
              >
                {copy.markRead}
              </ButtonLoading>
            )}
          </article>
        </li>
      ))}
    </ul>
  );
}
