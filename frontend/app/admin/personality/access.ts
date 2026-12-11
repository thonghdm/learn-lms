"use client";

import { createContext, useContext } from "react";

export type PersonalityAdminAccess = Partial<
  Record<
    | "questions"
    | "createQuestion"
    | "editQuestion"
    | "assessments"
    | "createVersion"
    | "editVersion"
    | "publish"
    | "reports"
    | "settings"
    | "editSettings",
    boolean
  >
>;
export const PersonalityAdminAccessContext =
  createContext<PersonalityAdminAccess>({});
export function usePersonalityAdminAccess() {
  return useContext(PersonalityAdminAccessContext);
}
