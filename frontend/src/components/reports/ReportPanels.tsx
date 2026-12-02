"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BadgeCheck,
  Ban,
  Car,
  CheckCheck,
  CircleSlash,
  Copy,
  Crosshair,
  ExternalLink,
  Hand,
  History,
  Lock,
  MapPin,
  MessageSquareText,
  Phone,
  Radio,
  Reply,
  RotateCcw,
  Save,
  Send,
  ShieldAlert,
  Siren,
  Smartphone,
  Timer,
  TriangleAlert,
  UserRoundCheck,
  UserRoundX,
  Users,
  UsersRound,
} from "lucide-react";
import { MapView } from "@/components/map/MapView";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { Lightbox, MediaGrid } from "@/components/report/Media";
import { formatWhen } from "@/components/report/time";
import { Uploader } from "@/components/compose/Uploader";
import { useAttachments } from "@/components/compose/useAttachments";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader, Detail, Note } from "@/components/ui/Card";
import { useConfirm } from "@/components/ui/Confirm";
import type { ConfirmOptions } from "@/components/ui/Confirm";
import { SelectField, TextAreaField } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { useToast } from "@/components/ui/Toast";
import { Toggle } from "@/components/ui/Toggle";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";
import { DISPATCH_FLOW, DISPATCH_STATUS, REPORT_STATUS, span } from "@/lib/staffReports";
import type { Assignee, Dispatch, DispatchStatus, ReportDetail, ReportStatus } from "@/lib/staffReports";
import type { Attachment } from "@/lib/types";
import { DispatchBadge, FlagBadges, QueueBadge, ReportStatusBadge, SeverityBadge, serviceIcon, useActiveServices } from "./ReportBits";

type Change = (detail: ReportDetail) => void;

/** Calls the API, shows the new report and says what happened; the error, if any, as a toast. */
function useAct(onChange: Change) {
  const toast = useToast();
  return async (path: string, method: "POST" | "PUT", body?: unknown) => {
    try {
      const res = await api<ReportDetail>(path, { method, body });
      onChange(res);
      if (res.message) toast.success(res.message);
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    }
  };
}

/** A confirm dialog whose action calls the API; the dialog shows its error. */
function useConfirmAct(onChange: Change) {
  const confirm = useConfirm();
  const toast = useToast();
  return (options: Omit<ConfirmOptions, "action">, request: (text: string) => { path: string; method: "POST" | "PUT"; body?: unknown }) =>
    confirm({
      ...options,
      action: async (text) => {
        const r = request(text.trim());
        const res = await api<ReportDetail>(r.path, { method: r.method, body: r.body });
        onChange(res);
        if (res.message) toast.success(res.message);
      },
    });
}

// ── The accident ──────────────────────────────────────

