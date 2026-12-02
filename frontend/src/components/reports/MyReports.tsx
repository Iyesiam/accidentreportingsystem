"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight, Siren, TriangleAlert } from "lucide-react";
import { formatWhen } from "@/components/report/time";
import { ButtonLink } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { IconCircle } from "@/components/ui/IconCircle";
import { Bone } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { api, errorMessage } from "@/lib/api";
import { typeIcon } from "@/lib/report";
import type { ReportStatus } from "@/lib/staffReports";
import type { Severity } from "@/lib/report";
import { ReportStatusBadge } from "./ReportBits";

type Mine = { id: number; reference: string; visitorKey: string; status: ReportStatus; severity: Severity; place: string | null; typeName: string | null; typeIcon: string | null; createdAt: string };

/** A signed-in reporter's reports, newest first, each opening its follow page. */
export function MyReports({ limit }: { limit?: number }) {
  const [reports, setReports] = useState<Mine[] | null>(null);
  const [error, setError] = useState("");
  const load = () => {
    setError("");
    api<{ reports: Mine[] }>("/me/reports")
      .then((r) => setReports(r.reports))
      .catch((err) => setError(errorMessage(err)));
  };
  useEffect(load, []);

  return (
    <Card className="p-6">
      <CardHeader
        icon={Siren}
        title="Reports you sent"
        hint="Open one to see where help is and to write to the services."
        action={
          <ButtonLink href="/report" icon={TriangleAlert} size="sm">
            Report an accident
          </ButtonLink>
        }
      />
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !reports ? (
        <div className="mt-4 space-y-3" role="status" aria-label="Loading your reports…">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Bone className="size-10" />
              <Bone className="h-4 w-56" />
            </div>
          ))}
        </div>
      ) : reports.length === 0 ? (
        <EmptyState icon={Siren} title="You have not reported an accident yet" hint="When you do, it is listed here and you can follow it." />
      ) : (
        <ul className="mt-4 divide-y divide-line">
          {reports.slice(0, limit).map((r) => (
            <li key={r.id}>
              <Link href={`/r/${r.visitorKey}`} className="flex items-center gap-3 py-3 hover:text-brand-strong">
                <IconCircle icon={typeIcon(r.typeIcon)} size="xl" tone="brand" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{r.typeName ?? "Accident"}</span>
                  <span className="block truncate text-xs text-muted">
                    <span className="font-mono">{r.reference}</span> · {formatWhen(r.createdAt)}
                    {r.place ? ` · ${r.place}` : ""}
                  </span>
                </span>
                <ReportStatusBadge status={r.status} />
                <ChevronRight className="size-4 text-faint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
