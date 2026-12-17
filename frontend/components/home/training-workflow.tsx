"use client";

import Link from "next/link";
import {
  ArrowRight,
  Award,
  BookOpenCheck,
  Building2,
  ClipboardCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";

export function TrainingWorkflow() {
  const { t } = useLocale();
  const w = t.homeLanding.workflow;

  const steps = [
    {
      icon: Building2,
      title: w.steps.assignTitle,
      description: w.steps.assignDesc,
    },
    {
      icon: BookOpenCheck,
      title: w.steps.learnTitle,
      description: w.steps.learnDesc,
    },
    {
      icon: ClipboardCheck,
      title: w.steps.assessTitle,
      description: w.steps.assessDesc,
    },
    {
      icon: Award,
      title: w.steps.certifyTitle,
      description: w.steps.certifyDesc,
    },
  ];

  return (
    <section
      aria-labelledby="workflow-heading"
      className="border-b bg-background py-8 sm:py-12 md:py-16"
    >
      <div className="container-page grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-start lg:gap-10">
        <div className="space-y-4">
          <h2
            id="workflow-heading"
            className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl md:text-3xl"
          >
            {w.title}
          </h2>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
            {w.description}
          </p>
          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <Button asChild>
              <Link href="/dashboard">
                {w.openDashboard}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/courses">{w.browseCatalog}</Link>
            </Button>
          </div>
        </div>

        <ol className="divide-y rounded-xl border bg-card">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <li
                key={step.title}
                className="flex items-start gap-3.5 px-4 py-4 sm:px-5 sm:py-4"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-foreground sm:text-base">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    {step.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