export function OverviewCard({ data }: { data: ReportDetail }) {
  const { report } = data;
  const [open, setOpen] = useState<Attachment | null>(null);
  const toast = useToast();
  const coords = `${report.latitude.toFixed(6)}, ${report.longitude.toFixed(6)}`;
  const firstResponse = span(report.createdAt, report.firstResponseAt);
  const cleared = span(report.createdAt, report.clearedAt);

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 p-5 pb-4">
        <ReportStatusBadge status={report.status} />
        <SeverityBadge severity={report.severity} />
        <FlagBadges report={report} />
        <QueueBadge queue={report.queue} />
        {report.verifiedAt && report.status !== "verified" && (
          <Badge icon={BadgeCheck} tone="success">
            Confirmed
          </Badge>
        )}
        {report.duplicateOfReference && (
          <Badge icon={Copy}>
            Duplicate of{" "}
            <Link href={`/reports/${report.duplicateOf}`} className="ml-1 font-mono underline">
              {report.duplicateOfReference}
            </Link>
          </Badge>
        )}
      </div>

      <div className="relative mx-5 overflow-hidden rounded-panel">
        <MapView latitude={report.latitude} longitude={report.longitude} className="h-72" label={`Map of the accident${report.place ? `: ${report.place}` : ""}`} />
        <div className="absolute right-3 bottom-3 z-[500] flex gap-2">
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(coords).then(() => toast.success("Coordinates copied"), () => toast.error("Could not copy"))}
            className="flex h-9 items-center gap-1.5 rounded-full bg-surface pr-3 pl-1 text-xs font-semibold text-ink shadow-pop"
          >
            <IconCircle icon={Crosshair} size="sm" /> {coords}
          </button>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${report.latitude},${report.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="flex h-9 items-center gap-1.5 rounded-full bg-surface pr-3 pl-1 text-xs font-semibold text-ink shadow-pop"
          >
            <IconCircle icon={ExternalLink} size="sm" /> Google Maps
          </a>
        </div>
      </div>

      <div className="p-5">
        {report.description ? (
          <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink">{report.description}</p>
        ) : (
          <p className="text-sm text-muted">{report.source === "staff" ? "No description was written when it was logged." : "No description: the reporter only answered the questions."}</p>
        )}
        <MediaGrid files={report.attachments} onOpen={setOpen} className="mt-4 max-w-md" />

        <dl className="mt-5 grid gap-4 border-t border-line pt-5 sm:grid-cols-2 2xl:grid-cols-3">
          <Detail icon={MapPin} label="Place">
            {report.place ?? "Not named"}
            {report.accuracy ? <span className="block text-xs font-normal text-muted">Located to about {report.accuracy} m</span> : null}
          </Detail>
          <Detail icon={report.source === "staff" ? Phone : Smartphone} label={report.source === "staff" ? "Caller (logged by staff)" : report.guest ? "Reporter (no account)" : "Reporter (account)"}>
            {report.reporterName ?? "Did not give a name"}
          </Detail>
          <Detail icon={Phone} label="Phone">
            {report.reporterPhone ? (
              <a href={`tel:${report.reporterPhone}`} className="hover:text-brand-strong">
                {report.reporterPhone}
              </a>
            ) : (
              "Not given"
            )}
          </Detail>
          <Detail icon={Users} label="People hurt">
            {report.injuredCount === null ? "Not known" : report.injuredCount}
          </Detail>
          <Detail icon={Car} label="Vehicles">
            {report.vehiclesCount === null ? "Not known" : report.vehiclesCount}
          </Detail>
          <Detail icon={Timer} label="Timing">
            Reported {formatDateTime(report.createdAt)}
            <span className="block text-xs font-normal text-muted">
              {firstResponse ? `First answer after ${firstResponse}` : "No service has answered yet"}
              {cleared ? ` · cleared after ${cleared}` : ""}
            </span>
          </Detail>
        </dl>
      </div>
      {open && <Lightbox file={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

/** Reports close by in place and time: often the same accident, reported twice. */
export function NearbyCard({ data, onChange }: { data: ReportDetail; onChange: Change }) {
  const { report, nearby, canManage } = data;
  const confirmAct = useConfirmAct(onChange);
  const finished = report.status === "closed" || report.status === "rejected";
  if (nearby.length === 0) return null;
  return (
    <Card className="p-6">
      <CardHeader icon={Copy} title="Maybe the same accident" hint="Other reports within about 300 m and 6 hours of this one." />
      <ul className="mt-4 divide-y divide-line">
        {nearby.map((n) => (
          <li key={n.id} className="flex flex-wrap items-center gap-3 py-3">
            <IconCircle icon={MapPin} size="lg" tone="subtle" />
            <div className="min-w-0 flex-1">
              <Link href={`/reports/${n.id}`} className="font-semibold text-ink hover:text-brand-strong">
                {n.typeName ?? "Accident"} · <span className="font-mono">{n.reference}</span>
              </Link>
              <p className="truncate text-xs text-muted">
                {formatWhen(n.createdAt)}
                {n.place ? ` · ${n.place}` : ""}
              </p>
            </div>
            <ReportStatusBadge status={n.status} />
            {canManage && !finished && (
              <Button
                size="sm"
                variant="secondary"
                icon={Copy}
                onClick={() =>
                  confirmAct(
                    {
                      title: `Mark as a duplicate of ${n.reference}?`,
                      message: "This report is rejected and every service still on it stands down. The reporter is told someone had already reported it.",
                      confirmLabel: "Mark as duplicate",
                      tone: "warning",
                      icon: Copy,
                    },
                    () => ({ path: `/admin/reports/${report.id}/review`, method: "PUT", body: { action: "reject", duplicateOf: n.reference, reply: true } }),
                  )
                }
              >
                Duplicate of this
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Every update, oldest first: the reporter's messages, replies, notes, each service's steps. */
export function HistoryCard({ data }: { data: ReportDetail }) {
  const { report, updates } = data;
  const [open, setOpen] = useState<Attachment | null>(null);
  return (
    <Card className="p-6">
      <CardHeader icon={History} title="What has been done" hint="Every step, oldest first. Dashed ones are for staff only; the reporter sees the rest." />
      {updates.length === 0 ? (
        <p className="mt-5 text-sm text-muted">Nothing yet: no service has answered.</p>
      ) : (
        <ol className="hd-stagger mt-5 space-y-5">
          {updates.map((u) => {
            const fromReporter = report.source === "public" && (u.authorId === null || u.authorId === report.reportedBy);
            const name = fromReporter ? (report.reporterName ?? "The reporter") : (u.authorName ?? "Someone");
            const moved = u.toStatus && u.toStatus !== u.fromStatus;
            const isDispatch = u.dispatchId !== null && u.toStatus && u.toStatus in DISPATCH_STATUS;
            return (
              <li key={u.id} className="flex gap-3">
                <Avatar name={name} size="sm" tone={fromReporter ? "ink" : "soft"} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-ink">{name}</p>
                    {u.authorServiceName && !fromReporter && <Badge icon={serviceIcon(null)}>{u.authorServiceName}</Badge>}
                    {fromReporter ? (
                      <Badge icon={Smartphone} tone="brand">
                        Reporter
                      </Badge>
                    ) : u.internal ? (
                      <Badge icon={Lock}>Staff only</Badge>
                    ) : (
                      <Badge icon={Reply} tone="success">
                        Sent to the reporter
                      </Badge>
                    )}
                    {moved &&
                      (isDispatch ? (
                        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                          {u.serviceName}: <DispatchBadge status={u.toStatus as DispatchStatus} />
                        </span>
                      ) : u.toStatus! in REPORT_STATUS ? (
                        <ReportStatusBadge status={u.toStatus as ReportStatus} />
                      ) : null)}
                    <p className="text-xs text-muted" title={formatDateTime(u.createdAt)}>
                      {formatWhen(u.createdAt)}
                    </p>
                  </div>
                  <p
                    className={cn(
                      "mt-1.5 rounded-panel p-3 text-sm whitespace-pre-line text-ink-2",
                      fromReporter ? "bg-brand-soft" : u.internal ? "border border-dashed border-line" : "bg-subtle",
                    )}
                  >
                    {u.comment}
                  </p>
                  <MediaGrid files={u.attachments} onOpen={setOpen} className="mt-2 max-w-xs" />
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {open && <Lightbox file={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}

// ── Working it ──────────────────────────────────────

/** One service's part: where it has got, who holds it, and the next steps for those who may move it. */
function DispatchRow({ data, dispatch, me, onChange }: { data: ReportDetail; dispatch: Dispatch; me: number; onChange: Change }) {
  const { report, canManage, dispatchesICanWork } = data;
  const act = useAct(onChange);
  const confirmAct = useConfirmAct(onChange);
  const [busy, setBusy] = useState<string | null>(null);
  const [assignees, setAssignees] = useState<Assignee[] | null>(null);
  const [choice, setChoice] = useState(String(dispatch.assignedTo ?? ""));
  useEffect(() => setChoice(String(dispatch.assignedTo ?? "")), [dispatch.assignedTo]);

  const mine = dispatchesICanWork.includes(dispatch.serviceId);
  const Icon = serviceIcon(dispatch.serviceKind);
  const at = DISPATCH_FLOW.indexOf(dispatch.status);
  // forward steps: the next one first; steps may be skipped (on the way → done)
  const next = dispatch.status === "declined" || dispatch.status === "completed" ? [] : DISPATCH_FLOW.slice(at + 1);
  const base = `/admin/reports/${report.id}/dispatches/${dispatch.serviceId}`;

  const move = async (status: DispatchStatus) => {
    setBusy(status);
    await act(base, "PUT", { status });
    setBusy(null);
  };
  const assign = async (userId: number | null) => {
    setBusy("assign");
    await act(`${base}/assign`, "PUT", { userId });
    setBusy(null);
  };

  useEffect(() => {
    if (canManage && mine && assignees === null)
      api<{ assignees: Assignee[] }>(`/admin/reports/assignees?serviceId=${dispatch.serviceId}`)
        .then((r) => setAssignees(r.assignees))
        .catch(() => setAssignees([]));
  }, [canManage, mine, assignees, dispatch.serviceId]);

  const when = dispatch.completedAt ?? dispatch.arrivedAt ?? dispatch.acknowledgedAt;

  return (
    <li className="rounded-panel border border-line p-3">
      <div className="flex items-center gap-3">
        <IconCircle icon={Icon} size="xl" tone={dispatch.status === "declined" ? "subtle" : "brand"} />
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-sm font-semibold", dispatch.status === "declined" ? "text-muted line-through" : "text-ink")}>{dispatch.serviceName}</p>
          <p className="truncate text-xs text-muted">
            {dispatch.assignedToName ? `${dispatch.assignedToName} has it` : "Nobody holds it"}
            {when ? ` · ${formatWhen(when)}` : ` · alerted ${formatWhen(dispatch.createdAt)}`}
          </p>
        </div>
        <DispatchBadge status={dispatch.status} />
      </div>

      {mine && (
        <div className="mt-3 space-y-2.5 border-t border-line pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {next.length > 0 && (
              <Button size="sm" icon={DISPATCH_STATUS[next[0]].icon} loading={busy === next[0]} disabled={!!busy} onClick={() => move(next[0])}>
                {DISPATCH_STATUS[next[0]].action}
              </Button>
            )}
            {dispatch.assignedTo !== me && (!dispatch.assignedTo || canManage) && dispatch.status !== "declined" && (
              <Button size="sm" variant="secondary" icon={Hand} loading={busy === "assign"} disabled={!!busy} onClick={() => assign(me)}>
                Take it
              </Button>
            )}
            {dispatch.assignedTo === me && (
              <Button size="sm" variant="secondary" icon={UserRoundX} loading={busy === "assign"} disabled={!!busy} onClick={() => assign(null)}>
                Let go
              </Button>
            )}
            {canManage && (dispatch.status === "declined" || dispatch.status === "completed") && (
              <Button size="sm" variant="secondary" icon={Radio} loading={busy === "notified"} disabled={!!busy} onClick={() => move("notified")}>
                Alert again
              </Button>
            )}
            {next.length > 0 && (
              <span className="ml-auto">
                <ActionMenu
                  label={`More for ${dispatch.serviceName}`}
                  actions={[
                    // later steps, for when one was skipped (on the way → done)
                    ...next.slice(1).map((s) => ({ label: `Skip to: ${DISPATCH_STATUS[s].label}`, icon: DISPATCH_STATUS[s].icon, onSelect: () => move(s) })),
                    {
                      label: "Decline",
                      icon: Ban,
                      tone: "danger" as const,
                      separated: next.length > 1,
                      onSelect: () =>
                        confirmAct(
                          {
                            title: `Decline for ${dispatch.serviceName}?`,
                            message: "Say why, so the control room can send someone else. The other services keep working it.",
                            confirmLabel: "Decline",
                            tone: "danger",
                            icon: Ban,
                            input: { label: "Why", placeholder: "e.g. no ambulance free in this area for 40 minutes", required: true },
                          },
                          (comment) => ({ path: base, method: "PUT", body: { status: "declined", comment } }),
                        ),
                    },
                  ]}
                />
              </span>
            )}
          </div>
          {canManage && assignees && assignees.length > 0 && dispatch.status !== "declined" && (
            <div className="flex items-end gap-2">
              <SelectField label="Give it to" icon={UserRoundCheck} value={choice} onChange={(e) => setChoice(e.target.value)} className="min-w-0 flex-1">
                <option value="">Nobody</option>
                {assignees.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.fullName}
                    {a.admin ? " (control room)" : ""}
                  </option>
                ))}
              </SelectField>
              <Button variant="secondary" icon={Save} disabled={!!busy || choice === String(dispatch.assignedTo ?? "")} onClick={() => assign(choice ? Number(choice) : null)}>
                Assign
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function ServicesCard({ data, me, onChange }: { data: ReportDetail; me: number; onChange: Change }) {
  const { report, canWork } = data;
  const services = useActiveServices();
  const act = useAct(onChange);
  const [serviceId, setServiceId] = useState("");
  const [busy, setBusy] = useState(false);
  const taken = new Set(report.dispatches.filter((d) => d.status !== "declined").map((d) => d.serviceId));
  const free = services.filter((s) => !taken.has(s.id));

  const callIn = async () => {
    setBusy(true);
    if (await act(`/admin/reports/${report.id}/dispatches`, "POST", { serviceId: Number(serviceId) })) setServiceId("");
    setBusy(false);
  };

  return (
    <Card className="p-6">
      <CardHeader icon={Siren} title="Services" hint="Each service moves its own part along. The reporter sees every step." />
      {report.dispatches.length === 0 ? (
        <Note icon={TriangleAlert} tone="warning" className="mt-4">
          No service has this report yet. {canWork ? "Send it to one below." : "The control room will send it to one."}
        </Note>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {report.dispatches.map((d) => (
            <DispatchRow key={d.id} data={data} dispatch={d} me={me} onChange={onChange} />
          ))}
        </ul>
      )}
      {canWork && free.length > 0 && (
        <div className="mt-4 flex items-end gap-2 border-t border-line pt-4">
          <SelectField label="Call in another service" icon={UsersRound} value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="min-w-0 flex-1">
            <option value="">Choose a service</option>
            {free.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </SelectField>
          <Button icon={Send} loading={busy} disabled={!serviceId} onClick={callIn}>
            Send
          </Button>
        </div>
      )}
    </Card>
  );
}

/** The control room's decisions: confirm, close, reject, reopen, hand back. */
export function ControlRoomCard({ data, onChange }: { data: ReportDetail; onChange: Change }) {
  const { report } = data;
  const confirmAct = useConfirmAct(onChange);
  const finished = report.status === "closed" || report.status === "rejected";
  const review = (body: Record<string, unknown>) => ({ path: `/admin/reports/${report.id}/review`, method: "PUT" as const, body });

  return (
    <Card className="p-6">
      <CardHeader
        icon={ShieldAlert}
        title="Control room"
        hint={report.queue === "admins" ? "This report is in the control room's queue." : finished ? "This report is finished." : "Confirm it, close it once cleared, or reject a false one."}
      />
      <div className="mt-4 grid gap-2">
        {!finished && !report.verifiedAt && (
          <Button
            variant="secondary"
            icon={BadgeCheck}
            onClick={() =>
              confirmAct(
                { title: "Confirm this accident?", message: "It is marked as real: services treat it with priority. The reporter sees \"Confirmed\".", confirmLabel: "Confirm", tone: "success", icon: BadgeCheck },
                () => review({ action: "verify" }),
              )
            }
          >
            Confirm it is real
          </Button>
        )}
        {!finished && (
          <Button
            variant={report.status === "cleared" ? "primary" : "secondary"}
            icon={CheckCheck}
            onClick={() =>
              confirmAct(
                {
                  title: "Close this report?",
                  message: report.status === "cleared" ? "Every service is done. The report is finished." : "Services still on it are marked done. Close only when the scene is clear.",
                  confirmLabel: "Close",
                  tone: "success",
                  icon: CheckCheck,
                  input: { label: "A word for the reporter", placeholder: "e.g. The road is open again. Thank you for reporting." },
                },
                (comment) => review({ action: "close", comment, reply: !!comment }),
              )
            }
          >
            Close
          </Button>
        )}
        {!finished && (
          <Button
            variant="secondary"
            icon={CircleSlash}
            onClick={() =>
              confirmAct(
                {
                  title: "Reject this report?",
                  message: "For a false or prank report. Every service still on it stands down. The reason stays among staff.",
                  confirmLabel: "Reject",
                  tone: "danger",
                  icon: CircleSlash,
                  input: { label: "Why", placeholder: "e.g. the police found no accident at this place", required: true },
                },
                (comment) => review({ action: "reject", comment }),
              )
            }
          >
            Reject as false
          </Button>
        )}
        {!finished && (
          <Button
            variant="secondary"
            icon={Copy}
            onClick={() =>
              confirmAct(
                {
                  title: "A duplicate?",
                  message: "Give the reference of the report this one repeats. This one is rejected; the reporter is told services are working the other.",
                  confirmLabel: "Mark as duplicate",
                  tone: "warning",
                  icon: Copy,
                  input: { label: "The other report's reference", placeholder: "RA7K3M9Q", required: true },
                },
                (reference) => review({ action: "reject", duplicateOf: reference, reply: true }),
              )
            }
          >
            Duplicate of another
          </Button>
        )}
        {report.queue === "admins" && !finished && (
          <Button
            variant="secondary"
            icon={UsersRound}
            onClick={() =>
              confirmAct(
                { title: "Hand back to the services?", message: "It leaves the control room's queue. Nothing else changes.", confirmLabel: "Hand back", tone: "brand", icon: UsersRound },
                (comment) => review({ action: "done", comment }),
              )
            }
          >
            Hand back to the services
          </Button>
        )}
        {finished && (
          <Button
            variant="secondary"
            icon={RotateCcw}
            onClick={() =>
              confirmAct(
                { title: "Reopen this report?", message: "It goes back to received, and the services still on it pick it up again.", confirmLabel: "Reopen", tone: "warning", icon: RotateCcw, input: { label: "Why", required: true } },
                (comment) => review({ action: "reopen", comment }),
              )
            }
          >
            Reopen
          </Button>
        )}
      </div>
    </Card>
  );
}

/** For service staff: hand a report the service cannot settle to the control room. */
export function EscalateCard({ data, onChange }: { data: ReportDetail; onChange: Change }) {
  const confirmAct = useConfirmAct(onChange);
  return (
    <Card className="p-6">
      <CardHeader icon={ShieldAlert} title="Need the control room?" hint="When your service cannot settle it: a wrong place, no one to send, something bigger." />
      <Button
        variant="secondary"
        icon={ArrowUpRight}
        className="mt-4 w-full"
        onClick={() =>
          confirmAct(
            {
              title: "Escalate to the control room?",
              message: "It joins the control room's queue; any admin there picks it up. Your service keeps its part.",
              confirmLabel: "Escalate",
              tone: "warning",
              icon: ShieldAlert,
              input: { label: "What the control room should know", required: true },
            },
            (comment) => ({ path: `/admin/reports/${data.report.id}/escalate`, method: "POST", body: { comment } }),
          )
        }
      >
        Escalate
      </Button>
    </Card>
  );
}

/** A note among staff, or a message the reporter sees; photos or files with it. */
export function NoteCard({ data, onChange }: { data: ReportDetail; onChange: Change }) {
  const { report } = data;
  const toast = useToast();
  const files = useAttachments();
  const canReply = report.source === "public";
  const [reply, setReply] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await api<ReportDetail>(`/admin/reports/${report.id}/updates`, {
        method: "POST",
        body: { comment: text.trim() || "Files attached", reply: canReply && reply, attachments: files.claims },
      });
      onChange(res);
      setText("");
      files.reset();
      toast.success(res.message ?? "Added");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const ready = (text.trim().length >= 2 || files.claims.length > 0) && !files.busy && !saving;

  return (
    <Card className="p-6">
      <CardHeader icon={MessageSquareText} title={reply ? "Message the reporter" : "Add a note"} hint={reply ? "They see it on their report's page, from your service." : "Only staff see it. Say what was done and what happens next."} />
      <form onSubmit={submit} className="mt-4 space-y-3">
        {error && (
          <Note icon={TriangleAlert} tone="danger">
            {error}
          </Note>
        )}
        {canReply && (
          <div className="flex items-center justify-between gap-3 rounded-panel bg-subtle px-4 py-3">
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink">Send to the reporter</span>
              <span className="block text-xs text-muted">{reply ? "They see it." : "Off: a note for staff only."}</span>
            </span>
            <Toggle state={reply ? "on" : "off"} label="Send to the reporter" onChange={() => setReply((r) => !r)} />
          </div>
        )}
        <TextAreaField
          ref={box}
          label={reply ? "Message" : "Note"}
          icon={reply ? Reply : Lock}
          rows={4}
          maxLength={4000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={reply ? "e.g. An ambulance is on the way. Keep the injured still." : "e.g. Unit 12 sent, two officers"}
        />
        <Uploader files={files} compact />
        <Button type="submit" icon={reply ? Send : MessageSquareText} loading={saving} disabled={!ready} className="w-full">
          {reply ? "Send to the reporter" : "Add note"}
        </Button>
      </form>
    </Card>
  );
}
