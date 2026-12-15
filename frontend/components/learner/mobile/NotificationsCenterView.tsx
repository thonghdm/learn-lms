"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Bell,
  BookOpen,
  Calendar,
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
import {
  ButtonLoading,
  InlineLoading,
  SectionLoading,
} from "@/components/ui/loading";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useKeyedBusy, useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { getLocalizedApiError } from "@/lib/api-error";
import { toast } from "sonner";
import { InboxRow } from "../InboxRow";
import {
  fetchLearnerNotifications,
  markAllLearnerNotificationsRead,
  markLearnerNotificationRead,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { LearnerNotificationItem } from "@/types/learner-dashboard";
import { LearningCenterShell } from "../LearningCenterShell";
import { useNotificationRealtime } from "../NotificationRealtimeProvider";

type Filter = "ALL" | "UNREAD";

export function NotificationsCenterView() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const userId = session?.user?.id ?? null;
  const { lastEventAt, setUnreadCount } = useNotificationRealtime();
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const n = d.notifications;

  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query.trim(), 220);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);

  const [selected, setSelected] = useState<LearnerNotificationItem | null>(
    null,
  );
  const [prevUserId, setPrevUserId] = useState(userId);
  if (prevUserId !== userId) {
    setPrevUserId(userId);
    setSelected(null);
    setFilter("ALL");
    setQuery("");
    setPage(1);
  }

  useEffect(() => {
    if (sessionStatus === "unauthenticated") router.replace("/auth/signin");
  }, [router, sessionStatus]);

  const { data, error, loading, isRefreshing, reload } = useAsyncResource(
    (signal) =>
      fetchLearnerNotifications(
        { status: filter, q: debouncedQuery || undefined, page, pageSize },
        signal,
      ),
    [userId, filter, debouncedQuery, page, pageSize, lastEventAt],
    {
      enabled: sessionStatus === "authenticated" && Boolean(userId),
      keepPreviousData: true,
    },
  );

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? {
    page: 1,
    pageSize,
    total: 0,
    totalPages: 1,
  };
  const counts = data?.counts ?? { all: 0, unread: 0, totalUnread: 0 };

  useEffect(() => {
    if (data) setUnreadCount(data.counts.totalUnread);
  }, [data, setUnreadCount]);

  const { isBusy, runKeyed } = useKeyedBusy();
  const handleMarkRead = (id: string) =>
    runKeyed(id, async () => {
      try {
        await markLearnerNotificationRead(id);
        const readAt = new Date().toISOString();
        setSelected((prev) => (prev?.id === id ? { ...prev, readAt } : prev));
        if (document.activeElement === document.body)
          heading.current?.focus({ preventScroll: true });
        if (filter === "UNREAD" && items.length === 1 && page > 1)
          setPage((current) => Math.max(1, current - 1));
        else reload();
      } catch (error) {
        toast.error(getLocalizedApiError(error, t));
      }
    });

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

  const { run: markAllRead, pending: markingAll } = useSafeMutation(
    async () => {
      await markAllLearnerNotificationsRead();
      const readAt = new Date().toISOString();
      setSelected((prev) =>
        prev ? { ...prev, readAt: prev.readAt ?? readAt } : prev,
      );
      if (filter === "UNREAD" && page > 1) setPage(1);
      else reload();
    },
  );

  const handleMarkAllRead = () =>
    markAllRead().catch((error) => {
      toast.error(getLocalizedApiError(error, t));
    });

  const kindMeta = (kind: string) => {
    const normalized = kind.toLowerCase();
    if (normalized.includes("announcement")) {
      return {
        label: n.kindAnnouncement,
        Icon: Megaphone,
        tone: "bg-muted text-muted-foreground",
      };
    }
    if (normalized.includes("homework")) {
      return {
        label: n.kindHomework,
        Icon: FilePenLine,
        tone: "bg-muted text-muted-foreground",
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
        tone: "bg-muted text-muted-foreground",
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
        tone: "bg-muted text-muted-foreground",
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
        tone: "bg-muted text-muted-foreground",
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

  const selectedMeta = selected ? kindMeta(selected.kind) : null;

  return (
    <LearningCenterShell unreadNotifications={counts.totalUnread}>
      <main aria-busy={loading} id="main-content" className="flex-1">
        <div className="container-page space-y-4 py-4 sm:py-8">
          {/* Header */}
          <header className="flex items-center justify-between gap-2">
            <div className="space-y-1">
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
              >
                {n.title}
              </h1>
              <p className="hidden text-sm text-muted-foreground sm:block">
                {n.description}
              </p>
            </div>
            {counts.totalUnread > 0 ? (
              <ButtonLoading
                type="button"
                size="sm"
                variant="ghost"
                loading={markingAll}
                preserveWidth
                onClick={() => {
                  if (
                    (!query.trim() && !debouncedQuery) ||
                    window.confirm(n.markAllScope)
                  ) {
                    heading.current?.focus({ preventScroll: true });
                    void handleMarkAllRead();
                  }
                }}
                className="min-h-11 shrink-0 px-1 font-semibold text-primary"
              >
                <CheckCheck aria-hidden="true" className="size-4" />
                <span className="sm:hidden">{n.shortMarkAll}</span>
                <span className="hidden sm:inline">{n.markAllRead}</span>
              </ButtonLoading>
            ) : null}
          </header>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl<Filter>
              ariaLabel={n.title}
              surface="line"
              wrap
              size="sm"
              value={filter}
              options={[
                { value: "ALL", label: n.all, count: counts.all },
                { value: "UNREAD", label: n.unreadTab, count: counts.unread },
              ]}
              onValueChange={(value) => {
                setFilter(value);
                setPage(1);
              }}
            />
            <div className="relative w-full md:w-72">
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
                aria-label={n.searchPlaceholder}
                maxLength={120}
                placeholder={n.shortSearch}
                className="h-11 bg-card pl-9"
              />
            </div>
          </div>

          {/* Notification List */}
          <InlineLoading active={isRefreshing} />
          {sessionStatus !== "authenticated" || (loading && !data) ? (
            <SectionLoading variant="list" />
          ) : error ? (
            <ErrorState
              title={n.title}
              message={getLocalizedApiError(error, t)}
              onRetry={reload}
            />
          ) : loading && items.length === 0 ? null : items.length === 0 ? (
            <Card className="rounded-xl">
              <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
                <span className="flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <Bell aria-hidden="true" className="size-6" />
                </span>
                <p className="text-sm text-muted-foreground">
                  {query || filter !== "ALL"
                    ? d.courseHistory.noMatches
                    : n.none}
                </p>
                {(query || filter !== "ALL") && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setFilter("ALL");
                      setQuery("");
                      setPage(1);
                    }}
                  >
                    {d.catalog.clearFilters}
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className={cn("space-y-5", loading && "opacity-60")}>
              {[true, false].map((pinned) => {
                const group = items.filter(
                  (item) => Boolean(item.pinned) === pinned,
                );
                if (!group.length) return null;
                return (
                  <section key={String(pinned)}>
                    <h2 className="mb-2 text-base font-semibold sm:text-lg">
                      {pinned ? n.pinnedGroup : n.recentGroup}
                    </h2>
                    <div className="divide-y overflow-hidden rounded-xl bg-card">
                      {group.map((item) => {
                        const meta = kindMeta(item.kind);
                        return (
                          <InboxRow
                            key={item.id}
                            item={item}
                            icon={pinned ? Pin : meta.Icon}
                            kind={meta.label}
                            busy={markingAll || isBusy(item.id)}
                            onOpen={handleOpenDetail}
                            onRead={(id) => {
                              heading.current?.focus({ preventScroll: true });
                              void handleMarkRead(id);
                            }}
                          />
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          <PaginationBar
            disabled={loading}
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
        <DialogContent
          closeLabel={n.closeDetail}
          className="overflow-hidden viewport-dialog p-0 sm:max-w-xl"
        >
          {selected && selectedMeta ? (
            <>
              <DialogHeader className="shrink-0 space-y-2 border-b p-4 pr-14 text-left">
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
                <DialogTitle className="line-clamp-2 text-lg font-semibold leading-snug">
                  {selected.subject}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  {selected.subject}
                </DialogDescription>
              </DialogHeader>
              <div className="min-h-0 space-y-4 overflow-y-auto px-4">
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

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground">
                    {n.contentLabel}
                  </p>
                  <div>
                    {selected.contentHtml ? (
                      <SafeRichText html={selected.contentHtml} />
                    ) : (
                      <p className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                        {selected.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              <DialogFooter className="shrink-0 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
