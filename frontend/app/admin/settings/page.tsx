"use client";
import { useState } from "react";
import { isAxiosError } from "axios";
import {
  AlertTriangle,
  Info,
  PlayCircle,
  RotateCcw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { BrandingSettings } from "@/components/admin/settings/BrandingSettings";
import { ProtectionSettings } from "@/components/admin/settings/ProtectionSettings";
import {
  SettingRow,
  SettingsCard,
  SettingsSegments,
} from "@/components/admin/settings/SettingRow";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { classifyApiError } from "@/lib/api-error";
import { enterpriseError } from "@/lib/admin-enterprise";
import { settingsPayload, validIdleTimeout } from "@/lib/site-settings";
import { useSiteSettings } from "@/lib/site-settings-context";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { SiteSettings, SiteSettingsPayload } from "@/types/admin-settings";

function SiteSettingsForm({
  initial,
  onReload,
}: {
  initial: SiteSettings;
  onReload: () => void;
}) {
  const { t } = useLocale();
  const s = t.siteSettings;
  const { refreshSiteSettings } = useSiteSettings();
  const canUpdate = initial.capabilities?.update !== false;
  const [version, setVersion] = useState(initial.updatedAt);
  const [conflict, setConflict] = useState(false);
  const [baseline, setBaseline] = useState(() => settingsPayload(initial));
  const [form, setForm] = useState(baseline);
  const [idle, setIdle] = useState(String(initial.videoIdleTimeoutSeconds));
  const [resetOpen, setResetOpen] = useState(false);
  const change = (patch: Partial<SiteSettingsPayload>) =>
    setForm((previous) => ({ ...previous, ...patch }));
  const dirty =
    JSON.stringify({ ...form, videoIdleTimeoutSeconds: idle }) !==
    JSON.stringify({
      ...baseline,
      videoIdleTimeoutSeconds: String(baseline.videoIdleTimeoutSeconds),
    });
  const accept = async (data: SiteSettings) => {
    const value = settingsPayload(data);
    setForm(value);
    setBaseline(value);
    setIdle(String(value.videoIdleTimeoutSeconds));
    setVersion(data.updatedAt);
    setConflict(false);
    if (!(await refreshSiteSettings(value))) toast.error(s.refreshFailed);
  };
  const mutationError = (error: unknown) => {
    if (isAxiosError(error) && error.response?.status === 409) {
      setConflict(true);
      toast.error(s.conflictReload);
      return;
    }
    const { kind } = classifyApiError(error);
    if (kind === "timeout" || kind === "network") {
      toast.error(t.common.loading.ambiguousOutcome);
      return;
    }
    toast.error(enterpriseError(error, t));
  };
  const saveMutation = useSafeMutation(
    async (payload: SiteSettingsPayload) => {
      const response = await api.patch<SiteSettings>(
        "/admin/settings",
        payload,
      );
      await accept(response.data);
      toast.success(t.common.admin.saved);
    },
  );
  const resetMutation = useSafeMutation(async () => {
    const response = await api.post<SiteSettings>(
      "/admin/settings/reset-defaults",
      { expectedUpdatedAt: version },
    );
    await accept(response.data);
    toast.success(s.resetSuccess);
  });
  const saving = saveMutation.pending || resetMutation.pending;
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canUpdate || saving) return;
    if (!form.siteName.trim()) {
      toast.error(t.common.admin.required);
      return;
    }
    if (!idle.trim() || !validIdleTimeout(Number(idle))) {
      toast.error(s.invalidIdle);
      return;
    }
    const urls = [
      form.logoUrl,
      form.defaultCourseCoverUrl,
      form.defaultProgramCoverUrl,
      form.watermarkImageUrl,
    ];
    if (urls.some((url) => url?.trim() && !IMAGE_URL_REGEX.test(url.trim()))) {
      toast.error(t.courses.modal.validation.imageUrlInvalid);
      return;
    }
    const trimmedCustomText = form.watermarkCustomText?.trim() || null;
    const trimmedWatermarkImage = form.watermarkImageUrl?.trim() || null;
    if (form.watermarkEnabled) {
      if (form.watermarkStyle === "IMAGE" && !trimmedWatermarkImage) {
        toast.error(s.watermarkImageRequired);
        return;
      }
      const hasTextField = form.watermarkFields.some(
        (field) => field !== "image",
      );
      if (!trimmedWatermarkImage && !trimmedCustomText && !hasTextField) {
        toast.error(s.watermarkContentRequired);
        return;
      }
    }
    const payload: SiteSettingsPayload = {
      ...form,
      siteName: form.siteName.trim(),
      videoIdleTimeoutSeconds: Number(idle),
      expectedUpdatedAt: version,
    };
    for (const key of [
      "companySubdomain",
      "logoUrl",
      "defaultCourseCoverUrl",
      "defaultProgramCoverUrl",
      "watermarkCustomText",
      "watermarkImageUrl",
    ] as const)
      payload[key] = payload[key]?.trim() || null;
    try {
      await saveMutation.run(payload);
    } catch (error) {
      mutationError(error);
    }
  };
  const timeout = Number(idle);
  const idleBadge =
    timeout === 0
      ? s.disabled
      : validIdleTimeout(timeout)
        ? s.minutes(Math.round(timeout / 6) / 10)
        : s.invalidIdle;
  return (
    <form noValidate onSubmit={save} className="space-y-5">
      <AdminPageHeader
        title={s.title}
        description={s.description}
        action={
          canUpdate ? (
            <div className="flex flex-wrap items-center gap-2">
              {dirty ? <Badge variant="warning">{s.unsaved}</Badge> : null}
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setResetOpen(true)}
              >
                <RotateCcw aria-hidden />
                {s.resetDefaults}
              </Button>
              <Button type="submit" disabled={saving || !dirty}>
                {saving ? <Spinner /> : <Save aria-hidden />}
                {saving ? t.common.admin.saving : s.saveButton}
              </Button>
            </div>
          ) : null
        }
      />
      {!canUpdate ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft p-3.5 text-sm text-warning"
        >
          <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
          <p>{s.readOnlyNotice}</p>
        </div>
      ) : null}
      {conflict ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive-soft p-3.5 text-sm text-destructive"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            <p>{s.conflictReload}</p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={onReload}>
            {s.reloadAction}
          </Button>
        </div>
      ) : null}
      <div className="flex items-start gap-2 rounded-xl border border-info/25 bg-info-soft p-3.5 text-sm text-info">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p>{s.appliesImmediately}</p>
      </div>
      <fieldset
        disabled={saving || !canUpdate}
        className="grid min-w-0 gap-5 lg:grid-cols-2"
      >
        <div className="min-w-0 space-y-5">
          <BrandingSettings
            form={form}
            change={change}
            disabled={saving || !canUpdate}
          />
          <SettingsCard
            title={s.videoCard}
            icon={PlayCircle}
            tone="warning"
            badge={
              timeout > 0 && validIdleTimeout(timeout) ? idleBadge : undefined
            }
          >
            <SettingRow
              label={s.idleTimeoutLabel}
              description={s.idleTimeoutHint}
              htmlFor="settings-idle"
            >
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <Input
                  id="settings-idle"
                  type="number"
                  min={0}
                  max={7200}
                  step={1}
                  value={idle}
                  onChange={(event) => setIdle(event.target.value)}
                  className="w-24"
                />
                <span className="text-xs text-muted-foreground">
                  {s.seconds}
                </span>
                <Badge variant={timeout === 0 ? "secondary" : "warning"}>
                  {timeout === 0 ? s.disabled : idleBadge}
                </Badge>
              </div>
            </SettingRow>
          </SettingsCard>
        </div>
        <div className="min-w-0 space-y-5">
          <SettingsCard
            title={s.featuresCard}
            icon={SlidersHorizontal}
            tone="success"
            badge={form.mbtiEnabled ? s.enabled : s.disabled}
          >
            <div className="divide-y">
              <SettingRow
                control="toggle"
                label={t.attendance.showLegacyNav}
                description={s.showLegacyNavHint}
                htmlFor="settings-legacy-nav"
              >
                <Switch
                  id="settings-legacy-nav"
                  checked={form.showLegacyOrganizationsNav}
                  onCheckedChange={(showLegacyOrganizationsNav) =>
                    change({ showLegacyOrganizationsNav })
                  }
                />
              </SettingRow>
              <SettingRow
                control="toggle"
                label={s.mbtiEnabledLabel}
                description={s.mbtiEnabledHint}
                htmlFor="settings-mbti"
              >
                <Switch
                  id="settings-mbti"
                  checked={form.mbtiEnabled}
                  onCheckedChange={(mbtiEnabled) => change({ mbtiEnabled })}
                />
              </SettingRow>
              <div className="space-y-2 pt-4">
                <p className="text-sm font-medium">{s.defaultTabLabel}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {s.defaultTabHint}
                </p>
                <SettingsSegments
                  label={s.defaultTabLabel}
                  value={form.myCoursesDefaultTab}
                  options={[
                    { value: "PROGRAMS", label: s.programs },
                    { value: "COURSES", label: s.courses },
                  ]}
                  onChange={(myCoursesDefaultTab) =>
                    change({ myCoursesDefaultTab })
                  }
                />
              </div>
            </div>
          </SettingsCard>
          <ProtectionSettings
            form={form}
            change={change}
            disabled={saving || !canUpdate}
          />
        </div>
      </fieldset>
      <ConfirmActionDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title={s.resetConfirmTitle}
        description={s.resetConfirmDescription}
        destructive
        confirmLabel={s.resetDefaults}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!canUpdate) return;
          try {
            await resetMutation.run();
          } catch (error) {
            mutationError(error);
            throw error;
          }
        }}
      />
    </form>
  );
}

export default function AdminSiteSettingsPage() {
  const resource = useAdminResource<SiteSettings>("/admin/settings");
  return (
    <EnterpriseState
      skeletonVariant="form"
      loading={resource.loading && !resource.data}
      error={resource.error}
      retry={resource.reload}
    >
      {resource.data ? (
        <SiteSettingsForm
          key={resource.data.updatedAt}
          initial={resource.data}
          onReload={resource.reloadFresh}
        />
      ) : null}
    </EnterpriseState>
  );
}
