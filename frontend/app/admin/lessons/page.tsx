"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ListVideo, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { InlineLoading } from "@/components/ui/loading";
import { LessonTable } from "@/components/admin/LessonTable";
import CreateLessonModal from "@/components/admin/CreateLessonModal";
import {
  AdminPageHeader,
  TableSkeleton,
  getErrorMessage,
} from "@/components/admin/admin-ui";
import { CreateLessonData, UpdateLessonData } from "@/types";
import { useAdminResource } from "@/hooks/useAdminResource";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";

type AdminLesson = Parameters<typeof LessonTable>[0]["lessons"][number];
type AdminCourse = Parameters<typeof LessonTable>[0]["courses"][number];

export default function LessonsManagement() {
  const { t } = useLocale();
  const lessonsResource = useAdminResource<AdminLesson[]>("/admin/lessons", {
    keepPreviousData: true,
  });
  const coursesResource = useAdminResource<AdminCourse[]>("/admin/courses");
  const lessons = lessonsResource.data ?? [];
  const courses = coursesResource.data ?? [];
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const copy = t.adminLessons;

  const handleCreateLesson = async (lessonData: CreateLessonData) => {
    try {
      await api.post("/admin/lessons", lessonData);
      toast.success(copy.created(lessonData.title));
      setIsCreateModalOpen(false);
      lessonsResource.reload();
    } catch (error) {
      throw new Error(getErrorMessage(error, t));
    }
  };

  const handleUpdateLesson = async (
    id: string,
    lessonData: UpdateLessonData,
  ) => {
    try {
      await api.patch(`/admin/lessons/${id}`, lessonData);
      toast.success(copy.updated);
      lessonsResource.reload();
    } catch (error) {
      throw new Error(getErrorMessage(error, t));
    }
  };

  const handleDeleteLesson = async (id: string) => {
    try {
      await api.delete(`/admin/lessons/${id}`);
      toast.success(copy.deleted);
      lessonsResource.reload();
    } catch (error) {
      const message = getErrorMessage(error, t);
      toast.error(message);
      throw new Error(message);
    }
  };

  const createButton = (
    <Button disabled={!courses.length} onClick={() => setIsCreateModalOpen(true)}>
      <Plus aria-hidden="true" />
      {copy.add}
    </Button>
  );

  return (
    <div>
      <AdminPageHeader
        eyebrow={copy.eyebrow}
        title={copy.title}
        description={copy.description}
        action={createButton}
      />

      <InlineLoading active={lessonsResource.isRefreshing} />
      {(lessonsResource.isInitialLoading || coursesResource.isInitialLoading) ? (
        <TableSkeleton columns={5} />
      ) : lessonsResource.error || coursesResource.error ? (
        <ErrorState
          title={copy.loadFailed}
          message={getErrorMessage(lessonsResource.error ?? coursesResource.error, t)}
          onRetry={() => {
            if (lessonsResource.error) lessonsResource.reload();
            if (coursesResource.error) coursesResource.reload();
          }}
        />
      ) : !lessonsResource.isRefreshing && lessons.length === 0 ? (
        <EmptyState
          icon={ListVideo}
          title={copy.empty}
          description={
            courses.length
              ? copy.emptyWithCourses
              : copy.emptyWithoutCourses
          }
          action={
            courses.length ? (
              createButton
            ) : (
              <Button asChild>
                <Link href="/admin/courses">{copy.goToCourses}</Link>
              </Button>
            )
          }
        />
      ) : (
        <div
          aria-busy={lessonsResource.isRefreshing || undefined}
          className={lessonsResource.isRefreshing ? "opacity-80" : undefined}
        >
          <LessonTable
            lessons={lessons}
            courses={courses}
            onUpdate={handleUpdateLesson}
            onDelete={handleDeleteLesson}
          />
        </div>
      )}

      <CreateLessonModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateLesson}
        courses={courses}
      />
    </div>
  );
}
