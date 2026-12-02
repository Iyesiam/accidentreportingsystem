// The permission catalog. This file is the single source of truth: the server
// copies it into the `permissions` table when it starts, routes reference the
// constants in P, and the UI can only assign these to roles, never edit them.
//
// Who may ever hold a permission is part of the catalog: `tiers` lists the
// staff levels it belongs to ("admin", "agent"); `own: true` marks the
// self-service permissions of customers, which only ever act on the holder's
// own records. A role can only be given permissions of its own tier, so the
// modules stay tied to the people who run them, whatever is changed in the UI.
const ADMIN = ["admin"];
const STAFF = ["admin", "agent"];

export const PERMISSIONS = [
  // Access control: accounts and roles (admins)
  { name: "view_users", module: "users", tiers: ADMIN, description: "View every account, staff included" },
  { name: "manage_users", module: "users", tiers: ADMIN, description: "Create, edit, suspend and delete accounts below your level, and put staff in a service" },
  { name: "view_roles", module: "roles", tiers: ADMIN, description: "View roles and the permission catalog" },
  { name: "manage_roles", module: "roles", tiers: ADMIN, description: "Create and edit roles below your level and set their permissions" },

  // Reporters: people who signed up to follow their reports (staff look them up while working one)
  { name: "view_reporters", module: "reporters", tiers: STAFF, description: "View reporters' accounts and the reports they sent" },

  // Reports: anyone sends one; each service works the reports sent to it; admins work everything
  { name: "send_reports", module: "reports", own: true, description: "Send accident reports and follow them from your account" },
  { name: "work_reports", module: "reports", tiers: STAFF, description: "Work your service's reports: acknowledge, update progress, add notes and photos, call in another service, escalate to the admins" },
  { name: "manage_reports", module: "reports", tiers: ADMIN, description: "Work every report and the admins' queue: route to services, verify, reject as false or duplicate, close" },
  { name: "view_control_center", module: "reports", tiers: STAFF, description: "Open the live control center: the map of reports in progress" },

  // The lists reports depend on
  { name: "manage_services", module: "services", tiers: ADMIN, description: "Create and edit services (police, ambulance, fire…)" },
  { name: "manage_accident_types", module: "services", tiers: ADMIN, description: "Create and edit accident types and the services each is sent to" },

  { name: "view_statistics", module: "statistics", tiers: ADMIN, description: "View the dashboards, hotspots and exports" },
  { name: "view_audit_logs", module: "system", tiers: ADMIN, description: "View the audit log" },
];

// P.MANAGE_USERS === "manage_users"
export const P = Object.freeze(Object.fromEntries(PERMISSIONS.map((p) => [p.name.toUpperCase(), p.name])));

export const PERMISSION_NAMES = new Set(PERMISSIONS.map((p) => p.name));

const OWN_PERMISSIONS = new Set(PERMISSIONS.filter((p) => p.own).map((p) => p.name));

/** Permissions that grant power over other people's data. */
export function staffPermissions(names) {
  return names.filter((name) => !OWN_PERMISSIONS.has(name));
}

export const ROLE = Object.freeze({
  SUPER_ADMIN: "super_admin",
  ADMIN: "admin",
  AGENT: "agent",
  // people with an account to follow their reports (their tier is still called "customer")
  REPORTER: "reporter",
});

// ── Tiers: who stands above whom ───────────────────────
// Every role belongs to a tier. Someone can only create, edit or act on
// accounts and roles of a lower tier, and grant roles of a lower tier:
// the super admin makes admins, admins make agents and customers.
export const TIER = Object.freeze({ SUPER: "super", ADMIN: "admin", AGENT: "agent", CUSTOMER: "customer" });
export const TIER_RANK = { [TIER.SUPER]: 3, [TIER.ADMIN]: 2, [TIER.AGENT]: 1, [TIER.CUSTOMER]: 0 };
/** Tiers a custom role may have (super and customer belong to system roles only). */
export const CUSTOM_ROLE_TIERS = [TIER.ADMIN, TIER.AGENT];

/** Whether a role of `tier` may hold this permission. */
export function permissionFitsTier(permissionName, tier) {
  const permission = PERMISSIONS.find((p) => p.name === permissionName);
  if (!permission) return false;
  if (tier === TIER.SUPER) return true;
  if (tier === TIER.CUSTOMER) return !!permission.own;
  return !permission.own && permission.tiers.includes(tier);
}

// Seeded with is_system = 1. Each permission listed here is given to the role
// once (tracked in role_default_grants); after that admins adjust roles in the
// UI and a removed default stays removed. super_admin always holds everything.
export const SYSTEM_ROLES = [
  {
    name: ROLE.SUPER_ADMIN,
    tier: TIER.SUPER,
    description: "The owner: above everyone, holds everything, invisible to other staff",
    permissions: PERMISSIONS.map((p) => p.name),
  },
  {
    name: ROLE.ADMIN,
    tier: TIER.ADMIN,
    description: "Runs the dispatch centre: services and their staff, routing, escalated reports, statistics",
    permissions: PERMISSIONS.filter((p) => p.tiers?.includes(TIER.ADMIN)).map((p) => p.name),
  },
  {
    name: ROLE.AGENT,
    tier: TIER.AGENT,
    description: "Service staff: works the reports sent to their service and escalates to the admins",
    permissions: [P.VIEW_REPORTERS, P.WORK_REPORTS, P.VIEW_CONTROL_CENTER],
  },
  {
    name: ROLE.REPORTER,
    tier: TIER.CUSTOMER,
    description: "Reporter: signed up to send reports and follow them",
    permissions: [P.SEND_REPORTS],
  },
];

// Every system role's defaults must fit its tier; a mistake here fails at startup
for (const role of SYSTEM_ROLES) {
  const misfit = role.permissions.filter((name) => !permissionFitsTier(name, role.tier));
  if (misfit.length) throw new Error(`System role ${role.name} lists permissions outside its tier: ${misfit.join(", ")}`);
}
