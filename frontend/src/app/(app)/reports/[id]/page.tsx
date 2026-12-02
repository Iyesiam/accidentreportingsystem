"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Pencil, Siren } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { EditDetailsForm } from "@/components/reports/EditDetailsForm";
import { ControlRoomCard, EscalateCard, HistoryCard, NearbyCard, NoteCard, OverviewCard, ServicesCard } from "@/components/reports/ReportPanels";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { DetailSkeleton } from "@/components/ui/Skeleton";
import { ErrorState, NoAccess } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { P } from "@/lib/permissions";
import { typeIcon } from "@/lib/report";
import { SOURCE_LOOK } from "@/lib/staffReports";
import type { ReportDetail } from "@/lib/staffReports";
import { usePolling } from "@/lib/usePolling";

/**
 * One report, as staff work it on a PC: the accident on the left (map,
 * what was reported, possible duplicates, the history); on the right, each
 * service's part with its next steps, the control room's decisions, and
 * notes or messages to the reporter. It refreshes by itself.
 */
function ReportView() {
  const id = Number(useParams<{ id: string }>().id);
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<ReportDetail | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api<ReportDetail>(`/admin/reports/${id}`));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  // other services move their parts while this page is open
  usePolling(load, 15_000, !error);

  const back = { href: "/reports", label: "Reports" };
  if (error && !data) {
    return (
      <>
        <PageHeader icon={Siren} title="Report" back={back} />
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      </>
    );
  }
  if (!data) return <DetailSkeleton label="Loading the report" />;
  const { report } = data;
  const finished = report.status === "closed" || report.status === "rejected";

  return (
    <>
      <PageHeader
        icon={typeIcon(report.typeIcon)}
        title={`${report.typeName ?? "Accident"} · ${report.reference}`}
        subtitle={`Reported ${formatDateTime(report.createdAt)} · ${SOURCE_LOOK[report.source].label.toLowerCase()}`}
        back={back}
        actions={
          data.canWork && (
            <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
              Edit details
            </Button>
          )
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="space-y-4">
          <OverviewCard data={data} />
          <NearbyCard data={data} onChange={setData} />
          <HistoryCard data={data} />
        </div>
        <div className="space-y-4 self-start xl:sticky xl:top-24">
          <ServicesCard data={data} me={user.id} onChange={setData} />
          {data.canManage && <ControlRoomCard data={data} onChange={setData} />}
          {data.canEscalate && <EscalateCard data={data} onChange={setData} />}
          {(data.canWork || data.canManage) && !finished && <NoteCard data={data} onChange={setData} />}
        </div>
      </div>

      <EditDetailsForm
        open={editing}
        report={report}
        onClose={() => setEditing(false)}
        onSaved={(detail) => {
          setData(detail);
          setEditing(false);
          toast.success(detail.message ?? "Saved");
        }}
      />
    </>
  );
}

export default function Page() {
  const { can } = useAuth();
  return can(P.WORK_REPORTS) || can(P.MANAGE_REPORTS) ? <ReportView /> : <NoAccess />;
}
