"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Activity, CalendarDays, Clock, Contact, Mail, Phone, Siren, UserCog } from "lucide-react";
import { RequirePermission, useAuth } from "@/components/auth/AuthProvider";
import { ReportStatusBadge, SeverityBadge } from "@/components/reports/ReportBits";
import { formatWhen } from "@/components/report/time";
import { Avatar } from "@/components/ui/Avatar";
import { UserStatusBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardHeader, Detail } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { DetailSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/States";
import { api, errorMessage } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/format";
import { P } from "@/lib/permissions";
import type { StaffReport } from "@/lib/staffReports";
import type { User } from "@/lib/types";

type ReporterDetail = { reporter: User; reports: StaffReport[]; reportTotal: number };

/** One reporter with an account, and the accidents they reported. */
function ReporterView() {
  const id = Number(useParams<{ id: string }>().id);
  const { can } = useAuth();
  const [data, setData] = useState<ReporterDetail | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api<ReporterDetail>(`/admin/reporters/${id}`));
      setError("");
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <>
        <PageHeader icon={Contact} title="Reporter" back={{ href: "/reporters", label: "Reporters" }} />
        <Card>
          <ErrorState message={error} onRetry={load} />
        </Card>
      </>
    );
  }
  if (!data) return <DetailSkeleton label="Loading the reporter" />;
  const { reporter: customer, reports, reportTotal } = data;
  const open = reports.filter((r) => !["cleared", "closed", "rejected"].includes(r.status)).length;

  return (
    <>
      <PageHeader
        icon={Contact}
        title={customer.fullName}
        subtitle={customer.email}
        back={{ href: "/reporters", label: "Reporters" }}
        actions={
          can(P.VIEW_USERS) && (
            <ButtonLink href={`/users/${customer.id}`} variant="secondary" icon={UserCog}>
              Account settings
            </ButtonLink>
          )
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Card className="self-start p-6">
          <div className="flex flex-col items-center text-center">
            <Avatar name={customer.fullName} size="lg" />
            <p className="mt-3 text-lg font-semibold text-ink">{customer.fullName}</p>
            <div className="mt-2">
              <UserStatusBadge status={customer.status} />
            </div>
          </div>
          <dl className="mt-6 space-y-4 border-t border-line pt-5">
            <Detail icon={Mail} label="Email">
              <a href={`mailto:${customer.email}`} className="hover:text-brand-strong">
                {customer.email}
              </a>
            </Detail>
            <Detail icon={Phone} label="Phone">
              {customer.phone ? (
                <a href={`tel:${customer.phone}`} className="hover:text-brand-strong">
                  {customer.phone}
                </a>
              ) : (
                "Not given"
              )}
            </Detail>
            <Detail icon={Activity} label="Reports">
              {reportTotal} in total, {open} in progress
            </Detail>
            <Detail icon={Clock} label="Last sign-in">
              {customer.lastLoginAt ? formatDateTime(customer.lastLoginAt) : "Never"}
            </Detail>
            <Detail icon={CalendarDays} label="Reporter since">
              {formatDate(customer.createdAt)}
            </Detail>
          </dl>
        </Card>

        <Card className="p-6">
          <CardHeader icon={Siren} title="Accidents they reported" hint="Newest first." />
          {reports.length === 0 ? (
            <p className="mt-5 text-sm text-muted">{customer.fullName.split(" ")[0]} has not reported an accident while signed in.</p>
          ) : (
            <ul className="hd-stagger mt-4 divide-y divide-line">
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
      </div>
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission={P.VIEW_REPORTERS}>
      <ReporterView />
    </RequirePermission>
  );
}
