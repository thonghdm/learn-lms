"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { SelectField } from "@/components/ui/select-field";
import { Textarea } from "@/components/ui/textarea";
import { AdminCoursesMessages } from "@/lib/i18n";
import {
  AdminCourseItem,
  AdminInstructor,
  CourseStatus,
  UpdateCourseData,
} from "@/types";
import { Field, FormAlert } from "./admin-ui";
import { CourseCoverInput } from "./media/CourseCoverInput";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { useLocale } from "@/lib/i18n/use-locale";

interface EditCourseModalProps {
  course: AdminCourseItem;
  instructors: AdminInstructor[];
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: UpdateCourseData) => Promise<void>;
  dict: AdminCoursesMessages;
}

const CODE_REGEX = /^[A-Za-z0-9._-]+$/;

export function EditCourseModal({
  course,
  instructors,
  isOpen,
  onClose,
  onSubmit,
  dict,
}: EditCourseModalProps) {
  const { t } = useLocale();
  const [formData, setFormData] = useState({
    title: course.title,
    code: course.code || "",
    description: course.description || "",
    price: course.price,
    instructorId: course.author?.id || course.authorId || "",
    status: course.status,
    imageUrl: course.imageUrl || "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    setFormData({
      title: course.title,
      code: course.code || "",
      description: course.description || "",
      price: course.price,
      instructorId: course.author?.id || course.authorId || "",
      status: course.status,
      imageUrl: course.imageUrl || "",
    });
    setErrors({});
    setSubmitError(null);
  }, [course]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === "price" ? (value === "" ? 0 : parseFloat(value)) : value,
    }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const validateForm = () => {
    const newErrors: Record<string, string> = {};
    const title = formData.title.trim();
    const description = formData.description.trim();
    const code = formData.code.trim();
    const imageUrl = formData.imageUrl.trim();

    if (!title) newErrors.title = dict.modal.validation.titleRequired;
    else if (title.length < 3) newErrors.title = dict.modal.validation.titleMin;

    if (!description)
      newErrors.description = dict.modal.validation.descriptionRequired;
    else if (description.length < 10)
      newErrors.description = dict.modal.validation.descriptionMin;

    if (Number.isNaN(formData.price) || formData.price < 0) {
      newErrors.price = dict.modal.validation.priceMin;
    }

    if (!formData.instructorId)
      newErrors.instructorId = dict.modal.validation.instructorRequired;

    if (code && !CODE_REGEX.test(code))
      newErrors.code = dict.modal.validation.codeInvalid;
    if (imageUrl && !IMAGE_URL_REGEX.test(imageUrl)) {
      newErrors.imageUrl = dict.modal.validation.imageUrlInvalid;
    }

    setErrors(newErrors);
    return newErrors;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);
    const firstInvalid = Object.keys(validateForm())[0];
    if (firstInvalid) {
      e.currentTarget
        .querySelector<HTMLElement>(`#edit-course-${firstInvalid}`)
        ?.focus();
      return;
    }

    try {
      setIsSubmitting(true);
      await onSubmit({
        title: formData.title.trim(),
        code: formData.code.trim(),
        description: formData.description.trim(),
        price: formData.price || 0,
        instructorId: formData.instructorId,
        status: formData.status,
        isPublished: formData.status === "PUBLISHED",
        imageUrl: formData.imageUrl.trim(),
      });
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : dict.toasts.updateFailed,
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => !open && !isSubmitting && onClose()}
    >
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{dict.modal.editTitle}</DialogTitle>
          <DialogDescription>{dict.modal.editDescription}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormAlert message={submitError} />

          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              id="edit-course-title"
              label={dict.modal.fields.title}
              error={errors.title}
              className="space-y-2 sm:col-span-2"
            >
              {(props) => (
                <Input
                  {...props}
                  name="title"
                  value={formData.title}
                  onChange={handleChange}
                  placeholder={dict.modal.fields.titlePlaceholder}
                />
              )}
            </Field>

            <Field
              id="edit-course-code"
              label={dict.modal.fields.code}
              error={errors.code}
            >
              {(props) => (
                <Input
                  {...props}
                  name="code"
                  value={formData.code}
                  onChange={handleChange}
                  placeholder={dict.modal.fields.codePlaceholder}
                  className="font-mono uppercase"
                />
              )}
            </Field>
          </div>

          <Field
            id="edit-course-description"
            label={dict.modal.fields.description}
            error={errors.description}
          >
            {(props) => (
              <Textarea
                {...props}
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder={dict.modal.fields.descriptionPlaceholder}
                rows={4}
              />
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="edit-course-instructorId"
              label={dict.modal.fields.instructor}
              error={errors.instructorId}
            >
              {(props) => (
                <SelectField
                  {...props}
                  value={formData.instructorId}
                  onValueChange={(instructorId) => {
                    setFormData((prev) => ({ ...prev, instructorId }));
                    if (errors.instructorId)
                      setErrors((prev) => ({ ...prev, instructorId: "" }));
                  }}
                  placeholder={dict.modal.fields.instructorPlaceholder}
                  emptyMessage={dict.modal.fields.noInstructors}
                  options={instructors.map((i) => ({
                    value: i.id,
                    label:
                      [i.firstName, i.lastName].filter(Boolean).join(" ") ||
                      i.username,
                  }))}
                />
              )}
            </Field>

            <Field
              id="edit-course-price"
              label={dict.modal.fields.price}
              hint={dict.modal.fields.priceHint}
              error={errors.price}
            >
              {(props) => (
                <Input
                  {...props}
                  name="price"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={formData.price}
                  onChange={handleChange}
                />
              )}
            </Field>
          </div>

          <Field
            id="edit-course-status"
            label={dict.modal.fields.status}
            hint={dict.modal.fields.statusHints[formData.status]}
          >
            {(props) => (
              <SelectField
                {...props}
                value={formData.status}
                onValueChange={(val) =>
                  setFormData((prev) => ({
                    ...prev,
                    status: val as CourseStatus,
                  }))
                }
                options={[
                  { value: "DRAFT", label: dict.status.DRAFT },
                  { value: "PUBLISHED", label: dict.status.PUBLISHED },
                  { value: "ARCHIVED", label: dict.status.ARCHIVED },
                ]}
              />
            )}
          </Field>

          <Field
            id="edit-course-imageUrl"
            label={dict.modal.fields.imageUrl}
            hint={dict.modal.fields.imageUrlHint}
            error={errors.imageUrl}
          >
            {(props) => (
              <CourseCoverInput
                {...props}
                name="imageUrl"
                type="text"
                value={formData.imageUrl}
                disabled={isSubmitting}
                onValueChange={(imageUrl) => {
                  setFormData((previous) => ({ ...previous, imageUrl }));
                  setErrors((previous) => ({ ...previous, imageUrl: "" }));
                }}
                placeholder={dict.modal.fields.imageUrlPlaceholder}
              />
            )}
          </Field>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              {dict.modal.cancel}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Spinner /> : null}
              {isSubmitting ? dict.modal.saving : dict.modal.editSubmit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
