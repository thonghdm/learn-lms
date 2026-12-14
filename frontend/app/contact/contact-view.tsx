"use client";

import Link from "next/link";
import { Mail, ChevronRight } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { supportEmail } from "@/lib/site-config";
import { ContactForm } from "./mobile-contact-form";

export function ContactView() {
  const { t } = useLocale();
  const s = t.learnerSupport;
  return (
    <main
      id="main-content"
      className="container-page w-full max-w-6xl flex-1 py-6 sm:py-12"
    >
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
        {s.contact}
      </h1>
      <p className="mb-5 mt-2 text-sm text-muted-foreground">{s.ask}</p>
      <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
        <section className="rounded-xl bg-card p-4 sm:p-6">
          <h2 className="mb-4 text-lg font-semibold">{s.compose}</h2>
          <ContactForm departments={s.departments} />
        </section>
        <aside className="space-y-4">
          {supportEmail && (
            <a
              className="flex items-center gap-3 rounded-xl bg-card p-4 text-sm font-semibold hover:underline"
              href={`mailto:${supportEmail}`}
            >
              <Mail aria-hidden className="size-5 shrink-0" />
              <span className="min-w-0 break-words">
                {s.support}
                <span className="block font-normal text-primary">
                  {supportEmail}
                </span>
              </span>
            </a>
          )}
          <section className="rounded-xl bg-card px-4 py-2">
            <h2 className="py-2 text-lg font-semibold">{s.departmentsTitle}</h2>
            <dl className="divide-y">
              {s.departments.map((item) => (
                <div className="py-3" key={item.name}>
                  <dt className="text-sm font-semibold">{item.name}</dt>
                  <dd className="mt-1 text-sm text-muted-foreground">
                    {item.description}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          <div className="divide-y rounded-xl bg-card px-4">
            <Link
              className="flex min-h-14 items-center justify-between text-sm font-semibold"
              href="/help#faq"
            >
              {s.faq}
              <ChevronRight aria-hidden className="size-4" />
            </Link>
            <Link
              className="flex min-h-14 items-center justify-between text-sm font-semibold"
              href="/help"
            >
              {s.help}
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </div>
        </aside>
      </div>
    </main>
  );
}
