"use client";
import { useId, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { panelClass } from "@/components/admin/courses/builder/BuilderUI";
import { clampInt } from "@/components/admin/courses/ai-wizard/wizard-helpers";
import { CourseCoverInput } from "@/components/admin/media/CourseCoverInput";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterpriseSelect,
  EnterpriseState,
  TextField,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import { WatermarkPreview } from "@/components/admin/settings/WatermarkPreview";
import { useAdminResource } from "@/hooks/useAdminResource";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  WATERMARK_FIELDS,
  WATERMARK_MAX_CUSTOM_TEXT,
  WATERMARK_OPACITIES,
  WATERMARK_STYLES,
  type SiteSettings,
  type SiteSettingsPayload,
  type WatermarkField,
  type WatermarkOpacity,
  type WatermarkStyle,
} from "@/types/admin-settings";

function toFormState(data: SiteSettings): SiteSettingsPayload {
  const fields: WatermarkField[] = Array.isArray(data.watermarkFields)
    ? data.watermarkFields.filter((f): f is WatermarkField =>
        WATERMARK_FIELDS.includes(f),
      )
    : ["employeeCode", "fullName", "viewDate"];
  return {
    siteName: data.siteName ?? "",
    companySubdomain: data.companySubdomain ?? "",
    showLogo: data.showLogo,
    logoUrl: data.logoUrl ?? "",
    defaultCourseCoverUrl: data.defaultCourseCoverUrl ?? "",
    defaultProgramCoverUrl: data.defaultProgramCoverUrl ?? "",
    mbtiEnabled: data.mbtiEnabled,
    videoIdleTimeoutSeconds: data.videoIdleTimeoutSeconds ?? 900,
    watermarkEnabled: data.watermarkEnabled,
    watermarkStyle: data.watermarkStyle,
    watermarkOpacity: data.watermarkOpacity,
    watermarkFields: fields,
    watermarkCustomText: data.watermarkCustomText ?? "",
    watermarkImageUrl: data.watermarkImageUrl ?? "",
  };
}

