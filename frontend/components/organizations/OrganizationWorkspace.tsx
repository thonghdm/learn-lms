import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError } from "@/lib/api-error";
import Link from "next/link";
import { ArrowLeft, LogIn } from "lucide-react";
import { MainNav } from "@/components/layout/main-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SelectField } from "@/components/ui/select-field";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { FormAlert } from "@/components/admin/admin-ui";
import { PeoplePanel } from "@/components/organizations/people-panel";
import { SettingsPanel } from "@/components/organizations/settings-panel";
import type { useSession } from "next-auth/react";
import { useOrganizationWorkspace } from "./useOrganizationWorkspace";
import { OrganizationTrainingTab } from "./OrganizationTrainingTab";
import { OrganizationCoursesTab } from "./OrganizationCoursesTab";
import { OrganizationCertificatesTab } from "./OrganizationCertificatesTab";
import { OrganizationReportsTab } from "./OrganizationReportsTab";
import { OrganizationNoticesTab } from "./OrganizationNoticesTab";
import { OrganizationCoachTab } from "./OrganizationCoachTab";

function WorkspaceSkeleton() {
  const { t } = useLocale();
  return (
    <LoadingRegion label={t.common.loading.section} className="space-y-6">
      <Skeleton className="h-4 w-32" />
      <div className="space-y-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-9 w-72 max-w-full" />
        <Skeleton className="h-4 w-56" />
      </div>
      <div className="flex gap-2 border-b pb-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-28" />
        ))}
      </div>
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-32 rounded-xl" />
        <Skeleton className="h-32 rounded-xl" />
      </div>
    </LoadingRegion>
  );
}

export function OrganizationWorkspace({
  id,
  auth,
}: {
  id: string;
  auth: ReturnType<typeof useSession>;
}) {
  const workspace = useOrganizationWorkspace({ id, auth });
  const { t } = workspace;
  const copy = t.organizationWorkspaceDetail;
  if (workspace.stage === "signedOut") {
    return (
      <>
        <MainNav />
        <main id="main-content" className="container-page py-16">
          <EmptyState
            icon={LogIn}
            title={copy.signInTitle}
            description={copy.signInDescription}
            action={
              <Button asChild>
                <Link href={`/auth/signin?callbackUrl=/organizations/${id}`}>
                  {copy.signIn}
                </Link>
              </Button>
            }
          />
        </main>
      </>
    );
  }

  if (workspace.stage === "loading") {
    return (
      <>
        <MainNav />
        <main id="main-content" className="container-page py-8">
          {workspace.loadError ||
          (auth.status === "authenticated" && !workspace.token) ? (
            <ErrorState
              title={copy.loadError}
              message={
                workspace.loadError
                  ? getLocalizedApiError(workspace.loadError, t)
                  : t.common.admin.unauthorized
              }
              onRetry={workspace.token ? workspace.retryLoad : undefined}
              action={
                <Button asChild variant="ghost">
                  <Link href="/organizations">{copy.back}</Link>
                </Button>
              }
            />
          ) : (
            <WorkspaceSkeleton />
          )}
        </main>
      </>
    );
  }

  const {
    router,
    data,
    error,
    tabRefs,
    act,
    org,
    admin,
    has,
    unread,
    tabs,
    activeTab,
    selectTab,
    onTabKeyDown,
  } = workspace;

  return (
    <>
      <MainNav />
      <main id="main-content" className="container-page space-y-6 py-8">
        <Button
          variant="ghost"
          size="sm"
          asChild
          className="-ml-2 text-muted-foreground"
        >
          <Link href="/organizations">
            <ArrowLeft aria-hidden="true" />
            {copy.allOrganizations}
          </Link>
        </Button>

        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="capitalize">
                {copy.workspaceModeLabel(org.mode)}
              </Badge>
              <Badge variant="outline" className="capitalize">
                {org.role}
              </Badge>
            </div>
            <h1 className="page-title">{org.name}</h1>
            <p className="text-sm text-muted-foreground">
              {copy.deadlineTimezone(org.timezone)}
            </p>
          </div>
          {data.organizations.length > 1 && (
            <SelectField
              label={copy.switchOrganization}
              className="sm:w-64"
              value={id}
              onValueChange={(next) =>
                next !== id && router.push(`/organizations/${next}`)
              }
              options={data.organizations.map((o) => ({
                value: o.id,
                label: o.name,
              }))}
            />
          )}
        </header>

        <div
          role="tablist"
          aria-label={copy.sections}
          className="-mx-4 flex gap-1 overflow-x-auto border-b px-4 pb-px sm:mx-0 sm:px-0"
        >
          {tabs.map((item) => {
            const selected = activeTab === item.id;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  tabRefs.current[item.id] = el;
                }}
                type="button"
                role="tab"
                id={`tab-${item.id}`}
                aria-selected={selected}
                aria-controls={`panel-${item.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(item.id)}
                onKeyDown={onTabKeyDown}
                className={`-mb-px inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                  selected
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
                }`}
              >
                <item.icon aria-hidden="true" className="size-4" />
                {item.label}
                {item.id === "inbox" && unread > 0 && (
                  <Badge className="h-5 min-w-5 justify-center rounded-full px-1.5">
                    {unread}
                    <span className="sr-only">{copy.unreadSuffix}</span>
                  </Badge>
                )}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`panel-${activeTab}`}
          aria-labelledby={`tab-${activeTab}`}
          tabIndex={0}
          className="space-y-6 rounded-md focus-visible:outline-offset-4"
        >
          <FormAlert message={error || null} />

          {activeTab === "training" && (
            <OrganizationTrainingTab {...workspace} />
          )}
          {activeTab === "courses" && <OrganizationCoursesTab {...workspace} />}
          {activeTab === "people" && (
            <PeoplePanel
              members={data.members}
              teams={data.teams}
              departments={data.departments}
              admin={admin}
              teamsEnabled={has("teams")}
              act={act}
            />
          )}

          {activeTab === "certificates" && (
            <OrganizationCertificatesTab {...workspace} />
          )}
          {activeTab === "reports" && <OrganizationReportsTab {...workspace} />}
          {activeTab === "inbox" && <OrganizationNoticesTab {...workspace} />}
          {activeTab === "settings" && (
            <SettingsPanel
              key={`${org.mode}-${org.modules.join(",")}`}
              organization={org}
              deliveries={data.deliveries}
              act={act}
            />
          )}

          {activeTab === "coach" && <OrganizationCoachTab {...workspace} />}
        </div>
      </main>
    </>
  );
}
