export const CERTIFICATE_LAYOUT_ASSET_KEYS = [
  'src',
  'imageUrl',
  'url',
] as const;

export type CertificateAssetRole = 'BACKGROUND' | 'ELEMENT_IMAGE';

export interface CertificateTemplateAssetInput {
  backgroundUrl?: string | null;
  configJson: unknown;
}

export interface CollectedTemplateAssetUrl {
  url: string;
  role: CertificateAssetRole;
}

export interface FrozenAssetHashRef {
  assetHash: string;
}

export function collectTemplateAssetUrls(
  template: CertificateTemplateAssetInput,
): CollectedTemplateAssetUrl[] {
  const urls: CollectedTemplateAssetUrl[] = [];
  if (template.backgroundUrl?.trim()) {
    urls.push({ url: template.backgroundUrl.trim(), role: 'BACKGROUND' });
  }
  const config =
    template.configJson &&
    typeof template.configJson === 'object' &&
    !Array.isArray(template.configJson)
      ? (template.configJson as Record<string, unknown>)
      : null;
  if (config && Array.isArray(config.elements)) {
    for (const el of config.elements) {
      if (!el || typeof el !== 'object') continue;
      const item = el as Record<string, unknown>;
      for (const key of CERTIFICATE_LAYOUT_ASSET_KEYS) {
        const val = item[key];
        if (typeof val === 'string' && val.trim()) {
          urls.push({ url: val.trim(), role: 'ELEMENT_IMAGE' });
        }
      }
    }
  }
  return urls;
}

export function rewriteLayoutWithFrozenAssets<T>(
  certificateId: string,
  configJson: T,
  assetMap: ReadonlyMap<string, FrozenAssetHashRef>,
): T {
  if (
    !configJson ||
    typeof configJson !== 'object' ||
    Array.isArray(configJson)
  ) {
    return configJson;
  }
  const clone = JSON.parse(JSON.stringify(configJson)) as Record<
    string,
    unknown
  >;
  if (Array.isArray(clone.elements)) {
    clone.elements = clone.elements.map((el) => {
      if (!el || typeof el !== 'object') return el;
      const item = { ...(el as Record<string, unknown>) };
      for (const key of CERTIFICATE_LAYOUT_ASSET_KEYS) {
        const val = item[key];
        if (typeof val === 'string' && assetMap.has(val.trim())) {
          const info = assetMap.get(val.trim())!;
          item[key] =
            `/learner/certificates/${certificateId}/snapshot-assets/${info.assetHash}`;
        }
      }
      return item;
    });
  }
  return clone as T;
}
