"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, CheckCircle2, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import { useAuth } from "@/hooks/useAuth";

export function HeroSection() {
  const { user, isLoading } = useAuth();
  const { t } = useLocale();
  const d = t.homeLanding.hero;
  const pathLessons = [
    [d.researchMethods, d.complete, true],
    [d.wireframeSystems, d.duration, true],
    [d.designCritique, d.next, false],
  ] as const;

  return (
    <section className="w-full border-b bg-background py-16 md:py-24">
      <div className="container-page grid gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
        <div className="max-w-3xl space-y-8">
          <p className="eyebrow">{d.eyebrow}</p>
          <div className="space-y-5">
            <h1 className="max-w-4xl text-4xl font-semibold leading-[1.08] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              {d.title}
            </h1>
            <p className="max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              {d.description}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg" className="h-11 px-6">
              <Link href="/courses">
                {d.browse}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            {!isLoading && !user && (
              <Button asChild variant="outline" size="lg" className="h-11 px-6">
                <Link href="/auth/signup">{d.createAccount}</Link>
              </Button>
            )}
          </div>
          <dl className="grid max-w-2xl grid-cols-3 gap-4 border-t pt-6">
            {[
              ["50k+", d.learners],
              ["120+", d.lessons],
              ["24/7", d.access],
            ].map(([value, label]) => (
              <div key={label} className="flex flex-col-reverse">
                <dt className="mt-1 text-sm text-muted-foreground">{label}</dt>
                <dd className="text-2xl font-semibold tabular-nums text-foreground">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div aria-hidden="true" className="surface p-3 shadow-lg sm:p-4">
          <div className="rounded-lg border bg-background p-5">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {d.currentPath}
                </p>
                <p className="text-sm text-muted-foreground">{d.pathName}</p>
              </div>
              <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">
                68%
              </span>
            </div>

            <div className="space-y-3">
              {pathLessons.map(([title, meta, active]) => (
                <div
                  key={title}
                  className={`flex items-center gap-3 rounded-md border bg-card p-4 ${
                    active ? "border-border" : "border-primary/35"
                  }`}
                >
                  <span
                    className={`flex size-9 items-center justify-center rounded-md ${active ? "bg-muted" : "bg-primary text-primary-foreground"}`}
                  >
                    {active ? (
                      <CheckCircle2 className="size-4 text-success" />
                    ) : (
                      <PlayCircle className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {title}
                    </p>
                    <p className="text-xs text-muted-foreground">{meta}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-lg border bg-card p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-10 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                  <BookOpen className="size-5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {d.guidedLearning}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {d.guidedDescription}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
