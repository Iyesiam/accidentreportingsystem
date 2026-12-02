"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Ban, CircleCheck, CircleDot, Eye, Pencil, Plus, RotateCcw, Tags, Trash2 } from "lucide-react";
import { RequirePermission } from "@/components/auth/AuthProvider";
import { serviceIcon } from "@/components/reports/ReportBits";
import { TypeForm } from "@/components/services/TypeForm";
import { useTypeActions } from "@/components/services/useTypeActions";
import { ActionMenu } from "@/components/ui/ActionMenu";
import type { MenuAction } from "@/components/ui/ActionMenu";
import { ActiveBadge, Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import type { Column, SortState } from "@/components/ui/DataTable";
import { Select } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage, query } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { P } from "@/lib/permissions";
import { typeIcon } from "@/lib/report";
import type { AccidentTypeList, AccidentTypeRow } from "@/lib/staffReports";

type StatusFilter = "" | "active" | "inactive" | "deleted";

/** Accident types: the big buttons reporters tap, in order, and where each one's reports go. */
function TypesPage() {
  const toast = useToast();
  const [status, setStatus] = useState<StatusFilter>("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "order", order: "asc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<AccidentTypeList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ open: boolean; typeId?: number }>({ open: false });

  const params = useMemo(
    () => ({
      search,
      deleted: status === "deleted" ? "true" : undefined,
      active: status === "active" ? "true" : status === "inactive" ? "false" : undefined,
      sort: sort.key,
      order: sort.order,
    }),
    [search, status, sort],
  );
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const res = await api<AccidentTypeList>(`/admin/accident-types${query({ ...params, page, limit: pageSize })}`);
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

  const actions = useTypeActions(load);
  const reset = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  const exportAll = async () => {
    try {
      const all = await api<AccidentTypeList>(`/admin/accident-types${query({ ...params, page: 1, limit: 100 })}`);
      downloadCsv<AccidentTypeRow>(
        "accident-types",
        [
          { header: "Order", value: (t) => t.sortOrder },
          { header: "Type", value: (t) => t.name },
          { header: "Description", value: (t) => t.description },
          { header: "Sent to", value: (t) => t.services.map((s) => s.name).join("; ") },
          { header: "Reports", value: (t) => t.reportCount },
          { header: "Status", value: (t) => (t.deletedAt ? "Deleted" : t.isActive ? "Active" : "Inactive") },
        ],
        all.types,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const rowActions = (t: AccidentTypeRow): MenuAction[] => {
    if (t.deletedAt) return [{ label: "Restore", icon: RotateCcw, onSelect: () => actions.restore(t) }];
    return [
      { label: "View", icon: Eye, href: `/accident-types/${t.id}` },
      { label: "Edit", icon: Pencil, onSelect: () => setForm({ open: true, typeId: t.id }) },
      t.isActive ? { label: "Deactivate", icon: Ban, onSelect: () => actions.deactivate(t) } : { label: "Activate", icon: CircleCheck, onSelect: () => actions.activate(t) },
      { label: "Delete", icon: Trash2, tone: "danger", separated: true, onSelect: () => actions.remove(t) },
    ];
  };

  const columns: Column<AccidentTypeRow>[] = [
    { key: "order", header: "#", sortable: true, className: "w-12 tabular-nums text-muted", render: (t) => t.sortOrder },
    {
      key: "name",
      header: "Type",
      sortable: true,
      render: (t) => (
        <div className="flex items-center gap-3">
          <IconCircle icon={typeIcon(t.icon)} size="xl" tone="brand" />
          <div className="min-w-0">
            {t.deletedAt ? (
              <p className="font-semibold text-ink">{t.name}</p>
            ) : (
              <Link href={`/accident-types/${t.id}`} className="font-semibold text-ink hover:text-brand-strong">
                {t.name}
              </Link>
            )}
            <p className="max-w-sm truncate text-xs text-muted">{t.description ?? "No description"}</p>
          </div>
        </div>
      ),
    },
    {
      key: "services",
      header: "Sent to",
      className: "hidden md:table-cell",
      render: (t) =>
        t.services.length === 0 ? (
          <span className="text-xs text-muted">The control room routes it</span>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {t.services.map((s) => (
              <Badge key={s.id} icon={serviceIcon(s.kind)} tone={s.active ? "neutral" : "warning"}>
                {s.name}
              </Badge>
            ))}
          </div>
        ),
    },
    { key: "reportCount", header: "Reports", sortable: true, align: "right", className: "tabular-nums", render: (t) => t.reportCount },
    { key: "status", header: "Status", render: (t) => <ActiveBadge active={t.isActive} deleted={!!t.deletedAt} /> },
    { key: "actions", header: "Actions", align: "right", className: "w-16", render: (t) => <ActionMenu label={`Actions for ${t.name}`} actions={rowActions(t)} /> },
  ];

  return (
    <>
      <PageHeader
        icon={Tags}
        title="Accident types"
        subtitle="The buttons reporters tap first, in this order. Each sends its reports to the services shown."
        actions={
          <Button icon={Plus} onClick={() => setForm({ open: true })}>
            Add type
          </Button>
        }
      />
      <DataTable
        label="Accident types"
        columns={columns}
        rows={data?.types ?? []}
        rowKey={(t) => t.id}
        rowHref={status === "deleted" ? undefined : (t) => `/accident-types/${t.id}`}
        loading={loading}
        error={error}
        onRetry={load}
        search={search}
        onSearch={reset(setSearch)}
        searchPlaceholder="Search types"
        filters={
          <Select label="Filter by status" icon={CircleDot} value={status} onChange={(e) => reset(setStatus)(e.target.value as StatusFilter)} className="w-44">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="deleted">Deleted</option>
          </Select>
        }
        filtered={!!(search || status)}
        onClearFilters={() => {
          setSearch("");
          setStatus("");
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
        emptyTitle={status === "deleted" ? "No deleted types" : "No accident types yet"}
        emptyHint={status === "deleted" ? undefined : "Reporters need at least one button to tap."}
      />
      <TypeForm
        open={form.open}
        typeId={form.typeId}
        onClose={() => setForm({ open: false })}
        onSaved={(type) => {
          toast.success(form.typeId ? `${type.name} was saved` : `${type.name} was added`);
          setForm({ open: false });
          load();
        }}
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission={P.MANAGE_ACCIDENT_TYPES}>
      <TypesPage />
    </RequirePermission>
  );
}
