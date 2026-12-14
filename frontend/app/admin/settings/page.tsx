"use client";
import { useState } from "react";
import {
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
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { enterpriseError } from "@/lib/admin-enterprise";
import { settingsPayload, validIdleTimeout } from "@/lib/site-settings";
import { useSiteSettings } from "@/lib/site-settings-context";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { SiteSettings, SiteSettingsPayload } from "@/types/admin-settings";

function SiteSettingsForm({ initial }: { initial: SiteSettings }) {
  const { t } = useLocale();
  const s = t.siteSettings;
  const { refreshSiteSettings } = useSiteSettings();
  const [baseline, setBaseline] = useState(() => settingsPayload(initial));
  const [form, setForm] = useState(baseline);
  const [idle, setIdle] = useState(String(initial.videoIdleTimeoutSeconds));
  const [saving, setSaving] = useState(false);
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
    if (!(await refreshSiteSettings(value))) toast.error(s.refreshFailed);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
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
    const payload = {
      ...form,
      siteName: form.siteName.trim(),
      videoIdleTimeoutSeconds: Number(idle),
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
    setSaving(true);
    try {
      const response = await api.patch<SiteSettings>(
        "/admin/settings",
        payload,
      );
      await accept(response.data);
      toast.success(t.common.admin.saved);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setSaving(false);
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
        }
      />
      <div className="flex items-start gap-2 rounded-xl border border-info/25 bg-info-soft p-3.5 text-sm text-info">
        <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p>{s.appliesImmediately}</p>
      </div>
      <fieldset disabled={saving} className="grid min-w-0 gap-5 lg:grid-cols-2">
        <div className="min-w-0 space-y-5">
          <BrandingSettings form={form} change={change} disabled={saving} />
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
                description={t.attendance.showLegacyNav}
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
          <ProtectionSettings form={form} change={change} disabled={saving} />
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
          setSaving(true);
          try {
            const response = await api.post<SiteSettings>(
              "/admin/settings/reset-defaults",
            );
            await accept(response.data);
            toast.success(s.resetSuccess);
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          } finally {
            setSaving(false);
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
        />
      ) : null}
    </EnterpriseState>
  );
}
