import type { Tier } from "./types";

// The permission names this app checks. The full catalog lives in
// backend/src/config/permissions.js; a name used here must exist there.
export const P = {
  VIEW_USERS: "view_users",
  MANAGE_USERS: "manage_users",
  VIEW_ROLES: "view_roles",
  MANAGE_ROLES: "manage_roles",
  VIEW_REPORTERS: "view_reporters",
  SEND_REPORTS: "send_reports",
  WORK_REPORTS: "work_reports",
  MANAGE_REPORTS: "manage_reports",
  VIEW_CONTROL_CENTER: "view_control_center",
  MANAGE_SERVICES: "manage_services",
  MANAGE_ACCIDENT_TYPES: "manage_accident_types",
  VIEW_STATISTICS: "view_statistics",
  VIEW_AUDIT_LOGS: "view_audit_logs",
} as const;

// ── Tiers: who stands above whom (mirrors TIER in backend/src/config/permissions.js) ──
export const TIER_RANK: Record<Tier, number> = { super: 3, admin: 2, agent: 1, customer: 0 };
export const TIER_LABEL: Record<Tier, string> = { super: "Super admin", admin: "Admin", agent: "Agent", customer: "Reporter" };

/** The highest tier among these roles (a user with no role is a reporter). */
export function topTier(roles: { tier: Tier; isActive?: boolean }[]): Tier {
  return roles.reduce<Tier>((top, r) => (r.isActive !== false && TIER_RANK[r.tier] > TIER_RANK[top] ? r.tier : top), "customer");
}

/** Whether someone of tier `actor` may act on (or hand out) something of tier `target`: only strictly below. */
export function isBelow(target: Tier, actor: Tier): boolean {
  return TIER_RANK[target] < TIER_RANK[actor];
}

export const SUPER_ADMIN = "super_admin";

// Self-service permissions: they act only on the holder's own records.
// Must match `own: true` in backend/src/config/permissions.js.
const OWN_PERMISSIONS = new Set<string>([P.SEND_REPORTS]);

/** Whether this account is staff: it holds at least one staff permission. */
export function isStaff(user: { permissions: string[] }): boolean {
  return user.permissions.some((p) => !OWN_PERMISSIONS.has(p));
}