function SiteSettingsForm({
  initial,
  onReload,
}: {
  initial: SiteSettings;
  onReload: () => void;
}) {
  const { t } = useLocale();
  const s = t.siteSettings;
  const id = useId();

  const [form, setForm] = useState<SiteSettingsPayload>(() =>
    toFormState(initial),
  );
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const toggleField = (field: WatermarkField, checked: boolean) => {
    setForm((prev) => ({
      ...prev,
      watermarkFields: checked
        ? prev.watermarkFields.includes(field)
          ? prev.watermarkFields
          : [...prev.watermarkFields, field]
        : prev.watermarkFields.filter((item) => item !== field),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.siteName.trim()) {
      toast.error(t.common.admin.required);
      return;
    }
    const urlValues = [
      form.logoUrl,
      form.defaultCourseCoverUrl,
      form.defaultProgramCoverUrl,
      form.watermarkImageUrl,
    ];
    if (
      urlValues.some((url) => url?.trim() && !IMAGE_URL_REGEX.test(url.trim()))
    ) {
      toast.error(t.courses.modal.validation.imageUrlInvalid);
      return;
    }

    const payload: SiteSettingsPayload = {
      siteName: form.siteName.trim(),
      companySubdomain: form.companySubdomain?.trim() || null,
      showLogo: form.showLogo,
      logoUrl: form.logoUrl?.trim() || null,
      defaultCourseCoverUrl: form.defaultCourseCoverUrl?.trim() || null,
      defaultProgramCoverUrl: form.defaultProgramCoverUrl?.trim() || null,
      mbtiEnabled: form.mbtiEnabled,
      videoIdleTimeoutSeconds: clampInt(
        String(form.videoIdleTimeoutSeconds),
        60,
        7200,
        900,
      ),
      watermarkEnabled: form.watermarkEnabled,
      watermarkStyle: form.watermarkStyle,
      watermarkOpacity: form.watermarkOpacity,
      watermarkFields: form.watermarkFields,
      watermarkCustomText: form.watermarkCustomText?.trim() || null,
      watermarkImageUrl: form.watermarkImageUrl?.trim() || null,
    };

    setSaving(true);
    try {
      await api.patch<SiteSettings>("/admin/settings", payload);
      toast.success(t.common.admin.saved);
      onReload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setSaving(false);
    }
  };

  const customText = form.watermarkCustomText ?? "";

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <AdminPageHeader
        eyebrow={s.eyebrow}
        title={s.title}
        description={s.description}
        action={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setResetOpen(true)}
            >
              <RotateCcw aria-hidden="true" />
              {s.resetDefaults}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Spinner /> : <Save aria-hidden="true" />}
              {saving ? t.common.admin.saving : s.saveButton}
            </Button>
          </>
        }
      />

      <fieldset disabled={saving} className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <section className={`${panelClass} space-y-5`}>
            <h2 className="text-base font-semibold">{s.brandingCard}</h2>

            <TextField
              id={`${id}-site-name`}
              label={s.siteNameLabel}
              required
              maxLength={200}
              placeholder={s.siteNamePlaceholder}
              value={form.siteName}
              onChange={(e) => setForm({ ...form, siteName: e.target.value })}
            />

            <TextField
              id={`${id}-subdomain`}
              label={s.subdomainLabel}
              maxLength={100}
              placeholder={s.subdomainPlaceholder}
              value={form.companySubdomain ?? ""}
              onChange={(e) =>
                setForm({ ...form, companySubdomain: e.target.value })
              }
            />

            <ToggleField
              id={`${id}-show-logo`}
              label={s.showLogoLabel}
              checked={form.showLogo}
              onChange={(showLogo) => setForm({ ...form, showLogo })}
            />

            <div className="space-y-2">
              <Label htmlFor={`${id}-logo-url`}>{s.logoUrlLabel}</Label>
              <CourseCoverInput
                id={`${id}-logo-url`}
                disabled={saving}
                value={form.logoUrl ?? ""}
                onValueChange={(logoUrl) => setForm({ ...form, logoUrl })}
                placeholder={t.courses.modal.fields.imageUrlPlaceholder}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${id}-course-cover`}>
                {s.defaultCourseCoverLabel}
              </Label>
              <CourseCoverInput
                id={`${id}-course-cover`}
                disabled={saving}
                value={form.defaultCourseCoverUrl ?? ""}
                onValueChange={(defaultCourseCoverUrl) =>
                  setForm({ ...form, defaultCourseCoverUrl })
                }
                placeholder={t.courses.modal.fields.imageUrlPlaceholder}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${id}-program-cover`}>
                {s.defaultProgramCoverLabel}
              </Label>
              <CourseCoverInput
                id={`${id}-program-cover`}
                disabled={saving}
                value={form.defaultProgramCoverUrl ?? ""}
                onValueChange={(defaultProgramCoverUrl) =>
                  setForm({ ...form, defaultProgramCoverUrl })
                }
                placeholder={t.courses.modal.fields.imageUrlPlaceholder}
              />
            </div>
          </section>

          <section className={`${panelClass} space-y-3`}>
            <h2 className="text-base font-semibold">{s.featuresCard}</h2>
            <ToggleField
              id={`${id}-mbti`}
              label={s.mbtiEnabledLabel}
              checked={form.mbtiEnabled}
              onChange={(mbtiEnabled) => setForm({ ...form, mbtiEnabled })}
            />
            <p className="text-xs text-muted-foreground">{s.mbtiEnabledHint}</p>
          </section>
        </div>

        <div className="space-y-6">
          <section className={`${panelClass} space-y-4`}>
            <h2 className="text-base font-semibold">{s.videoCard}</h2>
            <div className="space-y-1.5">
              <TextField
                id={`${id}-idle-timeout`}
                label={s.idleTimeoutLabel}
                type="number"
                min={60}
                max={7200}
                required
                value={form.videoIdleTimeoutSeconds}
                onChange={(e) =>
                  setForm({
                    ...form,
                    videoIdleTimeoutSeconds: clampInt(
                      e.target.value,
                      60,
                      7200,
                      form.videoIdleTimeoutSeconds,
                    ),
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                {s.idleTimeoutHint}
              </p>
            </div>
          </section>

          <section className={`${panelClass} space-y-5`}>
            <h2 className="text-base font-semibold">{s.watermarkCard}</h2>

            <ToggleField
              id={`${id}-watermark-enabled`}
              label={s.watermarkEnabledLabel}
              checked={form.watermarkEnabled}
              onChange={(watermarkEnabled) =>
                setForm({ ...form, watermarkEnabled })
              }
            />

            <EnterpriseSelect
              label={s.watermarkStyleLabel}
              value={form.watermarkStyle}
              onValueChange={(next) =>
                setForm({ ...form, watermarkStyle: next as WatermarkStyle })
              }
              options={WATERMARK_STYLES.map((value) => ({
                value,
                label: s.watermarkStyles[value],
              }))}
            />

            <div className="space-y-2">
              <p className="text-sm font-medium">{s.watermarkOpacityLabel}</p>
              <div
                role="radiogroup"
                aria-label={s.watermarkOpacityLabel}
                className="grid grid-cols-3 gap-2 rounded-xl bg-muted p-1"
              >
                {WATERMARK_OPACITIES.map((level) => {
                  const active = form.watermarkOpacity === level;
                  return (
                    <button
                      key={level}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        setForm({
                          ...form,
                          watermarkOpacity: level as WatermarkOpacity,
                        })
                      }
                      className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                        active
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {s.watermarkOpacities[level]}
                    </button>
                  );
                })}
              </div>
            </div>

            <fieldset className="space-y-2.5 rounded-xl border p-4">
              <legend className="px-1 text-sm font-medium">
                {s.watermarkFieldsLabel}
              </legend>
              <div className="grid grid-cols-2 gap-3 pt-1">
                {WATERMARK_FIELDS.map((field) => {
                  const boxId = `${id}-wm-field-${field}`;
                  return (
                    <div key={field} className="flex items-center gap-2">
                      <Checkbox
                        id={boxId}
                        checked={form.watermarkFields.includes(field)}
                        onCheckedChange={(checked) =>
                          toggleField(field, checked === true)
                        }
                      />
                      <Label
                        htmlFor={boxId}
                        className="cursor-pointer font-normal"
                      >
                        {s.watermarkFields[field]}
                      </Label>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`${id}-wm-custom`}>
                  {s.watermarkCustomTextLabel}
                </Label>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {customText.length} / {WATERMARK_MAX_CUSTOM_TEXT}
                </span>
              </div>
              <Input
                id={`${id}-wm-custom`}
                maxLength={WATERMARK_MAX_CUSTOM_TEXT}
                placeholder={s.watermarkCustomTextPlaceholder}
                value={customText}
                onChange={(e) =>
                  setForm({
                    ...form,
                    watermarkCustomText: e.target.value.slice(
                      0,
                      WATERMARK_MAX_CUSTOM_TEXT,
                    ),
                  })
                }
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`${id}-wm-image`}>
                {s.watermarkImageUrlLabel}
              </Label>
              <CourseCoverInput
                id={`${id}-wm-image`}
                disabled={saving}
                value={form.watermarkImageUrl ?? ""}
                onValueChange={(watermarkImageUrl) =>
                  setForm({ ...form, watermarkImageUrl })
                }
                placeholder={t.courses.modal.fields.imageUrlPlaceholder}
              />
            </div>

            <WatermarkPreview
              enabled={form.watermarkEnabled}
              style={form.watermarkStyle}
              opacity={form.watermarkOpacity}
              fields={form.watermarkFields}
              customText={customText}
              imageUrl={form.watermarkImageUrl ?? ""}
            />
          </section>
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
          try {
            await api.post<SiteSettings>("/admin/settings/reset-defaults");
            toast.success(s.resetSuccess);
            onReload();
          } catch (error) {
            toast.error(enterpriseError(error, t));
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
      loading={resource.loading && !resource.data}
      error={resource.error}
      retry={resource.reload}
    >
      {resource.data ? (
        <SiteSettingsForm
          key={resource.data.updatedAt}
          initial={resource.data}
          onReload={resource.reload}
        />
      ) : null}
    </EnterpriseState>
  );
}
