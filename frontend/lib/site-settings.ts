import type {
  PublicSiteSettings,
  SiteSettings,
  SiteSettingsPayload,
} from "@/types/admin-settings";

export const DEFAULT_SITE_SETTINGS: PublicSiteSettings = {
  siteName: "Let's Learn LMS",
  companySubdomain: null,
  showLogo: true,
  showLegacyOrganizationsNav: false,
  logoUrl: null,
  defaultCourseCoverUrl: null,
  defaultProgramCoverUrl: null,
  mbtiEnabled: true,
  myCoursesDefaultTab: "PROGRAMS",
  videoIdleTimeoutSeconds: 900,
  watermarkEnabled: false,
  watermarkStyle: "DIAGONAL_TILE",
  watermarkOpacity: "MEDIUM",
  watermarkFields: ["employeeCode", "fullName", "viewDate"],
  watermarkCustomText: null,
  watermarkImageUrl: null,
};

export function resolveDefaultCover(
  coverUrl?: string | null,
  fallbackUrl?: string | null,
) {
  return coverUrl?.trim() || fallbackUrl?.trim() || null;
}

export function settingsPayload(
  data: PublicSiteSettings | SiteSettings,
): SiteSettingsPayload {
  // Whitelist editable fields; never post server metadata or certificate settings.
  return Object.fromEntries(
    Object.keys(DEFAULT_SITE_SETTINGS).map((key) => [
      key,
      data[key as keyof PublicSiteSettings] ??
        DEFAULT_SITE_SETTINGS[key as keyof PublicSiteSettings],
    ]),
  ) as unknown as SiteSettingsPayload;
}

export function validIdleTimeout(value: number) {
  return (
    Number.isInteger(value) && (value === 0 || (value >= 60 && value <= 7200))
  );
}
