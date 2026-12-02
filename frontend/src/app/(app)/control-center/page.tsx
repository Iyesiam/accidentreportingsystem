"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, BellRing, CheckCheck, CloudOff, Flag, Frame, Layers, Navigation, Phone, Radio, Search, Siren, X } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { LiveMap, pinTone } from "@/components/map/LiveMap";
import { DispatchBadge, FlagBadges, ReportStatusBadge, SeverityBadge, serviceIcon } from "@/components/reports/ReportBits";
import { formatWhen } from "@/components/report/time";
import { IconCircle } from "@/components/ui/IconCircle";
import { ControlCenterSkeleton } from "@/components/ui/Skeleton";
import { NoAccess } from "@/components/ui/States";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { P } from "@/lib/permissions";
import { typeIcon } from "@/lib/report";
import { DISPATCH_STATUS } from "@/lib/staffReports";
import type { StaffReport } from "@/lib/staffReports";
import { usePolling } from "@/lib/usePolling";

type Live = { reports: StaffReport[]; at: string };
type Filter = "all" | "waiting" | "working" | "serious" | "done";

const serious = (r: StaffReport) => r.severity === "severe" || r.severity === "fatal";
const finished = (r: StaffReport) => pinTone(r.status) === "done" || r.status === "cleared";

const FILTERS: { id: Filter; label: string; icon: LucideIcon; test: (r: StaffReport) => boolean }[] = [
  { id: "all", label: "All", icon: Layers, test: () => true },
  { id: "waiting", label: "Waiting", icon: Radio, test: (r) => pinTone(r.status) === "waiting" },
  { id: "working", label: "Responding", icon: Siren, test: (r) => pinTone(r.status) === "working" },
  { id: "serious", label: "Serious", icon: Flag, test: (r) => serious(r) && !finished(r) },
  { id: "done", label: "Cleared", icon: CheckCheck, test: finished },
];

const TONE_TEXT = { waiting: "text-warning", working: "text-brand-strong", cleared: "text-success", done: "text-muted" } as const;
const TONE_CIRCLE = { waiting: "warning", working: "brand", cleared: "success", done: "subtle" } as const;
const minutesSince = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));

/** The services on a report as a row of small pills: who, and how far they got. */
function ServiceDots({ report }: { report: StaffReport }) {
  const working = report.dispatches.filter((d) => d.status !== "declined");
  if (!working.length) return <span className="text-xs font-semibold text-warning">No service yet</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {working.map((d) => {
        const Icon = serviceIcon(d.serviceKind);
        const look = DISPATCH_STATUS[d.status];
        return (
          <span
            key={d.id}
            title={`${d.serviceName}: ${look.label}`}
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-full pr-2 pl-0.5 text-[11px] font-semibold",
              look.tone === "warning" ? "bg-warning-soft text-warning" : look.tone === "success" ? "bg-success-soft text-success" : "bg-brand-soft text-brand-strong",
            )}
          >
            <span className="flex size-5 items-center justify-center rounded-full bg-current/15">
              <Icon className="size-3" aria-hidden />
            </span>
            {look.label}
          </span>
        );
      })}
    </span>
  );
}

function ReportCard({ report, selected, fresh, onSelect }: { report: StaffReport; selected: boolean; fresh: boolean; onSelect: () => void }) {
  const tone = pinTone(report.status);
  const waited = minutesSince(report.createdAt);
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(
          "w-full rounded-[20px] border p-3 text-left transition-colors",
          selected ? "border-ink bg-subtle" : "border-line hover:border-faint",
          tone === "done" && !selected && "opacity-60",
          fresh && "ring-2 ring-warning",
        )}
      >
        <span className="flex items-start gap-3">
          <IconCircle icon={typeIcon(report.typeIcon)} size="xl" tone={serious(report) && tone !== "done" ? "danger" : TONE_CIRCLE[tone]} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-ink">{report.typeName ?? "Accident"}</span>
              {fresh && <span className="rounded-full bg-warning px-1.5 py-px text-[10px] font-bold tracking-wide text-white uppercase">New</span>}
              <span className="ml-auto shrink-0 font-mono text-[11px] text-muted">{report.reference}</span>
            </span>
            <span className="block truncate text-xs text-muted">{report.place ?? `${report.latitude.toFixed(4)}, ${report.longitude.toFixed(4)}`}</span>
            <span className="mt-1.5 flex items-center gap-2 text-xs">
              <span className={cn("font-semibold", TONE_TEXT[tone])}>
                {/* how long a report has had no answer is what the control room watches */}
                {tone === "waiting" ? (waited < 1 ? "Just in" : `No answer for ${waited} min`) : formatWhen(report.createdAt)}
              </span>
              {serious(report) && tone !== "done" && <span className="font-semibold text-danger">· {report.severity === "fatal" ? "Possible death" : "Badly hurt"}</span>}
            </span>
            <span className="mt-2 block">
              <ServiceDots report={report} />
            </span>
          </span>
        </span>
      </button>
    </li>
  );
}

