"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Ambulance,
  CalendarDays,
  CalendarRange,
  ChartColumn,
  CircleSlash,
  Clock,
  FileSpreadsheet,
  FileType2,
  Filter,
  Flag,
  HeartPulse,
  MapPin,
  RotateCcw,
  Siren,
  Tag,
  Timer,
  TimerReset,
  Users,
} from "lucide-react";
import { RequirePermission } from "@/components/auth/AuthProvider";
import { Tile } from "@/components/dashboard/DashboardBits";
import { HotspotMap } from "@/components/map/HotspotMap";
import type { Hotspot, Point } from "@/components/map/HotspotMap";
import { serviceIcon, useActiveServices, useActiveTypes } from "@/components/reports/ReportBits";
import { formatWhen } from "@/components/report/time";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { RankedBars, ReportsPerDayChart, WeekHourHeatmap } from "@/components/ui/Charts";
import { Select, TextField } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { PageHeader } from "@/components/ui/PageHeader";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import type { TabOption } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { ApiError, api, errorMessage, query } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/format";
import { P } from "@/lib/permissions";
import { SEVERITY_LOOK } from "@/lib/staffReports";
import type { Severity } from "@/lib/report";

type Statistics = {
  period: { from: string; to: string; days: number };
  kpis: {
    reports: number;
    serious: number;
    fatal: number;
    injured: number;
    rejected: number;
    duplicates: number;
    stillOpen: number;
    loggedByStaff: number;
    anonymous: number;
    firstResponseMinutes: number | null;
    toClearMinutes: number | null;
    answeredIn10Percent: number | null;
  };
  byDay: { day: string; reports: number; serious: number }[];
  byWeekHour: number[][];
  byType: { id: number | null; name: string; icon: string | null; reports: number; serious: number; injured: number }[];
  bySeverity: { severity: Severity; reports: number }[];
  byService: {
    id: number;
    name: string;
    kind: string;
    sent: number;
    completed: number;
    declined: number;
    working: number;
    toAcknowledgeMinutes: number | null;
    toArriveMinutes: number | null;
    onSceneMinutes: number | null;
  }[];
  hotspots: Hotspot[];
  points: Point[];
  filters: string[];
};

type Preset = "7" | "30" | "90" | "365" | "month" | "custom";
const PRESETS: TabOption<Preset>[] = [
  { id: "7", label: "7 days", icon: CalendarDays },
  { id: "30", label: "30 days", icon: CalendarDays },
  { id: "90", label: "90 days", icon: CalendarDays },
  { id: "365", label: "12 months", icon: CalendarDays },
  { id: "month", label: "This month", icon: CalendarRange },
  { id: "custom", label: "Custom", icon: Filter },
];

// days in Rwanda's local time, which the statistics use
const localToday = () => new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10);
function rangeOf(preset: Preset, custom: { from: string; to: string }) {
  if (preset === "custom") return custom;
  const to = localToday();
  if (preset === "month") return { from: `${to.slice(0, 8)}01`, to };
  return { from: new Date(Date.parse(`${to}T00:00:00Z`) - (Number(preset) - 1) * 86400_000).toISOString().slice(0, 10), to };
}

/** "8 min", "2 h 5 min" or "–" */
function mins(v: number | null) {
  if (v === null) return "–";
  if (v < 60) return `${v} min`;
  return `${Math.floor(v / 60)} h${v % 60 ? ` ${v % 60} min` : ""}`;
}

const SEVERITY_BAR: Record<Severity, string> = { fatal: "bg-danger", severe: "bg-danger/70", moderate: "bg-warning", minor: "bg-success" };

