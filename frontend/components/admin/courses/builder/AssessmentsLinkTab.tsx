"use client";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import { panelClass } from "./BuilderUI";
export function AssessmentsLinkTab() {
  const { t } = useLocale();
  return (
    <section className={`${panelClass} space-y-4`}>
      <ClipboardCheck aria-hidden className="size-8 text-primary" />
      <h2 className="text-lg font-semibold">{t.courseBuilder.assessments}</h2>
      <p className="max-w-2xl leading-7 text-muted-foreground">
        {t.courseBuilder.assessmentHint}
      </p>
      <Button asChild>
        <Link href="/admin/assessments">{t.courseBuilder.openAssessments}</Link>
      </Button>
    </section>
  );
}