/** The selected report, over the map: enough to act on, and the way to its page. */
function Selected({ report, onClose }: { report: StaffReport; onClose: () => void }) {
  return (
    <div className="absolute inset-x-3 bottom-3 z-[600] animate-rise rounded-card bg-surface/95 p-4 shadow-pop backdrop-blur-xl sm:right-auto sm:w-[400px]">
      <div className="flex items-start gap-3">
        <IconCircle icon={typeIcon(report.typeIcon)} size="2xl" tone={serious(report) ? "danger" : "brand"} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold text-ink">{report.typeName ?? "Accident"}</p>
          <p className="truncate text-xs text-muted">
            <span className="font-mono font-semibold text-ink-2">{report.reference}</span> · {formatWhen(report.createdAt)}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex size-9 items-center justify-center rounded-full bg-subtle text-ink-2 hover:text-ink">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <ReportStatusBadge status={report.status} />
        <SeverityBadge severity={report.severity} />
        <FlagBadges report={report} />
      </div>
      {report.place && <p className="mt-3 text-sm text-ink-2">{report.place}</p>}
      {report.description && <p className="mt-1 line-clamp-2 text-sm text-muted">{report.description}</p>}
      <ul className="mt-3 space-y-1.5">
        {report.dispatches.map((d) => (
          <li key={d.id} className="flex items-center gap-2 text-sm">
            <IconCircle icon={serviceIcon(d.serviceKind)} size="md" tone="subtle" />
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium text-ink">{d.serviceName}</span>
              {d.assignedToName && <span className="text-xs text-muted"> · {d.assignedToName}</span>}
            </span>
            <DispatchBadge status={d.status} />
          </li>
        ))}
        {report.dispatches.length === 0 && <li className="text-sm font-semibold text-warning">No service has it yet: open it to send one.</li>}
      </ul>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={`/reports/${report.id}`} className="flex h-10 flex-1 items-center justify-center gap-2 rounded-full bg-brand pr-4 pl-1.5 text-sm font-semibold text-on-brand">
          <IconCircle icon={ArrowUpRight} size="md" tone="inherit" /> Open the report
        </Link>
        {report.reporterPhone && (
          <a href={`tel:${report.reporterPhone}`} className="flex h-10 items-center gap-2 rounded-full bg-subtle pr-4 pl-1.5 text-sm font-semibold text-ink" title={`Call ${report.reporterPhone}`}>
            <IconCircle icon={Phone} size="md" tone="surface" /> Caller
          </a>
        )}
        <a
          href={`https://www.google.com/maps/dir/?api=1&destination=${report.latitude},${report.longitude}`}
          target="_blank"
          rel="noreferrer"
          className="flex h-10 items-center gap-2 rounded-full bg-subtle pr-4 pl-1.5 text-sm font-semibold text-ink"
        >
          <IconCircle icon={Navigation} size="md" tone="surface" /> Route
        </a>
      </div>
    </div>
  );
}

/**
 * The live control center: every report in progress on a big map, with the
 * list beside it. It refreshes every 10 seconds; new reports are flagged and
 * pulse on the map. The control room sees everything; a service sees its own.
 */
