"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { normalizeSurveyQuestions } from "@/lib/survey-builder";
import type { SurveyTemplate } from "@/types/admin-settings";
import { TemplateActions } from "./TemplateActions";
import { SurveyEditor } from "./surveys/SurveyEditor";

export function SurveyTemplatesPanel() {
  const { t, locale } = useLocale();
  const c = t.certificatesAdmin,
    s = c.surveys;
  const resource = useAdminResource<SurveyTemplate[]>(
    "/admin/surveys/templates",
  );
  const [editing, setEditing] = useState<SurveyTemplate | "new" | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{s.heading}</h2>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          {s.addTemplate}
        </Button>
      </div>
      <EnterpriseState
        loading={resource.loading && !resource.data}
        error={resource.error}
        empty={resource.data?.length === 0}
        retry={resource.reload}
      >
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                {[
                  c.columns.name,
                  s.questionsLabel,
                  c.columns.status,
                  c.columns.actions,
                ].map((label) => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {resource.data?.map((item) => {
                const questions = normalizeSurveyQuestions(item.questionsJson);
                const types = [
                  ...new Set(questions.map((question) => question.type)),
                ];
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <p className="font-medium">
                        {resolveMultiLang(item.nameI18n, locale)}
                      </p>
                      {item.isDefault ? (
                        <Badge variant="info" className="mt-1">
                          {c.defaultBadge}
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <p className="text-sm">
                        {s.questionsCount(questions.length)}
                      </p>
                      <p className="mt-1 max-w-md whitespace-normal text-xs text-muted-foreground">
                        {types
                          .map(
                            (type) =>
                              `${questions.filter((question) => question.type === type).length} ${s.questionTypes[type]}`,
                          )
                          .join(" · ")}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          item.status === "ACTIVE" ? "success" : "secondary"
                        }
                      >
                        {c.statuses[item.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label={t.common.admin.edit}
                          onClick={() => setEditing(item)}
                        >
                          <Pencil aria-hidden />
                        </Button>
                        <TemplateActions
                          item={item}
                          kind="surveys"
                          reload={resource.reload}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </EnterpriseState>
      {editing ? (
        <SurveyEditor
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            resource.reload();
          }}
        />
      ) : null}
    </div>
  );
}