/** How badly hurt: one bar split by severity, then each part with its count. Status colours, each with its label. */
function SeveritySplit({ data }: { data: Statistics["bySeverity"] }) {
  const total = data.reduce((t, d) => t + d.reports, 0);
  if (!total) return <p className="mt-4 rounded-panel bg-subtle p-4 text-sm text-muted">No accidents in this period.</p>;
  return (
    <div className="mt-5">
      <div className="flex h-4 gap-[2px] overflow-hidden rounded-full" aria-hidden>
        {data.filter((d) => d.reports).map((d) => (
          <span key={d.severity} className={SEVERITY_BAR[d.severity]} style={{ width: `${(d.reports / total) * 100}%` }} title={`${SEVERITY_LOOK[d.severity].label}: ${d.reports}`} />
        ))}
      </div>
      <ul className="mt-4 space-y-2.5">
        {data.map((d) => (
          <li key={d.severity} className="flex items-center gap-3 text-sm">
            <span className={cn("size-2.5 rounded-full", SEVERITY_BAR[d.severity])} aria-hidden />
            <span className="flex-1 text-ink-2">{SEVERITY_LOOK[d.severity].label}</span>
            <span className="font-semibold text-ink tabular-nums">{formatNumber(d.reports)}</span>
            <span className="w-10 text-right text-xs text-muted tabular-nums">{Math.round((d.reports / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Accidents over a chosen period: the headline numbers, when and where they happen, and how fast help comes. With Excel and PDF. */
function StatisticsPage() {
  const toast = useToast();
  const types = useActiveTypes();
  const services = useActiveServices();
  const [preset, setPreset] = useState<Preset>("30");
  const [custom, setCustom] = useState(() => rangeOf("30", { from: "", to: "" }));
  const [filters, setFilters] = useState({ typeId: "", serviceId: "", severity: "", source: "" });
  const [stats, setStats] = useState<Statistics | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const [focus, setFocus] = useState<number | null>(null);

  const range = rangeOf(preset, custom);
  const params = useMemo(() => query({ ...range, ...filters }), [range.from, range.to, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setStats(await api<Statistics>(`/admin/statistics${params}`));
      setFocus(null);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [params]);
  useEffect(() => {
    load();
  }, [load]);

  /** Downloads the export; errors come back as JSON and are shown as a toast. */
  const download = async (kind: "xlsx" | "pdf") => {
    setExporting(kind);
    try {
      const res = await fetch(`/api/admin/statistics/export.${kind}${params}`, { credentials: "same-origin" });
      if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => null))?.message ?? "The export failed. Try again.");
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? `accidents.${kind}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(kind === "pdf" ? "PDF downloaded" : "Excel file downloaded");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(null);
    }
  };

  const setFilter = (key: keyof typeof filters) => (e: { target: { value: string } }) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const filtered = Object.values(filters).some(Boolean);
  const k = stats?.kpis;

  return (
    <>
      <PageHeader
        icon={ChartColumn}
        title="Statistics"
        subtitle="Accidents over a period: how many, how serious, when and where they happen, and how fast help comes. Times are Rwanda's."
        actions={
          <>
            <Button variant="secondary" icon={FileSpreadsheet} loading={exporting === "xlsx"} disabled={!!exporting || !stats} onClick={() => download("xlsx")}>
              Excel
            </Button>
            <Button icon={FileType2} loading={exporting === "pdf"} disabled={!!exporting || !stats} onClick={() => download("pdf")}>
              PDF
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Tabs label="Period" options={PRESETS} value={preset} onChange={setPreset} />
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {preset === "custom" && (
            <>
              <TextField label="From" icon={CalendarDays} type="date" value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="w-44" />
              <TextField label="To" icon={CalendarDays} type="date" value={custom.to} min={custom.from} max={localToday()} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="w-44" />
            </>
          )}
          <Select label="Type" icon={Tag} value={filters.typeId} onChange={setFilter("typeId")} className="w-48">
            <option value="">Any type</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select label="Service" icon={Ambulance} value={filters.serviceId} onChange={setFilter("serviceId")} className="w-48">
            <option value="">Any service</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select label="How badly hurt" icon={Flag} value={filters.severity} onChange={setFilter("severity")} className="w-48">
            <option value="">Anyone</option>
            <option value="serious">Badly hurt or worse</option>
            <option value="fatal">Possible deaths</option>
            <option value="moderate">Someone hurt</option>
            <option value="minor">No one hurt</option>
          </Select>
          <Select label="Source" icon={Siren} value={filters.source} onChange={setFilter("source")} className="w-44">
            <option value="">Any source</option>
            <option value="public">The public</option>
            <option value="staff">Phone calls</option>
          </Select>
          {filtered && (
            <Button variant="ghost" icon={RotateCcw} onClick={() => setFilters({ typeId: "", serviceId: "", severity: "", source: "" })}>
              Clear
            </Button>
          )}
        </div>
      </Card>

      {error && !stats ? (
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      ) : !stats || !k ? (
        <DashboardSkeleton label="Working out the statistics" />
      ) : k.reports === 0 ? (
        // nothing to count: say so, instead of a page of zeros and flat charts
        <Card>
          <EmptyState
            icon={ChartColumn}
            title={filtered ? "No accidents match these filters" : "No accidents were reported in this period"}
            hint={filtered ? `${stats.filters.join(" · ")}, from ${stats.period.from} to ${stats.period.to}.` : "Choose a longer period to see more."}
            action={
              filtered ? (
                <Button variant="secondary" icon={RotateCcw} onClick={() => setFilters({ typeId: "", serviceId: "", severity: "", source: "" })}>
                  Clear the filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")}>
          <div className="hd-stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile icon={Siren} label="Reports" value={k.reports} note={`${k.loggedByStaff} from phone calls`} tone="ink" />
            <Tile icon={Flag} label="Serious" value={k.serious} note={k.fatal ? `${k.fatal} possible death${k.fatal === 1 ? "" : "s"}` : "Badly hurt or worse"} />
            <Tile icon={HeartPulse} label="People hurt" value={k.injured} note="Added up from the reports" />
            <Tile icon={Users} label="Still in progress" value={k.stillOpen} note="Not cleared yet" />
            <Tile icon={Timer} label="First answer" value={mins(k.firstResponseMinutes)} note="Average, from the report" />
            <Tile icon={TimerReset} label="Time to clear" value={mins(k.toClearMinutes)} note="Average, from the report" />
            <Tile icon={Clock} label="Answered in 10 min" value={k.answeredIn10Percent === null ? "–" : `${k.answeredIn10Percent}%`} note="Of the real reports" />
            <Tile icon={CircleSlash} label="Rejected" value={k.rejected} note={`${k.duplicates} duplicate${k.duplicates === 1 ? "" : "s"}, the rest false`} />
          </div>

          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="p-6 xl:col-span-3">
              <CardHeader icon={ChartColumn} title="Accidents, day by day" hint={`${stats.period.days} days${stats.filters.length ? ` · ${stats.filters.join(" · ")}` : ""}`} />
              <div className="mt-6">
                <ReportsPerDayChart data={stats.byDay} />
              </div>
            </Card>
            <Card className="p-6 xl:col-span-2">
              <CardHeader icon={HeartPulse} title="How badly hurt" hint="As the reporters and services said." />
              <SeveritySplit data={stats.bySeverity} />
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="overflow-hidden xl:col-span-3">
              <div className="p-6 pb-4">
                <CardHeader icon={MapPin} title="Where they happen" hint="Every report as a dot (red: serious). Numbered circles are hotspots." />
              </div>
              {/* the map stays mounted: removing a Leaflet map mid-zoom breaks its timers */}
              <div className="relative">
                <HotspotMap points={stats.points} hotspots={stats.hotspots} focus={focus} className="h-[420px]" />
                {stats.points.length === 0 && (
                  <p className="absolute inset-x-6 top-1/2 z-[500] -translate-y-1/2 rounded-panel bg-surface/95 p-4 text-center text-sm text-muted shadow-card">
                    No accidents to show on the map for this period.
                  </p>
                )}
              </div>
            </Card>
            <Card className="p-6 xl:col-span-2">
              <CardHeader icon={Flag} title="Hotspots" hint="Two or more reports within about 300 m, worst first. Click one to see it." />
              {stats.hotspots.length === 0 ? (
                <p className="mt-4 rounded-panel bg-subtle p-4 text-sm text-muted">No place had more than one report in this period.</p>
              ) : (
                <ol className="mt-4 divide-y divide-line">
                  {stats.hotspots.map((h, i) => (
                    <li key={i}>
                      <button type="button" onClick={() => setFocus(i)} aria-pressed={focus === i} className={cn("flex w-full items-center gap-3 py-2.5 text-left", focus === i && "text-brand-strong")}>
                        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white", h.serious ? "bg-danger" : "bg-brand")}>{i + 1}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{h.place ?? "Not named"}</span>
                          <span className="block text-xs text-muted">
                            {h.reports} reports · {h.serious} serious{h.injured ? ` · ${h.injured} hurt` : ""} · latest {formatWhen(h.lastAt)}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </Card>
          </div>

          <Card className="p-6">
            <CardHeader icon={Clock} title="When they happen" hint="Reports by weekday and hour of the day. The darker, the more." />
            <div className="mt-5">
              <WeekHourHeatmap grid={stats.byWeekHour} />
            </div>
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card className="p-6">
              <CardHeader icon={Tag} title="By type of accident" />
              {stats.byType.length === 0 ? (
                <p className="mt-4 rounded-panel bg-subtle p-4 text-sm text-muted">No accidents in this period.</p>
              ) : (
                <div className="mt-5">
                  <RankedBars items={stats.byType.map((t) => ({ label: t.name, value: t.reports }))} unit="reports" />
                </div>
              )}
            </Card>
            <Card className="p-6">
              <CardHeader icon={Ambulance} title="How fast services respond" hint="Average from being alerted, for the reports in this period." />
              {stats.byService.length === 0 ? (
                <p className="mt-4 rounded-panel bg-subtle p-4 text-sm text-muted">No service was alerted in this period.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-subtle text-xs text-muted">
                        <th className="rounded-l-full px-3 py-2 text-left font-semibold">Service</th>
                        <th className="px-3 py-2 text-right font-semibold">Sent</th>
                        <th className="px-3 py-2 text-right font-semibold">Declined</th>
                        <th className="px-3 py-2 text-right font-semibold">To answer</th>
                        <th className="rounded-r-full px-3 py-2 text-right font-semibold">To arrive</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {stats.byService.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2.5">
                            <Link href={`/services/${s.id}`} className="flex items-center gap-2 font-medium text-ink hover:text-brand-strong">
                              <IconCircle icon={serviceIcon(s.kind)} size="sm" /> {s.name}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-right text-ink-2 tabular-nums">{s.sent}</td>
                          <td className="px-3 py-2.5 text-right text-ink-2 tabular-nums">{s.declined}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-ink tabular-nums">{mins(s.toAcknowledgeMinutes)}</td>
                          <td className="px-3 py-2.5 text-right font-semibold text-ink tabular-nums">{mins(s.toArriveMinutes)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission={P.VIEW_STATISTICS}>
      <StatisticsPage />
    </RequirePermission>
  );
}
