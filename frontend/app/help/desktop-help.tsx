"use client";

import { useLocale } from "@/lib/i18n/use-locale";
import { MobileLayout } from "@/components/layout/mobile-layout";
import { HelpView } from "./mobile-help-content";
import { MainNav } from "@/components/layout/main-nav";
import { Button } from "@/components/ui/button";
import { HelpContent } from "./help-content";
import {
  BookOpen,
  Users,
  Settings,
  CreditCard,
  HelpCircle,
  Mail,
  MessageSquare,
} from "lucide-react";
import Link from "next/link";

export default function HelpPage() {
  const { t } = useLocale();
  const s = t.learnerSupport;
  const icons = [BookOpen, Users, Settings, CreditCard];

  return (
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <MobileLayout mobile={<HelpView />}>
        <main
          id="main-content"
          className="container-page w-full flex-1 max-w-6xl py-6 sm:py-12 md:py-16"
        >
          <header className="mb-8 text-center sm:mb-12">
            <h1 className="mb-4 text-xl font-semibold tracking-tight text-foreground sm:text-3xl md:text-4xl">
              {s.help}
            </h1>
            <p className="mx-auto max-w-2xl text-base leading-7 text-muted-foreground md:text-lg">
              {s.guide}
            </p>
          </header>

          <section
            aria-label={s.ways}
            className="mb-14 grid grid-cols-1 gap-4 md:grid-cols-3"
          >
            {[
              {
                icon: Mail,
                title: s.support,
                text: s.ask,
                href: "/contact",
                cta: s.contact,
              },
              {
                icon: HelpCircle,
                title: s.faq,
                text: s.guide,
                href: "#faq",
                cta: s.search,
              },
              {
                icon: MessageSquare,
                title: s.community,
                text: s.discuss,
                href: "/courses",
                cta: t.homeLanding.hero.browse,
              },
            ].map(({ icon: Icon, title, text, href, cta }) => (
              <div
                key={title}
                className="flex flex-col items-start rounded-xl border bg-card p-5 sm:p-6"
              >
                <span className="mb-4 flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <h2 className="font-semibold text-foreground">{title}</h2>
                <p className="mb-5 mt-1 flex-1 text-sm leading-6 text-muted-foreground">
                  {text}
                </p>
                <Button asChild size="sm" variant="outline">
                  <Link href={href}>{cta}</Link>
                </Button>
              </div>
            ))}
          </section>

          <section aria-labelledby="topics-heading" className="mb-14">
            <h2
              id="topics-heading"
              className="mb-6 text-lg font-semibold tracking-tight text-foreground sm:text-2xl"
            >
              {s.topics}
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {s.topicsList.map((category, i) => {
                const Icon = icons[i];
                return (
                  <div
                    key={category.title}
                    className="rounded-xl border bg-card p-5 sm:p-6"
                  >
                    <div className="mb-4 flex items-start gap-3">
                      <Icon
                        aria-hidden="true"
                        className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                      />
                      <div>
                        <h3 className="font-semibold text-foreground">
                          {category.title}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {category.description}
                        </p>
                      </div>
                    </div>
                    <ul className="space-y-2 border-t pt-4 text-sm text-muted-foreground">
                      {s.articles[i].map((article) => (
                        <li key={article} className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="size-1 rounded-full bg-muted-foreground/60"
                          />
                          {article}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </section>

          <HelpContent />

          <section className="mt-10 rounded-xl border bg-card p-6 text-center sm:mt-14 sm:p-8">
            <h2 className="mb-2 text-xl font-semibold text-foreground">
              {s.ways}
            </h2>
            <p className="mb-6 text-muted-foreground">{s.ask}</p>
            <Button asChild size="lg">
              <Link href="/contact">{s.contact}</Link>
            </Button>
          </section>
        </main>
      </MobileLayout>
    </div>
  );
}
