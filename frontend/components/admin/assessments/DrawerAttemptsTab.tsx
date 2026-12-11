"use client";

import { useRef, useState } from "react";
import { ChevronDown, ChevronUp, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssessmentAttemptsResponse,
  AssessmentDetail,
  AssessmentLearnerAttemptRow,
} from "@/types/admin-assessments";

function formatLearnerName(row: AssessmentLearnerAttemptRow): string {
  const full = `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim();
  return full ? `${full} (${row.username})` : row.username;
}

export function DrawerAttemptsTab({
  assessment,
}: {
  assessment: AssessmentDetail;
}) {
  const { t, intlTag } = useLocale();
  const m = t.assessments.drawer.attempts;
  const [search, setSearch] = useState("");
  const [expandedUserIds, setExpandedUserIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [grantTarget, setGrantTarget] =
    useState<AssessmentLearnerAttemptRow | null>(null);
  const [grantAmount, setGrantAmount] = useState("1");
  const [grantReason, setGrantReason] = useState("");
  const grantBusyLock = useRef(false);
  const [grantBusy, setGrantBusy] = useState(false);

  const resource = useAdminResource<AssessmentAttemptsResponse>(
    `/admin/assessments/${assessment.id}/attempts`,
    { keepPreviousData: true },
  );

  const rows = (resource.data?.items ?? []).filter((row) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const full = `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim();
    return (
      row.username.toLowerCase().includes(q) ||
      row.email.toLowerCase().includes(q) ||
      full.toLowerCase().includes(q)
    );
  });

  const formatDateTime = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(intlTag, {
          dateStyle: "short",
          timeStyle: "short",
        }).format(new Date(iso))
      : null;

  const toggleHistory = (userId: string) => {
    setExpandedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantTarget) return;
    const reason = grantReason.trim();
    if (!reason) {
      toast.error(m.grantReasonRequired);
      return;
    }
    const parsedAmount = Number.parseInt(grantAmount, 10);
    const additionalAttempts = Number.isInteger(parsedAmount)
      ? Math.min(20, Math.max(1, parsedAmount))
      : 1;

    if (grantBusyLock.current) return;
    grantBusyLock.current = true;
    setGrantBusy(true);
    try {
      await api.post(`/admin/assessments/${assessment.id}/attempt-grants`, {
        userId: grantTarget.userId,
        additionalAttempts,
        reason,
      });
      toast.success(
        m.grantSuccess(formatLearnerName(grantTarget), additionalAttempts),
      );
      setGrantTarget(null);
      setGrantReason("");
      setGrantAmount("1");
      resource.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      grantBusyLock.current = false;
      setGrantBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{m.intro}</p>

      {assessment.allowRetake ? (
        <div className="rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
          {m.unlimitedNotice}
        </div>
      ) : null}

      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={m.searchPlaceholder}
          aria-label={m.searchPlaceholder}
          className="pl-9"
        />
      </div>

      <EnterpriseState
        skeletonVariant="list"
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        error={resource.error}
        retry={resource.reload}
      >
        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-muted/30 px-6 py-10 text-center">
            <p className="font-medium text-foreground">{m.emptyTitle}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {m.emptyDescription}
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => {
              const expanded = expandedUserIds.has(row.userId);
              return (
                <li
                  key={row.userId}
                  className="space-y-3 rounded-xl border bg-card p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-semibold text-foreground">
                        {formatLearnerName(row)}
                      </p>
                      {row.email ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {row.email}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Badge
                          variant={
                            row.passed
                              ? "success"
                              : row.exhausted
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {row.passed
                            ? m.passedBadge
                            : row.exhausted
                              ? m.exhaustedBadge
                              : m.inProgressBadge}
                        </Badge>
                        <Badge variant="outline" className="tabular-nums">
                          {m.attemptsCount(row.attemptCount, row.maxAttempts)}
                        </Badge>
                        {row.additionalAttemptsGranted > 0 ? (
                          <Badge variant="info" className="tabular-nums">
                            {m.extraGrantedBadge(row.additionalAttemptsGranted)}
                          </Badge>
                        ) : null}
                        {row.bestPercent !== null ? (
                          <span className="text-xs font-medium tabular-nums text-muted-foreground">
                            {m.bestScoreLabel(row.bestPercent)}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {!assessment.allowRetake ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={row.exhausted ? "default" : "outline"}
                        onClick={() => {
                          setGrantTarget(row);
                          setGrantAmount("1");
                          setGrantReason("");
                        }}
                      >
                        <Plus aria-hidden="true" className="size-3.5" />
                        {m.grantButton}
                      </Button>
                    ) : null}
                  </div>

                  {row.lastReason ? (
                    <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                      {m.lastGrantNote(row.lastReason)}
                      {row.lastGrantedAt
                        ? ` (${formatDateTime(row.lastGrantedAt)})`
                        : ""}
                    </p>
                  ) : null}

                  {row.attempts.length > 0 ? (
                    <div>
                      <button
                        type="button"
                        onClick={() => toggleHistory(row.userId)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        {m.historyToggle(row.attempts.length)}
                        {expanded ? (
                          <ChevronUp aria-hidden="true" className="size-3.5" />
                        ) : (
                          <ChevronDown
                            aria-hidden="true"
                            className="size-3.5"
                          />
                        )}
                      </button>
                      {expanded ? (
                        <ul className="mt-2 space-y-1.5 border-t pt-2 text-xs">
                          {row.attempts.map((attempt, index) => (
                            <li
                              key={attempt.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground"
                            >
                              <span className="tabular-nums">
                                #{row.attempts.length - index} ·{" "}
                                {attempt.percent}% ({attempt.score}/
                                {attempt.maxScore})
                              </span>
                              <div className="flex items-center gap-2">
                                <Badge
                                  variant={
                                    attempt.passed ? "success" : "destructive"
                                  }
                                  className="h-5 px-1.5 text-[10px]"
                                >
                                  {attempt.passed
                                    ? m.passedBadge
                                    : m.inProgressBadge}
                                </Badge>
                                <span className="tabular-nums">
                                  {formatDateTime(attempt.submittedAt)}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </EnterpriseState>

      <Dialog
        open={Boolean(grantTarget)}
        onOpenChange={(open) => {
          if (!open && !grantBusyLock.current) setGrantTarget(null);
        }}
      >
        <DialogContent
        onEscapeKeyDown={event => { if (grantBusyLock.current) event.preventDefault(); }}
        onPointerDownOutside={event => { if (grantBusyLock.current) event.preventDefault(); }} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {grantTarget ? m.grantTitle(formatLearnerName(grantTarget)) : ""}
            </DialogTitle>
            <DialogDescription>{m.grantDescription}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGrantSubmit} className="space-y-4">
            <fieldset disabled={grantBusy} className="contents">
            <div className="space-y-1.5">
              <Label htmlFor="grant-attempts-amount">
                {m.grantAmountLabel}
              </Label>
              <Input
                id="grant-attempts-amount"
                type="number"
                min={1}
                max={20}
                step={1}
                required
                disabled={grantBusy}
                value={grantAmount}
                onChange={(e) => setGrantAmount(e.target.value)}
                className="tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grant-attempts-reason">
                {m.grantReasonLabel}
              </Label>
              <Textarea
                id="grant-attempts-reason"
                rows={3}
                maxLength={500}
                required
                disabled={grantBusy}
                placeholder={m.grantReasonPlaceholder}
                value={grantReason}
                onChange={(e) => setGrantReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={grantBusy}
                onClick={() => setGrantTarget(null)}
              >
                {m.grantCancel}
              </Button>
              <ButtonLoading type="submit" loading={grantBusy} loadingText={t.common.loading.saving}>
                {m.grantSubmit}
              </ButtonLoading>
            </DialogFooter>
          </fieldset>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
