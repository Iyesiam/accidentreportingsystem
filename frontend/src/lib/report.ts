import type { LucideIcon } from "lucide-react";
import { Bus, Car, Flame, HeartPulse, Motorbike, PersonStanding, RotateCcw, ShieldCheck, Skull, TriangleAlert, Truck } from "lucide-react";
import type { Attachment } from "./types";

// What the reporting pages share: the accident types' pictures, the "is anyone
// hurt?" answers, and the report as its reporter sees it (backend
// src/services/reporterView.js).

export type AccidentType = { id: number; name: string; description: string | null; icon: string };
export type Severity = "minor" | "moderate" | "severe" | "fatal";

/** Matches TYPE_ICONS in backend/src/db/accidentTypes.js */
export const TYPE_ICON: Record<string, LucideIcon> = {
  car: Car,
  bike: Motorbike,
  walk: PersonStanding,
  truck: Truck,
  bus: Bus,
  rollover: RotateCcw,
  fire: Flame,
  alert: TriangleAlert,
};
export const typeIcon = (icon: string | null | undefined): LucideIcon => TYPE_ICON[icon ?? ""] ?? TriangleAlert;

/** The answers to "Is anyone hurt?", mildest first. Red and amber are status colours: severity is a status. */
export const SEVERITY: { value: Severity; label: string; hint: string; icon: LucideIcon; tone: "success" | "warning" | "danger" }[] = [
  { value: "minor", label: "No one is hurt", hint: "Damage only", icon: ShieldCheck, tone: "success" },
  { value: "moderate", label: "Someone is hurt", hint: "Hurt but awake and moving", icon: HeartPulse, tone: "warning" },
  { value: "severe", label: "Badly hurt", hint: "Bleeding a lot, not moving or not waking", icon: HeartPulse, tone: "danger" },
  { value: "fatal", label: "Someone may have died", hint: "Help is still sent at once", icon: Skull, tone: "danger" },
];
export const severityOf = (value: string) => SEVERITY.find((s) => s.value === value) ?? SEVERITY[0];

export type ReportStep = { key: string; label: string; at: string | null };
export type ReportService = { name: string; kind: string; phone: string | null; status: string; statusLabel: string };

/** A report as the person who sent it sees it. */
export type ReporterReport = {
  reference: string;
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
  place: string | null;
  occurredAt: string;
  createdAt: string;
  status: string;
  statusLabel: string;
  why: string | null;
  finished: boolean;
  steps: ReportStep[];
  services: ReportService[];
  attachments: Attachment[];
  contactName: string | null;
  hasPhone: boolean;
};

export type ReporterMessage = { id: number; mine: boolean; author: string; comment: string; attachments: Attachment[]; createdAt: string };
export type ReporterPage = { key: string; report: ReporterReport; messages: ReporterMessage[]; message?: string };

/** Kigali city centre: where the map opens before the phone says where it is. */
export const DEFAULT_CENTER = { latitude: -1.944072, longitude: 30.061885 };

/** Rwanda's emergency numbers, shown with the report button. */
export const EMERGENCY_NUMBERS = [
  { label: "Police", number: "112" },
  { label: "Ambulance (SAMU)", number: "912" },
];
