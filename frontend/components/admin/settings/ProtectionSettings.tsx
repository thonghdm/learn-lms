"use client";
import { ShieldCheck } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { SettingRow, SettingsCard, SettingsSegments } from "./SettingRow";
import { CompactMediaPicker } from "./CompactMediaPicker";
import { WatermarkPreview } from "./WatermarkPreview";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  WATERMARK_FIELDS,
  WATERMARK_OPACITIES,
  WATERMARK_STYLES,
  WATERMARK_MAX_CUSTOM_TEXT,
  type SiteSettingsPayload,
  type WatermarkStyle,
} from "@/types/admin-settings";
import { cn } from "@/lib/utils";

export function ProtectionSettings({
  form,
  change,
  disabled,
}: {
  form: SiteSettingsPayload;
  change: (patch: Partial<SiteSettingsPayload>) => void;
  disabled: boolean;
}) {
  const { t } = useLocale();
  const s = t.siteSettings;
  const custom = form.watermarkCustomText ?? "";
  return (
    <SettingsCard
      title={s.watermarkCard}
      icon={ShieldCheck}
      tone="protection"
      badge={form.watermarkEnabled ? s.protecting : s.disabled}
    >
      <div className="space-y-4">
        <SettingRow
          control="toggle"
          label={s.watermarkEnabledLabel}
          description={s.watermarkContentHint}
          htmlFor="settings-watermark-enabled"
        >
          <Switch
            id="settings-watermark-enabled"
            checked={form.watermarkEnabled}
            onCheckedChange={(watermarkEnabled) => change({ watermarkEnabled })}
          />
        </SettingRow>
        <EnterpriseSelect
          label={s.watermarkStyleLabel}
          value={form.watermarkStyle}
          onValueChange={(value) =>
            change({ watermarkStyle: value as WatermarkStyle })
          }
          options={WATERMARK_STYLES.map((value) => ({
            value,
            label: s.watermarkStyles[value],
          }))}
          disabled={disabled}
        />
        <div className="space-y-2">
          <p className="text-sm font-medium">{s.watermarkOpacityLabel}</p>
          <SettingsSegments
            label={s.watermarkOpacityLabel}
            value={form.watermarkOpacity}
            options={WATERMARK_OPACITIES.map((value) => ({
              value,
              label: s.watermarkOpacities[value],
            }))}
            onChange={(watermarkOpacity) => change({ watermarkOpacity })}
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">
            {s.watermarkFieldsLabel}
          </legend>
          <div className="flex flex-wrap gap-2">
            {WATERMARK_FIELDS.map((field) => {
              const checked = form.watermarkFields.includes(field);
              return (
                <label
                  key={field}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs",
                    checked
                      ? "border-primary/30 bg-primary/10 text-primary"
                      : "bg-muted/30 text-muted-foreground",
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(value) =>
                      change({
                        watermarkFields:
                          value === true
                            ? [
                                ...form.watermarkFields.filter(
                                  (item) => item !== field,
                                ),
                                field,
                              ]
                            : form.watermarkFields.filter(
                                (item) => item !== field,
                              ),
                      })
                    }
                  />
                  {s.watermarkFields[field]}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="settings-custom-text">
              {s.watermarkCustomTextLabel}
            </Label>
            <span className="text-xs tabular-nums text-muted-foreground">
              {s.textCounter(custom.length, WATERMARK_MAX_CUSTOM_TEXT)}
            </span>
          </div>
          <Input
            id="settings-custom-text"
            maxLength={WATERMARK_MAX_CUSTOM_TEXT}
            placeholder={s.watermarkCustomTextPlaceholder}
            value={custom}
            onChange={(event) =>
              change({ watermarkCustomText: event.target.value })
            }
          />
        </div>
        <SettingRow
          label={s.watermarkImageUrlLabel}
          description={s.watermarkImageHint}
          htmlFor="settings-watermark-image"
        >
          <CompactMediaPicker
            id="settings-watermark-image"
            label={s.watermarkImageUrlLabel}
            uploadContext={{ purpose: "SITE_LOGO" }}
            logo
            disabled={disabled}
            value={form.watermarkImageUrl ?? ""}
            onChange={(watermarkImageUrl) =>
              change({
                watermarkImageUrl,
                watermarkFields:
                  watermarkImageUrl && !form.watermarkFields.includes("image")
                    ? [...form.watermarkFields, "image"]
                    : form.watermarkFields,
              })
            }
          />
        </SettingRow>
        <WatermarkPreview
          enabled={form.watermarkEnabled}
          style={form.watermarkStyle}
          opacity={form.watermarkOpacity}
          fields={form.watermarkFields}
          customText={custom}
          imageUrl={form.watermarkImageUrl ?? ""}
        />
      </div>
    </SettingsCard>
  );
}
