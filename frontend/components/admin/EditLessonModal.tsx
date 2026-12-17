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
import { useLocale } from "@/lib/i18n/use-locale";
import type { UpdateLessonData } from "@/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";

interface Lesson {
  title: string;
  content: string | null;
  videoUrl?: string | null;
}

interface EditLessonModalProps {
  lesson: Lesson;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: UpdateLessonData) => Promise<void>;
}

export function EditLessonModal({
  lesson,
  isOpen,
  onClose,
  onSubmit,
}: EditLessonModalProps) {
  const { t } = useLocale();
  const l = t.legacyLessons;
  const formSchema = z.object({
    title: z.string().trim().min(1, t.common.admin.required),
    description: z.string(),
    videoUrl: z.string(),
  });
  const form = useForm<
    z.input<typeof formSchema>,
    unknown,
    z.output<typeof formSchema>
  >({
    resolver: zodResolver(formSchema),
    defaultValues: {
      title: lesson.title,
      description: lesson.content ?? "",
      videoUrl: lesson.videoUrl || "",
    },
  });

  useEffect(() => {
    if (isOpen) {
      form.reset({
        title: lesson.title,
        description: lesson.content ?? "",
        videoUrl: lesson.videoUrl || "",
      });
    }
  }, [isOpen, lesson, form]);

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
        title: values.title,
        content: values.description,
        videoUrl: values.videoUrl.trim() || null,
      });
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : l.saveFailed);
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
          <DialogTitle>{l.edit}</DialogTitle>
          <DialogDescription>{l.editHint}</DialogDescription>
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
            />{" "}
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
              name="videoUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{l.optionalVideo}</FormLabel>
                  <FormControl>
                    <Input type="url" {...field} />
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
                {t.common.admin.save}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
