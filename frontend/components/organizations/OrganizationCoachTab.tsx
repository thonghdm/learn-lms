import { ProgressLoading } from "@/components/ui/loading";
import { Brain, Sparkles } from "lucide-react";
import { ButtonLoading } from "@/components/ui/button";
import { control, fieldLabel, panel } from "@/lib/organizations";
import type { ReadyOrganizationWorkspace } from "./useOrganizationWorkspace";

export function OrganizationCoachTab({
  t,
  coachRequest,
  coach,
  setCoach,
  api,
  showError,
}: Pick<
  ReadyOrganizationWorkspace,
  "t" | "coachRequest" | "coach" | "setCoach" | "api" | "showError"
>) {
  const copy = t.organizationWorkspaceDetail;
  return (
    <section className={panel} aria-labelledby="coach-heading">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <Sparkles aria-hidden="true" className="size-5" />
        </span>
        <div className="space-y-1">
          <h2 id="coach-heading" className="text-lg font-semibold">
            {copy.studyCoach}
          </h2>
          <p className="text-sm text-muted-foreground">
            {copy.studyCoachDescription}
          </p>
        </div>
      </div>
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void coachRequest
            .run(async () => {
              const result = await api<{ content: string }>(
                "/ai/study-coach",
                "POST",
                {
                  prompt: values.get("prompt"),
                },
              );
              setCoach(result.content);
            })
            .catch(showError);
        }}
      >
        <label className={fieldLabel}>
          {copy.studyPrompt}
          <textarea
            name="prompt"
            disabled={coachRequest.pending}
            className={control}
            rows={4}
            required
            maxLength={1200}
            placeholder={copy.studyPlaceholder}
          />
        </label>
        <ButtonLoading
          loading={coachRequest.pending}
          loadingText={t.common.loading.processing}
        >
          <Brain aria-hidden="true" />
          {copy.askCoach}
        </ButtonLoading>
        {coachRequest.pending ? (
          <ProgressLoading indeterminate label={t.common.loading.processing} />
        ) : null}
      </form>
      <div aria-live="polite">
        {coach && (
          <div className="rounded-lg border bg-muted/40 p-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {copy.coachResponse}
            </p>
            <p className="whitespace-pre-wrap text-sm leading-6">{coach}</p>
          </div>
        )}
      </div>
    </section>
  );
}
