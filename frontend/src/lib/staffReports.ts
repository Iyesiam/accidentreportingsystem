import type { LucideIcon } from "lucide-react";
import {
  BadgeCheck,
  Ban,
  CheckCheck,
  CircleSlash,
  Eye,
  Headset,
  MapPin,
  Navigation,
  Radio,
  ShieldAlert,
  Siren,
  Smartphone,
  UsersRound,
} from "lucide-react";
import type { Severity } from "./report";
import type { Attachment, Paged } from "./types";

// Reports as staff work them (backend src/db/reports.js and
// src/controllers/reportsController.js): the report, each service's part of it
// (a dispatch), and the history of updates.

export type ReportStatus = "received" | "verified" | "responding" | "on_scene" | "cleared" | "closed" | "rejected";
export type DispatchStatus = "notified" | "acknowledged" | "en_route" | "on_scene" | "completed" | "declined";
export type ReportQueue = "services" | "admins";
type Tone = "neutral" | "success" | "warning" | "danger" | "brand" | "ink";

export interface Dispatch {
  id: number;
  serviceId: number;
  serviceName: string;
  serviceKind: string;
  servicePhone: string | null;
  status: DispatchStatus;
  assignedTo: number | null;
  assignedToName: string | null;
  acknowledgedAt: string | null;
  arrivedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffReport {
  id: number;
  reference: string;
  typeId: number | null;
  typeName: string | null;
  typeIcon: string | null;
  description: string | null;
  severity: Severity;
  injuredCount: number | null;
  vehiclesCount: number | null;
  peopleTrapped: boolean;
  onFire: boolean;
  blockingRoad: boolean;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  place: string | null;
  occurredAt: string;
  status: ReportStatus;
  queue: ReportQueue;
  source: "public" | "staff";
  duplicateOf: number | null;
  duplicateOfReference: string | null;
  reportedBy: number | null;
  guest: boolean;
  reporterName: string | null;
  reporterPhone: string | null;
  reporterEmail: string | null;
  lastUpdateBy: number | null;
  lastUpdateByName: string | null;
  verifiedAt: string | null;
  escalatedAt: string | null;
  firstResponseAt: string | null;
  clearedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
  dispatches: Dispatch[];
  attachments?: Attachment[];
}

export interface ReportUpdate {
  id: number;
  dispatchId: number | null;
  serviceName: string | null;
  fromStatus: string | null;
  toStatus: string | null;
  comment: string;
  internal: boolean;
  createdAt: string;
  authorId: number | null;
  authorName: string | null;
  authorServiceName: string | null;
  attachments: Attachment[];
}

export interface NearbyReport {
  id: number;
  reference: string;
  status: ReportStatus;
  severity: Severity;
  place: string | null;
  createdAt: string;
  typeName: string | null;
}

export interface ReportDetail {
  report: StaffReport & { attachments: Attachment[] };
  updates: ReportUpdate[];
  nearby: NearbyReport[];
  canManage: boolean;
  canWork: boolean;
  canEscalate: boolean;
  dispatchesICanWork: number[];
  message?: string;
}

export interface ReportList extends Paged {
  reports: StaffReport[];
}

export interface ReportSummary {
  open: number;
  received: number;
  responding: number;
  serious: number;
  adminQueue: number;
  today: number;
  awaitingClose: number;
  waitingForUs: number;
}

export interface Service {
  id: number;
  name: string;
  kind: string;
  description: string | null;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  deletedAt: string | null;
  staffCount: number;
  /** Reports ever sent to it */
  dispatchCount: number;
  /** Reports it is still working */
  activeCount: number;
}

export interface ServiceList extends Paged {
  services: Service[];
}

export interface AccidentTypeRow {
  id: number;
  name: string;
  description: string | null;
  icon: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  deletedAt: string | null;
  reportCount: number;
  /** The services its reports are sent to */
  services: { id: number; name: string; kind: string; active: boolean }[];
}

export interface AccidentTypeList extends Paged {
  types: AccidentTypeRow[];
  icons: string[];
}

export interface Assignee {
  id: number;
  fullName: string;
  email: string;
  serviceId: number | null;
  admin: boolean;
}

/** How each report status reads and looks. Status colours: amber waiting, accent working, green done. */
export const REPORT_STATUS: Record<ReportStatus, { label: string; icon: LucideIcon; tone: Tone; hint: string }> = {
  received: { label: "Received", icon: Radio, tone: "warning", hint: "Services alerted, nobody has answered yet" },
  verified: { label: "Confirmed", icon: BadgeCheck, tone: "warning", hint: "The control room confirmed it" },
  responding: { label: "Responding", icon: Siren, tone: "brand", hint: "A service is on it" },
  on_scene: { label: "On scene", icon: MapPin, tone: "brand", hint: "A service is at the scene" },
  cleared: { label: "Cleared", icon: CheckCheck, tone: "success", hint: "Every service is done: waiting to be closed" },
  closed: { label: "Closed", icon: CheckCheck, tone: "neutral", hint: "Finished" },
  rejected: { label: "Rejected", icon: CircleSlash, tone: "neutral", hint: "False, or a duplicate" },
};

/** One service's part of a report, step by step. */
export const DISPATCH_STATUS: Record<DispatchStatus, { label: string; action: string; icon: LucideIcon; tone: Tone }> = {
  notified: { label: "Alerted", action: "Alert again", icon: Radio, tone: "warning" },
  acknowledged: { label: "Seen", action: "We have seen it", icon: Eye, tone: "brand" },
  en_route: { label: "On the way", action: "On the way", icon: Navigation, tone: "brand" },
  on_scene: { label: "At the scene", action: "At the scene", icon: MapPin, tone: "brand" },
  completed: { label: "Done", action: "Done at the scene", icon: CheckCheck, tone: "success" },
  declined: { label: "Declined", action: "Decline", icon: Ban, tone: "neutral" },
};
export const DISPATCH_FLOW: DispatchStatus[] = ["notified", "acknowledged", "en_route", "on_scene", "completed"];

export const SEVERITY_LOOK: Record<Severity, { label: string; tone: Tone }> = {
  minor: { label: "No one hurt", tone: "success" },
  moderate: { label: "Someone hurt", tone: "warning" },
  severe: { label: "Badly hurt", tone: "danger" },
  fatal: { label: "Possible death", tone: "danger" },
};

export const QUEUE_LOOK: Record<ReportQueue, { label: string; icon: LucideIcon }> = {
  services: { label: "Services' queue", icon: UsersRound },
  admins: { label: "Control room queue", icon: ShieldAlert },
};

export const SOURCE_LOOK = {
  public: { label: "From the public", icon: Smartphone },
  staff: { label: "Logged by staff", icon: Headset },
};

export const SERVICE_KINDS = [
  { value: "police", label: "Police" },
  { value: "medical", label: "Medical" },
  { value: "fire", label: "Fire and rescue" },
  { value: "roads", label: "Roads" },
  { value: "insurance", label: "Insurance" },
  { value: "other", label: "Other" },
];

/** "3 h 20 min" between two moments, or null. */
export function span(from: string, to: string | null): string | null {
  if (!to) return null;
  const minutes = Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} days`;
}
