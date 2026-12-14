export function safeCallbackUrl(search: string, origin: string): string | null {
  const target = new URLSearchParams(search).get("callbackUrl");
  if (!target) return null;
  try {
    const url = new URL(target, origin);
    if (url.origin !== origin || url.pathname.startsWith("/auth/")) {
      return null;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

export function callbackDestination(search: string, origin: string): string {
  return safeCallbackUrl(search, origin) ?? "/dashboard";
}

export function buildAuthHref(
  basePath: "/auth/signin" | "/auth/signup",
  callbackUrl?: string | null,
): string {
  if (!callbackUrl) return basePath;
  return `${basePath}?callbackUrl=${encodeURIComponent(callbackUrl)}`;
}
