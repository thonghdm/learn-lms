"use client";

import Link from "next/link";
import { Building2 } from "lucide-react";
import { MainNav } from "@/components/layout/main-nav";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useLocale } from "@/lib/i18n/use-locale";

export default function OrganizationsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const enabled = process.env.NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED === "true";

  if (!enabled) {
    return (
      <div className="flex flex-1 flex-col bg-background">
        <MainNav />
        <main
          id="main-content"
          className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-4 py-12"
        >
          <EmptyState
            icon={Building2}
            title={t.organizationWorkspace.moduleDisabledTitle}
            description={t.organizationWorkspace.moduleDisabledDescription}
            action={
              <Button asChild>
                <Link href="/courses">{t.organizationWorkspace.courses}</Link>
              </Button>
            }
          />
        </main>
      </div>
    );
  }

  return <>{children}</>;
}
