import { getSession, signOut } from "next-auth/react";
import { buildAuthHref, safeCallbackUrl } from "./callback-url";
import { clearTeamNavScopeCache } from "./team-center";

export const AUTH_LOGOUT_STORAGE_KEY = "lets-learn:auth-logout-at";

let syncedToken: string | null = null;
let sessionSynced = false;
let inFlightSessionPromise: Promise<string | null> | null = null;
let activeSignOutPromise: Promise<void> | null = null;

export function syncSessionAccessToken(token: string | null): void {
  syncedToken = token || null;
  sessionSynced = true;
}

export function hasActiveAuthSession(): boolean {
  return Boolean(syncedToken);
}

export async function resolveAccessToken(): Promise<string | null> {
  if (sessionSynced) {
    return syncedToken;
  }
  if (!inFlightSessionPromise) {
    inFlightSessionPromise = getSession()
      .then((session) => {
        const token = session?.accessToken || null;
        if (!sessionSynced) {
          syncedToken = token;
          sessionSynced = true;
        }
        return syncedToken;
      })
      .finally(() => {
        inFlightSessionPromise = null;
      });
  }
  return inFlightSessionPromise;
}

export function clearClientAuthState(broadcast = true): void {
  syncedToken = null;
  clearTeamNavScopeCache();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("authToken");
      if (broadcast) {
        window.localStorage.setItem(
          AUTH_LOGOUT_STORAGE_KEY,
          Date.now().toString(),
        );
      }
    } catch {
      return;
    }
  }
}

export function performSignOut(options?: {
  callbackUrl?: string;
  broadcast?: boolean;
}): Promise<void> {
  if (activeSignOutPromise) {
    return activeSignOutPromise;
  }
  clearClientAuthState(options?.broadcast ?? true);
  activeSignOutPromise = signOut({
    callbackUrl: options?.callbackUrl ?? "/auth/signin",
    redirect: true,
  })
    .then(() => undefined)
    .finally(() => {
      activeSignOutPromise = null;
    });
  return activeSignOutPromise;
}

export function handleUnauthorizedResponse(): Promise<void> | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  if (window.location.pathname.startsWith("/auth/")) {
    return undefined;
  }
  if (!hasActiveAuthSession()) {
    return undefined;
  }
  const rawSearch = window.location.search;
  const current = `${window.location.pathname}${rawSearch}${window.location.hash}`;
  const validCallback =
    safeCallbackUrl(
      `?callbackUrl=${encodeURIComponent(current)}`,
      window.location.origin,
    ) ?? undefined;
  return performSignOut({
    callbackUrl: buildAuthHref("/auth/signin", validCallback),
  });
}
