"use client";

import { cn } from "@/lib/utils";
import { useState } from "react";
import { AlertCircle, CheckCircle2, Mail, RotateCcw } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { ButtonLoading } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SelectField } from "@/components/ui/select-field";
import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError } from "@/lib/api-error";
import { useSafeMutation, useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { FormAlert } from "@/components/ui/form-alert";
import {
  check,
  control,
  Delivery,
  fieldLabel,
  moduleNames,
  modules,
  learningModes,
  Organization,
  panel,
} from "@/lib/organizations";

const deliveryVariant: Record<string, BadgeProps["variant"]> = {
  sent: "success",
  pending: "info",
  sending: "info",
  failed: "destructive",
  cancelled: "secondary",
  disabled: "secondary",
};

export function SettingsPanel({
  organization,
  deliveries,
  act,
}: {
  organization: Organization;
  deliveries: Delivery[];
  act: (path: string, body: unknown, method?: string) => Promise<unknown>;
}) {
  const [enabled, setEnabled] = useState(organization.modules);
  const [mode, setMode] = useState(organization.mode);
  const { t } = useLocale();
  const sp = t.organizationWorkspaceDetail.settingsPanel;
  const moduleLabels: Record<string, string> = {
    teams: sp.modTeams,
    assessments: sp.modAssessments,
    certifications: sp.modCertifications,
    reminders: sp.modReminders,
    reports: sp.modReports,
  };
  const localizedModes = learningModes.map((item) => ({
    value: item.value,
    label: item.value === "professional" ? sp.modeProfessional : sp.modeAcademic,
    description:
      item.value === "professional" ? sp.modeProfessionalDesc : sp.modeAcademicDesc,
  }));
  const deliveryLabels: Record<string, string> = {
    sent: sp.deliverySent,
    pending: sp.deliveryPending,
    sending: sp.deliverySending,
    failed: sp.deliveryFailed,
    cancelled: sp.deliveryCancelled,
    disabled: sp.deliveryDisabled,
  };
  const saving = useSafeMutation(async (data: FormData) =>
    act(
      "",
      {
        name: data.get("name"),
        timezone: data.get("timezone"),
        mode,
        modules: enabled,
      },
      "PATCH",
    ),
  );
  const retries = useKeyedBusy();
  const [error, setError] = useState("");

  return (
    <div className="space-y-6">
      <FormAlert message={error || null} />

      <form
        className={panel}
        aria-labelledby="settings-heading"
        onSubmit={(event) => {
          event.preventDefault();
          setError("");
          void saving
            .run(new FormData(event.currentTarget))
            .catch((failure) => setError(getLocalizedApiError(failure, t)));
        }}
      >
        <h2 id="settings-heading" className="text-lg font-semibold">
          {sp.workspaceSettings}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={fieldLabel}>
            {sp.orgName}
            <input
              disabled={saving.pending}
              className={control}
              name="name"
              required
              defaultValue={organization.name}
            />
          </label>
          <label className={fieldLabel}>
            {sp.timezone}
            <input
              disabled={saving.pending}
              className={control}
              name="timezone"
              required
              defaultValue={organization.timezone}
            />
          </label>
        </div>
        <SelectField
          disabled={saving.pending}
          label={sp.learningMode}
          className="sm:max-w-xs"
          value={mode}
          aria-describedby="mode-hint"
          onValueChange={(next) => {
            setMode(next);
            setEnabled(
              next === "professional" ? [...modules] : ["certifications"],
            );
          }}
          options={localizedModes}
        />
        <p id="mode-hint" className="-mt-2 text-sm text-muted-foreground">
          {sp.modeHint}
        </p>
        <fieldset className="space-y-3" aria-describedby="modules-hint">
          <legend className="font-semibold">{sp.modulesHeading}</legend>
          <p id="modules-hint" className="text-sm text-muted-foreground">
            {sp.modulesHint}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {modules.map((module) => (
              <label
                key={module}
                className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-surface-hover hover:shadow-control-hover motion-safe:active:scale-[0.99] has-[:checked]:border-primary/60 has-[:checked]:bg-accent/60"
              >
                <input
                  disabled={saving.pending}
                  className={check}
                  type="checkbox"
                  checked={enabled.includes(module)}
                  onChange={(e) =>
                    setEnabled(
                      e.target.checked
                        ? [...enabled, module]
                        : enabled.filter((m) => m !== module),
                    )
                  }
                />
                {moduleLabels[module] ?? moduleNames[module]}
              </label>
            ))}
          </div>
        </fieldset>
        <ButtonLoading
          loading={saving.pending}
          loadingText={t.common.loading.saving}
        >
          {sp.saveSettings}
        </ButtonLoading>
      </form>

      <section className={panel} aria-labelledby="email-heading">
        <h2 id="email-heading" className="text-lg font-semibold">
          {sp.emailDelivery}
        </h2>
        {organization.email?.configured ? (
          <Alert variant="success">
            <CheckCircle2 aria-hidden="true" />
            <AlertDescription>
              {sp.emailEnabledDesc}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="warning">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>
              {sp.emailNotConfiguredDesc}
            </AlertDescription>
          </Alert>
        )}

        {deliveries.length === 0 ? (
          <EmptyState
            size="sm"
            icon={Mail}
            title={sp.noEmailsYet}
            description={sp.noEmailsDesc}
          />
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{sp.emailLogCaption}</caption>
              <thead className="border-y bg-muted/40 text-muted-foreground">
                <tr>
                  <th
                    scope="col"
                    className="px-4 py-2.5 pl-5 font-semibold sm:pl-6"
                  >
                    {sp.colRecipient}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">
                    {t.organizationWorkspaceDetail.status}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 pr-5 text-right font-semibold sm:pr-6"
                  >
                    {sp.colAttempts}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {deliveries.map((delivery) => (
                  <tr
                    key={delivery.id}
                    className={cn(
                      "align-top",
                      delivery.emailStatus === "failed" && "interactive-row",
                    )}
                  >
                    <td className="px-4 py-3 pl-5 sm:pl-6">
                      <p className="font-medium">{delivery.recipient}</p>
                      <p className="text-muted-foreground">
                        {delivery.subject}
                      </p>
                      {delivery.lastError && (
                        <p className="mt-1 text-destructive">
                          {delivery.lastError}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          dot
                          variant={
                            deliveryVariant[delivery.emailStatus] ?? "secondary"
                          }
                          className="capitalize"
                        >
                          {deliveryLabels[delivery.emailStatus] ?? delivery.emailStatus}
                        </Badge>
                        {delivery.emailStatus === "failed" && (
                          <ButtonLoading
                            size="sm"
                            variant="outline"
                            loading={retries.isBusy(delivery.id)}
                            loadingText={t.common.loading.submitting}
                            aria-label={t.common.loading.retry}
                            onClick={() => {
                              setError("");
                              void retries
                                .runKeyed(delivery.id, () =>
                                  act(
                                    "/deliveries/" + delivery.id + "/retry",
                                    {},
                                  ),
                                )
                                .catch((failure) =>
                                  setError(getLocalizedApiError(failure, t)),
                                );
                            }}
                          >
                            <RotateCcw aria-hidden="true" />
                            {t.common.loading.retry}
                          </ButtonLoading>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 pr-5 text-right tabular-nums sm:pr-6">
                      {delivery.attempts}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
