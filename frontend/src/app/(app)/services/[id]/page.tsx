"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlignLeft, Ban, CalendarDays, CircleCheck, Pencil, Phone, Shapes, Siren, Trash2, UsersRound } from "lucide-react";
import { RequirePermission, useAuth } from "@/components/auth/AuthProvider";
import { ReportStatusBadge, SeverityBadge, serviceIcon } from "@/components/reports/ReportBits";
import { formatWhen } from "@/components/report/time";
import { ServiceForm } from "@/components/services/ServiceForm";
import { useServiceActions } from "@/components/services/useServiceActions";
import { Avatar } from "@/components/ui/Avatar";
import { ActiveBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, Detail } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { DetailSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { P } from "@/lib/permissions";
import { SERVICE_KINDS } from "@/lib/staffReports";
import type { ReportList, Service, StaffReport } from "@/lib/staffReports";
import type { User, UserList } from "@/lib/types";

/** One service: its details, its staff, and the reports it is working now. */
function ServiceView() {
  const id = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const toast = useToast();
  const { can } = useAuth();
  const [service, setService] = useState<Service | null>(null);
  const [staff, setStaff] = useState<User[] | null>(null);
  const [reports, setReports] = useState<StaffReport[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const seeStaff = can(P.VIEW_USERS);
  const seeReports = can(P.MANAGE_REPORTS);

  const load = useCallback(async () => {
    try {
      const one = await api<{ service: Service }>(`/admin/services/${id}`);
      setService(one.service);
      setError("");
      // the lists are extras, each for those who may see it
      if (seeStaff) api<UserList>(`/admin/users?serviceId=${id}&limit=50`).then((r) => setStaff(r.users), () => setStaff([]));
      if (seeReports) api<ReportList>(`/admin/reports?serviceId=${id}&status=open&limit=8`).then((r) => setReports(r.reports), () => setReports([]));
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id, seeStaff, seeReports]);
  useEffect(() => {
    load();
  }, [load]);

  const actions = useServiceActions(load);
  const back = { href: "/services", label: "Services" };

  if (error)
    return (
      <>
        <PageHeader icon={UsersRound} title="Service" back={back} />
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      </>
    );
  if (!service) return <DetailSkeleton label="Loading the service" />;

  return (
    <>
      <PageHeader
        icon={serviceIcon(service.kind)}
        title={service.name}
        subtitle={`${SERVICE_KINDS.find((k) => k.value === service.kind)?.label ?? service.kind} · working ${service.activeCount} report${service.activeCount === 1 ? "" : "s"} now`}
        back={back}
        actions={
          <>
            <Button variant="secondary" icon={Pencil} onClick={() => setEditing(true)}>
              Edit
            </Button>
            {service.isActive ? (
              <Button variant="secondary" icon={Ban} onClick={() => actions.deactivate(service)}>
                Deactivate
              </Button>
            ) : (
              <Button variant="secondary" icon={CircleCheck} onClick={() => actions.activate(service)}>
                Activate
              </Button>
            )}
            <Button variant="danger" icon={Trash2} onClick={() => actions.remove(service, () => router.push("/services"))}>
              Delete
            </Button>
          </>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Card className="p-6">
            <CardHeader icon={Shapes} title="Details" action={<ActiveBadge active={service.isActive} />} />
            <dl className="mt-5 space-y-4">
              <Detail icon={Phone} label="Phone (reporters can call it)">
                {service.phone ?? "None"}
              </Detail>
              <Detail icon={AlignLeft} label="Description">
                {service.description ?? "None"}
              </Detail>
              <Detail icon={Siren} label="Reports">
                {service.activeCount} now · {service.dispatchCount} in all
              </Detail>
              <Detail icon={CalendarDays} label="Created">
                {formatDate(service.createdAt)}
              </Detail>
            </dl>
          </Card>
          {staff && (
            <Card className="p-6">
              <CardHeader icon={UsersRound} title="Staff" hint={staff.length ? `${staff.length} in this service. Change someone's service on their user page.` : undefined} />
              {staff.length === 0 ? (
                <p className="mt-4 text-sm text-muted">Nobody yet. Put staff in this service from the Users page, so its reports reach someone.</p>
              ) : (
                <ul className="mt-4 divide-y divide-line">
                  {staff.map((u) => (
                    <li key={u.id}>
                      <Link href={`/users/${u.id}`} className="flex items-center gap-3 py-2.5 hover:text-brand-strong">
                        <Avatar name={u.fullName} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">{u.fullName}</span>
                          <span className="block truncate text-xs text-muted">{u.email}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>

        {reports && (
          <Card className="self-start p-6">
            <CardHeader icon={Siren} title="Working now" hint="Reports in progress sent to this service, most urgent first." />
            {reports.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No reports in progress for this service.</p>
            ) : (
              <ul className="mt-4 divide-y divide-line">
                {reports.map((r) => (
                  <li key={r.id}>
                    <Link href={`/reports/${r.id}`} className="flex flex-wrap items-center gap-3 py-3 hover:text-brand-strong">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">
                          {r.typeName ?? "Accident"} · <span className="font-mono">{r.reference}</span>
                        </span>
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

      <ServiceForm
        open={editing}
        serviceId={service.id}
        onClose={() => setEditing(false)}
        onSaved={(s) => {
          toast.success(`${s.name} was saved`);
          setEditing(false);
          load();
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission={P.MANAGE_SERVICES}>
      <ServiceView />
    </RequirePermission>
  );
}
