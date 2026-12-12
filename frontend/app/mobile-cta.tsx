"use client";
import { useLocale } from "@/lib/i18n/use-locale";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import Link from "next/link";
export function MobileCta() {
  const { t } = useLocale();
  const { user, isLoading } = useAuth();
  const s = t.learnerSupport;
  if (isLoading || user) return null;

  return (
    <section
      aria-labelledby="cta-heading"
      className="bg-background py-10 sm:py-16 md:py-24"
    >
      <div className="container-page">
        <div className="grid gap-6 rounded-xl border bg-card p-5 sm:p-6 md:grid-cols-[1fr_auto] md:items-center md:gap-8 md:p-10">
          <div className="space-y-2">
            <h2
              id="cta-heading"
              className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl md:text-3xl"
            >
              {s.cta}
            </h2>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
              {s.intro}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild size="lg">
              <Link href="/auth/signup">
                {t.homeLanding.hero.createAccount}
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/contact">{s.contact}</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
