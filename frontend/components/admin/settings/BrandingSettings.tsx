"use client";
import { useState } from "react";
import { Globe } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { SettingRow, SettingsCard } from "./SettingRow";
import { CompactMediaPicker } from "./CompactMediaPicker";
import { useLocale } from "@/lib/i18n/use-locale";
import type { SiteSettingsPayload } from "@/types/admin-settings";

export function BrandingSettings({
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
  const [unlocked, setUnlocked] = useState(false);
  return (
    <SettingsCard
      title={s.brandingCard}
      icon={Globe}
      tone="info"
      badge={form.showLogo ? s.enabled : s.disabled}
    >
      <div className="divide-y">
        <SettingRow
          label={s.siteNameLabel}
          description={s.siteNameHint}
          htmlFor="settings-site-name"
        >
          <Input
            id="settings-site-name"
            required
            maxLength={200}
            value={form.siteName}
            placeholder={s.siteNamePlaceholder}
            onChange={(event) => change({ siteName: event.target.value })}
          />
        </SettingRow>
        <SettingRow
          label={s.subdomainLabel}
          description={s.subdomainHint}
          htmlFor="settings-subdomain"
        >
          <div className="flex items-center gap-2">
            <Input
              id="settings-subdomain"
              readOnly={!unlocked}
              maxLength={100}
              placeholder={s.subdomainPlaceholder}
              value={form.companySubdomain ?? ""}
              className={!unlocked ? "bg-muted/40" : ""}
              onChange={(event) =>
                change({ companySubdomain: event.target.value })
              }
            />
            {!unlocked ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => setUnlocked(true)}
              >
                {s.changeSubdomain}
              </Button>
            ) : null}
          </div>
        </SettingRow>
        <SettingRow
          control="toggle"
          label={s.showLogoLabel}
          description={s.showLogoHint}
          htmlFor="settings-show-logo"
        >
          <Switch
            id="settings-show-logo"
            checked={form.showLogo}
            onCheckedChange={(showLogo) => change({ showLogo })}
          />
        </SettingRow>
        {(
          [
            "logoUrl",
            "defaultCourseCoverUrl",
            "defaultProgramCoverUrl",
          ] as const
        ).map((key) => {
          const label = {
            logoUrl: s.logoUrlLabel,
            defaultCourseCoverUrl: s.defaultCourseCoverLabel,
            defaultProgramCoverUrl: s.defaultProgramCoverLabel,
          }[key];
          return (
            <SettingRow
              key={key}
              label={label}
              description={key === "logoUrl" ? s.logoHint : s.coverHint}
              htmlFor={`settings-${key}`}
            >
              <CompactMediaPicker
                id={`settings-${key}`}
                label={label}
                value={form[key] ?? ""}
                uploadContext={{
                  purpose: key === "logoUrl" ? "SITE_LOGO" : "SITE_BANNER",
                }}
                logo={key === "logoUrl"}
                disabled={disabled}
                onChange={(value) => change({ [key]: value })}
              />
            </SettingRow>
          );
        })}
      </div>
    </SettingsCard>
  );
}
