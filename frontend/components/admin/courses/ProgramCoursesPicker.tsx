"use client";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { moveItem } from "@/lib/admin-course-builder";
import type {
  CourseBuilderItem,
  ProgramPayload,
} from "@/types/admin-course-builder";
import { MultiPicker, ReorderButtons } from "./builder/BuilderUI";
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
        <ol className="space-y-2">
          {value.map((item, index) => (
            <li
              key={item.courseId}
              className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/40 p-3"
            >
              <span className="text-sm tabular-nums">{index + 1}</span>
              <span className="min-w-32 flex-1 break-words text-sm">
                {resource.data?.find((course) => course.id === item.courseId)
                  ?.title ?? item.courseId}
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
              <ReorderButtons
                first={index === 0}
                last={index === value.length - 1}
                onMove={(delta) =>
                  update(moveItem(value, index, index + delta))
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={t.common.admin.delete}
                onClick={() =>
                  update(value.filter((row) => row.courseId !== item.courseId))
                }
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
      </div>
    </EnterpriseState>
  );
}
