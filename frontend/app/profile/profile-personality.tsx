"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  History,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Label } from "@/components/ui/label";
import { InlineLoading, LoadingRegion, Skeleton, Spinner } from "@/components/ui/loading";
import { Switch } from "@/components/ui/switch";
import { useAdminResource } from "@/hooks/useAdminResource";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  PersonalityHistoryItem,
  PersonalityOverview,
} from "@/lib/personality";
import {
  AXIS_VISUALS,
  type PersonalityAxisKey,
} from "@/lib/personality-theme";
import { cn } from "@/lib/utils";

const AXES: PersonalityAxisKey[] = ["EI", "SN", "TF", "JP"];

const stateVariants = {
  COMPLETED: "success",
  IN_PROGRESS: "info",
  DEFERRED: "warning",
  DECLINED: "outline",
  NOT_STARTED: "outline",
} as const;

export function ProfilePersonality({ legacy }: { legacy: string | null }) {
  const { t, locale } = useLocale();
  const s = t.personality;
  const ui = s.learnerUi;
  const summary = useAdminResource<PersonalityOverview>(
    "/personality/overview",
  );
  const [page, setPage] = useState(0);
  const history = useAdminResource<{
    items: PersonalityHistoryItem[];
    pagination: { total: number };
  }>(page ? "/personality/history?pageSize=10&page=" + page : null, { keepPreviousData: true, preserveDataOnError: true });
  const [working, setWorking] = useState(false);
  const [error, setError] = useState(false);
  const [confirmErase, setConfirmErase] = useState(false);
  const data = summary.data;

  async function update(
    work: () => Promise<unknown>,
    successMessage?: string,
  ) {
    setWorking(true);
    setError(false);
    try {
      await work();
      summary.reload();
      history.reload();
      if (successMessage) toast.success(successMessage);
    } catch (error) {
      setError(true);
      toast.error(s.error);
      throw error;
    } finally {
      setWorking(false);
    }
  }

  function stateLabel(state: PersonalityOverview["state"]) {
    if (state === "COMPLETED") return s.completed;
    if (state === "IN_PROGRESS") return s.inProgress;
    if (state === "DEFERRED") return s.later;
    if (state === "DECLINED") return s.declined;
    return s.notStarted;
  }

  const latestType = data?.latest?.result?.personalityType;
  const latestDetail = latestType ? s.typeDetails[latestType] : undefined;


  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b bg-muted/20 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <CardTitle className="text-base">{s.title}</CardTitle>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {legacy ? (
              <Badge variant="outline" className="text-xs font-medium">
                {s.legacy} · {legacy}
              </Badge>
            ) : null}
            {data ? (
              <Badge dot variant={stateVariants[data.state]}>
                {stateLabel(data.state)}
              </Badge>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-5">
        {summary.loading && !data ? (
          <LoadingRegion label={s.loading} className="space-y-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-10 w-44 rounded-lg" />
          </LoadingRegion>
        ) : summary.error || (error && !data) ? (
          <ErrorState
            title={s.title}
            message={s.error}
            retryLabel={s.retry}
            onRetry={summary.reload}
          />
        ) : data ? (
          <>
            {data.latest?.result ? (
              <Link
                href={"/personality/results/" + data.latest.result.id}
                className="interactive-row group block rounded-xl p-3 focus-visible:-outline-offset-2"
              >
                <div className="relative flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-3.5">
                    {latestType === "XXXX" ? (
                      <span className="inline-flex items-center rounded-xl border bg-background/80 px-3 py-1.5 font-mono text-lg font-bold text-foreground">
                        {s.unknown}
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {AXES.map((axis, idx) => (
                          <span
                            key={axis}
                            className={cn(
                              "flex size-10 items-center justify-center rounded-xl border font-mono text-lg font-bold backdrop-blur-xs",
                              AXIS_VISUALS[axis].tile,
                            )}
                          >
                            {latestType?.[idx] ?? "X"}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="space-y-0.5">
                      {latestDetail ? (
                        <p className="text-base font-semibold text-foreground">
                          {latestDetail[0]}
                        </p>
                      ) : null}
                      <p className="inline-flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                        <Calendar aria-hidden="true" className="size-3.5" />
                        <span>
                          {new Date(data.latest.completedAt).toLocaleDateString(
                            locale,
                          )}
                        </span>
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center gap-1.5 rounded-full border bg-background/80 px-3 py-1 text-xs font-semibold text-primary backdrop-blur-xs">
                    <span>{ui.viewResult}</span>
                    <ArrowRight
                      aria-hidden="true"
                      className="size-3.5 transition-transform motion-safe:group-hover:translate-x-0.5"
                    />
                  </span>
                </div>
              </Link>
            ) : (
              <div className="py-2">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">
                      {s.intro}
                    </p>
                    <div
                      aria-hidden="true"
                      className="flex items-center gap-1"
                    >
                      {AXES.map((axis) => (
                        <span
                          key={axis}
                          className={cn(
                            "h-1.5 w-3.5 rounded-full",
                            AXIS_VISUALS[axis].bar,
                          )}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {s.purpose}
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-xl border bg-muted/25 p-3.5 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              />
              <p>{s.privacy}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {data.currentAttemptId || data.canStart ? (
                <Button asChild>
                  <Link href="/personality">
                    {data.currentAttemptId || !data.latest ? (
                      <Play aria-hidden="true" className="size-4" />
                    ) : (
                      <RotateCcw aria-hidden="true" className="size-4" />
                    )}
                    <span>
                      {data.currentAttemptId
                        ? s.resume
                        : data.latest
                          ? s.retake
                          : s.start}
                    </span>
                  </Link>
                </Button>
              ) : null}

              {data.latest ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPage(page ? 0 : 1)}
                >
                  <History aria-hidden="true" className="size-4" />
                  <span>{s.history}</span>
                </Button>
              ) : null}

              {data.latest || data.currentAttemptId ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={working}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setConfirmErase(true)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  <span>{s.erase}</span>
                </Button>
              ) : null}
            </div>

            {page > 0 ? (
              <div className="space-y-3 rounded-xl border bg-muted/20 p-3.5" aria-busy={history.loading}>
                <p className="text-xs font-semibold text-muted-foreground">
                  {s.history}
                </p>
                <InlineLoading active={history.loading} />
                {history.error || history.backgroundError ? (
                  <ErrorState message={s.error} onRetry={history.reload} retrying={history.loading} retryLabel={s.retry} />
                ) : null}
                {history.data ? (
                  <ul className="space-y-1.5">
                    {history.data?.items.map((item) => {
                      const itemDetail = s.typeDetails[item.personalityType];
                      return (
                        <li key={item.id}>
                          <Link
                            href={"/personality/results/" + item.id}
                            className="interactive-row flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg p-2 text-sm"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <Badge
                                variant="outline"
                                className="shrink-0 font-mono text-xs font-semibold"
                              >
                                {item.personalityType === "XXXX"
                                  ? s.unknown
                                  : item.personalityType}
                              </Badge>
                              {itemDetail ? (
                                <span className="truncate text-xs font-medium text-foreground">
                                  {itemDetail[0]}
                                </span>
                              ) : null}
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
                              <span>
                                {new Date(
                                  item.attempt.completedAt,
                                ).toLocaleDateString(locale)}
                              </span>
                              <ArrowRight
                                aria-hidden="true"
                                className="size-3.5"
                              />
                            </span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={history.loading || page < 2}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft aria-hidden="true" className="size-3.5" />
                    <span>{s.previous}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={
                      history.loading || page * 10 >= (history.data?.pagination.total ?? 0)
                    }
                    onClick={() => setPage(page + 1)}
                  >
                    <span>{s.next}</span>
                    <ChevronRight aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-4 rounded-xl border bg-muted/25 px-3.5 py-3">
              <Label
                htmlFor="profile-personality-share"
                className="cursor-pointer text-sm font-semibold leading-snug text-foreground"
              >
                {s.share}
              </Label>
              <div className="flex items-center gap-2">
                {working ? <Spinner size="xs" label={t.common.loading.saving} /> : null}
              <Switch
                id="profile-personality-share"
                checked={data.shareAggregates}
                disabled={working || summary.loading}
                onCheckedChange={(shareAggregates) =>
                  void update(
                    () =>
                      api.put("/personality/consent", { shareAggregates }),
                    ui.consentSavedToast,
                  ).catch(() => undefined)
                }
              />
              </div>
            </div>
          </>
        ) : null}
      </CardContent>

      <ConfirmDialog
        open={confirmErase}
        onOpenChange={setConfirmErase}
        title={s.erase}
        description={s.eraseConfirm}
        confirmLabel={s.erase}
        confirmingLabel={ui.erasing}
        cancelLabel={s.questionBank.cancel}
        destructive
        onConfirm={async () => {
          await update(
            () => api.delete("/personality/data"),
            ui.erasedToast,
          );
          setPage(0);
        }}
      />
    </Card>
  );
}
