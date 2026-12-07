"use client";
import { useId, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { WizardBanners } from "@/components/admin/courses/ai-wizard/WizardBanners";
import {
  clampInt,
  wizardError,
} from "@/components/admin/courses/ai-wizard/wizard-helpers";
import {
  MultiPicker,
  OptionsState,
  panelClass,
} from "@/components/admin/courses/builder/BuilderUI";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { languageOptions } from "@/lib/admin-course-builder";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AiWizardLanguage,
  AiWizardStatusResponse,
} from "@/types/admin-ai-wizard";
import {
  QUESTION_TYPES,
  type GenerateQuestionsPayload,
  type GenerateQuestionsResponse,
  type QuestionType,
} from "@/types/admin-assessments";
import type { Tag } from "@/types/admin-tags-media";

export function AiQuestionGeneratorTab() {
  const { t, locale, intlTag } = useLocale();
  const g = t.assessments.aiGen;
  const id = useId();

  const status = useAdminResource<AiWizardStatusResponse>(
    "/admin/courses/ai-wizard/status",
  );
  const configured = Boolean(status.data?.configured);
  const tags = useCourseOptions<Tag>("/admin/tags");

  const [topic, setTopic] = useState("");
  const [count, setCount] = useState(5);
  const [type, setType] = useState<string>("ANY");
  const [language, setLanguage] = useState<AiWizardLanguage>(locale);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GenerateQuestionsResponse | null>(null);
  const [totalTokens, setTotalTokens] = useState(0);
  const [totalPoints, setTotalPoints] = useState(0);

  const formatInt = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 0 }).format(n);
  const formatPoints = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 4 }).format(n);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) {
      toast.error(g.topicRequired);
      return;
    }
    setBusy(true);
    try {
      const payload: GenerateQuestionsPayload = {
        topic: topic.trim(),
        count,
        language,
        ...(type !== "ANY" ? { type: type as QuestionType } : {}),
        ...(tagIds.length ? { tagIds } : {}),
      };
      const { data } = await api.post<GenerateQuestionsResponse>(
        "/admin/questions/ai-generate",
        payload,
      );
      setResult(data);
      setTotalTokens((prev) => prev + (data.usage?.totalTokens || 0));
      setTotalPoints((prev) => prev + (data.usage?.points || 0));
      toast.success(g.resultHeading(data.questions.length));
    } catch (error) {
      toast.error(wizardError(error, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <WizardBanners
        status={status.data}
        statusLoading={status.loading}
        statusError={status.error}
        onRetryStatus={status.reload}
        totalTokens={totalTokens}
        totalPoints={totalPoints}
      />

      <form onSubmit={handleGenerate} className={`${panelClass} space-y-5`}>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{g.heading}</h2>
          <p className="text-sm text-muted-foreground">{g.description}</p>
        </div>

        <fieldset disabled={busy} className="space-y-5">
          <TextField
            id={`${id}-topic`}
            label={g.topicLabel}
            required
            maxLength={300}
            placeholder={g.topicPlaceholder}
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1">
              <TextField
                id={`${id}-count`}
                label={g.countLabel}
                type="number"
                min={1}
                max={15}
                required
                value={count}
                onChange={(e) =>
                  setCount(clampInt(e.target.value, 1, 15, count))
                }
              />
              <p className="text-xs text-muted-foreground">{g.countHint}</p>
            </div>

            <EnterpriseSelect
              label={g.typeLabel}
              value={type}
              onValueChange={setType}
              options={[
                { value: "ANY", label: g.anyType },
                ...QUESTION_TYPES.map((value) => ({
                  value,
                  label: t.assessments.questionTypes[value],
                })),
              ]}
            />

            <EnterpriseSelect
              label={g.languageLabel}
              value={language}
              onValueChange={(next) => setLanguage(next as AiWizardLanguage)}
              options={languageOptions(t.common.multiLang)}
            />
          </div>

          <OptionsState resource={tags}>
            <MultiPicker
              label={g.tagsLabel}
              disabled={busy}
              value={tagIds}
              onChange={setTagIds}
              options={tags.data.map((tag) => ({
                value: tag.id,
                label: resolveMultiLang(tag.nameI18n, locale),
              }))}
            />
          </OptionsState>
        </fieldset>

        <div className="flex justify-end border-t pt-4">
          <Button type="submit" disabled={!configured || busy}>
            {busy ? (
              <Spinner />
            ) : (
              <Sparkles aria-hidden="true" className="size-4" />
            )}
            {busy ? g.generating : g.generateButton}
          </Button>
        </div>
      </form>

      {result ? (
        <section className={`${panelClass} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h3 className="text-base font-semibold">
                {g.resultHeading(result.questions.length)}
              </h3>
              <p className="text-xs text-muted-foreground">{g.savedNotice}</p>
            </div>
            {result.usage ? (
              <Badge variant="outline" className="tabular-nums">
                {g.usageNotice(
                  formatInt(result.usage.totalTokens),
                  formatPoints(result.usage.points),
                )}
              </Badge>
            ) : null}
          </div>

          <ul className="space-y-3">
            {result.questions.map((question, index) => (
              <li
                key={question.id}
                className="space-y-3 rounded-xl border bg-muted/30 p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">#{index + 1}</Badge>
                  <Badge variant="outline">
                    {t.assessments.questionTypes[question.type]}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {t.common.multiLang[question.language]}
                  </span>
                </div>
                <p className="font-medium">{question.prompt}</p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {question.options.map((opt, optIdx) => {
                    const correct = question.correctIndices.includes(optIdx);
                    const letter = String.fromCharCode(65 + optIdx);
                    return (
                      <li
                        key={optIdx}
                        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                          correct
                            ? "border-success/40 bg-success-soft text-success"
                            : "bg-card text-foreground"
                        }`}
                      >
                        <span className="font-semibold">{letter}.</span>
                        <span className="flex-1">{opt}</span>
                        {correct ? (
                          <Check
                            aria-hidden="true"
                            className="size-4 shrink-0"
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {question.explanation ? (
                  <p className="text-xs text-muted-foreground">
                    {question.explanation}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
