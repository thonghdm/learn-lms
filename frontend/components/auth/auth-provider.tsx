"use client";

import { SessionProvider } from "next-auth/react";
import { PersonalityInvitation } from "./personality-invitation";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return <SessionProvider>{children}<PersonalityInvitation /></SessionProvider>;
}
