"use client";

import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  LayoutDashboard,
  QrCode,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ActionArrow, InteractiveRow } from "@/components/ui/interactive";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/lib/i18n/use-locale";

export function HeroSection() {
  const { user, isLoading } = useAuth();
  const { t } = useLocale();
  const d = t.homeLanding.hero;

  const pillars = [
    {
      icon: CalendarClock,
      title: d.pillars.deadlinesTitle,
      description: d.pillars.deadlinesDesc,
    },
    {
      icon: ClipboardCheck,
      title: d.pillars.assessmentsTitle,
      description: d.pillars.assessmentsDesc,
    },
    {
      icon: QrCode,
      title: d.pillars.attendanceTitle,
      description: d.pillars.attendanceDesc,
    },
  ];

  const workspaces = [
    {
      href: "/dashboard",
      icon: LayoutDashboard,
      title: d.workspaces.items.dashboardTitle,
      description: d.workspaces.items.dashboardDesc,
    },
    {
      href: "/courses",
      icon: BookOpen,
      title: d.workspaces.items.catalogTitle,
      description: d.workspaces.items.catalogDesc,
    },
    {
      href: "/team-center",
      icon: Users,
      title: d.workspaces.items.teamTitle,
      description: d.workspaces.items.teamDesc,
    },
    {
      href: "/attendance/scan",
      icon: QrCode,
      title: d.workspaces.items.attendanceTitle,
      description: d.workspaces.items.attendanceDesc,
    },
  ];

  return (
    <section className="w-full border-b bg-background py-8 sm:py-12 md:py-16">
      <div className="container-page grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-start lg:gap-10">
        <div className="space-y-6">
          <div className="space-y-3 sm:space-y-4">
            <h1 className="max-w-3xl text-2xl font-semibold leading-[1.14] tracking-tight text-foreground sm:text-4xl lg:text-[2.75rem]">
              {d.title}
            </h1>
            <p className="max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              {d.description}
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row">
            {!isLoading && user ? (
              <Button asChild size="lg">
                <Link href="/dashboard">
                  {d.goToDashboard}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <Button asChild size="lg">
                <Link href="/auth/signin">
                  {d.signIn}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            )}
            <Button asChild variant="outline" size="lg">
              <Link href="/courses">{d.browse}</Link>
            </Button>
          </div>

          <dl className="grid gap-4 border-t pt-6 sm:grid-cols-3">
            {pillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div key={pillar.title} className="flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-sm font-semibold text-foreground">
                      {pillar.title}
                    </dt>
                    <dd className="mt-0.5 text-xs leading-5 text-muted-foreground">
                      {pillar.description}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5">
            <h2 className="text-sm font-semibold text-foreground">
              {d.workspaces.title}
            </h2>
            <Badge variant="secondary">{d.workspaces.badge}</Badge>
          </div>
          <div className="divide-y">
            {workspaces.map((item) => {
              const Icon = item.icon;
              return (
                <InteractiveRow
                  key={item.href}
                  className="relative flex-row items-center gap-3 focus-visible:outline-none"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={item.href}
                      className="text-sm font-semibold text-foreground after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
                    >
                      {item.title}
                    </Link>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-muted-foreground">
                      {item.description}
                    </p>
                  </div>
                  <ActionArrow className="shrink-0 text-muted-foreground" />
                </InteractiveRow>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
