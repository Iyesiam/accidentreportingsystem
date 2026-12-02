"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlignLeft, ArrowDownUp, Ban, CalendarDays, CircleCheck, Pencil, Send, Siren, Smartphone, Tags, Trash2 } from "lucide-react";
import { RequirePermission, useAuth } from "@/components/auth/AuthProvider";
import { ReportStatusBadge, SeverityBadge, serviceIcon } from "@/components/reports/ReportBits";
import { formatWhen } from "@/components/report/time";
import { TypeForm } from "@/components/services/TypeForm";
import { useTypeActions } from "@/components/services/useTypeActions";
import { ActiveBadge, Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, Detail } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { DetailSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { P } from "@/lib/permissions";
import { typeIcon } from "@/lib/report";
import type { AccidentTypeRow, ReportList, StaffReport } from "@/lib/staffReports";

/** One accident type: its button as reporters see it, where its reports go, and its latest reports. */
function TypeView() {
  const id = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const toast = useToast();
  const { can } = useAuth();
  const seeReports = can(P.MANAGE_REPORTS);
  const [type, setType] = useState<AccidentTypeRow | null>(null);
  const [reports, setReports] = useState<StaffReport[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setType((await api<{ type: AccidentTypeRow }>(`/admin/accident-types/${id}`)).type);
      setError("");
      if (seeReports) api<ReportList>(`/admin/reports?typeId=${id}&sort=newest&limit=8`).then((r) => setReports(r.reports), () => setReports([]));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id, seeReports]);
  useEffect(() => {
    load();
  }, [load]);

  const actions = useTypeActions(load);
  const back = { href: "/accident-types", label: "Accident types" };
  if (error)
    return (
      <>
        <PageHeader icon={Tags} title="Accident type" back={back} />
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      </>
    );
  if (!type) return <DetailSkeleton label="Loading the type" />;
  const Icon = typeIcon(type.icon);

  return (
    <>
      <PageHeader
        icon={Icon}
        title={type.name}
        subtitle={`${type.reportCount} report${type.reportCount === 1 ? "" : "s"} so far`}
        back={back}
        actions={
          <>
            <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
              Edit
            </Button>
            {type.isActive ? (
              <Button variant="secondary" icon={Ban} onClick={() => actions.deactivate(type)}>
                Deactivate
              </Button>
            ) : (
              <Button variant="secondary" icon={CircleCheck} onClick={() => actions.activate(type)}>
                Activate
              </Button>
            )}
            <Button variant="danger" icon={Trash2} onClick={() => actions.remove(type, () => router.push("/accident-types"))}>
              Delete
            </Button>
          </>
        }
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="p-6">
            <CardHeader icon={Smartphone} title="On the reporter's phone" action={<ActiveBadge active={type.isActive} />} />
            {/* the button as the reporter sees it */}
            <div className="mt-5 flex items-center gap-3 rounded-panel bg-subtle p-3">
              <span className="flex size-12 items-center justify-center rounded-full bg-brand text-on-brand">
                <Icon className="size-6" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-ink">{type.name}</span>
                {type.description && <span className="block text-xs text-muted">{type.description}</span>}
              </span>
            </div>
            <dl className="mt-5 space-y-4">
              <Detail icon={ArrowDownUp} label="Order">
                {type.sortOrder} (lower comes first)
              </Detail>
              <Detail icon={AlignLeft} label="Description">
                {type.description ?? "None"}
              </Detail>
              <Detail icon={CalendarDays} label="Created">
                {formatDate(type.createdAt)}
              </Detail>
            </dl>
          </Card>
          <Card className="p-6">
            <CardHeader icon={Send} title="Its reports go to" hint="Plus medical services when someone is hurt, and fire and rescue for a fire or a trapped person." />
            {type.services.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No service: the control room routes each one.</p>
            ) : (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {type.services.map((s) => (
                  <Badge key={s.id} icon={serviceIcon(s.kind)} tone={s.active ? "neutral" : "warning"}>
                    {s.name}
                    {!s.active && " (inactive)"}
                  </Badge>
                ))}
              </div>
            )}
          </Card>
        </div>
        {reports && (
          <Card className="self-start p-6">
            <CardHeader icon={Siren} title="Latest reports" />
            {reports.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No reports of this type yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-line">
                {reports.map((r) => (
                  <li key={r.id}>
                    <Link href={`/reports/${r.id}`} className="flex flex-wrap items-center gap-3 py-3 hover:text-brand-strong">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-sm font-semibold text-ink">{r.reference}</span>
                        <span className="block truncate text-xs text-muted">
                          {formatWhen(r.createdAt)}
                          {r.place ? ` · ${r.place}` : ""}
                        </span>
                      </span>
                      <SeverityBadge severity={r.severity} />
                      <ReportStatusBadge status={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
      <TypeForm
        open={editing}
        typeId={type.id}
        onClose={() => setEditing(false)}
        onSaved={(t) => {
          toast.success(`${t.name} was saved`);
          setEditing(false);
          load();
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission={P.MANAGE_ACCIDENT_TYPES}>
      <TypeView />
    </RequirePermission>
  );
}
