"use client";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
export default function AiWizardRoadmap() {
  const { t } = useLocale();
  return (
    <section className="mx-auto max-w-2xl space-y-5 rounded-xl border bg-card p-6 sm:p-10">
      <Sparkles aria-hidden className="size-8 text-primary" />
      <h1 className="text-2xl font-semibold">{t.courseBuilder.aiWizard}</h1>
      <p className="leading-7 text-muted-foreground">
        {t.courseBuilder.aiRoadmap}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/admin/courses/new">{t.courseBuilder.manual}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/admin/courses">{t.courseBuilder.backToCourses}</Link>
        </Button>
      </div>
    </section>
  );
}
