"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Globe, Users } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { CourseSettingsFields } from "@/components/admin/courses/builder/CourseSettingsFields";
import { panelClass } from "@/components/admin/courses/builder/BuilderUI";
import { useAuth } from "@/hooks/useAuth";
import { useBuilderMutation, useDirtyForm } from "@/hooks/useCourseBuilder";
import {
  deliveryModes,
  enrollmentModes,
  generateCourseCode,
  settingsFor,
} from "@/lib/admin-course-builder";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { stripHtmlToText } from "@/lib/html-text";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  CourseBuilderItem,
  DeliveryMode,
} from "@/types/admin-course-builder";
export default function NewCoursePage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const b = t.courseBuilder;
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [deliveryMode, setMode] = useState<DeliveryMode>("ONLINE");
  const [value, setValue] = useState(() => settingsFor());
  const { busy, run } = useBuilderMutation();
  const [navigating, setNavigating] = useState(false);
  const stableAutoCodeRef = useRef<string | null>(null);
  const saving = busy || navigating;
  useDirtyForm(Boolean(value.title || value.description));
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Button asChild variant="ghost">
        <Link
          href="/admin/courses"
          aria-disabled={saving || undefined}
          className={saving ? "pointer-events-none opacity-50" : undefined}
          onClick={(e) => {
            if (saving) e.preventDefault();
          }}
        >
          {b.backToCourses}
        </Link>
      </Button>
      <AdminPageHeader title={b.newTitle} description={b.newHint} />
      <ol className="flex gap-5 border-b pb-3 text-sm">
        <li
          aria-current={step === 1 ? "step" : undefined}
          className={
            step === 1 ? "font-semibold text-primary" : "text-muted-foreground"
          }
        >
          {b.stepSettings}
        </li>
        <li
          aria-current={step === 2 ? "step" : undefined}
          className={
            step === 2 ? "font-semibold text-primary" : "text-muted-foreground"
          }
        >
          {b.stepDetails}
        </li>
      </ol>
      {step === 1 ? (
        <section className={`${panelClass} space-y-6`}>
          <fieldset>
            <legend className="mb-3 font-medium">{b.deliveryMode}</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {deliveryModes.map((mode) => {
                const Icon = mode === "ONLINE" ? Globe : Users;
                return (
                  <label
                    key={mode}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-5 focus-within:ring-2 focus-within:ring-ring ${deliveryMode === mode ? "border-primary bg-primary/5" : "bg-background"}`}
                  >
                    <input
                      type="radio"
                      name="deliveryMode"
                      value={mode}
                      checked={deliveryMode === mode}
                      onChange={() => setMode(mode)}
                      className="mt-1 accent-primary"
                    />
                    <Icon aria-hidden className="size-6 text-primary" />
                    <span>
                      <span className="block font-semibold">
                        {b.delivery[mode]}
                      </span>
                      <span className="mt-1 block text-sm text-muted-foreground">
                        {mode === "ONLINE" ? b.onlineHint : b.offlineHint}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <p className="rounded-lg border bg-muted/40 p-3 text-sm">
            {b.immutableHint}
          </p>
          <div className="max-w-md">
            <EnterpriseSelect
              label={b.enrollmentMode}
              value={value.enrollmentMode}
              onValueChange={(v) =>
                setValue({
                  ...value,
                  enrollmentMode: v as typeof value.enrollmentMode,
                })
              }
              options={enrollmentModes.map((mode) => ({
                value: mode,
                label: b.enrollment[mode],
              }))}
            />
          </div>
          <div className="flex justify-end">
            <Button onClick={() => setStep(2)}>{b.next}</Button>
          </div>
        </section>
      ) : (
        <form
          className={`${panelClass} space-y-5`}
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving || navigating) return;
            const instructorId = value.instructorId || user?.id || "";
            if (
              !value.title.trim() ||
              !stripHtmlToText(value.description) ||
              !instructorId
            ) {
              toast.error(t.common.admin.required);
              return;
            }
            if (value.imageUrl && !IMAGE_URL_REGEX.test(value.imageUrl)) {
              toast.error(t.courses.modal.validation.imageUrlInvalid);
              return;
            }
            if (!value.code.trim() && !stableAutoCodeRef.current) {
              stableAutoCodeRef.current = generateCourseCode();
            }
            const autoCode = value.code.trim() || stableAutoCodeRef.current!;
            await run(async () => {
              const response = await api.post<CourseBuilderItem>(
                "/admin/courses",
                {
                  ...value,
                  code: autoCode,
                  instructorId,
                  deliveryMode,
                },
              );
              setNavigating(true);
              router.replace(`/admin/courses/${response.data.id}`);
            });
          }}
        >
          <fieldset disabled={saving} className="space-y-5">
            <CourseSettingsFields value={value} onChange={setValue} creation />
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
              >
                {t.common.admin.back}
              </Button>
              <ButtonLoading
                type="submit"
                disabled={saving}
                loading={saving}
                loadingText={t.common.admin.saving}
              >
                {b.create}
              </ButtonLoading>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
