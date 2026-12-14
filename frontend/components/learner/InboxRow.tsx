import { ArrowUpRight, Check, Ellipsis, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { stripHtmlToText } from "@/lib/html-text";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { LearnerNotificationItem } from "@/types/learner-dashboard";

interface InboxRowProps {
  item: LearnerNotificationItem;
  icon: LucideIcon;
  kind: string;
  busy: boolean;
  onOpen: (item: LearnerNotificationItem) => void;
  onRead: (id: string) => void;
}

export function InboxRow({
  item,
  icon: Icon,
  kind,
  busy,
  onOpen,
  onRead,
}: InboxRowProps) {
  const { t, intlTag } = useLocale();
  const n = t.learningCenter.notifications;
  const unread = !item.readAt;
  return (
    <article
      className={cn(
        "interactive-row flex items-center gap-2 px-3 sm:px-5",
        unread && "bg-accent/25",
      )}
    >
      <button
        type="button"
        className="flex min-w-0 flex-1 items-start gap-3 py-3.5 text-left focus-visible:outline-2 focus-visible:outline-ring"
        onClick={() => onOpen(item)}
      >
        <Icon
          aria-hidden
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0 flex-1 space-y-1">
          <span
            className={cn(
              "block break-words text-sm sm:text-base",
              unread ? "font-semibold" : "font-normal",
            )}
          >
            {unread && (
              <span
                aria-hidden
                className="mr-2 inline-block size-2 rounded-full bg-primary align-middle"
              />
            )}
            <span className="sr-only">
              {unread ? n.unreadLabel : n.readLabel} · {kind} ·{" "}
            </span>
            {item.subject}
            {item.actionUrl && (
              <ArrowUpRight
                aria-hidden
                className="ml-1 inline size-4 text-muted-foreground"
              />
            )}
          </span>
          <span className="line-clamp-2 break-words text-[13px] text-muted-foreground sm:text-sm">
            {stripHtmlToText(item.contentHtml ?? item.message)}
          </span>
          <span className="block text-xs font-medium text-muted-foreground">
            <span className="hidden sm:inline">
              {item.senderName ?? n.systemSender} ·{" "}
            </span>
            <time dateTime={item.createdAt}>
              {new Intl.DateTimeFormat(intlTag, {
                dateStyle: "short",
                timeStyle: "short",
              }).format(new Date(item.createdAt))}
            </time>
          </span>
        </span>
      </button>
      {unread && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-11 text-muted-foreground enabled:active:bg-row-action data-[state=open]:bg-row-action data-[state=open]:text-foreground"
              disabled={busy}
              aria-label={`${n.markRead}: ${item.subject}`}
            >
              <Ellipsis aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              className="min-h-11 active:bg-row-action active:text-foreground data-[highlighted]:bg-row-action data-[highlighted]:text-foreground"
              onSelect={() => onRead(item.id)}
            >
              <Check aria-hidden />
              {n.markRead}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </article>
  );
}
