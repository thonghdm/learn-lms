"use client";

import { useLocale } from "@/lib/i18n/use-locale";
import { MobileLayout } from "@/components/layout/mobile-layout";
import { ContactView } from "./contact-view";
import { MainNav } from "@/components/layout/main-nav";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ContactForm } from "./contact-form";
import { supportEmail } from "@/lib/site-config";
import { Mail, Send, MessageSquare, HelpCircle, Users } from "lucide-react";

export default function ContactPage() {
  const { t } = useLocale();
  const s = t.learnerSupport;
  const departments = s.departments;

  return (
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <MobileLayout mobile={<ContactView />}>
        <main
          id="main-content"
          className="container-page w-full flex-1 max-w-6xl py-6 sm:py-12 md:py-16"
        >
          <div className="mb-8 text-center sm:mb-12">
            <h1 className="mb-4 text-xl font-semibold tracking-tight text-foreground sm:text-3xl md:text-4xl">
              {s.contact}
            </h1>
            <p className="mx-auto max-w-2xl text-base leading-7 text-muted-foreground md:text-lg">
              {s.ask}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <Card>
              <CardHeader>
                <h2 className="text-lg font-semibold leading-tight tracking-tight flex items-center gap-2">
                  <Send
                    aria-hidden="true"
                    className="size-5 text-muted-foreground"
                  />
                  {s.compose}
                </h2>
              </CardHeader>
              <CardContent>
                <ContactForm departments={departments} />
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold leading-tight tracking-tight flex items-center gap-2">
                    <HelpCircle
                      aria-hidden="true"
                      className="size-5 text-muted-foreground"
                    />
                    {s.support}
                  </h2>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div className="flex items-start gap-3">
                      <Mail aria-hidden className="size-5 shrink-0" />
                      {supportEmail ? (
                        <a
                          className="link break-all"
                          href={`mailto:${supportEmail}`}
                        >
                          {supportEmail}
                        </a>
                      ) : (
                        s.unavailable
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <h2 className="text-lg font-semibold leading-tight tracking-tight flex items-center gap-2">
                    <Users
                      aria-hidden="true"
                      className="size-5 text-muted-foreground"
                    />
                    {s.departmentsTitle}
                  </h2>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {departments.map((dept, index) => (
                      <div
                        key={index}
                        className="border-b pb-3 last:border-b-0"
                      >
                        <h3 className="font-semibold text-sm">{dept.name}</h3>
                        <p className="text-xs text-muted-foreground">
                          {dept.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <Card className="mt-8">
            <CardHeader>
              <h2 className="text-lg font-semibold leading-tight tracking-tight">
                {s.ways}
              </h2>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-xl bg-muted p-4 text-center">
                  <HelpCircle
                    aria-hidden="true"
                    className="mx-auto mb-2 size-8 text-muted-foreground"
                  />
                  <h3 className="font-semibold mb-1">{s.faq}</h3>
                  <p className="text-sm text-muted-foreground mb-3">
                    {s.search}
                  </p>
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/help#faq">{s.faq}</Link>
                  </Button>
                </div>
                <div className="rounded-xl bg-muted p-4 text-center">
                  <MessageSquare
                    aria-hidden="true"
                    className="mx-auto mb-2 size-8 text-muted-foreground"
                  />
                  <h3 className="font-semibold mb-1">{s.topics}</h3>
                  <p className="text-sm text-muted-foreground mb-3">
                    {s.guide}
                  </p>
                  <Button size="sm" variant="outline" asChild>
                    <Link href="/help">{s.help}</Link>
                  </Button>
                </div>
                <div className="rounded-xl bg-muted p-4 text-center">
                  <Mail
                    aria-hidden="true"
                    className="mx-auto mb-2 size-8 text-muted-foreground"
                  />
                  <h3 className="font-semibold mb-1">{s.support}</h3>
                  <p className="text-sm text-muted-foreground mb-3">{s.ask}</p>
                  {supportEmail ? (
                    <Button size="sm" variant="outline" asChild>
                      <a href={`mailto:${supportEmail}`}>{s.send}</a>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" disabled>
                      {s.unavailable}
                    </Button>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </main>
      </MobileLayout>
    </div>
  );
}
