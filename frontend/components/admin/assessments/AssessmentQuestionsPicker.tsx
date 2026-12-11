"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  QUESTION_TYPES,
  type Question,
  type QuestionsPageResponse,
} from "@/types/admin-assessments";

export function AssessmentQuestionsPicker({
  open,
  existingIds,
  onClose,
  onAdd,
}: {
  open: boolean;
  existingIds: Set<string>;
  onClose: () => void;
  onAdd: (questions: Question[]) => void;
}) {
  const { t } = useLocale();
  const qm = t.assessments.drawer.questions;
  const bank = t.assessments.bank;
  const [search, setSearch] = useState("");
  const [type, setType] = useState("ALL");
  const [picked, setPicked] = useState<Map<string, Question>>(new Map());
  const debounced = useDebouncedValue(search);

  const params = new URLSearchParams({
    page: "1",
    pageSize: "50",
    search: debounced,
    type,
  });
  const resource = useAdminResource<QuestionsPageResponse>(
    open ? `/admin/questions?${params}` : null,
    { keepPreviousData: true },
  );

  const toggle = (question: Question, checked: boolean) => {
    setPicked((prev) => {
      const next = new Map(prev);
      if (checked) next.set(question.id, question);
      else next.delete(question.id);
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme flex max-h-[85dvh] flex-col sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{qm.pickerTitle}</DialogTitle>
          <DialogDescription>{qm.pickerDescription}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-3">
          <Input
            type="search"
            className="min-w-48 flex-1"
            aria-label={qm.pickerSearch}
            placeholder={qm.pickerSearch}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <EnterpriseSelect
            aria-label={bank.columns.type}
            className="w-44"
            value={type}
            onValueChange={setType}
            options={[
              { value: "ALL", label: bank.allTypes },
              ...QUESTION_TYPES.map((value) => ({
                value,
                label: t.assessments.questionTypes[value],
              })),
            ]}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <EnterpriseState
            skeletonVariant="list"
            loading={resource.loading}
            isRefreshing={resource.isRefreshing}
            error={resource.error}
            empty={resource.data?.items.length === 0}
            retry={resource.reload}
          >
            <ul className="space-y-2">
              {(resource.data?.items ?? []).map((question) => {
                const alreadyIn = existingIds.has(question.id);
                const checked = alreadyIn || picked.has(question.id);
                const boxId = `bank-pick-${question.id}`;
                return (
                  <li
                    key={question.id}
                    className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
                      alreadyIn
                        ? "bg-muted/30 opacity-70"
                        : checked
                          ? "border-primary bg-primary/5"
                          : "bg-card hover:bg-muted/40"
                    }`}
                  >
                    <Checkbox
                      id={boxId}
                      className="mt-1"
                      disabled={alreadyIn}
                      checked={checked}
                      onCheckedChange={(state) =>
                        toggle(question, state === true)
                      }
                    />
                    <Label
                      htmlFor={boxId}
                      className="min-w-0 flex-1 cursor-pointer flex-col items-start gap-1.5 font-normal"
                    >
                      <span className="line-clamp-2 text-sm font-medium text-foreground">
                        {question.prompt}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <Badge variant="secondary" className="text-[11px]">
                          {t.assessments.questionTypes[question.type]}
                        </Badge>
                        {alreadyIn ? (
                          <Badge variant="outline" className="text-[11px]">
                            {qm.alreadyAdded}
                          </Badge>
                        ) : null}
                      </span>
                    </Label>
                  </li>
                );
              })}
            </ul>
          </EnterpriseState>
        </div>

        <DialogFooter className="items-center justify-between gap-3 border-t pt-3 sm:justify-between">
          <span className="text-sm text-muted-foreground">
            {qm.pickerSelected(picked.size)}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t.common.admin.cancel}
            </Button>
            <Button
              type="button"
              disabled={picked.size === 0}
              onClick={() => {
                onAdd([...picked.values()]);
                onClose();
              }}
            >
              {qm.pickerAddSelected(picked.size)}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
