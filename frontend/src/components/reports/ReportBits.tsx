"use client";

import { useEffect, useState } from "react";
import { Ambulance, Construction, Flame, Shield, ShieldAlert, Siren, TriangleAlert } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { api } from "@/lib/api";
import { severityOf } from "@/lib/report";
import type { AccidentType, Severity } from "@/lib/report";
import { DISPATCH_STATUS, QUEUE_LOOK, REPORT_STATUS, SEVERITY_LOOK } from "@/lib/staffReports";
import type { DispatchStatus, ReportQueue, ReportStatus, Service, ServiceList } from "@/lib/staffReports";

/** Each kind of service's picture. */
export const SERVICE_ICON: Record<string, LucideIcon> = {
  police: ShieldAlert,
  medical: Ambulance,
  fire: Flame,
  roads: Construction,
  insurance: Shield,
  other: Siren,
};
export const serviceIcon = (kind: string | null | undefined) => SERVICE_ICON[kind ?? ""] ?? Siren;

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const look = REPORT_STATUS[status];
  return (
    <Badge icon={look.icon} tone={look.tone}>
      {look.label}
    </Badge>
  );
}

export function DispatchBadge({ status }: { status: DispatchStatus }) {
  const look = DISPATCH_STATUS[status];
  return (
    <Badge icon={look.icon} tone={look.tone}>
      {look.label}
    </Badge>
  );
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const look = SEVERITY_LOOK[severity];
  return (
    <Badge icon={severityOf(severity).icon} tone={look.tone}>
      {look.label}
    </Badge>
  );
}

export function QueueBadge({ queue }: { queue: ReportQueue }) {
  const look = QUEUE_LOOK[queue];
  return (
    <Badge icon={look.icon} tone={queue === "admins" ? "ink" : "neutral"}>
      {look.label}
    </Badge>
  );
}

/** The flags a report can carry, as chips: the things a service must bring for. */
export function FlagBadges({ report }: { report: { peopleTrapped: boolean; onFire: boolean; blockingRoad: boolean } }) {
  return (
    <>
      {report.peopleTrapped && (
        <Badge icon={TriangleAlert} tone="danger">
          Trapped
        </Badge>
      )}
      {report.onFire && (
        <Badge icon={Flame} tone="danger">
          Fire
        </Badge>
      )}
      {report.blockingRoad && <Badge icon={Construction}>Road blocked</Badge>}
    </>
  );
}

/** The services that can take reports now, for pickers. */
export function useActiveServices() {
  const [services, setServices] = useState<Service[]>([]);
  useEffect(() => {
    api<ServiceList>("/admin/services?active=true&limit=100")
      .then((r) => setServices(r.services))
      .catch(() => setServices([]));
  }, []);
  return services;
}

/** The accident types reporters choose from, for pickers. */
export function useActiveTypes() {
  const [types, setTypes] = useState<AccidentType[]>([]);
  useEffect(() => {
    api<{ types: AccidentType[] }>("/public/types")
      .then((r) => setTypes(r.types))
      .catch(() => setTypes([]));
  }, []);
  return types;
}
