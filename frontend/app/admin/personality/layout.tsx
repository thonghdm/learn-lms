"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, BookOpen, ClipboardList, Settings } from "lucide-react";
import { AdminPageHeader, TableSkeleton } from "@/components/admin/admin-ui";
import { tabListClass, tabTriggerClass } from "@/components/admin/courses/builder/BuilderUI";
import { ErrorState } from "@/components/ui/error-state";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import {
  PersonalityAdminAccessContext,
  type PersonalityAdminAccess,
} from "./access";

const PAGE_ICONS = {
  questions: BookOpen,
  assessments: ClipboardList,
  reports: BarChart3,
  settings: Settings,
} as const;

export default function PersonalityAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const s = t.personality;
  const qb = s.questionBank;
  const pathname = usePathname();
  const access = useAdminResource<PersonalityAdminAccess>(
    "/personality/admin-access",
  );
  const pages = (
    ["questions", "assessments", "reports", "settings"] as const
  ).filter((page) => access.data?.[page]);

  if (access.loading) {
    return <TableSkeleton label={s.loading} columns={5} />;
  }
  if (access.error) {
    return (
      <ErrorState
        title={t.common.admin.errorTitle}
        message={s.error}
        retryLabel={s.retry}
        onRetry={access.reload}
      />
    );
  }
  if (!pages.length) {
    return (
      <ErrorState
        title={t.common.admin.forbidden}
        message={t.common.admin.forbidden}
      />
    );
  }

  const allowedRoute =
    pathname === "/admin/personality" ||
    pages.some((page) => pathname === `/admin/personality/${page}`);

  return (
    <PersonalityAdminAccessContext.Provider value={access.data ?? {}}>
      <div className="space-y-6">
        <AdminPageHeader
          eyebrow={qb.adminEyebrow}
          title={s.title}
          description={qb.adminDescription}
        />

        <nav
          aria-label={s.title}
          className={cn(tabListClass, "no-scrollbar flex items-center gap-1")}
        >
          {pages.map((page) => {
            const href = `/admin/personality/${page}`;
            const active = pathname === href;
            const Icon = PAGE_ICONS[page];
            return (
              <Link
                key={page}
                href={href}
                data-state={active ? "active" : "inactive"}
                aria-current={active ? "page" : undefined}
                className={cn(
                  tabTriggerClass,
                  "inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium transition-colors hover:text-foreground",
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span>{s[page]}</span>
              </Link>
            );
          })}
        </nav>

        {allowedRoute ? (
          children
        ) : (
          <ErrorState
            title={t.common.admin.forbidden}
            message={t.common.admin.forbidden}
          />
        )}
      </div>
    </PersonalityAdminAccessContext.Provider>
  );
}
