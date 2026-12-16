"use client";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/admin/admin-ui";
import { enterpriseError } from "@/lib/admin-enterprise";
import {
  Archive,
  CalendarDays,
  CheckCircle2,
  Copy,
  Eye,
  FileEdit,
  List,
  MonitorPlay,
  MoreVertical,
  Pencil,
  RotateCcw,
  Trash2,
  UsersRound,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { AdminCoursesMessages } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { AdminCourseItem, CourseStatus } from "@/types";
import { TableSurface } from "./admin-ui";
import { CourseStatusBadge } from "./courses/CourseStatusBadge";
import { CourseThumbnail } from "./courses/CourseThumbnail";

interface CourseTableProps {
  courses: AdminCourseItem[];
  dict: AdminCoursesMessages;
  intlTag: string;
  busyCourseId: string | null;
  onView: (course: AdminCourseItem) => void;
  onEdit: (course: AdminCourseItem) => void;
  onDuplicate: (course: AdminCourseItem) => Promise<void>;
  onChangeStatus: (
    course: AdminCourseItem,
    status: CourseStatus,
  ) => Promise<void>;
  onDelete: (course: AdminCourseItem) => Promise<void>;
}

function formatCompactDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}/${m}/${day}`;
}

function CourseDeliveryBadge({
  mode,
}: {
  mode: AdminCourseItem["deliveryMode"];
}) {
  const { t } = useLocale();
  const delivery = mode ?? "ONLINE";
  const isOffline = delivery === "OFFLINE";
  const Icon = isOffline ? UsersRound : MonitorPlay;
  return (
    <Badge
      variant={isOffline ? "info" : "outline"}
      className="gap-1.5 px-2.5 py-1"
    >
      <Icon aria-hidden="true" />
      {t.courseBuilder.delivery[delivery]}
    </Badge>
  );
}

export function CourseTable({
  courses,
  dict,
  busyCourseId,
  onView,
  onEdit,
  onDuplicate,
  onChangeStatus,
  onDelete,
}: CourseTableProps) {
  const { t, locale } = useLocale();
  const b = t.courseBuilder;
  const [pendingConfirm, setPendingConfirm] = useState<{
    type: "archive" | "delete" | "duplicate";
    course: AdminCourseItem;
  } | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const confirmLockRef = useRef(false);

  const handleConfirm = async () => {
    if (!pendingConfirm || confirmLockRef.current) return;
    confirmLockRef.current = true;
    setIsConfirming(true);
    setConfirmError(null);
    try {
      if (pendingConfirm.type === "archive") {
        await onChangeStatus(pendingConfirm.course, "ARCHIVED");
      } else if (pendingConfirm.type === "duplicate") {
        await onDuplicate(pendingConfirm.course);
      } else {
        await onDelete(pendingConfirm.course);
      }
      setPendingConfirm(null);
    } catch (error) {
      setConfirmError(enterpriseError(error, t));
    } finally {
      confirmLockRef.current = false;
      setIsConfirming(false);
    }
  };

  return (
    <>
      <TableSurface>
        <Table className="border-separate border-spacing-0">
          <TableCaption className="sr-only">
            {dict.table.caption(courses.length)}
          </TableCaption>
          <TableHeader className="bg-muted/40 [&_th]:border-b [&_th]:border-border">
            <TableRow className="border-0 hover:bg-transparent">
              <TableHead className="whitespace-nowrap">
                {dict.table.columns.course}
              </TableHead>
              <TableHead className="hidden whitespace-nowrap sm:table-cell">
                {dict.table.columns.deliveryMode}
              </TableHead>
              <TableHead className="hidden whitespace-nowrap md:table-cell">
                {b.tags}
              </TableHead>
              <TableHead className="hidden whitespace-nowrap sm:table-cell">
                {dict.table.columns.content}
              </TableHead>
              <TableHead className="hidden whitespace-nowrap text-right sm:table-cell">
                {dict.table.columns.enrollments}
              </TableHead>
              <TableHead className="hidden whitespace-nowrap sm:table-cell">
                {dict.table.columns.status}
              </TableHead>
              <TableHead className="hidden whitespace-nowrap xl:table-cell">
                {b.publishedAt}
              </TableHead>
              <TableHead className="sticky right-0 z-20 whitespace-nowrap border-l border-border/70 bg-muted text-right shadow-sm sm:w-32">
                <span className="sr-only">{dict.table.columns.actions}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="[&_td]:border-b [&_td]:border-border/70 [&_tr:last-child_td]:border-b-0">
            {courses.map((course) => {
              const isRowBusy = busyCourseId === course.id;
              const chaptersCount = course._count?.lessons ?? 0;
              const sessionsCount = course._count?.offlineSessions ?? 0;
              const isOffline = course.deliveryMode === "OFFLINE";
              const learnersCount = course._count?.enrollments ?? 0;
              const tags = course.tags ?? [];
              const visibleTags = tags.slice(0, 2);
              const hiddenTags = tags.slice(2);

              return (
                <TableRow
                  key={course.id}
                  className={cn(
                    "group interactive-row border-0",
                    isRowBusy && "opacity-65",
                  )}
                >
                  <TableCell className="min-w-44 max-w-xs py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <button
                        type="button"
                        title={course.title}
                        onClick={() => onView(course)}
                        className="shrink-0 rounded-md focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
                        aria-label={`${dict.actions.viewDetails}: ${course.title}`}
                      >
                        <CourseThumbnail
                          key={course.imageUrl || course.id}
                          src={course.imageUrl}
                          alt={course.title}
                          size="sm"
                        />
                      </button>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <button
                          type="button"
                          title={course.title}
                          onClick={() => onView(course)}
                          className="block w-full text-left text-sm font-medium whitespace-normal text-foreground transition-colors hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
                        >
                          <span className="line-clamp-2 wrap-anywhere">
                            {course.title}
                          </span>
                        </button>
                        {course.code ? (
                          <p className="font-mono text-xs wrap-anywhere whitespace-normal text-muted-foreground">
                            {course.code}
                          </p>
                        ) : null}
                        <div className="sm:hidden">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CourseDeliveryBadge mode={course.deliveryMode} />
                            <CourseStatusBadge
                              status={course.status}
                              dict={dict}
                            />
                          </div>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {dict.table.learnersCount(learnersCount)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="hidden whitespace-nowrap py-3 sm:table-cell">
                    <CourseDeliveryBadge mode={course.deliveryMode} />
                  </TableCell>

                  <TableCell className="hidden whitespace-nowrap py-3 md:table-cell">
                    {tags.length > 0 ? (
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        {visibleTags.map((tag) => {
                          const label = resolveMultiLang(tag.nameI18n, locale);
                          return (
                            <Badge
                              key={tag.id}
                              variant="secondary"
                              title={label}
                              className="max-w-28 truncate rounded-full px-2.5 py-0.5 text-xs font-normal"
                            >
                              {label}
                            </Badge>
                          );
                        })}
                        {hiddenTags.length > 0 ? (
                          <Badge
                            variant="outline"
                            title={hiddenTags
                              .map((tag) =>
                                resolveMultiLang(tag.nameI18n, locale),
                              )
                              .join(", ")}
                            className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground"
                          >
                            +{hiddenTags.length}
                          </Badge>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell className="hidden whitespace-nowrap py-3 text-sm tabular-nums text-muted-foreground sm:table-cell">
                    <div className="flex flex-col gap-1">
                      {isOffline ? (
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                          />
                          {dict.table.sessionsCount(sessionsCount)}
                        </span>
                      ) : null}
                      {!isOffline || chaptersCount > 0 ? (
                        <span className="inline-flex items-center gap-1.5">
                          <List
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                          />
                          {dict.table.chaptersCount(chaptersCount)}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>

                  <TableCell className="hidden whitespace-nowrap py-3 text-right text-sm font-medium tabular-nums sm:table-cell">
                    {learnersCount.toLocaleString(locale)}
                  </TableCell>

                  <TableCell className="hidden whitespace-nowrap py-3 sm:table-cell">
                    <CourseStatusBadge
                      status={course.status}
                      isPublic={course.isPublic}
                      dict={dict}
                    />
                  </TableCell>

                  <TableCell className="hidden whitespace-nowrap py-3 text-sm tabular-nums text-muted-foreground xl:table-cell">
                    {course.publishedAt
                      ? formatCompactDate(course.publishedAt)
                      : "—"}
                  </TableCell>

                  <TableCell className="sticky right-0 z-10 whitespace-nowrap border-l border-border/70 bg-card py-3 text-right shadow-sm transition-colors group-hover:bg-muted">
                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        className="hidden rounded-full sm:inline-flex"
                        disabled={isRowBusy}
                        aria-label={dict.actions.viewDetails}
                        onClick={() => onView(course)}
                      >
                        <Eye aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        className="hidden rounded-full sm:inline-flex"
                        disabled={isRowBusy}
                        aria-label={dict.actions.edit}
                        onClick={() => onEdit(course)}
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon-sm"
                            className="rounded-full"
                            disabled={isRowBusy}
                            aria-label={dict.actions.menuAriaLabel(
                              course.title,
                            )}
                          >
                            {isRowBusy ? (
                              <Spinner />
                            ) : (
                              <MoreVertical
                                aria-hidden="true"
                                className="size-4"
                              />
                            )}
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52">
                          <DropdownMenuItem onSelect={() => onView(course)}>
                            <Eye aria-hidden="true" />
                            {dict.actions.viewDetails}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onEdit(course)}>
                            <Pencil aria-hidden="true" />
                            {dict.actions.edit}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() =>
                              setPendingConfirm({ type: "duplicate", course })
                            }
                          >
                            <Copy aria-hidden="true" />
                            {dict.actions.duplicate}
                          </DropdownMenuItem>

                          <DropdownMenuSeparator />

                          {course.status !== "PUBLISHED" ? (
                            <DropdownMenuItem
                              onSelect={() =>
                                void onChangeStatus(course, "PUBLISHED").catch(
                                  () => undefined,
                                )
                              }
                            >
                              <CheckCircle2 aria-hidden="true" />
                              {dict.actions.publish}
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              onSelect={() =>
                                void onChangeStatus(course, "DRAFT").catch(
                                  () => undefined,
                                )
                              }
                            >
                              <FileEdit aria-hidden="true" />
                              {dict.actions.moveToDraft}
                            </DropdownMenuItem>
                          )}

                          {course.status === "ARCHIVED" ? (
                            <DropdownMenuItem
                              onSelect={() =>
                                void onChangeStatus(course, "DRAFT").catch(
                                  () => undefined,
                                )
                              }
                            >
                              <RotateCcw aria-hidden="true" />
                              {dict.actions.restoreDraft}
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem
                              onSelect={() =>
                                setPendingConfirm({ type: "archive", course })
                              }
                            >
                              <Archive aria-hidden="true" />
                              {dict.actions.archive}
                            </DropdownMenuItem>
                          )}

                          <DropdownMenuSeparator />

                          <DropdownMenuItem
                            disabled={!course.canDelete}
                            onSelect={() => {
                              if (course.canDelete) {
                                setPendingConfirm({ type: "delete", course });
                              }
                            }}
                            className={
                              course.canDelete
                                ? "text-destructive focus:bg-destructive-soft focus:text-destructive"
                                : undefined
                            }
                          >
                            <Trash2 aria-hidden="true" />
                            <div className="flex flex-col">
                              <span>{dict.actions.delete}</span>
                              {!course.canDelete ? (
                                <span className="text-[11px] font-normal text-muted-foreground">
                                  {dict.actions.deleteDisabledHint}
                                </span>
                              ) : null}
                            </div>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableSurface>

      <AlertDialog
        open={Boolean(pendingConfirm)}
        onOpenChange={(open) => {
          if (!open && !isConfirming) {
            setConfirmError(null);
            setPendingConfirm(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingConfirm?.type === "archive"
                ? dict.confirmations.archiveTitle(pendingConfirm.course.title)
                : pendingConfirm?.type === "duplicate"
                  ? dict.confirmations.duplicateTitle(pendingConfirm.course.title)
                  : pendingConfirm
                    ? dict.confirmations.deleteTitle(pendingConfirm.course.title)
                    : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingConfirm?.type === "archive"
                ? dict.confirmations.archiveDescription
                : pendingConfirm?.type === "duplicate"
                  ? dict.confirmations.duplicateDescription
                  : dict.confirmations.deleteDescription}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <FormAlert message={confirmError} />
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isConfirming}>
              {dict.confirmations.cancel}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isConfirming}
              className={
                pendingConfirm?.type === "delete"
                  ? buttonVariants({ variant: "destructive" })
                  : undefined
              }
              onClick={(event) => {
                event.preventDefault();
                void handleConfirm();
              }}
            >
              {isConfirming ? <Spinner /> : null}
              {pendingConfirm?.type === "archive"
                ? isConfirming
                  ? dict.confirmations.archiving
                  : dict.confirmations.archiveConfirm
                : pendingConfirm?.type === "duplicate"
                  ? isConfirming
                    ? dict.confirmations.duplicating
                    : dict.confirmations.duplicateConfirm
                  : isConfirming
                    ? dict.confirmations.deleting
                    : dict.confirmations.deleteConfirm}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
