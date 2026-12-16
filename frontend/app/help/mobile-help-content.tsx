"use client";

import Link from "next/link";
import { useLocale } from "@/lib/i18n/use-locale";
import { HelpContent } from "./help-content";
import { Button } from "@/components/ui/button";

export function HelpView() {
  const { t } = useLocale();
  const s = t.learnerSupport;
  const links = [
    ["/contact", s.contact],
    ["#faq", s.faq],
    ["/courses", t.homeLanding.hero.browse],
  ];
  return (
    <main
      id="main-content"
      className="container-page w-full max-w-4xl flex-1 space-y-6 py-6 sm:space-y-10 sm:py-12"
    >
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {s.help}
      </h1>
      <nav aria-label={s.ways} className="flex flex-wrap gap-2">
        {links.map(([href, label]) => (
          <Button asChild variant="outline" key={href}>
            <Link href={href}>{label}</Link>
          </Button>
        ))}
      </nav>
      <HelpContent />
      <section>
        <h2 className="mb-3 text-lg font-semibold sm:text-2xl">{s.topics}</h2>
        <dl className="grid gap-px overflow-hidden rounded-xl bg-border sm:grid-cols-2">
          {s.topicsList.map((item) => (
            <div key={item.title} className="bg-card p-4">
              <dt className="font-semibold">{item.title}</dt>
              <dd className="mt-1 text-sm text-muted-foreground">
                {item.description}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
