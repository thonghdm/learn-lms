"use client";

import { useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { FormAlert } from "./admin-ui";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select-field";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useLocale } from "@/lib/i18n/use-locale";
import { CreateLessonData } from "@/types";

interface Course {
  id: string;
  title: string;
}

interface CreateLessonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateLessonData) => Promise<void>;
  courses: Course[];
}

export default function CreateLessonModal({
  isOpen,
  onClose,
  onSubmit,
  courses,
}: CreateLessonModalProps) {
  const { t } = useLocale();
  const l = t.legacyLessons;
  const formSchema = z.object({
    title: z.string().trim().min(1, t.common.admin.required),
    description: z.string().trim().min(1, t.common.admin.required),
    courseId: z.string().min(1, t.common.admin.required),
    videoUrl: z.string(),
  });
  const form = useForm<
    z.input<typeof formSchema>,
    unknown,
    z.output<typeof formSchema>
  >({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: "",
      description: "",
      courseId: "",
      videoUrl: "",
    },
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef(false);
  const isSubmitting = form.formState.isSubmitting;

  useEffect(() => {
    if (isOpen) setSubmitError(null);
  }, [isOpen]);

  const handleSubmit = async (values: z.infer<typeof formSchema>) => {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setSubmitError(null);
    try {
      await onSubmit({
        ...values,
        videoUrl: values.videoUrl.trim() || undefined,
      });
      form.reset();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : l.createFailed);
    } finally {
      submitLockRef.current = false;
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSubmitting && !submitLockRef.current) {
          setSubmitError(null);
          onClose();
        }
      }}
    >
      <DialogContent
        closeLabel={t.common.admin.close}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{l.add}</DialogTitle>
          <DialogDescription>{l.addHint}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={(event) => void form.handleSubmit(handleSubmit)(event)}
            className="space-y-4"
          >
            <FormAlert message={submitError} />
            <FormField
              control={form.control}
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{l.title}</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{l.description}</FormLabel>
                  <FormControl>
                    <Textarea {...field} rows={5} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="courseId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{l.course}</FormLabel>
                  <FormControl>
                    <SelectField
                      ref={field.ref}
                      value={field.value || ""}
                      onValueChange={field.onChange}
                      onBlur={field.onBlur}
                      placeholder={l.selectCourse}
                      emptyMessage={l.createCourseFirst}
                      options={courses.map((course) => ({
                        value: String(course.id),
                        label: course.title,
                      }))}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="videoUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{l.optionalVideo}</FormLabel>
                  <FormControl>
                    <Input type="url" {...field} value={field.value || ""} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="pt-2">
              <Button
                variant="outline"
                onClick={onClose}
                type="button"
                disabled={isSubmitting}
              >
                {t.common.admin.cancel}
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? <Spinner /> : null}
                {l.add}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
