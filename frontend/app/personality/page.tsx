"use client";

import { ButtonLoading, LoadingOverlay } from "@/components/ui/loading";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { getLocalizedApiError } from "@/lib/api-error";
import { toast } from "sonner";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { isAxiosError } from "axios";
import { useSession } from "next-auth/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  HelpCircle,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Footer } from "@/components/layout/footer";
import { MainNav } from "@/components/layout/main-nav";
import { LikertRow } from "@/components/personality/likert-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  PersonalityAnswer,
  PersonalityAttempt,
  PersonalityOverview,
} from "@/lib/personality";
import { AXIS_VISUALS, type PersonalityAxisKey } from "@/lib/personality-theme";
import { cn } from "@/lib/utils";

const INTRO_AXES: PersonalityAxisKey[] = ["EI", "SN", "TF", "JP"];

export default function PersonalityPage() {
  const { t, locale } = useLocale();
  const s = t.personality;
  const ui = s.learnerUi;
  const router = useRouter();
  const { status } = useSession();
  const [attempt, setAttempt] = useState<PersonalityAttempt>();
  const [page, setPage] = useState(0);
  const [values, setValues] = useState<Record<string, number>>({});
  const [highlight, setHighlight] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const pending = useRef(new Map<string, number>());
  const acknowledged = useRef(new Map<string, PersonalityAnswer>());
  const writing = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  const install = useCallback((next: PersonalityAttempt) => {
    acknowledged.current = new Map(
      next.answers.map((answer) => [answer.itemId, answer]),
    );
    setValues(
      Object.fromEntries(
        next.answers.map(({ itemId, score }) => [itemId, score]),
      ),
    );
    setAttempt(next);
  }, []);

  const { data: available, loading, error, reload } = useAsyncResource(
    async (signal) => {
      const { data } = await api.get<PersonalityOverview>("/personality/overview", { signal });
      if (data.currentAttemptId) {
        const current = await api.get<PersonalityAttempt>(
          "/personality/attempts/" + data.currentAttemptId,
          { signal },
        );
        if (!signal.aborted) install(current.data);
      }
      return data.canStart;
    },
    [],
    { enabled: status === "authenticated" },
  );

  useEffect(() => {
    if (status === "unauthenticated")
      router.replace("/auth/signin?callbackUrl=/personality");
  }, [router, status]);

  const flush = useCallback(async () => {
    if (!attempt || writing.current || !pending.current.size) return;
    writing.current = true;
    setSaving(true);
    setFailed(false);
    let refreshedItem: string | null = null;
    try {
      while (pending.current.size) {
        const entry = pending.current.entries().next();
        if (entry.done) break;
        const [itemId, score] = entry.value;
        const url = "/personality/attempts/" + attempt.id;
        try {
          const { data } = await api.put<PersonalityAnswer>(
            url + "/answers/" + itemId,
            {
              score,
              revision: acknowledged.current.get(itemId)?.revision ?? 0,
            },
          );
          acknowledged.current.set(itemId, data);
          refreshedItem = null;
          if (pending.current.get(itemId) === score)
            pending.current.delete(itemId);
        } catch (err) {
          if (
            refreshedItem !== itemId &&
            isAxiosError(err) &&
            err.response?.status === 409 &&
            err.response?.data?.message === "answerChanged"
          ) {
            refreshedItem = itemId;
            const { data } = await api.get<PersonalityAttempt>(url);
            acknowledged.current = new Map(
              data.answers.map((answer) => [answer.itemId, answer]),
            );
            setValues(
              Object.fromEntries([
                ...data.answers.map(
                  ({ itemId, score }) => [itemId, score] as const,
                ),
                ...pending.current,
              ]),
            );
            continue;
          }
          throw err;
        }
      }
    } catch {
      setFailed(true);
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }, [attempt]);

  useEffect(() => {
    const resume = () => {
      void flush();
    };
    window.addEventListener("online", resume);
    return () => window.removeEventListener("online", resume);
  }, [flush]);

  const { run: start, pending: starting } = useSafeMutation(async () => {
    const { data } = await api.post<PersonalityAttempt>("/personality/attempts");
    install(data);
  });

  const { run: submit, pending: submitting } = useSafeMutation(async (attemptId: string) => {
    setSubmitError(null);
    const { data } = await api.post<{ id: string }>(
      "/personality/attempts/" + attemptId + "/submit",
    );
    router.replace("/personality/results/" + data.id);
  }, { keepPendingOnSuccess: true });

  const items = attempt?.items.slice(page * 7, page * 7 + 7) ?? [];
  const missing = items.some(({ id }) => values[id] === undefined);
  const count = Object.keys(values).length;
  const totalItems = attempt?.items.length ?? 28;
  const progressValue = totalItems ? Math.round((count / totalItems) * 100) : 0;

  const move = (next: number) => {
    setHighlight(false);
    setPage(next);
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  };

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

        {status !== "authenticated" || loading ? (
          <LoadingRegion label={s.loading} className="space-y-4">
            <Skeleton className="h-9 w-64" />
            <Skeleton className="h-56 w-full rounded-3xl" />
            <Skeleton className="h-40 w-full rounded-3xl" />
          </LoadingRegion>
        ) : error ? (
          <ErrorState
            title={s.title}
            message={getLocalizedApiError(error, t, { fallback: s.error })}
            retryLabel={s.retry}
            onRetry={reload}
          />
        ) : !attempt ? (
          <section className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-primary/10 via-card to-violet-500/10 p-6 shadow-lg sm:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-primary/15 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-24 size-64 rounded-full bg-violet-500/15 blur-3xl"
            />

            <div className="relative space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex size-13 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-sm">
                  <Sparkles aria-hidden="true" className="size-6" />
                </div>

                {/* 4-Axis Mini Spectrum Accent */}
                <div
                  aria-hidden="true"
                  className="flex items-center gap-1.5 rounded-full border bg-background/70 px-3 py-1.5 backdrop-blur-xs"
                >
                  {INTRO_AXES.map((axis) => (
                    <span
                      key={axis}
                      className={cn(
                        "h-2 w-5 rounded-full",
                        AXIS_VISUALS[axis].bar,
                      )}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <h1
                  ref={heading}
                  tabIndex={-1}
                  className="text-2xl font-bold tracking-tight text-foreground sm:text-4xl"
                >
                  {s.intro}
                </h1>
                <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                  {s.purpose}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="flex items-center gap-2.5 rounded-2xl border bg-background/75 px-4 py-3 backdrop-blur-xs">
                  <HelpCircle
                    aria-hidden="true"
                    className="size-4 shrink-0 text-sky-500"
                  />
                  <span className="text-sm font-medium text-foreground">
                    {ui.questionsBadge}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 rounded-2xl border bg-background/75 px-4 py-3 backdrop-blur-xs">
                  <Clock
                    aria-hidden="true"
                    className="size-4 shrink-0 text-emerald-500"
                  />
                  <span className="text-sm font-medium text-foreground">
                    {ui.durationBadge}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 rounded-2xl border bg-background/75 px-4 py-3 backdrop-blur-xs">
                  <Lock
                    aria-hidden="true"
                    className="size-4 shrink-0 text-violet-500"
                  />
                  <span className="text-sm font-medium text-foreground">
                    {ui.privateBadge}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-3 rounded-2xl border bg-background/60 p-4 text-sm text-muted-foreground backdrop-blur-xs">
                <ShieldCheck
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <p className="leading-relaxed">{s.privacy}</p>
              </div>

              <div className="pt-1">
                {available ? (
                  <ButtonLoading
                    size="lg"
                    loading={starting}
                    loadingText={t.common.loading.starting}
                    onClick={() => void start().catch((error) => toast.error(getLocalizedApiError(error, t, { fallback: s.error })))}
                    className="h-12 w-full rounded-xl px-7 text-base font-semibold shadow-md sm:w-auto"
                  >
                    <span>{s.start}</span>
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </ButtonLoading>
                ) : (
                  <p className="rounded-xl border border-dashed bg-background/60 px-4 py-3 text-sm text-muted-foreground">
                    {s.unavailable}
                  </p>
                )}
              </div>
            </div>
          </section>
        ) : (
          <div className="space-y-5">
            {/* Sticky Glass Progress Header */}
            <div className="sticky top-16 z-20 space-y-3.5 rounded-2xl border bg-card/90 p-4 shadow-md backdrop-blur-md sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      variant="secondary"
                      className="font-mono text-xs font-semibold"
                    >
                      {ui.pageOf(page + 1, 4)}
                    </Badge>
                    <span className="text-xs font-medium tabular-nums text-muted-foreground">
                      {s.answered}:{" "}
                      <strong className="text-foreground">
                        {count}/{attempt.items.length}
                      </strong>{" "}
                      ({progressValue}%)
                    </span>
                  </div>
                  <h1
                    ref={heading}
                    tabIndex={-1}
                    className="truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl"
                  >
                    {attempt.name[locale]}
                  </h1>
                </div>

                <div
                  aria-live="polite"
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                    failed
                      ? "border-destructive/40 bg-destructive/10 text-destructive"
                      : saving
                        ? "border-border bg-muted text-muted-foreground"
                        : count
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                          : "border-transparent bg-transparent text-transparent",
                  )}
                >
                  {saving ? (
                    <>
                      <Spinner className="size-3" />
                      <span>{s.saving}</span>
                    </>
                  ) : failed ? (
                    <>
                      <AlertCircle aria-hidden="true" className="size-3.5" />
                      <span>{s.saveFailed}</span>
                    </>
                  ) : count ? (
                    <>
                      <Check aria-hidden="true" className="size-3.5" />
                      <span>{s.saved}</span>
                    </>
                  ) : null}
                </div>
              </div>

              {/* 4-Segment Step Bar */}
              <div aria-hidden="true" className="grid grid-cols-4 gap-1.5">
                {[0, 1, 2, 3].map((segment) => {
                  const segmentItems = attempt.items.slice(
                    segment * 7,
                    segment * 7 + 7,
                  );
                  const answeredInSegment = segmentItems.filter(
                    ({ id }) => values[id] !== undefined,
                  ).length;
                  const fillPct = segmentItems.length
                    ? (answeredInSegment / segmentItems.length) * 100
                    : 0;
                  return (
                    <div
                      key={segment}
                      className={cn(
                        "h-1.5 overflow-hidden rounded-full bg-muted",
                        segment === page && "ring-1 ring-primary/40",
                      )}
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-primary to-sky-400 transition-all duration-300"
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                  );
                })}
              </div>

              {failed ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2 text-xs text-destructive">
                  <span>{s.error}</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs"
                    onClick={() => void flush()}
                  >
                    <RefreshCw aria-hidden="true" className="size-3" />
                    <span>{s.retry}</span>
                  </Button>
                </div>
              ) : null}
            </div>

            {/* Likert Questions Card */}
            <div className="rounded-3xl border bg-card px-4 py-2 shadow-sm sm:px-8">
              {items.map(({ id, prompt }, index) => (
                <LikertRow
                  key={id}
                  id={id}
                  statement={
                    String(page * 7 + index + 1) + ". " + prompt[locale]
                  }
                  value={values[id]}
                  missing={highlight && values[id] === undefined}
                  onChange={(score) => {
                    setValues((current) => ({ ...current, [id]: score }));
                    pending.current.set(id, score);
                    void flush();
                  }}
                />
              ))}
            </div>

            {/* Bottom Navigation */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-xs">
              <Button
                type="button"
                variant="outline"
                disabled={page === 0}
                onClick={() => move(page - 1)}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                <span>{s.previous}</span>
              </Button>

              <div aria-hidden="true" className="flex items-center gap-1.5">
                {[0, 1, 2, 3].map((idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-2 rounded-full transition-all",
                      idx === page
                        ? "w-6 bg-primary"
                        : idx < page
                          ? "w-2 bg-primary/50"
                          : "w-2 bg-muted-foreground/30",
                    )}
                  />
                ))}
              </div>

              {page < 3 ? (
                <Button
                  type="button"
                  onClick={() =>
                    missing ? setHighlight(true) : move(page + 1)
                  }
                >
                  <span>{s.next}</span>
                  <ArrowRight aria-hidden="true" className="size-4" />
                </Button>
              ) : (
                <ButtonLoading
                  type="button"
                  loading={submitting}
                  loadingText={t.common.loading.submitting}
                  disabled={saving || failed || count !== attempt.items.length}
                  onClick={() => {
                    if (writing.current || pending.current.size) return;
                    void submit(attempt.id).catch((error) => {
                      setSubmitError(getLocalizedApiError(error, t, { isCriticalNonIdempotent: true, fallback: s.error }));
                    });
                  }}
                >
                  {s.submit}
                </ButtonLoading>
              )}
            </div>
            {submitError ? <p role="alert" className="text-sm text-destructive">{submitError}</p> : null}
          </div>
        )}
      </main>

      <LoadingOverlay open={submitting} scope="fullscreen" blocking label={t.common.loading.submitting} />
      <Footer />
    </div>
  );
}
