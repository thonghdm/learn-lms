"use client";

import { useEffect } from "react";
import { SessionProvider, useSession } from "next-auth/react";
import {
  AUTH_LOGOUT_STORAGE_KEY,
  handleUnauthorizedResponse,
  performSignOut,
  syncSessionAccessToken,
} from "@/lib/auth-client";
import { PersonalityInvitation } from "./personality-invitation";

function SessionLifecycleSync() {
  const { data: session, status } = useSession();

  useEffect(() => {
    if (status === "loading") return;
    const token =
      status === "authenticated" && !session?.error
        ? (session?.accessToken ?? null)
        : null;
    syncSessionAccessToken(token);

    if (status === "authenticated") {
      const expired =
        session?.error === "TokenExpired" ||
        (typeof session?.accessTokenExpires === "number" &&
          Date.now() >= session.accessTokenExpires);
      if (expired) {
        void handleUnauthorizedResponse();
      }
    }
  }, [session?.accessToken, session?.accessTokenExpires, session?.error, status]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== AUTH_LOGOUT_STORAGE_KEY || !event.newValue) return;
      if (status === "authenticated") {
        void performSignOut({
          callbackUrl: "/auth/signin",
          broadcast: false,
          revokeRemote: false,
        });
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [status]);

  return null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <SessionLifecycleSync />
      {children}
      <PersonalityInvitation />
    </SessionProvider>
  );
}
