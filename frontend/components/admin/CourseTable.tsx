"use client";
import { useLocale } from "@/lib/i18n/use-locale";
import type { Locale } from "@/lib/i18n/types";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Badge } from "@/components/ui/badge";

import { useState } from "react";
import {
  Archive,
  CheckCircle2,
  Copy,
  Eye,
  FileEdit,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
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
import { AdminCoursesMessages } from "@/lib/i18n";
import { truncateText } from "@/lib/utils";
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

function formatTableDate(iso: string, intlTag: string): string {
  return new Intl.DateTimeFormat(intlTag, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

export function CourseTable({
  courses,
  dict,
  intlTag,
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
    type: "archive" | "delete";
    course: AdminCourseItem;
  } | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const handleConfirm = async () => {
    if (!pendingConfirm || isConfirming) return;
    setIsConfirming(true);
    try {
      if (pendingConfirm.type === "archive") {
        await onChangeStatus(pendingConfirm.course, "ARCHIVED");
      } else {
        await onDelete(pendingConfirm.course);
      }
      setPendingConfirm(null);
    } catch {
      // Keep dialog open so the user sees the error toast and can retry or cancel
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <>
      <TableSurface>
        <Table>
          <TableCaption className="sr-only">
            {dict.table.caption(courses.length)}
          </TableCaption>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>{dict.table.columns.course}</TableHead>
              <TableHead className="hidden md:table-cell">
                {b.language}
              </TableHead>
              <TableHead className="hidden lg:table-cell">{b.tags}</TableHead>
              <TableHead className="hidden xl:table-cell">
                {b.creationMethod}
              </TableHead>
              <TableHead className="hidden sm:table-cell">
                {dict.table.columns.content}
              </TableHead>
              <TableHead>{dict.table.columns.status}</TableHead>
              <TableHead className="hidden xl:table-cell">
                {b.publishedAt}
              </TableHead>
              <TableHead className="hidden lg:table-cell">
                {dict.table.columns.updatedAt}
              </TableHead>
              <TableHead className="w-16 text-right">
                <span className="sr-only">{dict.table.columns.actions}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {courses.map((course) => {
              const isRowBusy = busyCourseId === course.id;
              const lessonsCount = course._count?.lessons ?? 0;
              const learnersCount = course._count?.enrollments ?? 0;

              return (
                <TableRow
                  key={course.id}
                  className={isRowBusy ? "opacity-65" : undefined}
                >
                  <TableCell className="min-w-56 max-w-md whitespace-normal">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => onView(course)}
                        className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        aria-label={`${dict.actions.viewDetails}: ${course.title}`}
                      >
                        <CourseThumbnail
                          key={course.imageUrl || course.id}
                          src={course.imageUrl}
                          alt={course.title}
                          size="sm"
                        />
                      </button>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <button
                          type="button"
                          onClick={() => onView(course)}
                          className="line-clamp-1 text-left font-medium text-foreground transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {course.title}
                        </button>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="outline">
                            {b.delivery[course.deliveryMode ?? "ONLINE"]}
                          </Badge>
                          <Badge variant="secondary" className="xl:hidden">
                            {b.creation[course.creationMethod ?? "MANUAL"]}
                          </Badge>
                        </div>
                        <p className="line-clamp-1 text-xs text-muted-foreground">
                          {truncateText(course.description || "", 90)}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-xs text-muted-foreground md:hidden">
                          {course.code ? (
                            <span className="font-mono">{course.code}</span>
                          ) : null}
                          <span className="sm:hidden">
                            {dict.table.lessonsCount(lessonsCount)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="hidden md:table-cell">
                    {t.common.multiLang[
                      (course.primaryLanguage ?? "vi") as Locale
                    ] ?? course.primaryLanguage}
                  </TableCell>
                  <TableCell className="hidden max-w-48 lg:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {course.tags?.map((tag) => (
                        <Badge key={tag.id} variant="secondary">
                          {resolveMultiLang(tag.nameI18n, locale)}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="hidden xl:table-cell">
                    <Badge variant="secondary">
                      {b.creation[course.creationMethod ?? "MANUAL"]}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap sm:table-cell">
                    <div className="space-y-0.5 text-sm">
                      <p className="font-medium tabular-nums text-foreground">
                        {dict.table.lessonsCount(lessonsCount)}
                      </p>
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {dict.table.learnersCount(learnersCount)}
                      </p>
                    </div>
                  </TableCell>

                  <TableCell className="whitespace-nowrap">
                    <CourseStatusBadge status={course.status} dict={dict} />
                  </TableCell>

                  <TableCell className="hidden whitespace-nowrap text-sm text-muted-foreground xl:table-cell">
                    {course.publishedAt
                      ? formatTableDate(course.publishedAt, intlTag)
                      : t.common.admin.none}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-sm text-muted-foreground lg:table-cell">
                    {formatTableDate(course.updatedAt, intlTag)}
                  </TableCell>

                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="outline"
                        size="icon-sm"
                        className="rounded-full"
                        disabled={isRowBusy}
                        aria-label={dict.actions.viewDetails}
                        onClick={() => onView(course)}
                      >
                        <Eye aria-hidden />
                      </Button>
                      <Button
                        variant="outline"
                        size="icon-sm"
                        className="rounded-full"
                        disabled={isRowBusy}
                        aria-label={dict.actions.edit}
                        onClick={() => onEdit(course)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={isRowBusy}
                            aria-label={dict.actions.menuAriaLabel(
                              course.title,
                            )}
                          >
                            {isRowBusy ? (
                              <Spinner />
                            ) : (
                              <MoreHorizontal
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
                            onSelect={() => void onDuplicate(course)}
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
        onOpenChange={(open) =>
          !open && !isConfirming && setPendingConfirm(null)
        }
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingConfirm?.type === "archive"
                ? dict.confirmations.archiveTitle(pendingConfirm.course.title)
                : pendingConfirm
                  ? dict.confirmations.deleteTitle(pendingConfirm.course.title)
                  : ""}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingConfirm?.type === "archive"
                ? dict.confirmations.archiveDescription
                : dict.confirmations.deleteDescription}
            </AlertDialogDescription>
          </AlertDialogHeader>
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
