"use client";

import { useState } from "react";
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
import { AdminInstructor, CourseStatus, CreateCourseData } from "@/types";
import { Field, FormAlert } from "./admin-ui";
import { CourseCoverInput } from "./media/CourseCoverInput";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { useLocale } from "@/lib/i18n/use-locale";

interface CreateCourseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateCourseData) => Promise<void>;
  instructors: AdminInstructor[];
  dict: AdminCoursesMessages;
}

const CODE_REGEX = /^[A-Za-z0-9._-]+$/;

const emptyForm = {
  title: "",
  code: "",
  description: "",
  price: 0,
  instructorId: "",
  status: "DRAFT" as CourseStatus,
  imageUrl: "",
};

export function CreateCourseModal({
  isOpen,
  onClose,
  onSubmit,
  instructors,
  dict,
}: CreateCourseModalProps) {
  const { t } = useLocale();
  const [formData, setFormData] = useState(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
        .querySelector<HTMLElement>(`#create-course-${firstInvalid}`)
        ?.focus();
      return;
    }

    try {
      setIsSubmitting(true);
      await onSubmit({
        title: formData.title.trim(),
        code: formData.code.trim() || undefined,
        description: formData.description.trim(),
        price: formData.price || 0,
        instructorId: formData.instructorId,
        status: formData.status,
        isPublished: formData.status === "PUBLISHED",
        imageUrl: formData.imageUrl.trim() || undefined,
      });
      setFormData(emptyForm);
      setErrors({});
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : dict.toasts.createFailed,
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const close = () => {
    if (isSubmitting) return;
    setErrors({});
    setSubmitError(null);
    onClose();
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => !open && !isSubmitting && close()}
    >
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{dict.modal.createTitle}</DialogTitle>
          <DialogDescription>{dict.modal.createDescription}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <FormAlert message={submitError} />

          <div className="grid gap-4 sm:grid-cols-3">
            <Field
              id="create-course-title"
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
              id="create-course-code"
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
            id="create-course-description"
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
              id="create-course-instructorId"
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
              id="create-course-price"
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
            id="create-course-status"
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
                ]}
              />
            )}
          </Field>

          <Field
            id="create-course-imageUrl"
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
              onClick={close}
              disabled={isSubmitting}
            >
              {dict.modal.cancel}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Spinner /> : null}
              {isSubmitting ? dict.modal.creating : dict.modal.createSubmit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
