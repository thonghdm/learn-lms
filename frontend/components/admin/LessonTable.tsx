"use client";

import { useState } from "react";
import { Video } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { UpdateLessonData } from "@/types";
import { formatDate, truncateText } from "@/lib/utils";
import { EditLessonModal } from "@/components/admin/EditLessonModal";
import { RowActions, TableSurface } from "./admin-ui";

interface Course {
  id: string;
  title: string;
}

interface Lesson {
  id: string;
  title: string;
  content: string | null;
  videoDurationSeconds?: number | null;
  courseId: string;
  videoUrl?: string | null;
  course?: Course;
  createdAt: string;
}

interface LessonTableProps {
  lessons: Lesson[];
  courses: Course[];
  onUpdate: (id: string, data: UpdateLessonData) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function LessonTable({ lessons, onUpdate, onDelete }: LessonTableProps) {
  const { t } = useLocale();
  const copy = t.adminLessons;
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);

  return (
    <>
      <TableSurface>
        <Table>
          <TableCaption className="sr-only">
            {copy.tableCaption(lessons.length)}
          </TableCaption>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>{copy.colLesson}</TableHead>
              <TableHead className="hidden sm:table-cell">
                {copy.colCourse}
              </TableHead>
              <TableHead className="hidden md:table-cell text-right">
                {copy.colDuration}
              </TableHead>
              <TableHead className="hidden md:table-cell">
                {copy.colCreated}
              </TableHead>
              <TableHead className="w-24 text-right">
                <span className="sr-only">{copy.colActions}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lessons.map((lesson) => (
              <TableRow key={lesson.id}>
                <TableCell className="min-w-48 max-w-md whitespace-normal">
                  <p className="flex items-center gap-1.5 font-medium text-foreground">
                    {lesson.title}
                    {lesson.videoUrl ? (
                      <Video
                        aria-label={copy.hasVideo}
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                    ) : null}
                  </p>
                  {lesson.content ? (
                    <p className="text-muted-foreground">
                      {truncateText(lesson.content, 80)}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {lesson.course?.title || copy.unknownCourse}
                </TableCell>
                <TableCell className="hidden md:table-cell whitespace-nowrap text-right tabular-nums">
                  {lesson.videoDurationSeconds
                    ? copy.durationMinutes(
                        Math.ceil(lesson.videoDurationSeconds / 60),
                      )
                    : "—"}
                </TableCell>
                <TableCell className="hidden md:table-cell whitespace-nowrap text-muted-foreground">
                  {formatDate(lesson.createdAt)}
                </TableCell>
                <TableCell>
                  <RowActions
                    itemType={copy.itemType}
                    itemLabel={lesson.title}
                    onEdit={() => setEditingLesson(lesson)}
                    onDelete={() => onDelete(lesson.id)}
                    deleteDescription={copy.deleteDescription}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSurface>

      {editingLesson && (
        <EditLessonModal
          lesson={editingLesson}
          isOpen={!!editingLesson}
          onClose={() => setEditingLesson(null)}
          onSubmit={async (data) => {
            await onUpdate(editingLesson.id, data);
            setEditingLesson(null);
          }}
        />
      )}
    </>
  );
}
