"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Ban, CircleCheck, CircleDot, Eye, Pencil, Plus, RotateCcw, Shapes, Trash2, UsersRound } from "lucide-react";
import { RequirePermission } from "@/components/auth/AuthProvider";
import { serviceIcon } from "@/components/reports/ReportBits";
import { ServiceForm } from "@/components/services/ServiceForm";
import { useServiceActions } from "@/components/services/useServiceActions";
import { ActionMenu } from "@/components/ui/ActionMenu";
import type { MenuAction } from "@/components/ui/ActionMenu";
import { ActiveBadge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import type { Column, SortState } from "@/components/ui/DataTable";
import { Select } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage, query } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { formatDate } from "@/lib/format";
import { P } from "@/lib/permissions";
import { SERVICE_KINDS } from "@/lib/staffReports";
import type { Service, ServiceList } from "@/lib/staffReports";

type StatusFilter = "" | "active" | "inactive" | "deleted";
const kindLabel = (kind: string) => SERVICE_KINDS.find((k) => k.value === kind)?.label ?? kind;

/** Services: the bodies reports are sent to, each with its own staff and queue. */
function ServicesPage() {
  const toast = useToast();
  const [status, setStatus] = useState<StatusFilter>("");
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "name", order: "asc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<ServiceList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ open: boolean; serviceId?: number }>({ open: false });

  const params = useMemo(
    () => ({
      search,
      kind: kind || undefined,
      deleted: status === "deleted" ? "true" : undefined,
      active: status === "active" ? "true" : status === "inactive" ? "false" : undefined,
      sort: sort.key,
      order: sort.order,
    }),
    [search, kind, status, sort],
  );
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const res = await api<ServiceList>(`/admin/services${query({ ...params, page, limit: pageSize })}`);
      if (id !== requestId.current) return;
      setData(res);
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

  const actions = useServiceActions(load);
  const reset = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  const exportAll = async () => {
    try {
      const all = await api<ServiceList>(`/admin/services${query({ ...params, page: 1, limit: 100 })}`);
      downloadCsv<Service>(
        "services",
        [
          { header: "Service", value: (s) => s.name },
          { header: "Kind", value: (s) => kindLabel(s.kind) },
          { header: "Phone", value: (s) => s.phone },
          { header: "Staff", value: (s) => s.staffCount },
          { header: "Reports working", value: (s) => s.activeCount },
          { header: "Reports ever", value: (s) => s.dispatchCount },
          { header: "Status", value: (s) => (s.deletedAt ? "Deleted" : s.isActive ? "Active" : "Inactive") },
          { header: "Created", value: (s) => formatDate(s.createdAt) },
        ],
        all.services,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const rowActions = (s: Service): MenuAction[] => {
    if (s.deletedAt) return [{ label: "Restore", icon: RotateCcw, onSelect: () => actions.restore(s) }];
    return [
      { label: "View", icon: Eye, href: `/services/${s.id}` },
      { label: "Edit", icon: Pencil, onSelect: () => setForm({ open: true, serviceId: s.id }) },
      s.isActive ? { label: "Deactivate", icon: Ban, onSelect: () => actions.deactivate(s) } : { label: "Activate", icon: CircleCheck, onSelect: () => actions.activate(s) },
      { label: "Delete", icon: Trash2, tone: "danger", separated: true, onSelect: () => actions.remove(s) },
    ];
  };

  const columns: Column<Service>[] = [
    {
      key: "name",
      header: "Service",
      sortable: true,
      render: (s) => (
        <div className="flex items-center gap-3">
          <IconCircle icon={serviceIcon(s.kind)} size="xl" tone="brand" />
          <div className="min-w-0">
            {s.deletedAt ? (
              <p className="font-semibold text-ink">{s.name}</p>
            ) : (
              <Link href={`/services/${s.id}`} className="font-semibold text-ink hover:text-brand-strong">
                {s.name}
              </Link>
            )}
            <p className="max-w-md truncate text-xs text-muted">
              {kindLabel(s.kind)}
              {s.phone ? ` · ${s.phone}` : ""}
            </p>
          </div>
        </div>
      ),
    },
    { key: "staff", header: "Staff", align: "right", className: "hidden md:table-cell tabular-nums", render: (s) => s.staffCount },
    {
      key: "activeCount",
      header: "Working now",
      sortable: true,
      align: "right",
      className: "tabular-nums",
      render: (s) => (
        <span>
          {s.activeCount}
          <span className="ml-1 text-xs text-muted">of {s.dispatchCount}</span>
        </span>
      ),
    },
    { key: "createdAt", header: "Created", sortable: true, className: "hidden lg:table-cell", render: (s) => formatDate(s.createdAt) },
    { key: "status", header: "Status", render: (s) => <ActiveBadge active={s.isActive} deleted={!!s.deletedAt} /> },
    { key: "actions", header: "Actions", align: "right", className: "w-16", render: (s) => <ActionMenu label={`Actions for ${s.name}`} actions={rowActions(s)} /> },
  ];

  return (
    <>
      <PageHeader
        icon={UsersRound}
        title="Services"
        subtitle="The bodies reports are sent to. Put staff in a service from the Users page; they then see its reports."
        actions={
          <Button icon={Plus} onClick={() => setForm({ open: true })}>
            Add service
          </Button>
        }
      />
      <DataTable
        label="Services"
        columns={columns}
        rows={data?.services ?? []}
        rowKey={(s) => s.id}
        rowHref={status === "deleted" ? undefined : (s) => `/services/${s.id}`}
        loading={loading}
        error={error}
        onRetry={load}
        search={search}
        onSearch={reset(setSearch)}
        searchPlaceholder="Search services"
        filters={
          <>
            <Select label="Filter by kind" icon={Shapes} value={kind} onChange={(e) => reset(setKind)(e.target.value)} className="w-44">
              <option value="">Any kind</option>
              {SERVICE_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
            <Select label="Filter by status" icon={CircleDot} value={status} onChange={(e) => reset(setStatus)(e.target.value as StatusFilter)} className="w-44">
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="deleted">Deleted</option>
            </Select>
          </>
        }
        filtered={!!(search || status || kind)}
        onClearFilters={() => {
          setSearch("");
          setStatus("");
          setKind("");
          setPage(1);
        }}
        onExport={exportAll}
        sort={sort}
        onSort={reset(setSort)}
        page={page}
        pageSize={pageSize}
        total={data?.total ?? 0}
        onPage={setPage}
        onPageSize={reset(setPageSize)}
        emptyTitle={status === "deleted" ? "No deleted services" : "No services yet"}
        emptyHint={status === "deleted" ? undefined : "Add the police, ambulance and fire services reports should reach."}
      />
      <ServiceForm
        open={form.open}
        serviceId={form.serviceId}
        onClose={() => setForm({ open: false })}
        onSaved={(service) => {
          toast.success(form.serviceId ? `${service.name} was saved` : `${service.name} was added`);
          setForm({ open: false });
          load();
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission={P.MANAGE_SERVICES}>
      <ServicesPage />
    </RequirePermission>
  );
}
