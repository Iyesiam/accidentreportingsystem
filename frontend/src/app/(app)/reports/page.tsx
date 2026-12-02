"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Ambulance, CalendarClock, CheckCheck, CircleSlash, Flag, Inbox, Layers, PhoneCall, Radio, ShieldAlert, Siren, Tag, TriangleAlert } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { Tile } from "@/components/dashboard/DashboardBits";
import { FlagBadges, QueueBadge, ReportStatusBadge, SeverityBadge, serviceIcon, useActiveServices, useActiveTypes } from "@/components/reports/ReportBits";
import { LogReportForm } from "@/components/reports/LogReportForm";
import { formatWhen } from "@/components/report/time";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import type { Column, SortState } from "@/components/ui/DataTable";
import { Select } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { PageHeader } from "@/components/ui/PageHeader";
import { NoAccess } from "@/components/ui/States";
import { Tabs } from "@/components/ui/Tabs";
import type { TabOption } from "@/components/ui/Tabs";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage, query } from "@/lib/api";
import { cn } from "@/lib/cn";
import { downloadCsv } from "@/lib/csv";
import { formatDateTime } from "@/lib/format";
import { P } from "@/lib/permissions";
import { SEVERITY, typeIcon } from "@/lib/report";
import { DISPATCH_STATUS, QUEUE_LOOK, REPORT_STATUS, SEVERITY_LOOK, SOURCE_LOOK } from "@/lib/staffReports";
import type { ReportList, ReportSummary, StaffReport } from "@/lib/staffReports";
import { usePolling } from "@/lib/usePolling";

type View = "open" | "cleared" | "closed" | "rejected" | "all";
const VIEWS: TabOption<View>[] = [
  { id: "open", label: "In progress", icon: Siren },
  { id: "cleared", label: "Cleared", icon: CheckCheck },
  { id: "closed", label: "Closed", icon: Layers },
  { id: "rejected", label: "Rejected", icon: CircleSlash },
  { id: "all", label: "All", icon: Inbox },
];

/** DataTable's sort → the API's: most urgent first unless a column is sorted. */
function apiSort(sort: SortState) {
  if (sort.key === "createdAt") return sort.order === "asc" ? "oldest" : "newest";
  if (sort.key === "updatedAt") return "updatedAt";
  return "urgency";
}

const TONE_DOT = { neutral: "bg-faint", success: "bg-success", warning: "bg-warning", danger: "bg-danger", brand: "bg-brand", ink: "bg-ink" };

