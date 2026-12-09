"use client";
import { useSiteSettings } from "@/lib/site-settings-context";
import { useLocale } from "@/lib/i18n/use-locale";
import { WatermarkLayer } from "./WatermarkLayer";

export interface WatermarkIdentity {
  employeeCode?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  username?: string;
}

export function ContentWatermarkOverlay({
  identity,
  tone = "adaptive",
}: {
  identity?: WatermarkIdentity | null;
  tone?: "adaptive" | "on-dark";
}) {
  const { settings } = useSiteSettings();
  const { intlTag } = useLocale();
  if (!settings.watermarkEnabled) return null;
  const fields = settings.watermarkFields;
  const parts = [
    fields.includes("employeeCode") ? identity?.employeeCode : null,
    fields.includes("fullName")
      ? [identity?.firstName, identity?.lastName].filter(Boolean).join(" ") ||
        identity?.username
      : null,
    fields.includes("viewDate") ? new Date().toLocaleDateString(intlTag) : null,
    settings.watermarkCustomText,
  ].filter(Boolean);
  return (
    <WatermarkLayer
      style={settings.watermarkStyle}
      opacity={settings.watermarkOpacity}
      fields={fields}
      text={parts.join(" · ")}
      imageUrl={settings.watermarkImageUrl}
      tone={tone}
    />
  );
}
