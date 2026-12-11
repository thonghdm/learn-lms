"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  Layers,
  RotateCcw,
  Sliders,
} from "lucide-react";
import { toast } from "sonner";
import { TableSkeleton } from "@/components/admin/admin-ui";
import {
  EnterpriseSelect,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import {
  OrgUnitTreePicker,
  type OrgUnitTreeItem,
} from "@/components/admin/shared/OrgUnitTreePicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LocalizedPersonality } from "@/lib/personality";
import { usePersonalityAdminAccess } from "../access";
import { settingsEndpoint } from "../fields";

type Settings = {
  enabled: boolean;
  inviteOnLogin: boolean;
  targetOrgUnitIds: string[];
  defaultVersionId: string | null;
  allowRetake: boolean;
  retakeAfterDays: number | null;
  remindAfterDays: number | null;
  retentionDays: number | null;
};

type Payload = {
  settings: Settings;
  units: OrgUnitTreeItem[];
  versions: { id: string; name: LocalizedPersonality; number: number }[];
};

const NONE_VERSION = "__NONE__";

export default function PersonalitySettingsPage() {
  const { t, locale } = useLocale();
  const s = t.personality;
  const ui = s.adminUi.settings;
  const access = usePersonalityAdminAccess();

  const resource = useAdminResource<Payload>(settingsEndpoint);
  const [draft, setDraft] = useState<Settings>();
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const data = resource.data;
  const value = draft ?? data?.settings;
  const disabled = saving || !access.editSettings;

  function updateField(patch: Partial<Settings>) {
    if (!value) return;
    setSaveError(null);
    setDirty(true);
    setDraft({ ...value, ...patch });
  }

  function handleReset() {
    setSaveError(null);
    setDirty(false);
    setDraft(undefined);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!value) return;
    const payload: Settings = {
      enabled: value.enabled,
      inviteOnLogin: value.inviteOnLogin,
      targetOrgUnitIds: value.targetOrgUnitIds,
      defaultVersionId: value.defaultVersionId,
      allowRetake: value.allowRetake,
      retakeAfterDays: value.retakeAfterDays,
      remindAfterDays: value.remindAfterDays,
      retentionDays: value.retentionDays,
    };
    setSaving(true);
    setSaveError(null);
    try {
      await api.put(settingsEndpoint, payload);
      setDraft(payload);
      setDirty(false);
      toast.success(ui.savedToast);
      resource.reload();
    } catch (err) {
      setSaveError(enterpriseError(err, t));
    } finally {
      setSaving(false);
    }
  }

  const switches = [
    { key: "enabled", label: s.enabled, hint: ui.enabledHint },
    { key: "inviteOnLogin", label: s.invite, hint: ui.inviteHint },
    { key: "allowRetake", label: s.allowRetake, hint: ui.allowRetakeHint },
  ] as const;

  const durations = [
    {
      key: "retakeAfterDays",
      label: s.retakeDays,
      hint: ui.retakeDaysHint,
      min: 0,
    },
    {
      key: "remindAfterDays",
      label: s.remindDays,
      hint: ui.remindDaysHint,
      min: 1,
    },
    {
      key: "retentionDays",
      label: s.retentionDays,
      hint: ui.retentionDaysHint,
      min: 1,
    },
  ] as const;

  return (
    <section className="max-w-4xl space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {s.settings}
          </h2>
          <p className="text-sm text-muted-foreground">{ui.subtitle}</p>
        </div>
        {dirty ? (
          <Badge
            variant="outline"
            className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300"
          >
            {ui.unsavedChanges}
          </Badge>
        ) : null}
      </div>

      {resource.loading && !data ? (
        <TableSkeleton label={s.loading} columns={3} rows={4} />
      ) : resource.error && !data ? (
        <ErrorState
          title={t.common.admin.errorTitle}
          message={s.error}
          retryLabel={s.retry}
          onRetry={resource.reload}
        />
      ) : data && value ? (
        <form className="space-y-5" onSubmit={handleSubmit}>
          {saveError ? <FormAlert message={saveError} /> : null}

          {/* Card 1: Module & Invitation Switches */}
          <div className="space-y-4 rounded-xl border bg-card p-5 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40 text-primary">
                <Sliders aria-hidden="true" className="size-4" />
              </div>
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  {ui.moduleSectionTitle}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {ui.moduleSectionDescription}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {switches.map(({ key, label, hint }) => (
                <div key={key} className="space-y-1">
                  <ToggleField
                    id={`personality-setting-${key}`}
                    label={label}
                    checked={value[key]}
                    disabled={disabled}
                    onChange={(checked) => updateField({ [key]: checked })}
                  />
                  <p className="px-1 text-xs text-muted-foreground">{hint}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Card 2: Default Version & Target Units */}
          <div className="space-y-4 rounded-xl border bg-card p-5 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40 text-primary">
                <Layers aria-hidden="true" className="size-4" />
              </div>
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  {ui.rolloutSectionTitle}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {ui.rolloutSectionDescription}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="personality-default-version">
                {s.defaultVersion}
              </Label>
              <EnterpriseSelect
                id="personality-default-version"
                disabled={disabled}
                placeholder={ui.defaultVersionPlaceholder}
                value={value.defaultVersionId ?? NONE_VERSION}
                onValueChange={(next) =>
                  updateField({
                    defaultVersionId: next === NONE_VERSION ? null : next,
                  })
                }
                options={[
                  { value: NONE_VERSION, label: ui.noDefaultVersionOption },
                  ...data.versions.map((version) => ({
                    value: version.id,
                    label: `${version.name[locale]} · v${version.number}`,
                  })),
                ]}
              />
              {data.versions.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                  <span>{ui.noPublishedVersionsHint}</span>
                  {access.assessments ? (
                    <Button
                      asChild
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-xs"
                    >
                      <Link href="/admin/personality/assessments">
                        <span>{s.assessments}</span>
                        <ArrowRight aria-hidden="true" className="size-3" />
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5">
              <div>
                <Label>{s.target}</Label>
                <p className="text-xs text-muted-foreground">
                  {ui.targetUnitsHint}
                </p>
              </div>

              <OrgUnitTreePicker
                key={data.units.map((u) => u.id).join(",")}
                units={data.units}
                selectedIds={value.targetOrgUnitIds}
                onChange={(targetOrgUnitIds) =>
                  updateField({ targetOrgUnitIds })
                }
                disabled={disabled}
                showMembers
                searchPlaceholder={ui.searchUnits}
                emptySelectionLabel={ui.allUnitsSelected}
                clearLabel={ui.clearUnits}
                memberLabels={{
                  noMembers: ui.noMembers,
                  moreMembers: ui.moreMembers,
                  collapseMembers: ui.collapseMembers,
                }}
              />
            </div>
          </div>

          {/* Card 3: Cadence & Retention */}
          <div className="space-y-4 rounded-xl border bg-card p-5 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40 text-primary">
                <Clock aria-hidden="true" className="size-4" />
              </div>
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  {ui.scheduleSectionTitle}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {ui.scheduleSectionDescription}
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {durations.map(({ key, label, hint, min }) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`personality-duration-${key}`}>{label}</Label>
                  <Input
                    id={`personality-duration-${key}`}
                    type="number"
                    min={min}
                    max={3650}
                    disabled={disabled}
                    placeholder={ui.daysPlaceholder}
                    value={value[key] ?? ""}
                    onChange={(e) =>
                      updateField({
                        [key]: e.target.value ? e.target.valueAsNumber : null,
                      })
                    }
                  />
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {hint}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Save Footer */}
          {access.editSettings ? (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
              {dirty ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  onClick={handleReset}
                >
                  <RotateCcw aria-hidden="true" className="size-4" />
                  <span>{ui.resetChanges}</span>
                </Button>
              ) : null}
              <Button type="submit" disabled={saving}>
                {saving ? <Spinner /> : null}
                <span>{saving ? s.saving : s.save}</span>
              </Button>
            </div>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}
