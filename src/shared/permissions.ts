// Who may do what (brief 4.2). One map, used by the API middleware on the
// server and by the dashboard to decide which menus and buttons to show.
// The server check is the one that counts; the UI only hides what would fail.
import type { Role } from "./constants";

export const PERMISSIONS = {
  /** Dashboard home, adverts, dealers, photos, renew, the expired bin, permanent delete. */
  "adverts.manage": ["owner", "staff"],
  "dealers.manage": ["owner", "staff"],
  /** Reports: staff see the basic set, the owner sees everything. */
  "reports.basic": ["owner", "staff"],
  "reports.full": ["owner"],
  /** Add, deactivate and change the role of dashboard users. */
  "users.manage": ["owner"],
  "audit.view": ["owner"],
  /** Site content and text, theme and branding, managed lists, SEO, AI chat, system settings. */
  "settings.manage": ["owner"],
  // "Add brands / models" is staff-allowed only when the owner turns it on in
  // settings, so it is checked against that setting in Phase 3/6, not here.
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
