"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  BadgeCheck,
  Camera,
  Car,
  Check,
  CheckCheck,
  CircleSlash,
  CloudOff,
  Construction,
  ExternalLink,
  Flame,
  HeartPulse,
  LinkIcon,
  MapPin,
  MessagesSquare,
  Phone,
  Radio,
  RotateCw,
  Search,
  Send,
  Share2,
  Siren,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import { MapView } from "@/components/map/MapView";
import { useAttachments } from "@/components/compose/useAttachments";
import { Note } from "@/components/ui/Card";
import { IconCircle } from "@/components/ui/IconCircle";
import { Bone } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { ApiError, api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { rememberReport } from "@/lib/myReports";
import { EMERGENCY_NUMBERS, severityOf, typeIcon } from "@/lib/report";
import type { ReporterMessage, ReporterPage, ReporterReport } from "@/lib/report";
import type { Attachment } from "@/lib/types";
import { MEDIA_ACCEPT } from "@/lib/uploads";
import { usePolling } from "@/lib/usePolling";
import { BigButton } from "./FlowChrome";
import { Lightbox, MediaGrid } from "./Media";
import { SERVICE_ICON } from "./SentScreen";
import { shareLink } from "./share";
import { clock, formatWhen } from "./time";

type Tone = "warning" | "danger" | "brand" | "success" | "subtle";

/** How each stage of a report looks: amber while waiting, the accent while help works, green once over. */
const STATUS_LOOK: Record<string, { tone: Tone; icon: LucideIcon }> = {
  received: { tone: "warning", icon: Radio },
  verified: { tone: "warning", icon: BadgeCheck },
  responding: { tone: "brand", icon: Siren },
  on_scene: { tone: "brand", icon: MapPin },
  cleared: { tone: "success", icon: CheckCheck },
  closed: { tone: "success", icon: CheckCheck },
  rejected: { tone: "subtle", icon: CircleSlash },
};
const DISPATCH_TONE: Record<string, Tone> = { notified: "warning", acknowledged: "brand", en_route: "brand", on_scene: "brand", completed: "success" };

const TONE_BOX: Record<Tone, string> = {
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  brand: "bg-brand-soft text-brand-strong",
  success: "bg-success-soft text-success",
  subtle: "bg-subtle text-ink-2",
};
const TONE_DOT: Record<Tone, string> = { warning: "bg-warning", danger: "bg-danger", brand: "bg-brand", success: "bg-success", subtle: "bg-faint" };

/** A status chip: its icon in a circle, then the words. */
function Chip({ tone, icon, children }: { tone: Tone; icon: LucideIcon; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full pr-2.5 pl-1 text-xs font-semibold", TONE_BOX[tone])}>
      <IconCircle icon={icon} size="xs" tone="inherit" />
      {children}
    </span>
  );
}

function Section({ title, icon, children, className }: { title: string; icon: LucideIcon; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("animate-rise rounded-card bg-surface p-4 shadow-card", className)}>
      <h2 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-ink">
        <IconCircle icon={icon} size="md" tone="subtle" />
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Where the report stands, in big words, and the four steps it goes through. */
function StatusCard({ report, checkedAt, offline, onShare }: { report: ReporterReport; checkedAt: number | null; offline: boolean; onShare: () => void }) {
  const look = STATUS_LOOK[report.status] ?? STATUS_LOOK.received;
  const current = report.finished ? -1 : report.steps.findIndex((s) => !s.at);
  const [, tick] = useState(0);
  // "checked 2 min ago" stays true without a reload
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  return (
    <section className="animate-rise overflow-hidden rounded-card bg-surface shadow-card">
      <div className="flex items-center gap-3 p-4">
        <IconCircle icon={typeIcon(report.typeIcon)} size="2xl" tone="brand" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-semibold text-ink">{report.typeName ?? "Accident"}</p>
          <p className="text-[13px] text-muted">
            <span className="font-semibold tracking-wide text-ink-2 tabular-nums">{report.reference}</span> · sent {formatWhen(report.createdAt)}
          </p>
        </div>
        <button type="button" onClick={onShare} aria-label="Share or save this page's link" className="flex size-11 items-center justify-center rounded-full bg-subtle text-ink active:scale-95">
          <Share2 className="size-[18px]" aria-hidden />
        </button>
      </div>

      <div className={cn("mx-4 flex items-center gap-3 rounded-panel p-3.5", TONE_BOX[look.tone])} role="status" aria-live="polite">
        <span className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-current/15">
          {!report.finished && <span className={cn("absolute inset-0 animate-[hd-ping_1.8s_ease-out_infinite] rounded-full", TONE_DOT[look.tone])} aria-hidden />}
          <look.icon className="relative size-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-lg leading-snug font-semibold">{report.statusLabel}</span>
          {report.why && <span className="mt-0.5 block text-[13px] leading-snug font-medium opacity-90">{report.why}</span>}
        </span>
      </div>

      {report.status !== "rejected" && (
        <ol className="px-4 pt-4 pb-1">
          {report.steps.map((s, i) => {
            const done = !!s.at;
            const now = i === current;
            const last = i === report.steps.length - 1;
            return (
              <li key={s.key} className="relative flex gap-3 pb-4">
                {!last && <span className={cn("absolute top-8 bottom-0 left-[15px] w-0.5 rounded-full", done ? "bg-success" : "bg-line")} aria-hidden />}
                <span
                  className={cn(
                    "relative flex size-8 shrink-0 items-center justify-center rounded-full",
                    done ? "bg-success text-white" : now ? "bg-brand-soft text-brand-strong ring-2 ring-brand" : "bg-subtle text-faint",
                  )}
                >
                  {done ? <Check className="size-4" strokeWidth={3} aria-hidden /> : <span className={cn("size-2 rounded-full", now ? "animate-pulse bg-brand" : "bg-current")} />}
                </span>
                <span className="flex min-w-0 flex-1 items-baseline justify-between gap-2 pt-1">
                  <span className={cn("text-[15px]", done || now ? "font-semibold text-ink" : "text-muted")}>
                    {s.label}
                    {now && <span className="sr-only"> (now)</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">{s.at ? clock(s.at) : now ? "waiting" : ""}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <p className="flex items-center gap-1.5 border-t border-line px-4 py-2.5 text-xs text-muted">
        {offline ? (
          <>
            <CloudOff className="size-3.5 text-warning" aria-hidden /> No signal: showing what was known {checkedAt ? formatWhen(new Date(checkedAt).toISOString()) : ""}
          </>
        ) : report.finished ? (
          "This report is finished."
        ) : (
          <>
            <span className="relative flex size-2">
              <span className="absolute inset-0 animate-[hd-ping_1.8s_ease-out_infinite] rounded-full bg-success" aria-hidden />
              <span className="relative size-2 rounded-full bg-success" />
            </span>
            Updates by itself · checked {checkedAt ? formatWhen(new Date(checkedAt).toISOString()) : "just now"}
          </>
        )}
      </p>
    </section>
  );
}

function ServicesCard({ report }: { report: ReporterReport }) {
  return (
    <Section title={report.finished ? "Who helped" : "Who is helping"} icon={Siren}>
      {report.services.length === 0 ? (
        <p className="text-sm text-muted">The control room is choosing who to send.</p>
      ) : (
        <ul className="space-y-2.5">
          {report.services.map((s) => (
            <li key={s.name} className="flex items-center gap-3">
              <IconCircle icon={SERVICE_ICON[s.kind] ?? Siren} size="xl" tone="brand" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-ink">{s.name}</span>
                <span className="mt-1 block">
                  <Chip tone={DISPATCH_TONE[s.status] ?? "warning"} icon={s.status === "completed" ? Check : s.status === "notified" ? Radio : Siren}>
                    {s.statusLabel}
                  </Chip>
                </span>
              </span>
              {s.phone && (
                <a href={`tel:${s.phone}`} aria-label={`Call ${s.name}`} className="flex size-11 items-center justify-center rounded-full bg-subtle text-ink active:scale-95">
                  <Phone className="size-4" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function PlaceCard({ report }: { report: ReporterReport }) {
  const maps = `https://www.google.com/maps/search/?api=1&query=${report.latitude},${report.longitude}`;
  return (
    <section className="animate-rise overflow-hidden rounded-card bg-surface shadow-card">
      <MapView latitude={report.latitude} longitude={report.longitude} className="h-44" label={`Map of where the accident is${report.place ? `: ${report.place}` : ""}`} />
      <div className="flex items-center gap-3 p-4">
        <IconCircle icon={MapPin} size="lg" tone="subtle" />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block font-medium text-ink">{report.place ?? "The place you marked"}</span>
          <span className="block text-xs text-muted tabular-nums">
            {report.latitude.toFixed(5)}, {report.longitude.toFixed(5)}
          </span>
        </span>
        <a href={maps} target="_blank" rel="noreferrer" className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-subtle pr-3.5 pl-1.5 text-sm font-semibold text-ink active:scale-95">
          <IconCircle icon={ExternalLink} size="md" tone="surface" />
          Maps
        </a>
      </div>
    </section>
  );
}

function DetailsCard({ report, onOpen }: { report: ReporterReport; onOpen: (file: Attachment) => void }) {
  const severity = severityOf(report.severity);
  const counts = [
    report.injuredCount ? `${report.injuredCount} ${report.injuredCount === 1 ? "person" : "people"} hurt` : null,
    report.vehiclesCount ? `${report.vehiclesCount} ${report.vehiclesCount === 1 ? "vehicle" : "vehicles"}` : null,
  ].filter(Boolean);
  const flags: [boolean, LucideIcon, string][] = [
    [report.peopleTrapped, Users, "Someone trapped"],
    [report.onFire, Flame, "Fire or smoke"],
    [report.blockingRoad, Construction, "Road blocked"],
  ];
  return (
    <Section title="What you reported" icon={Car}>
      <div className="flex flex-wrap gap-1.5">
        <Chip tone={severity.tone} icon={severity.icon}>
          {severity.label}
        </Chip>
        {flags
          .filter(([on]) => on)
          .map(([, icon, label]) => (
            <Chip key={label} tone="subtle" icon={icon}>
              {label}
            </Chip>
          ))}
      </div>
      {counts.length > 0 && (
        <p className="mt-3 flex items-center gap-2 text-sm text-ink-2">
          <IconCircle icon={HeartPulse} size="sm" tone="subtle" />
          {counts.join(" · ")}
        </p>
      )}
      {report.description && <p className="mt-3 rounded-panel bg-subtle p-3 text-[15px] leading-relaxed whitespace-pre-line text-ink">{report.description}</p>}
      <MediaGrid files={report.attachments} onOpen={onOpen} className="mt-3" />
      {report.contactName && <p className="mt-3 text-xs text-muted">Sent by {report.contactName}</p>}
    </Section>
  );
}

function Bubble({ message, onOpen }: { message: ReporterMessage; onOpen: (file: Attachment) => void }) {
  return (
    <li className={cn("flex flex-col", message.mine ? "items-end" : "items-start")}>
      {!message.mine && (
        <span className="mb-1 flex items-center gap-1.5 pl-1 text-xs font-semibold text-ink-2">
          <IconCircle icon={Siren} size="xs" tone="brand" />
          {message.author}
        </span>
      )}
      <div className={cn("max-w-[85%] rounded-[20px] px-3.5 py-2.5", message.mine ? "rounded-br-md bg-brand text-on-brand" : "rounded-bl-md bg-subtle text-ink")}>
        <p className="text-[15px] leading-relaxed break-words whitespace-pre-line">{message.comment}</p>
        <MediaGrid files={message.attachments} onOpen={onOpen} className="mt-2 min-w-44" />
      </div>
      <span className="mt-1 px-1 text-[11px] text-muted">{formatWhen(message.createdAt)}</span>
    </li>
  );
}

/** Writing to the services: words, photos or both. Sits at the bottom, by the thumb. */
function Composer({ reportKey, onSent }: { reportKey: string; onSent: (page: ReporterPage) => void }) {
  const files = useAttachments();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // the box grows with what is written, up to five lines
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [text]);

  const ready = (text.trim().length > 0 || files.claims.length > 0) && !files.busy && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const page = await api<ReporterPage>(`/public/reports/${reportKey}/messages`, { method: "POST", body: { comment: text.trim(), attachments: files.claims } });
      setText("");
      files.reset();
      onSent(page);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 0 ? "No signal. Your message is still here: send it again when you are back online." : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="ra-safe-bottom sticky bottom-0 z-[600] border-t border-line bg-canvas/92 pt-2.5 backdrop-blur-xl">
      <div className="mx-auto max-w-xl space-y-2 px-3">
        {error && (
          <Note icon={TriangleAlert} tone="danger">
            {error}
          </Note>
        )}
        {files.items.length > 0 && (
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {files.items.map((item) => (
              <li key={item.key} className="relative size-16 shrink-0 overflow-hidden rounded-[14px] bg-subtle">
                {item.preview &&
                  (item.video ? (
                    <video src={item.preview} muted playsInline preload="metadata" className="size-full object-cover" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.preview} alt="" className="size-full object-cover" />
                  ))}
                {item.state === "uploading" && (
                  <span className="absolute inset-x-1.5 bottom-1.5 h-1 overflow-hidden rounded-full bg-black/40">
                    <span className="block h-full rounded-full bg-white" style={{ width: `${Math.max(item.progress * 100, 6)}%` }} />
                  </span>
                )}
                {item.state === "error" && (
                  <button type="button" onClick={() => files.retry(item.key)} aria-label={`${item.error ?? "Failed"}: retry`} className="absolute inset-0 flex items-center justify-center bg-black/60 text-white">
                    <RotateCw className="size-4" aria-hidden />
                  </button>
                )}
                <button type="button" onClick={() => files.remove(item.key)} aria-label={`Remove ${item.file.name}`} className="absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/60 text-white">
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => picker.current?.click()}
            aria-label="Add photos or a video"
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-subtle text-ink active:scale-95"
          >
            <Camera className="size-5" aria-hidden />
          </button>
          <input
            ref={picker}
            type="file"
            accept={MEDIA_ACCEPT}
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) files.add([...e.target.files]);
              e.target.value = "";
            }}
          />
          <label className="sr-only" htmlFor="ra-message">
            Message to the services
          </label>
          <textarea
            id="ra-message"
            ref={box}
            rows={1}
            maxLength={2000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write to the services…"
            className="min-h-12 flex-1 resize-none rounded-[24px] border border-line bg-surface px-4 py-3 text-[16px] leading-snug text-ink placeholder:text-faint focus:border-brand focus:outline-none"
          />
          <button
            type="submit"
            disabled={!ready}
            aria-label={files.busy ? "Waiting for the uploads" : "Send"}
            className="flex size-12 shrink-0 items-center justify-center rounded-full bg-brand text-on-brand shadow-pop transition-transform active:scale-95 disabled:opacity-40 disabled:shadow-none"
          >
            {busy || files.busy ? <RotateCw className="size-5 animate-spin" aria-hidden /> : <Send className="size-5" aria-hidden />}
          </button>
        </div>
      </div>
    </form>
  );
}

function TopBar({ reference }: { reference?: string }) {
  return (
    <header className="sticky top-0 z-[600] border-b border-line bg-canvas/90 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-3">
        <Link href="/report" aria-label="Back to reporting" className="flex size-10 items-center justify-center rounded-full bg-subtle text-ink active:scale-95">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <p className="min-w-0 flex-1 truncate px-1 text-[15px] font-semibold text-ink">{reference ? `Report ${reference}` : "Your report"}</p>
        <a
          href={`tel:${EMERGENCY_NUMBERS[0].number}`}
          className="flex h-10 items-center gap-1.5 rounded-full bg-danger-soft pr-3 pl-1.5 text-sm font-semibold text-danger active:scale-95"
          aria-label={`Call the police on ${EMERGENCY_NUMBERS[0].number}`}
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-danger/15">
            <Phone className="size-3.5" aria-hidden />
          </span>
          {EMERGENCY_NUMBERS[0].number}
        </a>
      </div>
    </header>
  );
}

function FollowSkeleton() {
  return (
    <div role="status" aria-label="Loading your report…" className="animate-fade space-y-4">
      <div className="rounded-card bg-surface p-4 shadow-card">
        <div className="flex items-center gap-3">
          <Bone className="size-12" />
          <div className="flex-1 space-y-2">
            <Bone className="h-4 w-36" />
            <Bone className="h-3 w-48" />
          </div>
        </div>
        <div className="hd-skeleton mt-4 h-16 rounded-panel" />
        <div className="mt-4 space-y-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Bone className="size-8" />
              <Bone className="h-3.5 w-40" />
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-card bg-surface p-4 shadow-card">
        <Bone className="h-4 w-32" />
        <div className="mt-4 flex items-center gap-3">
          <Bone className="size-10" />
          <Bone className="h-3.5 w-44" />
        </div>
      </div>
      <div className="hd-skeleton h-60 rounded-card" />
    </div>
  );
}

/**
 * A report as the person who sent it follows it, opened by its private link:
 * where it stands, who is coming, what they sent, and a conversation with the
 * services. It checks for news by itself while open.
 */
export function FollowReport({ reportKey }: { reportKey: string }) {
  const toast = useToast();
  const [data, setData] = useState<ReporterPage | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [open, setOpen] = useState<Attachment | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const take = useCallback(
    (page: ReporterPage) => {
      setData(page);
      setError(null);
      setCheckedAt(Date.now());
      // opened here: it is in this phone's list from now on
      const r = page.report;
      rememberReport({ key: reportKey, reference: r.reference, typeName: r.typeName, typeIcon: r.typeIcon, createdAt: r.createdAt });
    },
    [reportKey],
  );

  const load = useCallback(async () => {
    try {
      take(await api<ReporterPage>(`/public/reports/${reportKey}`));
    } catch (err) {
      setError({ status: err instanceof ApiError ? err.status : 0, message: errorMessage(err) });
    }
  }, [reportKey, take]);

  const gone = error?.status === 404;
  // news arrives while the page is open; a finished report or a wrong link has none
  usePolling(load, 15_000, !gone && !data?.report.finished);

  const share = async () => {
    if (!data) return;
    const result = await shareLink(window.location.href, `Accident report ${data.report.reference}`);
    if (result === "copied") toast.success("Link copied. Keep it somewhere safe.");
    else if (result === "failed") toast.error(`Could not copy. Keep the reference ${data.report.reference} instead.`);
  };

  const sent = (page: ReporterPage) => {
    take(page);
    requestAnimationFrame(() => end.current?.scrollIntoView({ behavior: "smooth", block: "end" }));
  };

  if (gone) {
    return (
      <div className="flex min-h-dvh flex-col">
        <TopBar />
        <main className="mx-auto flex w-full max-w-xl flex-1 animate-rise flex-col items-center justify-center px-6 pb-10 text-center">
          <IconCircle icon={LinkIcon} size="2xl" tone="subtle" />
          <h1 className="mt-4 text-xl font-semibold text-ink">This link does not open a report</h1>
          <p className="mt-1.5 max-w-sm text-[15px] text-muted">Check that the whole link was copied. Or find the report with its reference and the phone number you gave.</p>
          <div className="mt-6 w-full max-w-sm space-y-2.5">
            <Link href="/track" className="flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-brand text-base font-semibold text-on-brand shadow-pop active:scale-[0.98]">
              <Search className="size-5" aria-hidden /> Find my report
            </Link>
            <Link href="/report" className="flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-subtle text-base font-semibold text-ink active:scale-[0.98]">
              <Siren className="size-5" aria-hidden /> Report an accident
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const offline = !!data && !!error && error.status === 0;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar reference={data?.report.reference} />
      <main className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 pt-4 pb-6">
        {!data ? (
          error ? (
            <div className="flex flex-col items-center px-4 py-16 text-center">
              <IconCircle icon={error.status === 0 ? CloudOff : TriangleAlert} size="2xl" tone="subtle" />
              <h1 className="mt-4 text-lg font-semibold text-ink">{error.status === 0 ? "No signal" : "Your report could not be loaded"}</h1>
              <p className="mt-1 max-w-sm text-sm text-muted">
                {error.status === 0 ? "This page tries again by itself. Your report is safe: it was sent." : error.message}
              </p>
              <div className="mt-5 w-full max-w-xs">
                <BigButton tone="plain" onClick={load} icon={<RotateCw className="size-5" aria-hidden />}>
                  Try again
                </BigButton>
              </div>
            </div>
          ) : (
            <FollowSkeleton />
          )
        ) : (
          <>
            <StatusCard report={data.report} checkedAt={checkedAt} offline={offline} onShare={share} />
            <ServicesCard report={data.report} />
            <PlaceCard report={data.report} />
            <DetailsCard report={data.report} onOpen={setOpen} />
            <Section title="Messages" icon={MessagesSquare}>
              {data.messages.length === 0 ? (
                <p className="text-sm text-muted">
                  No messages yet. If the services need anything from you, it shows here.{!data.report.finished && " You can also write to them below."}
                </p>
              ) : (
                <ul className="space-y-3">
                  {data.messages.map((m) => (
                    <Bubble key={m.id} message={m} onOpen={setOpen} />
                  ))}
                </ul>
              )}
              <div ref={end} />
            </Section>
            {data.report.finished && (
              <Note icon={CheckCheck}>
                This report is closed, so it takes no more messages. If something new happened, send a new report.
                <Link href="/report" className="mt-2 flex items-center gap-1 font-semibold text-brand-strong">
                  <Siren className="size-4" aria-hidden /> Report an accident
                </Link>
              </Note>
            )}
          </>
        )}
      </main>
      {data && !data.report.finished && <Composer reportKey={reportKey} onSent={sent} />}
      {open && <Lightbox file={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
