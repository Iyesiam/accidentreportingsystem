"use client";

import { useCallback, useState } from "react";
import { Ambulance, ArrowRight, CalendarClock, Flag, LayoutDashboard, MapPinned, Radio, ShieldAlert, Siren } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { MiniList, MiniRow, Tile, WaitingBar } from "@/components/dashboard/DashboardBits";
import { MyReports } from "@/components/reports/MyReports";
import { ReportStatusBadge, SeverityBadge } from "@/components/reports/ReportBits";
import { formatWhen } from "@/components/report/time";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { IconCircle } from "@/components/ui/IconCircle";
import { PageHeader } from "@/components/ui/PageHeader";
import { DashboardSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/States";
import { api, errorMessage } from "@/lib/api";
import { firstName } from "@/lib/format";
import { P } from "@/lib/permissions";
import { typeIcon } from "@/lib/report";
import type { ReportList, ReportSummary } from "@/lib/staffReports";
import { usePolling } from "@/lib/usePolling";

/** Staff: where things stand now and the most urgent reports. (The full dashboards come with the statistics.) */
function StaffHome() {
  const { user, can } = useAuth();
  const admin = can(P.MANAGE_REPORTS);
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [urgent, setUrgent] = useState<ReportList | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, list] = await Promise.all([
        api<{ summary: ReportSummary }>("/admin/reports/summary"),
        api<ReportList>("/admin/reports?status=open&sort=urgency&limit=6"),
      ]);
      setSummary(s.summary);
      setUrgent(list);
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);
  usePolling(load, 20_000);

  const header = (
    <PageHeader
      icon={LayoutDashboard}
      title={`Hello, ${firstName(user.fullName)}`}
      subtitle={admin ? "The control room: every report, every service." : user.serviceName ? `${user.serviceName}: the reports sent to your service.` : "The reports you work."}
      actions={
        <>
          {can(P.VIEW_CONTROL_CENTER) && (
            <ButtonLink href="/control-center" variant="secondary" icon={MapPinned}>
              Control center
            </ButtonLink>
          )}
          <ButtonLink href="/reports" icon={Siren}>
            Open the reports
          </ButtonLink>
        </>
      }
    />
  );
  if (error && !summary)
    return (
      <>
        {header}
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      </>
    );
  if (!summary || !urgent) return <DashboardSkeleton label="Loading" />;

  const waiting = admin ? summary.adminQueue : summary.waitingForUs;
  return (
    <>
      {header}
      {waiting > 0 && (
        <WaitingBar
          icon={admin ? ShieldAlert : Radio}
          href="/reports"
          text={admin ? `${waiting} report${waiting === 1 ? "" : "s"} in the control room's queue` : `${waiting} report${waiting === 1 ? "" : "s"} waiting for your service to answer`}
          className="mb-4"
        />
      )}
      <div className="hd-stagger mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile icon={Siren} label="In progress" value={summary.open} note="Not cleared yet" tone="ink" href="/reports" />
        <Tile icon={Flag} label="Serious" value={summary.serious} note="Badly hurt or worse" />
        <Tile icon={Ambulance} label="Responding" value={summary.responding} note="A service on the way or there" />
        <Tile icon={CalendarClock} label="Today" value={summary.today} note="Reports since midnight" />
      </div>
      <Card className="p-6">
        <CardHeader
          icon={Flag}
          title="Most urgent now"
          hint="Worst injuries first, then the longest waiting."
          action={
            <ButtonLink href="/reports" variant="secondary" size="sm" icon={ArrowRight}>
              All reports
            </ButtonLink>
          }
        />
        {urgent.reports.length === 0 ? (
          <p className="mt-4 rounded-panel bg-subtle p-4 text-sm text-muted">No accidents in progress right now.</p>
        ) : (
          <MiniList>
            {urgent.reports.map((r) => (
              <MiniRow
                key={r.id}
                href={`/reports/${r.id}`}
                lead={<IconCircle icon={typeIcon(r.typeIcon)} size="lg" tone={r.severity === "severe" || r.severity === "fatal" ? "danger" : "brand"} />}
                title={`${r.typeName ?? "Accident"} · ${r.reference}`}
                detail={`${formatWhen(r.createdAt)}${r.place ? ` · ${r.place}` : ""}`}
                trail={
                  <span className="flex gap-1.5">
                    <SeverityBadge severity={r.severity} />
                    <ReportStatusBadge status={r.status} />
                  </span>
                }
              />
            ))}
          </MiniList>
        )}
      </Card>
    </>
  );
}

/** Someone who signed up to follow their reports. */
function ReporterHome() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader icon={LayoutDashboard} title={`Hello, ${firstName(user.fullName)}`} subtitle="Your reports, and where help is on each." />
      <MyReports limit={8} />
    </>
  );
}

/** Staff without the reports (e.g. an admin who only manages accounts): their pages are in the menu. */
function OtherStaffHome() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader icon={LayoutDashboard} title={`Hello, ${firstName(user.fullName)}`} subtitle="Your pages are in the menu on the left." />
      <p className="rounded-card bg-surface p-6 text-sm text-muted shadow-card">Your role does not include the reports. Ask an administrator if you need them.</p>
    </>
  );
}

export default function DashboardPage() {
  const { can } = useAuth();
  if (can(P.WORK_REPORTS) || can(P.MANAGE_REPORTS)) return <StaffHome />;
  if (can(P.SEND_REPORTS)) return <ReporterHome />;
  return <OtherStaffHome />;
}