function ControlCenter() {
  const { user, can } = useAuth();
  const admin = can(P.MANAGE_REPORTS);
  const [data, setData] = useState<Live | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const [fitSignal, setFitSignal] = useState(0);
  const known = useRef<Set<number> | null>(null);
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    try {
      const live = await api<Live>("/admin/reports/live");
      // anything not seen before (after the first load) is new
      if (known.current) {
        const arrived = live.reports.filter((r) => !known.current!.has(r.id)).map((r) => r.id);
        if (arrived.length) {
          setFresh((f) => new Set([...f, ...arrived]));
          // a new report stays flagged for two minutes
          setTimeout(() => setFresh((f) => new Set([...f].filter((id) => !arrived.includes(id)))), 120_000);
        }
      }
      known.current = new Set(live.reports.map((r) => r.id));
      setData(live);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  usePolling(load, 10_000);
  // "No answer for 12 min" keeps counting between refreshes
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  const reports = useMemo(() => data?.reports ?? [], [data]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, reports.filter(f.test).length])) as Record<Filter, number>, [reports]);
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const test = FILTERS.find((f) => f.id === filter)!.test;
    return reports.filter(
      (r) => test(r) && (!q || [r.reference, r.place, r.typeName, r.reporterName, r.reporterPhone].some((v) => v?.toLowerCase().includes(q))),
    );
  }, [reports, filter, search]);
  const selected = reports.find((r) => r.id === selectedId) ?? null;
  const newest = reports.filter((r) => fresh.has(r.id));

  if (!data) return error ? <p className="rounded-card bg-surface p-6 text-sm text-danger shadow-card">{error}</p> : <ControlCenterSkeleton />;

  const stale = !!error;
  const scope = admin ? "Every report" : user.serviceName ? `${user.serviceName}'s reports` : "Your reports";

  return (
    <div className="grid gap-4 lg:h-[calc(100dvh-7.5rem)] lg:min-h-[600px] lg:grid-cols-[minmax(340px,400px)_minmax(0,1fr)]">
      {/* the list */}
      <section className="order-2 flex min-h-0 flex-col rounded-card bg-surface shadow-card lg:order-1" aria-label="Reports">
        <div className="border-b border-line p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-lg font-semibold text-ink">Control center</h1>
              <p className="truncate text-xs text-muted">{scope}, in progress and the last 6 hours</p>
            </div>
            <span
              className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full pr-2.5 pl-1 text-xs font-semibold", stale ? "bg-warning-soft text-warning" : "bg-success-soft text-success")}
              role="status"
            >
              <span className="relative flex size-5 items-center justify-center rounded-full bg-current/15">
                {stale ? <CloudOff className="size-3" aria-hidden /> : <span className="size-2 animate-pulse rounded-full bg-current" />}
              </span>
              {stale ? "Reconnecting" : `Live · ${formatWhen(data.at)}`}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full pr-2.5 pl-1 text-xs font-semibold transition-colors",
                  filter === f.id ? "bg-ink text-on-ink" : "bg-subtle text-ink-2 hover:text-ink",
                )}
              >
                <span className="flex size-6 items-center justify-center rounded-full bg-current/15">
                  <f.icon className="size-3.5" aria-hidden />
                </span>
                {f.label}
                <span className="tabular-nums opacity-70">{counts[f.id]}</span>
              </button>
            ))}
          </div>

          <label className="relative mt-3 block">
            <span className="sr-only">Search the reports</span>
            <span className="pointer-events-none absolute top-1/2 left-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-subtle text-ink-2">
              <Search className="size-3.5" aria-hidden />
            </span>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Reference, place or caller"
              className="h-10 w-full rounded-full border border-line bg-surface pr-4 pl-10 text-sm text-ink placeholder:text-faint focus:border-ink focus:outline-none"
            />
          </label>
        </div>

        {newest.length > 0 && (
          <button
            type="button"
            onClick={() => setSelectedId(newest[newest.length - 1].id)}
            className="mx-4 mt-3 flex items-center gap-2.5 rounded-panel bg-warning-soft p-2.5 text-left text-sm font-semibold text-warning"
          >
            <IconCircle icon={BellRing} size="md" tone="inherit" />
            {newest.length === 1 ? "1 new report: show it" : `${newest.length} new reports: show the latest`}
          </button>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {shown.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-12 text-center">
              <IconCircle icon={filter === "all" && !search ? CheckCheck : Search} size="2xl" tone="subtle" />
              <p className="mt-3 text-sm font-semibold text-ink">
                {search ? "Nothing matches" : filter === "all" ? "No accidents in progress right now" : `Nothing ${FILTERS.find((f) => f.id === filter)!.label.toLowerCase()} right now`}
              </p>
              <p className="mt-1 text-xs text-muted">New reports appear here and on the map the moment they are sent.</p>
            </div>
          ) : (
            <ul className="hd-stagger space-y-2">
              {shown.map((r) => (
                <ReportCard key={r.id} report={r} selected={r.id === selectedId} fresh={fresh.has(r.id)} onSelect={() => setSelectedId(r.id === selectedId ? null : r.id)} />
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* the map */}
      <section className="relative order-1 h-[60vh] min-h-[420px] overflow-hidden rounded-card shadow-card lg:order-2 lg:h-full" aria-label="Map">
        <LiveMap reports={shown} selectedId={selectedId} fresh={fresh} fitSignal={fitSignal} onSelect={setSelectedId} className="h-full w-full" />

        {/* what the colours mean */}
        <div className="absolute top-3 left-3 z-[500] flex max-w-[calc(100%-9rem)] flex-wrap gap-1.5">
          {[
            { label: "Waiting", dot: "bg-warning" },
            { label: "Responding", dot: "bg-brand" },
            { label: "Cleared", dot: "bg-success" },
            { label: "Closed", dot: "bg-faint" },
          ].map((l) => (
            <span key={l.label} className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface/90 pr-3 pl-1.5 text-xs font-semibold text-ink shadow-card backdrop-blur">
              <span className="flex size-5 items-center justify-center rounded-full bg-subtle">
                <span className={cn("size-2.5 rounded-full", l.dot)} />
              </span>
              {l.label}
            </span>
          ))}
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-surface/90 pr-3 pl-1.5 text-xs font-semibold text-ink shadow-card backdrop-blur">
            <span className="flex size-5 items-center justify-center rounded-full bg-subtle">
              <span className="size-2.5 rounded-full ring-2 ring-danger" />
            </span>
            Serious
          </span>
        </div>
        <button
          type="button"
          onClick={() => setFitSignal((n) => n + 1)}
          className="absolute top-3 right-3 z-[500] inline-flex h-9 items-center gap-1.5 rounded-full bg-surface/90 pr-3.5 pl-1.5 text-sm font-semibold text-ink shadow-card backdrop-blur"
        >
          <IconCircle icon={Frame} size="sm" /> Show all
        </button>

        {selected && <Selected report={selected} onClose={() => setSelectedId(null)} />}
      </section>
    </div>
  );
}

export default function Page() {
  const { can } = useAuth();
  return can(P.VIEW_CONTROL_CENTER) ? <ControlCenter /> : <NoAccess />;
}
