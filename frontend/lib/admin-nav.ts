import { AdminModuleKey } from "@/lib/i18n";

export interface AdminNavItemDef {
  key: AdminModuleKey;
  href: string;
  phase: number;
  implemented: boolean;
}

export const ADMIN_NAV_ITEMS: AdminNavItemDef[] = [
  { key: "dashboard", href: "/admin", phase: 0, implemented: true },
  { key: "courses", href: "/admin/courses", phase: 0, implemented: true },
  {
    key: "personality",
    href: "/admin/personality",
    phase: 0,
    implemented: true,
  },
  {
    key: "assessments",
    href: "/admin/assessments",
    phase: 4,
    implemented: true,
  },
  { key: "tags", href: "/admin/tags", phase: 2, implemented: true },
  { key: "media", href: "/admin/media", phase: 2, implemented: true },
  { key: "users", href: "/admin/users", phase: 1, implemented: true },
  { key: "org-units", href: "/admin/org-units", phase: 1, implemented: true },
  { key: "roles", href: "/admin/roles", phase: 1, implemented: true },
  { key: "settings", href: "/admin/settings", phase: 5, implemented: true },
  {
    key: "notification-settings",
    href: "/admin/notification-settings",
    phase: 5,
    implemented: true,
  },
  { key: "audit-logs", href: "/admin/audit-logs", phase: 0, implemented: true },
  {
    key: "email-logs",
    href: "/admin/email-logs",
    phase: 6,
    implemented: true,
  },
  {
    key: "certificates",
    href: "/admin/certificates",
    phase: 5,
    implemented: true,
  },
  {
    key: "announcements",
    href: "/admin/announcements",
    phase: 5,
    implemented: true,
  },
];
