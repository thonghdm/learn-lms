"use client";

import Link from "next/link";
import { useLocale } from "@/lib/i18n/use-locale";
import { useId, useMemo, useState } from "react";
import { ChevronDown, Search, SearchX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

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

function HelpContent() {
  const { t } = useLocale();
  const s = t.learnerSupport;
  const faqs = s.faqs;
  const [query, setQuery] = useState("");
  const searchId = useId();
  const q = query.trim().toLowerCase();
  const results = useMemo(
    () =>
      q
        ? faqs.filter((f) =>
            `${f.question} ${f.answer}`.toLowerCase().includes(q),
          )
        : faqs,
    [faqs, q],
  );

  return (
    <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-24">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h2
          id="faq-heading"
          className="text-lg font-semibold tracking-tight text-foreground sm:text-2xl"
        >
          {s.faq}
        </h2>
        <div className="w-full sm:max-w-xs">
          <label htmlFor={searchId} className="sr-only">
            {s.search}
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id={searchId}
              type="search"
              placeholder={s.search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
      </div>

      <p aria-live="polite" className="sr-only">
        {q ? `${s.results} · ${results.length}` : ""}
      </p>

      {results.length > 0 ? (
        <div className="divide-y overflow-hidden rounded-xl border bg-card">
          {results.map((faq) => (
            <details key={faq.question} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold text-foreground transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 [&::-webkit-details-marker]:hidden">
                {faq.question}
                <ChevronDown
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                />
              </summary>
              <p className="px-5 pb-5 text-sm leading-6 text-muted-foreground">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={SearchX}
          title={s.empty}
          description={s.retry}
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => setQuery("")}
            >
              {s.clear}
            </Button>
          }
        />
      )}
    </section>
  );
}
