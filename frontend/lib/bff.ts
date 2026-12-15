export const INTERNAL_API_KEY_HEADER = "x-internal-api-key";
export const DEV_INTERNAL_API_KEY =
  "development-only-internal-api-key-change-before-deploying";

const INSECURE_INTERNAL_KEYS = new Set([
  DEV_INTERNAL_API_KEY,
  "change-me-in-production",
  "replace-with-your-own-random-secret",
  "your-secret-here-replace-in-production",
  "development-only-change-before-deploying",
]);

export const ALLOWED_BFF_PREFIXES = new Set([
  "auth",
  "courses",
  "lessons",
  "enrollments",
  "progress",
  "users",
  "profile",
  "admin",
  "learner",
  "organizations",
  "team-center",
  "personality",
  "ai",
  "site-settings",
  "media",
  "health",
]);

export function getBackendInternalUrl(): string {
  return (
    process.env.BACKEND_INTERNAL_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:3001"
  ).replace(/\/$/, "");
}

export function getInternalApiKey(): string {
  const key = process.env.INTERNAL_API_KEY?.trim();
  if (process.env.NODE_ENV === "production") {
    if (
      !key ||
      Buffer.byteLength(key, "utf8") < 32 ||
      INSECURE_INTERNAL_KEYS.has(key)
    ) {
      throw new Error(
        "INTERNAL_API_KEY must be a unique random secret of at least 32 bytes in production",
      );
    }
    const nextAuthSecret = process.env.NEXTAUTH_SECRET?.trim();
    const jwtSecret = process.env.JWT_SECRET?.trim();
    if (
      (nextAuthSecret && key === nextAuthSecret) ||
      (jwtSecret && key === jwtSecret)
    ) {
      throw new Error(
        "INTERNAL_API_KEY must be independent from NEXTAUTH_SECRET and JWT_SECRET in production",
      );
    }
    return key;
  }
  return key || DEV_INTERNAL_API_KEY;
}

export function validateBffPath(segments: string[]): string | null {
  if (!segments.length) return null;
  if (!ALLOWED_BFF_PREFIXES.has(segments[0])) return null;
  for (const segment of segments) {
    if (!segment || segment === "." || segment === "..") return null;
    if (
      segment.includes("/") ||
      segment.includes("\\") ||
      segment.includes("\0") ||
      segment.includes(":")
    ) {
      return null;
    }
    const lower = segment.toLowerCase();
    if (
      lower.includes("%2e") ||
      lower.includes("%2f") ||
      lower.includes("%5c")
    ) {
      return null;
    }
  }
  return `/${segments.join("/")}`;
}

export function isSameOriginMutation(
  request: Request,
  expectedOrigin: string,
): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") {
    return false;
  }
  const origin = request.headers.get("origin");
  if (origin) {
    return origin === expectedOrigin;
  }
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === expectedOrigin;
    } catch {
      return false;
    }
  }
  return fetchSite === "same-origin";
}

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

const MEDIA_REDIRECT_PATTERNS = [
  /^\/media\/assets\/[^/]+$/,
  /^\/admin\/courses\/[^/]+\/homework\/assignments\/[^/]+\/attachments\/[^/]+\/file$/,
  /^\/admin\/courses\/[^/]+\/homework\/submissions\/[^/]+\/file$/,
  /^\/courses\/[^/]+\/homework\/(?:attempts|submissions|attachments)\/[^/]+\/file$/,
];

export function isRedirectStatus(status: number): boolean {
  return REDIRECT_STATUS_CODES.has(status);
}

export function isMediaRedirectPath(validatedPath: string): boolean {
  return MEDIA_REDIRECT_PATTERNS.some((pattern) => pattern.test(validatedPath));
}

export function getAllowedMediaStorageRedirect(
  env: NodeJS.ProcessEnv = process.env,
): { origin: string; bucketPrefix: string | null } | null {
  const endpoint = env.B2_ENDPOINT?.trim();
  if (!endpoint) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    return null;
  }
  const bucketName = env.B2_BUCKET_NAME?.trim();
  const bucketPrefix = bucketName ? `/${bucketName}/` : null;
  return { origin: parsed.origin, bucketPrefix };
}

export function validateBffRedirectLocation(
  location: string | null,
  validatedPath: string,
  expectedOrigin: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (!location || !location.trim() || /[\r\n\0]/.test(location)) {
    return null;
  }
  if (
    location.startsWith("/") &&
    !location.startsWith("//") &&
    !location.startsWith("/\\")
  ) {
    return location;
  }
  let parsed: URL;
  try {
    parsed = new URL(location);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }
  if (
    (parsed.protocol === "https:" || parsed.protocol === "http:") &&
    parsed.origin === expectedOrigin
  ) {
    return location;
  }
  if (!isMediaRedirectPath(validatedPath) || parsed.protocol !== "https:") {
    return null;
  }
  const allowed = getAllowedMediaStorageRedirect(env);
  if (!allowed || parsed.origin !== allowed.origin) {
    return null;
  }
  if (allowed.bucketPrefix && !parsed.pathname.startsWith(allowed.bucketPrefix)) {
    return null;
  }
  return location;
}
