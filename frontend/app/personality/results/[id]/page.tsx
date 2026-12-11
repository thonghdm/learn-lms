"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { getLocalizedApiError } from "@/lib/api-error";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowLeft, Calendar, Info, Sparkles } from "lucide-react";
import { Footer } from "@/components/layout/footer";
import { MainNav } from "@/components/layout/main-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { PersonalityHistoryItem } from "@/lib/personality";
import {
  AXIS_VISUALS,
  getTemperamentTheme,
  type PersonalityAxisKey,
} from "@/lib/personality-theme";
import { cn } from "@/lib/utils";

type Result = PersonalityHistoryItem & {
  eiScore: number;
  snScore: number;
  tfScore: number;
  jpScore: number;
};

const dimensions: PersonalityAxisKey[] = ["EI", "SN", "TF", "JP"];
const scores = ["eiScore", "snScore", "tfScore", "jpScore"] as const;

export default function PersonalityResultPage() {
  const { id } = useParams<{ id: string }>();
  const { status } = useSession();
  const { t, locale } = useLocale();
  const s = t.personality;
  const ui = s.learnerUi;
  const result = useAdminResource<Result>(
    status === "authenticated" ? "/personality/results/" + id : null,
  );
  const data = result.data;
  const detail = data && s.typeDetails[data.personalityType];
  const format = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  });

  const isUndetermined = data?.personalityType === "XXXX";
  const hasPartialX =
    Boolean(data) &&
    !isUndetermined &&
    Boolean(data?.personalityType.includes("X"));
  const theme = getTemperamentTheme(data?.personalityType);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <MainNav />

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8 sm:px-6">
        <div>
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="-ml-2.5 text-muted-foreground hover:text-foreground"
          >
            <Link href="/profile">
              <ArrowLeft aria-hidden="true" className="size-4" />
              <span>{ui.backToProfile}</span>
            </Link>
          </Button>
        </div>

        {result.loading || status === "loading" ? (
          <LoadingRegion label={s.loading} className="space-y-4">
            <Skeleton className="h-52 w-full rounded-3xl" />
            <Skeleton className="h-80 w-full rounded-3xl" />
          </LoadingRegion>
        ) : result.error ? (
          <ErrorState
            title={s.title}
            message={getLocalizedApiError(result.error, t, { fallback: s.error })}
            retryLabel={s.retry}
            onRetry={result.reload}
          />
        ) : status === "unauthenticated" ? (
          <div className="rounded-3xl border bg-card p-6 text-center shadow-xs">
            <Button asChild>
              <Link href="/auth/signin">{t.learningUi.signingIn}</Link>
            </Button>
          </div>
        ) : data ? (
          <>
            {/* Signature Portrait Hero Card */}
            <section
              className={cn(
                "relative overflow-hidden rounded-3xl border p-6 shadow-lg sm:p-10",
                theme.surface,
              )}
            >
              <div
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute -top-24 -right-24 size-72 rounded-full blur-3xl",
                  theme.glow,
                )}
              />

              <div className="relative space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Badge
                    variant="outline"
                    className={cn(
                      "px-3 py-1 text-xs font-semibold",
                      theme.badge,
                    )}
                  >
                    <Sparkles aria-hidden="true" className="size-3.5" />
                    <span>{s.title}</span>
                  </Badge>

                  <Badge
                    variant="outline"
                    className="gap-1.5 bg-background/70 px-3 py-1 text-xs tabular-nums text-muted-foreground backdrop-blur-xs"
                  >
                    <Calendar aria-hidden="true" className="size-3.5" />
                    <span>
                      {new Date(data.attempt.completedAt).toLocaleDateString(
                        locale,
                      )}
                    </span>
                  </Badge>
                </div>

                {isUndetermined ? (
                  <div className="space-y-2">
                    <p className="font-mono text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                      {s.unknown}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div
                      aria-label={data.personalityType}
                      className="flex flex-wrap items-center gap-2.5"
                    >
                      {dimensions.map((dimension, index) => {
                        const letter = data.personalityType[index] ?? "X";
                        return (
                          <div
                            key={dimension}
                            className={cn(
                              "flex size-14 flex-col items-center justify-center rounded-2xl border shadow-xs backdrop-blur-xs sm:size-16",
                              AXIS_VISUALS[dimension].tile,
                            )}
                          >
                            <span className="font-mono text-2xl font-bold leading-none sm:text-3xl">
                              {letter}
                            </span>
                            <span className="mt-1 font-mono text-[10px] font-semibold opacity-75">
                              {dimension}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {detail ? (
                      <div className="space-y-1.5">
                        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                          {detail[0]}
                        </h1>
                        <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                          {detail[1]}
                        </p>
                      </div>
                    ) : null}
                  </div>
                )}

                {hasPartialX ? (
                  <div className="flex items-start gap-2.5 rounded-2xl border border-dashed bg-background/65 px-4 py-3 text-xs leading-relaxed text-muted-foreground backdrop-blur-xs">
                    <Info
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-primary"
                    />
                    <span>{ui.partialTypeNote}</span>
                  </div>
                ) : null}
              </div>
            </section>

            {/* 4-Dimension Spectrum Card */}
            <section className="space-y-5 rounded-3xl border bg-card p-5 shadow-sm sm:p-8">
              <h2 className="text-base font-semibold text-foreground sm:text-lg">
                {ui.axisSectionTitle}
              </h2>

              <div className="divide-y">
                {dimensions.map((dimension, index) => {
                  const score = data[scores[index]];
                  const positive = (score + 21) / 42;
                  const offset = (1 - positive) * 100;
                  const trait = data.personalityType[index];
                  const [positiveLabel, negativeLabel] =
                    t.profilePage.dimensions[index];
                  const uncertain = Math.abs(score) <= 3;
                  const leftDominant = score > 3;
                  const rightDominant = score < -3;
                  const visual = AXIS_VISUALS[dimension];

                  return (
                    <div
                      key={dimension}
                      className="space-y-3 py-5 first:pt-1 last:pb-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-mono text-xs font-semibold",
                            visual.pill,
                          )}
                        >
                          {dimension}
                        </Badge>
                        {uncertain ? (
                          <Badge
                            variant="secondary"
                            className="text-[11px] font-medium"
                          >
                            {s.uncertain}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex items-baseline justify-between gap-4 text-sm sm:text-base">
                        <span
                          className={cn(
                            "tabular-nums",
                            leftDominant
                              ? "font-semibold text-foreground"
                              : "font-medium text-muted-foreground",
                          )}
                        >
                          {positiveLabel}{" "}
                          <span className="font-mono font-bold">
                            {format.format(positive)}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "text-right tabular-nums",
                            rightDominant
                              ? "font-semibold text-foreground"
                              : "font-medium text-muted-foreground",
                          )}
                        >
                          {negativeLabel}{" "}
                          <span className="font-mono font-bold">
                            {format.format(1 - positive)}
                          </span>
                        </span>
                      </div>

                      <div
                        aria-hidden="true"
                        className="relative h-3.5 rounded-full bg-muted"
                      >
                        <span
                          className={cn(
                            "absolute inset-y-0 rounded-full transition-all",
                            visual.bar,
                          )}
                          style={{
                            left: Math.min(50, offset) + "%",
                            width: Math.abs(50 - offset) + "%",
                          }}
                        />
                        <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-foreground/40" />
                        <span
                          className={cn(
                            "absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background transition-all",
                            visual.dot,
                          )}
                          style={{ left: `${offset}%` }}
                        />
                      </div>

                      <p className="rounded-xl bg-muted/35 px-3.5 py-2.5 text-sm leading-relaxed text-muted-foreground">
                        {uncertain ? s.uncertain : s.traitDetails[trait]}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Note & Growth Cards */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2.5 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Info
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span>{ui.axisNoteTitle}</span>
                </div>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {s.axisNote}
                </p>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-card p-5 shadow-xs sm:p-6">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Sparkles
                    aria-hidden="true"
                    className="size-4 shrink-0 text-primary"
                  />
                  <span>{ui.growthTitle}</span>
                </div>
                <p className="text-sm leading-relaxed text-foreground/90">
                  {s.growth}
                </p>
              </div>
            </div>
          </>
        ) : (
          <EmptyState title={s.learnerUi.resultUnavailable} />
        )}
      </main>

      <Footer />
    </div>
  );
}
