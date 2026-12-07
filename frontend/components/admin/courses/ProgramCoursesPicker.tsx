"use client";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { moveItem } from "@/lib/admin-course-builder";
import type {
  CourseBuilderItem,
  ProgramPayload,
} from "@/types/admin-course-builder";
import { MultiPicker } from "./builder/BuilderUI";

export function ProgramCoursesPicker({
  value,
  onChange,
}: {
  value: ProgramPayload["courses"];
  onChange: (value: ProgramPayload["courses"]) => void;
}) {
  const { t } = useLocale();
  const resource = useAdminResource<CourseBuilderItem[]>("/admin/courses");
  const update = (items: typeof value) =>
    onChange(items.map((item, order) => ({ ...item, order })));

  return (
    <EnterpriseState
      loading={resource.loading}
      error={resource.error}
      retry={resource.reload}
    >
      <div className="space-y-3">
        <MultiPicker
          label={t.programs.courses}
          options={(resource.data ?? []).map((course) => ({
            value: course.id,
            label: course.title,
          }))}
          value={value.map((item) => item.courseId)}
          onChange={(ids) =>
            update([
              ...value.filter((item) => ids.includes(item.courseId)),
              ...ids
                .filter((id) => !value.some((item) => item.courseId === id))
                .map((courseId) => ({
                  courseId,
                  order: value.length,
                  isRequired: true,
                })),
            ])
          }
        />

        {value.length > 0 ? (
          <AdminSortableList
            items={value}
            getKey={(item) => item.courseId}
            getLabel={(item) =>
              resource.data?.find((c) => c.id === item.courseId)?.title ??
              item.courseId
            }
            onReorder={(from, to) => update(moveItem(value, from, to))}
            className="space-y-2"
            itemClassName="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3 hover:border-primary/35"
            renderItem={(item, _index, { handle }) => {
              const title =
                resource.data?.find((course) => course.id === item.courseId)
                  ?.title ?? item.courseId;
              return (
                <>
                  {handle}
                  <span className="min-w-32 flex-1 break-words text-sm font-medium">
                    {title}
                  </span>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`required-${item.courseId}`}
                      checked={item.isRequired}
                      onCheckedChange={(checked) =>
                        update(
                          value.map((row) =>
                            row.courseId === item.courseId
                              ? { ...row, isRequired: checked === true }
                              : row,
                          ),
                        )
                      }
                    />
                    <Label htmlFor={`required-${item.courseId}`}>
                      {t.programs.requiredCourse}
                    </Label>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={t.common.admin.delete}
                    onClick={() =>
                      update(
                        value.filter((row) => row.courseId !== item.courseId),
                      )
                    }
                  >
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                </>
              );
            }}
          />
        ) : null}
      </div>
    </EnterpriseState>
  );
}
