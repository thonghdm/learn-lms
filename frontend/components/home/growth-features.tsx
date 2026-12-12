import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import {
  competitiveLmsFeatures,
  growthSignals,
  socialLearningPrompts,
} from '@/lib/growth-features';

export function GrowthFeatures() {
  return (
    <section aria-labelledby="growth-heading" className="border-b bg-background py-10 sm:py-16 md:py-24">
      <div className="container-page">
        <div className="mb-8 grid gap-5 sm:mb-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-end lg:gap-6">
          <div className="space-y-2 sm:space-y-3">
            <p className="text-sm font-medium text-muted-foreground">Built for learning</p>
            <h2 id="growth-heading" className="text-xl font-semibold tracking-tight text-foreground sm:text-3xl md:text-4xl">
              More than course delivery
            </h2>
          </div>
          <p className="max-w-2xl text-base leading-7 text-muted-foreground lg:ml-auto">
            Modern LMS buyers expect personalization, skills intelligence,
            measurable outcomes, and lightweight practice loops. Let&apos;s Learn
            now surfaces those workflows directly in the product experience.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {competitiveLmsFeatures.map((feature) => {
            const Icon = feature.icon;
            return (
              <article key={feature.title} className="rounded-xl border bg-card p-5 sm:p-6">
                <div className="mb-4 flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground sm:mb-5">
                  <Icon aria-hidden="true" className="size-5" />
                </div>
                <h3 className="text-lg font-semibold text-foreground">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {feature.description}
                </p>
              </article>
            );
          })}
        </div>

        <div className="mt-8 grid gap-4 lg:grid-cols-[1fr_0.8fr]">
          <div className="rounded-xl border bg-card p-5">
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {growthSignals.map((signal) => (
                <div key={signal.label} className="rounded-lg bg-muted p-4">
                  <dt className="text-xs text-muted-foreground">{signal.label}</dt>
                  <dd className="mt-2 text-base font-semibold text-foreground">{signal.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rounded-xl border bg-card p-5">
            <div className="space-y-4">
              {socialLearningPrompts.map((prompt) => {
                const Icon = prompt.icon;
                return (
                  <div key={prompt.title} className="flex gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <Icon aria-hidden="true" className="size-4" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">{prompt.title}</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">
                        {prompt.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button asChild>
            <Link href="/dashboard">
              Open learner cockpit
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/courses">Browse skill paths</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
