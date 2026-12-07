"use client";
import { useId, useState } from "react";
import { Archive, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FormActions } from "@/components/admin/courses/builder/BuilderUI";
import { newClientId } from "@/components/admin/courses/ai-wizard/wizard-helpers";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterpriseSelect,
  EnterpriseState,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import {
  MultiLangInput,
  resolveMultiLang,
  type MultiLangValue,
} from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  SURVEY_QUESTION_TYPES,
  type SurveyQuestionItem,
  type SurveyQuestionType,
  type SurveyTemplate,
  type SurveyTemplatePayload,
} from "@/types/admin-settings";

function normalizeQuestions(raw: unknown): SurveyQuestionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const obj =
      entry && typeof entry === "object"
        ? (entry as Record<string, unknown>)
        : {};
    const type: SurveyQuestionType = SURVEY_QUESTION_TYPES.includes(
      obj.type as SurveyQuestionType,
    )
      ? (obj.type as SurveyQuestionType)
      : "RATING";
    return {
      id: typeof obj.id === "string" ? obj.id : newClientId(),
      prompt: typeof obj.prompt === "string" ? obj.prompt : "",
      type,
      required: obj.required !== false,
    };
  });
}

function SurveyTemplateModal({
  template,
  onClose,
  onSaved,
}: {
  template?: SurveyTemplate;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const c = t.certificatesAdmin;
  const s = c.surveys;
  const id = useId();
  const [nameI18n, setNameI18n] = useState<MultiLangValue>(
    template?.nameI18n ?? {},
  );
  const [questions, setQuestions] = useState<SurveyQuestionItem[]>(() =>
    normalizeQuestions(template?.questionsJson),
  );
  const [busy, setBusy] = useState(false);

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      { id: newClientId(), prompt: "", type: "RATING", required: true },
    ]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasName = Object.values(nameI18n).some((val) =>
      Boolean(val?.trim()),
    );
    if (!hasName) {
      toast.error(t.common.admin.nameRequired);
      return;
    }
    const cleanQuestions = questions
      .filter((q) => q.prompt.trim().length > 0)
      .map((q) => ({
        id: q.id || newClientId(),
        prompt: q.prompt.trim(),
        type: q.type,
        required: q.required,
      }));
    const payload: SurveyTemplatePayload = {
      nameI18n,
      questionsJson: cleanQuestions,
    };

    setBusy(true);
    try {
      if (template) {
        await api.patch(`/admin/surveys/templates/${template.id}`, payload);
      } else {
        await api.post("/admin/surveys/templates", payload);
      }
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>
            {template ? s.editTemplate : s.addTemplate}
          </DialogTitle>
          <DialogDescription>{s.heading}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <fieldset disabled={busy} className="space-y-5">
            <MultiLangInput
              id={`${id}-name`}
              label={c.templateNameLabel}
              required
              value={nameI18n}
              onChange={setNameI18n}
            />

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{s.questionsLabel}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addQuestion}
                >
                  <Plus aria-hidden="true" />
                  {s.addQuestion}
                </Button>
              </div>

              {questions.length === 0 ? (
                <p className="rounded-xl border border-dashed bg-muted/30 p-5 text-center text-sm text-muted-foreground">
                  {s.emptyQuestions}
                </p>
              ) : (
                <div className="space-y-3">
                  {questions.map((question, index) => {
                    const rowId = question.id ?? String(index);
                    const reqId = `${id}-req-${rowId}`;
                    return (
                      <div
                        key={rowId}
                        className="space-y-3 rounded-xl border bg-muted/30 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Badge variant="secondary">#{index + 1}</Badge>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                            aria-label={s.removeQuestion}
                            onClick={() =>
                              setQuestions((prev) =>
                                prev.filter((_, i) => i !== index),
                              )
                            }
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>

                        <TextField
                          id={`${id}-prompt-${rowId}`}
                          label={s.questionPromptLabel}
                          placeholder={s.questionPromptPlaceholder}
                          value={question.prompt}
                          onChange={(e) =>
                            setQuestions((prev) =>
                              prev.map((row, i) =>
                                i === index
                                  ? { ...row, prompt: e.target.value }
                                  : row,
                              ),
                            )
                          }
                        />

                        <div className="flex flex-wrap items-end justify-between gap-4">
                          <div className="w-48">
                            <EnterpriseSelect
                              label={s.questionTypeLabel}
                              value={question.type}
                              onValueChange={(next) =>
                                setQuestions((prev) =>
                                  prev.map((row, i) =>
                                    i === index
                                      ? {
                                          ...row,
                                          type: next as SurveyQuestionType,
                                        }
                                      : row,
                                  ),
                                )
                              }
                              options={SURVEY_QUESTION_TYPES.map((value) => ({
                                value,
                                label: s.questionTypes[value],
                              }))}
                            />
                          </div>

                          <div className="flex items-center gap-2 pb-2">
                            <Checkbox
                              id={reqId}
                              checked={question.required}
                              onCheckedChange={(checked) =>
                                setQuestions((prev) =>
                                  prev.map((row, i) =>
                                    i === index
                                      ? { ...row, required: checked === true }
                                      : row,
                                  ),
                                )
                              }
                            />
                            <Label
                              htmlFor={reqId}
                              className="cursor-pointer font-normal"
                            >
                              {s.requiredLabel}
                            </Label>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <FormActions busy={busy}>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onClose}
              >
                {t.common.admin.cancel}
              </Button>
            </FormActions>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SurveyTemplatesPanel() {
  const { t, locale, intlTag } = useLocale();
  const c = t.certificatesAdmin;
  const s = c.surveys;
  const resource = useAdminResource<SurveyTemplate[]>("/admin/surveys/templates");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<SurveyTemplate | "new" | null>(null);
  const [deleting, setDeleting] = useState<SurveyTemplate | null>(null);

  const handleSetDefault = async (item: SurveyTemplate) => {
    setBusyId(item.id);
    try {
      await api.patch(`/admin/surveys/templates/${item.id}/set-default`);
      toast.success(t.common.admin.saved);
      resource.reload();
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(c.defaultConflict);
      } else {
        toast.error(enterpriseError(error, t));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async (item: SurveyTemplate) => {
    setBusyId(item.id);
    try {
      await api.patch(`/admin/surveys/templates/${item.id}/archive`);
      toast.success(t.common.admin.saved);
      resource.reload();
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(c.archiveConflict);
      } else {
        toast.error(enterpriseError(error, t));
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{s.heading}</h2>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" />
          {s.addTemplate}
        </Button>
      </div>

      <EnterpriseState
        loading={resource.loading}
        error={resource.error}
        empty={resource.data?.length === 0}
        retry={resource.reload}
      >
        {resource.data ? (
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{c.columns.name}</TableHead>
                  <TableHead>{s.questionsLabel}</TableHead>
                  <TableHead>{c.columns.status}</TableHead>
                  <TableHead>{c.columns.updatedAt}</TableHead>
                  <TableHead className="text-right">
                    {c.columns.actions}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {resource.data.map((item) => {
                  const name = resolveMultiLang(item.nameI18n, locale);
                  const rowBusy = busyId === item.id;
                  const count = Array.isArray(item.questionsJson)
                    ? item.questionsJson.length
                    : 0;
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="min-w-52">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{name}</span>
                          {item.isDefault ? (
                            <Badge
                              variant="outline"
                              className="border-primary/30 bg-primary/10 text-primary"
                            >
                              {c.defaultBadge}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {s.questionsCount(count)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={
                            item.status === "ACTIVE"
                              ? "border-success/30 bg-success-soft text-success"
                              : "bg-muted text-muted-foreground"
                          }
                        >
                          {c.statuses[item.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {new Intl.DateTimeFormat(intlTag, {
                          dateStyle: "medium",
                        }).format(new Date(item.updatedAt))}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {item.status === "ACTIVE" && !item.isDefault ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={rowBusy}
                              onClick={() => void handleSetDefault(item)}
                            >
                              <Star aria-hidden="true" className="size-3.5" />
                              {c.setDefault}
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            disabled={rowBusy}
                            aria-label={`${t.common.admin.edit} ${name}`}
                            onClick={() => setEditing(item)}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          {item.status === "ACTIVE" && !item.isDefault ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              disabled={rowBusy}
                              aria-label={`${c.archiveAction} ${name}`}
                              onClick={() => void handleArchive(item)}
                            >
                              <Archive aria-hidden="true" />
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            disabled={rowBusy || item.isDefault}
                            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                            aria-label={`${t.common.admin.delete} ${name}`}
                            onClick={() => setDeleting(item)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </EnterpriseState>

      {editing !== null ? (
        <SurveyTemplateModal
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            resource.reload();
          }}
        />
      ) : null}

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={c.deleteTemplateTitle}
        description={c.deleteTemplateHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/surveys/templates/${deleting.id}`);
            toast.success(t.common.admin.deleted);
            resource.reload();
          } catch (error) {
            if (isAxiosError(error) && error.response?.status === 409) {
              toast.error(c.templateConflict);
            } else {
              toast.error(enterpriseError(error, t));
            }
            throw error;
          }
        }}
      />
    </div>
  );
}
