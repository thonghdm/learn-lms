"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Calendar,
  Check,
  CheckCheck,
  ClipboardCheck,
  Clock3,
  FilePenLine,
  Megaphone,
  Pin,
  Search,
  User as UserIcon,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SafeRichText } from "@/components/ui/safe-rich-text";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { stripHtmlToText } from "@/lib/html-text";
import {
  fetchLearnerNotifications,
  markAllLearnerNotificationsRead,
  markLearnerNotificationRead,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  LearnerNotificationItem,
  LearnerNotificationsResponse,
} from "@/types/learner-dashboard";
import { LearningCenterShell } from "./LearningCenterShell";
import { useNotificationRealtime } from "./NotificationRealtimeProvider";

type Filter = "ALL" | "UNREAD";

export function NotificationsCenterView() {
  const router = useRouter();
  const { status: sessionStatus } = useSession();
  const { lastEventAt, setUnreadCount } = useNotificationRealtime();
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const n = d.notifications;

  const [data, setData] = useState<LearnerNotificationsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const [selected, setSelected] = useState<LearnerNotificationItem | null>(
    null,
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    if (sessionStatus === "unauthenticated") router.replace("/auth/signin");
  }, [router, sessionStatus]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const response = await fetchLearnerNotifications({
        status: filter,
        q: debouncedQuery || undefined,
        page,
        pageSize,
      });
      setData(response);
      setUnreadCount(response.counts.totalUnread);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [filter, debouncedQuery, page, pageSize, setUnreadCount]);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, sessionStatus, lastEventAt]);

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? {
    page: 1,
    pageSize,
    total: 0,
    totalPages: 1,
  };
  const counts = data?.counts ?? { all: 0, unread: 0, totalUnread: 0 };

  const applyLocalMarkRead = (id: string, readAt: string) => {
    setData((prev) => {
      if (!prev) return prev;
      const target = prev.items.find((item) => item.id === id);
      const wasUnread = Boolean(target && !target.readAt);
      const updatedItems =
        filter === "UNREAD"
          ? prev.items.filter((item) => item.id !== id)
          : prev.items.map((item) =>
              item.id === id ? { ...item, readAt } : item,
            );
      const nextTotalUnread = wasUnread
        ? Math.max(0, prev.counts.totalUnread - 1)
        : prev.counts.totalUnread;
      setUnreadCount(nextTotalUnread);
      return {
        ...prev,
        items: updatedItems,
        counts: {
          all: prev.counts.all,
          unread: wasUnread
            ? Math.max(0, prev.counts.unread - 1)
            : prev.counts.unread,
          totalUnread: nextTotalUnread,
        },
      };
    });
  };

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    try {
      await markLearnerNotificationRead(id);
      const nowIso = new Date().toISOString();
      applyLocalMarkRead(id, nowIso);
      setSelected((prev) =>
        prev?.id === id ? { ...prev, readAt: nowIso } : prev,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenDetail = (item: LearnerNotificationItem) => {
    if (!item.readAt) {
      void handleMarkRead(item.id);
    }
    if (item.actionUrl) {
      router.push(item.actionUrl);
      return;
    }
    setSelected(item);
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await markAllLearnerNotificationsRead();
      await load();
    } finally {
      setMarkingAll(false);
    }
  };

  const kindMeta = (kind: string) => {
    const normalized = kind.toLowerCase();
    if (normalized.includes("announcement")) {
      return {
        label: n.kindAnnouncement,
        Icon: Megaphone,
        tone: "bg-accent text-primary",
      };
    }
    if (normalized.includes("homework")) {
      return {
        label: n.kindHomework,
        Icon: FilePenLine,
        tone: "bg-accent text-primary",
      };
    }
    if (
      normalized.includes("assessment") ||
      normalized.includes("quiz") ||
      normalized.includes("exam")
    ) {
      return {
        label: n.kindAssessment,
        Icon: ClipboardCheck,
        tone: "bg-info-soft text-info",
      };
    }
    if (
      normalized.includes("assign") ||
      normalized.includes("course") ||
      normalized.includes("program")
    ) {
      return {
        label: n.kindAssignment,
        Icon: BookOpen,
        tone: "bg-info-soft text-info",
      };
    }
    if (
      normalized.includes("remind") ||
      normalized.includes("due") ||
      normalized.includes("overdue")
    ) {
      return {
        label: n.kindReminder,
        Icon: Clock3,
        tone: "bg-warning-soft text-warning",
      };
    }
    return {
      label: n.kindSystem,
      Icon: Bell,
      tone: "bg-muted text-muted-foreground",
    };
  };

  const targetLabel = (targetType?: string | null) => {
    if (targetType === "ALL") return n.targetAll;
    if (targetType === "ORG_UNIT" || targetType === "ORG_UNITS")
      return n.targetOrgUnit;
    if (targetType === "ROLE" || targetType === "ROLES") return n.targetRole;
    return n.targetDirect;
  };

  if (sessionStatus === "loading" || (loading && !data)) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 space-y-6 py-8">
          <LoadingRegion label={d.common.loading}>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="mt-4 h-80 rounded-2xl" />
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 py-10">
          <ErrorState
            title={n.title}
            message={d.common.loadError}
            onRetry={load}
            retryLabel={d.common.retry}
          />
        </main>
      </LearningCenterShell>
    );
  }

  const selectedMeta = selected ? kindMeta(selected.kind) : null;

  return (
    <LearningCenterShell unreadNotifications={counts.totalUnread}>
      <main id="main-content" className="flex-1">
        <div className="container-page space-y-6 py-7 sm:py-8">
          {/* Header */}
          <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {n.title}
              </h1>
              <p className="text-sm text-muted-foreground">{n.description}</p>
            </div>
            {counts.totalUnread > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={markingAll}
                onClick={handleMarkAllRead}
                className="w-fit shrink-0"
              >
                <CheckCheck aria-hidden="true" className="size-4" />
                {n.markAllRead}
              </Button>
            ) : null}
          </header>

          {/* Filter Pills + Search (Mobile-first) */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="flex items-center gap-1.5"
              role="group"
              aria-label={n.title}
            >
              {[
                { value: "ALL" as const, label: n.all, count: counts.all },
                {
                  value: "UNREAD" as const,
                  label: n.unreadTab,
                  count: counts.unread,
                },
              ].map((tab) => {
                const active = filter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => {
                      setFilter(tab.value);
                      setPage(1);
                    }}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-all",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums",
                        active
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={n.searchPlaceholder}
                className="h-9 bg-card pl-9"
              />
            </div>
          </div>

          {/* Notification List */}
          {items.length === 0 ? (
            <Card className="rounded-2xl">
              <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-accent text-primary">
                  <Bell aria-hidden="true" className="size-6" />
                </span>
                <p className="text-sm text-muted-foreground">{n.none}</p>
              </CardContent>
            </Card>
          ) : (
            <Card
              className={cn(
                "overflow-hidden rounded-2xl transition-opacity",
                loading && "opacity-60",
              )}
            >
              <div className="divide-y">
                {items.map((item) => {
                  const isUnread = !item.readAt;
                  const meta = kindMeta(item.kind);
                  const Icon = meta.Icon;
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenDetail(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleOpenDetail(item);
                        }
                      }}
                      className={cn(
                        "group relative flex cursor-pointer flex-col gap-3 px-4 py-4 text-left transition-colors sm:flex-row sm:items-start sm:justify-between sm:px-5",
                        isUnread
                          ? "border-l-[3px] border-l-primary bg-accent/35 hover:bg-accent/55"
                          : "hover:bg-muted/40",
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <span
                          className={cn(
                            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
                            meta.tone,
                          )}
                        >
                          <Icon aria-hidden="true" className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
                              {item.subject}
                            </h2>
                            {isUnread ? (
                              <Badge
                                variant="default"
                                className="h-5 px-2 text-[10px]"
                              >
                                {n.unreadLabel}
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="h-5 px-2 text-[10px] text-muted-foreground"
                              >
                                {n.readLabel}
                              </Badge>
                            )}
                            {item.pinned ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
                                <Pin aria-hidden="true" className="size-3" />
                                {n.pinnedLabel}
                              </span>
                            ) : null}
                            <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                              {meta.label}
                            </span>
                          </div>
                          <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                            {stripHtmlToText(item.contentHtml ?? item.message)}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground/90">
                            <span className="inline-flex items-center gap-1">
                              <UserIcon aria-hidden="true" className="size-3" />
                              {item.senderName ?? n.systemSender}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Users aria-hidden="true" className="size-3" />
                              {targetLabel(item.targetType)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {new Intl.DateTimeFormat(intlTag, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              }).format(new Date(item.createdAt))}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center justify-end gap-2 pl-12 sm:pl-0">
                        {isUnread ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busyId === item.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleMarkRead(item.id);
                            }}
                            className="h-8 gap-1 text-xs"
                          >
                            <Check aria-hidden="true" className="size-3.5" />
                            <span>{n.markRead}</span>
                          </Button>
                        ) : null}
                        {item.actionUrl ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary">
                            <span>{n.open}</span>
                            <ArrowUpRight
                              aria-hidden="true"
                              className="size-3.5"
                            />
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            pageSize={pageSize}
            itemCount={items.length}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            ariaLabel={n.title}
          />
        </div>
      </main>

      {/* Notification Detail Popup */}
      <Dialog
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <DialogContent className="max-w-xl rounded-2xl">
          {selected && selectedMeta ? (
            <>
              <DialogHeader className="space-y-3 border-b pb-4 text-left">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex size-8 items-center justify-center rounded-lg",
                      selectedMeta.tone,
                    )}
                  >
                    <selectedMeta.Icon aria-hidden="true" className="size-4" />
                  </span>
                  <Badge variant="secondary">{selectedMeta.label}</Badge>
                  {selected.pinned ? (
                    <Badge variant="warning" className="gap-1">
                      <Pin aria-hidden="true" className="size-3" />
                      {n.pinnedLabel}
                    </Badge>
                  ) : null}
                  <Badge variant={selected.readAt ? "outline" : "default"}>
                    {selected.readAt ? n.readLabel : n.unreadLabel}
                  </Badge>
                </div>
                <DialogTitle className="text-lg font-semibold leading-snug">
                  {selected.subject}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {selected.subject}
                </DialogDescription>

                {/* Sender / Recipients / Published metadata grid */}
                <div className="grid grid-cols-1 gap-2.5 rounded-xl border bg-muted/35 p-3 text-xs sm:grid-cols-3">
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                      <UserIcon aria-hidden="true" className="size-3.5" />
                      {n.senderLabel}
                    </p>
                    <p className="truncate font-semibold text-foreground">
                      {selected.senderName ?? n.systemSender}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                      <Users aria-hidden="true" className="size-3.5" />
                      {n.audienceLabel}
                    </p>
                    <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground">
                      {targetLabel(selected.targetType)}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <p className="inline-flex items-center gap-1 font-medium text-muted-foreground">
                      <Calendar aria-hidden="true" className="size-3.5" />
                      {n.publishedAtLabel}
                    </p>
                    <p className="font-medium tabular-nums text-foreground">
                      {new Intl.DateTimeFormat(intlTag, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(selected.createdAt))}
                    </p>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  {n.contentLabel}
                </p>
                <div className="max-h-[52vh] overflow-y-auto pr-1">
                  {selected.contentHtml ? (
                    <SafeRichText html={selected.contentHtml} />
                  ) : (
                    <p className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                      {selected.message}
                    </p>
                  )}
                </div>
              </div>

              <DialogFooter className="border-t pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelected(null)}
                >
                  {n.closeDetail}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </LearningCenterShell>
  );
}
