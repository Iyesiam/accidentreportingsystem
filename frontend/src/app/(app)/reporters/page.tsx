"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CircleDot, Contact, Eye, UserCog } from "lucide-react";
import { RequirePermission, useAuth } from "@/components/auth/AuthProvider";
import { ActionMenu } from "@/components/ui/ActionMenu";
import type { MenuAction } from "@/components/ui/ActionMenu";
import { Avatar } from "@/components/ui/Avatar";
import { UserStatusBadge } from "@/components/ui/Badge";
import { DataTable } from "@/components/ui/DataTable";
import type { Column, SortState } from "@/components/ui/DataTable";
import { Select } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage, query } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { formatDate, formatDateTime } from "@/lib/format";
import { P } from "@/lib/permissions";
import type { Paged, User } from "@/lib/types";

type Reporter = User & { reports: { total: number; open: number } };
type ReporterList = Paged & { users: Reporter[] };

/** People who signed up to follow their reports, with how many each sent. Staff look them up while working a report. */
function ReportersPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortState>({ key: "createdAt", order: "desc" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [data, setData] = useState<ReporterList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const params = useMemo(() => ({ search, status: status || undefined, sort: sort.key, order: sort.order }), [search, status, sort]);
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const res = await api<ReporterList>(`/admin/reporters${query({ ...params, page, limit: pageSize })}`);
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

  const reset = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  const exportAll = async () => {
    try {
      const all = await api<ReporterList>(`/admin/reporters${query({ ...params, page: 1, limit: 100 })}`);
      downloadCsv<Reporter>(
        "reporters",
        [
          { header: "Name", value: (c) => c.fullName },
          { header: "Email", value: (c) => c.email },
          { header: "Phone", value: (c) => c.phone },
          { header: "Reports", value: (c) => c.reports.total },
          { header: "In progress", value: (c) => c.reports.open },
          { header: "Status", value: (c) => c.status },
          { header: "Joined", value: (c) => formatDate(c.createdAt) },
        ],
        all.users,
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const columns: Column<Reporter>[] = [
    {
      key: "fullName",
      header: "Reporter",
      sortable: true,
      render: (c) => (
        <div className="flex items-center gap-3">
          <Avatar name={c.fullName} size="sm" />
          <div className="min-w-0">
            <Link href={`/reporters/${c.id}`} className="font-semibold text-ink hover:text-brand-strong">
              {c.fullName}
            </Link>
            <p className="truncate text-xs text-muted">{c.email}</p>
          </div>
        </div>
      ),
    },
    { key: "phone", header: "Phone", className: "hidden lg:table-cell", render: (c) => c.phone ?? <span className="text-muted">None</span> },
    {
      key: "reports",
      header: "Reports",
      align: "right",
      className: "tabular-nums",
      render: (c) => (
        <span>
          {c.reports.total}
          {c.reports.open > 0 && <span className="ml-1 text-xs font-semibold text-brand-strong">({c.reports.open} in progress)</span>}
        </span>
      ),
    },
    { key: "lastLoginAt", header: "Last sign-in", sortable: true, className: "hidden md:table-cell", render: (c) => (c.lastLoginAt ? formatDateTime(c.lastLoginAt) : "Never") },
    { key: "createdAt", header: "Joined", sortable: true, className: "hidden md:table-cell", render: (c) => formatDate(c.createdAt) },
    { key: "status", header: "Status", render: (c) => <UserStatusBadge status={c.status} /> },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      className: "w-16",
      render: (c) => {
        const actions: MenuAction[] = [{ label: "View", icon: Eye, href: `/reporters/${c.id}` }];
        if (can(P.VIEW_USERS)) actions.push({ label: "Account settings", icon: UserCog, href: `/users/${c.id}` });
        return <ActionMenu label={`Actions for ${c.fullName}`} actions={actions} />;
      },
    },
  ];

  return (
    <>
      <PageHeader icon={Contact} title="Reporters" subtitle="People who signed up to follow the accidents they report. Anyone can also report without an account." />
      <DataTable
        label="Reporters"
        columns={columns}
        rows={data?.users ?? []}
        rowKey={(c) => c.id}
        rowHref={(c) => `/reporters/${c.id}`}
        loading={loading}
        error={error}
        onRetry={load}
        search={search}
        onSearch={reset(setSearch)}
        searchPlaceholder="Name, email or phone"
        filters={
          <Select label="Filter by status" icon={CircleDot} value={status} onChange={(e) => reset(setStatus)(e.target.value)} className="w-44">
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Inactive</option>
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
        emptyTitle="No reporters with an account yet"
        emptyHint="People who sign up on the website to follow their reports appear here."
      />
    </>
  );
}

export default function Page() {
  return (
    <RequirePermission permission={P.VIEW_REPORTERS}>
      <ReportersPage />
    </RequirePermission>
  );
}
