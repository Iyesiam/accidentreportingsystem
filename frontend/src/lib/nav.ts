import type { LucideIcon } from "lucide-react";
import { ChartColumn, Contact, FileClock, KeyRound, LayoutDashboard, MapPinned, Settings, ShieldCheck, Siren, Smartphone, Tags, UserRound, UsersRound } from "lucide-react";
import { P } from "./permissions";
import type { Me } from "./types";

export type NavItem = {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Hidden from users who do not hold this permission */
  permission?: string;
  /** Hidden from users who hold none of these */
  anyPermission?: string[];
  /** Shown only when this returns true */
  show?: (user: Me) => boolean;
};

export type NavGroup = { label: string; items: NavItem[] };

// The sidebar. Reporters with an account see their own reports; staff see
// the reports queue and, by permission, the setup and admin pages. New
// modules add their items here.
export const NAVIGATION: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { name: "Home", href: "/dashboard", icon: LayoutDashboard },
      { name: "Statistics", href: "/statistics", icon: ChartColumn, permission: P.VIEW_STATISTICS },
    ],
  },
  {
    label: "My reports",
    items: [{ name: "My reports", href: "/my-reports", icon: Smartphone, permission: P.SEND_REPORTS }],
  },
  {
    label: "Emergencies",
    items: [
      { name: "Control center", href: "/control-center", icon: MapPinned, permission: P.VIEW_CONTROL_CENTER },
      { name: "Reports", href: "/reports", icon: Siren, anyPermission: [P.WORK_REPORTS, P.MANAGE_REPORTS] },
      { name: "Reporters", href: "/reporters", icon: Contact, permission: P.VIEW_REPORTERS },
    ],
  },
  {
    label: "Setup",
    items: [
      { name: "Services", href: "/services", icon: UsersRound, permission: P.MANAGE_SERVICES },
      { name: "Accident types", href: "/accident-types", icon: Tags, permission: P.MANAGE_ACCIDENT_TYPES },
    ],
  },
  {
    label: "Access control",
    items: [
      { name: "Users", href: "/users", icon: UsersRound, permission: P.VIEW_USERS },
      { name: "Roles", href: "/roles", icon: ShieldCheck, permission: P.VIEW_ROLES },
      { name: "Permissions", href: "/permissions", icon: KeyRound, permission: P.VIEW_ROLES },
      { name: "Audit log", href: "/audit", icon: FileClock, permission: P.VIEW_AUDIT_LOGS },
    ],
  },
];

// Reached from the profile menu in the top bar, not from the sidebar
export const ACCOUNT_PAGES: NavGroup = {
  label: "Account",
  items: [
    { name: "My profile", href: "/profile", icon: UserRound },
    { name: "Settings", href: "/settings", icon: Settings },
  ],
};

/** The page a path belongs to, for the top bar: the longest matching entry wins. */
export function findPage(pathname: string): { group: string; item: NavItem } | null {
  let best: { group: string; item: NavItem } | null = null;
  for (const group of [...NAVIGATION, ACCOUNT_PAGES]) {
    for (const item of group.items) {
      const matches = pathname === item.href || pathname.startsWith(`${item.href}/`);
      if (matches && (!best || item.href.length > best.item.href.length)) best = { group: group.label, item };
    }
  }
  return best;
}