/** Each service on a report, with a dot for how far it has got. */
function ServicesCell({ report }: { report: StaffReport }) {
  const working = report.dispatches.filter((d) => d.status !== "declined");
  if (working.length === 0)
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning">
        <IconCircle icon={TriangleAlert} size="xs" tone="warning" /> No service yet
      </span>
    );
  return (
    <ul className="space-y-1">
      {working.map((d) => {
        const look = DISPATCH_STATUS[d.status];
        const Icon = serviceIcon(d.serviceKind);
        return (
          <li key={d.id} className="flex items-center gap-1.5 text-xs whitespace-nowrap">
            <span className={cn("size-2 shrink-0 rounded-full", TONE_DOT[look.tone])} aria-hidden />
            <Icon className="size-3.5 text-muted" aria-hidden />
            <span className="font-medium text-ink">{d.serviceName}</span>
            <span className="text-muted">{look.label}</span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The reports queue. Each service sees the reports sent to it, most urgent
 * first (worst injuries, then the longest waiting); the control room sees
 * every report and its own queue: escalated reports and those no service took.
 */
function ReportsPage() {
  const { user, can } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const admin = can(P.MANAGE_REPORTS);
  const services = useActiveServices();
  const types = useActiveTypes();

  const [view, setView] = useState<View>("open");
  const [queue, setQueue] = useState("");
  const [severity, setSeverity] = useState("");
  const [typeId, setTypeId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "urgency", order: "asc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<ReportList | null>(null);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [logging, setLogging] = useState(false);

  const params = useMemo(
    () => ({
      status: view === "all" ? undefined : view,
      queue: queue || undefined,
      severity: severity || undefined,
      typeId: typeId || undefined,
      serviceId: serviceId || undefined,
      search,
      sort: apiSort(sort),
    }),
    [view, queue, severity, typeId, serviceId, search, sort],
  );
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const [list, counts] = await Promise.all([
        api<ReportList>(`/admin/reports${query({ ...params, page, limit: pageSize })}`),
        api<{ summary: ReportSummary }>("/admin/reports/summary"),
      ]);
      if (id !== requestId.current) return;
      setData(list);
      setSummary(counts.summary);
      setError("");
    } catch (err) {
      if (id === requestId.current) setError(errorMessage(err));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [params, page, pageSize]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);
  // new reports arrive while the queue is open
  usePolling(load, 15_000);

  const reset = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  const exportCsv = async () => {
    try {
      const all = await api<ReportList>(`/admin/reports${query({ ...params, page: 1, limit: 100 })}`);
      downloadCsv<StaffReport>(
        "reports",
        [
          { header: "Reference", value: (r) => r.reference },
          { header: "Type", value: (r) => r.typeName },
          { header: "Severity", value: (r) => SEVERITY_LOOK[r.severity].label },
          { header: "Status", value: (r) => REPORT_STATUS[r.status].label },
          { header: "Queue", value: (r) => QUEUE_LOOK[r.queue].label },
          { header: "Place", value: (r) => r.place },
          { header: "Latitude", value: (r) => r.latitude },
          { header: "Longitude", value: (r) => r.longitude },
          { header: "Services", value: (r) => r.dispatches.map((d) => `${d.serviceName} (${DISPATCH_STATUS[d.status].label})`).join("; ") },
          { header: "People hurt", value: (r) => r.injuredCount },
          { header: "Reporter", value: (r) => r.reporterName },
          { header: "Reporter phone", value: (r) => r.reporterPhone },
          { header: "Source", value: (r) => SOURCE_LOOK[r.source].label },
          { header: "Reported", value: (r) => formatDateTime(r.createdAt) },
          { header: "Last update", value: (r) => formatDateTime(r.updatedAt) },
        ],
        all.reports,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const columns: Column<StaffReport>[] = [
    {
      key: "report",
      header: "Report",
      render: (r) => (
        <div className="flex min-w-0 items-center gap-3">
          <IconCircle icon={typeIcon(r.typeIcon)} size="xl" tone={r.severity === "severe" || r.severity === "fatal" ? "danger" : "brand"} />
          <div className="min-w-0">
            <Link href={`/reports/${r.id}`} className="block font-semibold text-ink hover:text-brand-strong">
              {r.typeName ?? "Accident"}
            </Link>
            <p className="max-w-xs truncate text-xs text-muted">
              <span className="font-mono font-semibold text-ink-2">{r.reference}</span> · {r.place ?? `${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}`}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "severity",
      header: "Severity",
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          <SeverityBadge severity={r.severity} />
          <FlagBadges report={r} />
        </div>
      ),
    },
    { key: "status", header: "Status", render: (r) => <ReportStatusBadge status={r.status} /> },
    { key: "services", header: "Services", className: "hidden lg:table-cell", render: (r) => <ServicesCell report={r} /> },
    { key: "queue", header: "Queue", className: "hidden 2xl:table-cell", render: (r) => <QueueBadge queue={r.queue} /> },
    {
      key: "createdAt",
      header: "Reported",
      sortable: true,
      className: "hidden md:table-cell",
      render: (r) => (
        <div className="text-xs whitespace-nowrap">
          <p className="font-medium text-ink">{formatWhen(r.createdAt)}</p>
          <p className="text-muted">{r.source === "staff" ? "Logged by staff" : r.reporterName ?? "Anonymous"}</p>
        </div>
      ),
    },
  ];

  const ownService = user.serviceName;

  return (
    <>
      <PageHeader
        icon={Siren}
        title={admin ? "Reports" : ownService ? `${ownService}: reports` : "Reports"}
        subtitle={
          admin
            ? "Every report, most urgent first. The control room's queue holds escalated reports and those no service took."
            : "Reports sent to your service, most urgent first. Mark each step as you go: the reporter sees it."
        }
        actions={
          <Button icon={PhoneCall} onClick={() => setLogging(true)}>
            Log a call
          </Button>
        }
      />

      {summary && (
        <div className="hd-stagger mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {admin ? (
            <Tile icon={ShieldAlert} label="Control room queue" value={summary.adminQueue} note="Escalated or with no service" tone="ink" />
          ) : (
            <Tile icon={Radio} label="Waiting for us" value={summary.waitingForUs} note="Alerted, nobody has answered" tone="ink" />
          )}
          <Tile icon={Flag} label="Serious" value={summary.serious} note="Badly hurt or worse, in progress" />
          <Tile icon={Ambulance} label="Responding" value={summary.responding} note="A service on the way or there" />
          <Tile icon={CalendarClock} label="Today" value={summary.today} note={summary.awaitingClose ? `${summary.awaitingClose} cleared, waiting to close` : "Reports since midnight"} />
        </div>
      )}

      <div className="mb-3">
        <Tabs label="Show" options={VIEWS} value={view} onChange={reset(setView)} />
      </div>

      <DataTable
        label="Reports"
        columns={columns}
        rows={data?.reports ?? []}
        rowKey={(r) => r.id}
        rowHref={(r) => `/reports/${r.id}`}
        loading={loading}
        error={error}
        onRetry={load}
        search={search}
        onSearch={reset(setSearch)}
        searchPlaceholder="Reference, place, reporter or phone"
        onExport={exportCsv}
        filters={
          <>
            {admin && (
              <Select label="Queue" icon={Inbox} value={queue} onChange={(e) => reset(setQueue)(e.target.value)} className="w-48">
                <option value="">All queues</option>
                <option value="admins">Control room</option>
                <option value="services">Services</option>
              </Select>
            )}
            <Select label="Filter by severity" icon={Flag} value={severity} onChange={(e) => reset(setSeverity)(e.target.value)} className="w-48">
              <option value="">Any severity</option>
              {SEVERITY.map((s) => (
                <option key={s.value} value={s.value}>
                  {SEVERITY_LOOK[s.value].label}
                </option>
              ))}
            </Select>
            <Select label="Filter by type" icon={Tag} value={typeId} onChange={(e) => reset(setTypeId)(e.target.value)} className="w-48">
              <option value="">Any type</option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            {admin && (
              <Select label="Filter by service" icon={Ambulance} value={serviceId} onChange={(e) => reset(setServiceId)(e.target.value)} className="w-48">
                <option value="">Any service</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </>
        }
        filtered={!!(search || queue || severity || typeId || serviceId || view !== "open")}
        onClearFilters={() => {
          setSearch("");
          setQueue("");
          setSeverity("");
          setTypeId("");
          setServiceId("");
          setView("open");
          setPage(1);
        }}
        sort={sort}
        onSort={reset(setSort)}
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPage={setPage}
        onPageSize={reset(setPageSize)}
        emptyTitle={view === "open" ? "No accidents in progress" : "No reports here"}
        emptyHint={view === "open" ? "New reports appear here by themselves, the moment they are sent." : undefined}
      />

      <LogReportForm
        open={logging}
        onClose={() => setLogging(false)}
        onLogged={(id, message) => {
          toast.success(message);
          setLogging(false);
          router.push(`/reports/${id}`);
        }}
      />
    </>
  );
}

export default function Page() {
  const { can } = useAuth();
  return can(P.WORK_REPORTS) || can(P.MANAGE_REPORTS) ? <ReportsPage /> : <NoAccess />;
}
