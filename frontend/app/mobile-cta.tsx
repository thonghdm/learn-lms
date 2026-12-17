"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/lib/i18n/use-locale";

export function MobileCta() {
  const { t } = useLocale();
  const { user, isLoading } = useAuth();
  const c = t.homeLanding.portalCta;

  if (isLoading || user) return null;

  return (
    <section
      aria-labelledby="cta-heading"
      className="bg-background py-8 sm:py-12 md:py-16"
    >
      <div className="container-page">
        <div className="grid gap-6 rounded-xl border bg-card p-5 sm:p-6 md:grid-cols-[1fr_auto] md:items-center md:gap-8 md:p-8">
          <div className="space-y-1.5">
            <h2
              id="cta-heading"
              className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
            >
              {c.title}
            </h2>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
              {c.description}
            </p>
          </div>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Button asChild size="lg">
              <Link href="/auth/signin">{c.signIn}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/auth/signup">{c.createAccount}</Link>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link href="/contact">{c.contact}</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
