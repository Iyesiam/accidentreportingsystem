"use client";

import { useRef } from "react";
import type { LucideIcon } from "lucide-react";
import { Camera, Car, Check, Flame, Images, LocateFixed, MapPin, Minus, Pencil, Phone, Play, Plus, RotateCw, Signpost, TriangleAlert, UserRound, Users, X } from "lucide-react";
import { MapPicker } from "@/components/map/MapPicker";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { Note } from "@/components/ui/Card";
import { Bone } from "@/components/ui/Skeleton";
import { Toggle } from "@/components/ui/Toggle";
import type { Attachments } from "@/components/compose/useAttachments";
import { cn } from "@/lib/cn";
import type { Fix } from "@/lib/map";
import { SEVERITY, severityOf, typeIcon } from "@/lib/report";
import type { AccidentType, Severity } from "@/lib/report";
import { MAX_FILES, MEDIA_ACCEPT } from "@/lib/uploads";
import { StepTitle } from "./FlowChrome";

export type Draft = {
  typeId: number | null;
  severity: Severity | null;
  injuredCount: number | null;
  vehiclesCount: number | null;
  peopleTrapped: boolean;
  onFire: boolean;
  blockingRoad: boolean;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  /** words for the place, from the map */
  placeGuess: string | null;
  /** what the reporter adds: a landmark */
  landmark: string;
  description: string;
  name: string;
  phone: string;
  /** only robots fill this in */
  website: string;
};

export const EMPTY_DRAFT: Draft = {
  typeId: null,
  severity: null,
  injuredCount: null,
  vehiclesCount: null,
  peopleTrapped: false,
  onFire: false,
  blockingRoad: false,
  latitude: null,
  longitude: null,
  accuracy: null,
  placeGuess: null,
  landmark: "",
  description: "",
  name: "",
  phone: "",
  website: "",
};

type StepProps = { draft: Draft; set: (change: Partial<Draft>) => void };

// ── 1. What happened ───────────────────────────────────

export function TypeStep({ draft, types, loading, onPick }: { draft: Draft; types: AccidentType[]; loading: boolean; onPick: (type: AccidentType) => void }) {
  return (
    <>
      <StepTitle title="What happened?" hint="Tap the closest one. You can add details next." />
      <div className="grid grid-cols-2 gap-3">
        {loading
          ? Array.from({ length: 6 }, (_, i) => <Bone key={i} className="h-32 rounded-card" />)
          : types.map((t, i) => {
              const Icon = typeIcon(t.icon);
              const chosen = draft.typeId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onPick(t)}
                  aria-pressed={chosen}
                  style={{ animationDelay: `${i * 35}ms` }}
                  className={cn(
                    "flex min-h-32 animate-rise flex-col items-start justify-between gap-3 rounded-card border-2 p-4 text-left transition-[transform,border-color,background-color] active:scale-[0.97]",
                    chosen ? "border-brand bg-brand-soft" : "border-transparent bg-surface shadow-card",
                  )}
                >
                  <span className={cn("flex size-12 items-center justify-center rounded-full", chosen ? "bg-brand text-on-brand" : "bg-subtle text-ink")}>
                    <Icon className="size-6" aria-hidden />
                  </span>
                  <span>
                    <span className="block text-[15px] leading-snug font-semibold text-ink">{t.name}</span>
                    {t.description && <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted">{t.description}</span>}
                  </span>
                </button>
              );
            })}
      </div>
    </>
  );
}

// ── 2. Is anyone hurt ──────────────────────────────────

const SEVERITY_LOOK = {
  success: { on: "border-success bg-success-soft", icon: "success" },
  warning: { on: "border-warning bg-warning-soft", icon: "warning" },
  danger: { on: "border-danger bg-danger-soft", icon: "danger" },
} as const;

/** A count with − and + that can also be left as "not sure". */
function Stepper({ label, icon, value, onChange }: { label: string; icon: LucideIcon; value: number | null; onChange: (value: number | null) => void }) {
  const n = value ?? 0;
  return (
    <div className="flex items-center gap-3 rounded-panel bg-surface p-3 shadow-card">
      <IconCircle icon={icon} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium text-ink">{label}</p>
        <p className="text-xs text-muted">{value === null ? "Not sure: leave it" : value === 0 ? "None" : `${value}`}</p>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          // down to 0, then back to "not sure"
          onClick={() => onChange(value === null || value === 0 ? null : value - 1)}
          disabled={value === null}
          aria-label={`${label}: one fewer`}
          className="flex size-11 items-center justify-center rounded-full bg-subtle text-ink active:scale-95 disabled:opacity-40"
        >
          <Minus className="size-4" aria-hidden />
        </button>
        <span className="w-7 text-center text-lg font-semibold text-ink tabular-nums" aria-live="polite">
          {value === null ? "–" : value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(n + 1, 99))}
          aria-label={`${label}: one more`}
          className="flex size-11 items-center justify-center rounded-full bg-ink text-on-ink active:scale-95"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

function SwitchRow({ icon, label, hint, on, onChange }: { icon: LucideIcon; label: string; hint: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 rounded-panel bg-surface p-3 shadow-card">
      <IconCircle icon={icon} size="lg" tone={on ? "danger" : "subtle"} />
      <button type="button" onClick={() => onChange(!on)} className="min-w-0 flex-1 text-left">
        <span className="block text-[15px] font-medium text-ink">{label}</span>
        <span className="block text-xs text-muted">{hint}</span>
      </button>
      <Toggle state={on ? "on" : "off"} onChange={() => onChange(!on)} label={label} />
    </div>
  );
}

export function HurtStep({ draft, set }: StepProps) {
  return (
    <>
      <StepTitle title="Is anyone hurt?" hint="This decides whether an ambulance is sent." />
      <div className="space-y-2.5" role="radiogroup" aria-label="Is anyone hurt?">
        {SEVERITY.map((s) => {
          const chosen = draft.severity === s.value;
          const look = SEVERITY_LOOK[s.tone];
          return (
            <button
              key={s.value}
              type="button"
              role="radio"
              aria-checked={chosen}
              onClick={() => set({ severity: s.value, injuredCount: s.value === "minor" ? 0 : draft.injuredCount === 0 ? null : draft.injuredCount })}
              className={cn(
                "flex w-full items-center gap-3 rounded-panel border-2 p-3.5 text-left transition-[transform,border-color,background-color] active:scale-[0.98]",
                chosen ? look.on : "border-transparent bg-surface shadow-card",
              )}
            >
              <IconCircle icon={s.icon} size="xl" tone={chosen ? look.icon : "subtle"} />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-ink">{s.label}</span>
                <span className="block text-[13px] text-muted">{s.hint}</span>
              </span>
              <span className={cn("flex size-7 items-center justify-center rounded-full border-2", chosen ? "border-transparent bg-ink text-on-ink" : "border-line")}>
                {chosen && <Check className="size-4" strokeWidth={3} aria-hidden />}
              </span>
            </button>
          );
        })}
      </div>

      {draft.severity && (
        <div className="mt-6 animate-rise space-y-2.5">
          <p className="text-sm font-semibold text-ink-2">If you can tell</p>
          {draft.severity !== "minor" && <Stepper label="People hurt" icon={Users} value={draft.injuredCount} onChange={(injuredCount) => set({ injuredCount })} />}
          <Stepper label="Vehicles involved" icon={Car} value={draft.vehiclesCount} onChange={(vehiclesCount) => set({ vehiclesCount })} />
          <SwitchRow icon={TriangleAlert} label="Someone is trapped" hint="Stuck in a vehicle or under something" on={draft.peopleTrapped} onChange={(peopleTrapped) => set({ peopleTrapped })} />
          <SwitchRow icon={Flame} label="Fire or smoke" hint="Fire and rescue are sent too" on={draft.onFire} onChange={(onFire) => set({ onFire })} />
          <SwitchRow icon={Signpost} label="The road is blocked" hint="Traffic cannot get past" on={draft.blockingRoad} onChange={(blockingRoad) => set({ blockingRoad })} />
        </div>
      )}
    </>
  );
}

// ── 3. Where ───────────────────────────────────────────

export function WhereStep({
  draft,
  set,
  fix,
  locating,
  locateError,
  onLocate,
  center,
  onMove,
}: StepProps & {
  fix: Fix | null;
  locating: boolean;
  locateError: string | null;
  onLocate: () => void;
  center: { latitude: number; longitude: number };
  onMove: (point: { latitude: number; longitude: number }, byHand: boolean) => void;
}) {
  const sure = fix && draft.latitude !== null && Math.abs(fix.latitude - draft.latitude) < 0.0002 && Math.abs(fix.longitude - draft.longitude!) < 0.0002;
  return (
    <>
      <StepTitle title="Where is it?" hint="Move the map so the pin is on the accident." />
      <div className="-mx-4 sm:mx-0">
        <MapPicker
          center={center}
          fix={fix}
          onChange={onMove}
          onLocate={onLocate}
          locating={locating}
          className="h-[46dvh] min-h-[280px] sm:rounded-card"
        />
      </div>

      <div className="mt-3 flex items-start gap-3 rounded-panel bg-surface p-3 shadow-card" aria-live="polite">
        <IconCircle icon={locating ? LocateFixed : MapPin} size="lg" tone="brand" spinning={locating} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">
            {locating ? "Finding where you are…" : draft.placeGuess ?? (draft.latitude !== null ? "Pin placed" : "Move the map to the place")}
          </p>
          <p className="text-xs text-muted">
            {sure && fix ? `From your phone, accurate to about ${fix.accuracy} m` : draft.latitude !== null ? "Placed by hand on the map" : "Or tap the location button on the map"}
          </p>
        </div>
      </div>
      {locateError && (
        <Note icon={TriangleAlert} tone="warning" className="mt-3">
          {locateError}
        </Note>
      )}
      <div className="mt-4">
        <TextField
          label="Anything that helps find it"
          icon={Signpost}
          optional
          placeholder="e.g. in front of the petrol station"
          maxLength={150}
          value={draft.landmark}
          onChange={(e) => set({ landmark: e.target.value })}
        />
      </div>
    </>
  );
}

// ── 4. Photos and what you saw ─────────────────────────

export function MediaStep({ draft, set, files }: StepProps & { files: Attachments }) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const pick = (list: FileList | null) => {
    if (list?.length) files.add([...list]);
  };
  const full = files.items.length >= MAX_FILES;
  return (
    <>
      <StepTitle title="Photos or a video" hint="Only if it is safe. They help services know what to bring." />
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => camera.current?.click()}
          disabled={full}
          className="flex h-28 flex-col items-center justify-center gap-2 rounded-card bg-brand text-on-brand shadow-pop active:scale-[0.97] disabled:opacity-45"
        >
          <Camera className="size-7" aria-hidden />
          <span className="text-[15px] font-semibold">Camera</span>
        </button>
        <button
          type="button"
          onClick={() => gallery.current?.click()}
          disabled={full}
          className="flex h-28 flex-col items-center justify-center gap-2 rounded-card bg-surface text-ink shadow-card active:scale-[0.97] disabled:opacity-45"
        >
          <Images className="size-7" aria-hidden />
          <span className="text-[15px] font-semibold">From the phone</span>
        </button>
      </div>
      <input ref={camera} type="file" accept={MEDIA_ACCEPT} capture="environment" className="hidden" onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />
      <input ref={gallery} type="file" accept={MEDIA_ACCEPT} multiple className="hidden" onChange={(e) => (pick(e.target.files), (e.target.value = ""))} />

      {files.items.length > 0 && (
        <ul className="mt-4 grid grid-cols-3 gap-2">
          {files.items.map((item) => (
            <li key={item.key} className="relative aspect-square overflow-hidden rounded-panel bg-subtle">
              {item.preview &&
                (item.video ? (
                  <video src={item.preview} muted playsInline preload="metadata" className="size-full object-cover" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.preview} alt="" className="size-full object-cover" />
                ))}
              {item.video && (
                <span className="absolute top-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-black/60 text-white">
                  <Play className="size-3 fill-current" aria-hidden />
                </span>
              )}
              {item.state === "uploading" && (
                <span className="absolute inset-x-2 bottom-2 h-1.5 overflow-hidden rounded-full bg-black/40" role="progressbar" aria-valuenow={Math.round(item.progress * 100)}>
                  <span className="block h-full rounded-full bg-white transition-[width]" style={{ width: `${Math.max(item.progress * 100, 6)}%` }} />
                </span>
              )}
              {item.state === "error" && (
                <button type="button" onClick={() => files.retry(item.key)} className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/60 p-1 text-center text-[11px] font-medium text-white">
                  <RotateCw className="size-4" aria-hidden />
                  {item.error ?? "Failed: tap to retry"}
                </button>
              )}
              {item.state === "done" && (
                <span className="absolute bottom-1.5 left-1.5 flex size-6 items-center justify-center rounded-full bg-success text-white" aria-label="Uploaded">
                  <Check className="size-3.5" strokeWidth={3} aria-hidden />
                </span>
              )}
              <button
                type="button"
                onClick={() => files.remove(item.key)}
                aria-label={`Remove ${item.file.name}`}
                className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-black/60 text-white"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5">
        <TextAreaField
          label="What did you see?"
          icon={Pencil}
          optional
          rows={4}
          maxLength={2000}
          placeholder="e.g. a minibus hit a motorcycle; the rider is on the ground"
          value={draft.description}
          onChange={(e) => set({ description: e.target.value })}
        />
      </div>
    </>
  );
}

// ── 5. You, and a last look ────────────────────────────

export function YouStep({
  draft,
  set,
  type,
  photos,
  onEdit,
}: StepProps & { type: AccidentType | undefined; photos: number; onEdit: (step: number) => void }) {
  const severity = draft.severity ? severityOf(draft.severity) : null;
  const TypeIcon = typeIcon(type?.icon);
  const rows: { icon: LucideIcon; label: string; value: string; step: number }[] = [
    { icon: TypeIcon, label: "What happened", value: type?.name ?? "Not chosen", step: 0 },
    {
      icon: severity?.icon ?? UserRound,
      label: "Anyone hurt",
      value: [severity?.label, draft.injuredCount ? `${draft.injuredCount} ${draft.injuredCount === 1 ? "person" : "people"} hurt` : null, draft.peopleTrapped ? "someone trapped" : null, draft.onFire ? "fire" : null]
        .filter(Boolean)
        .join(", "),
      step: 1,
    },
    { icon: MapPin, label: "Where", value: [draft.landmark.trim(), draft.placeGuess].filter(Boolean).join(" · ") || "Pin on the map", step: 2 },
    { icon: Camera, label: "Photos and videos", value: photos ? `${photos} added` : "None", step: 3 },
  ];
  return (
    <>
      <StepTitle title="Your details" hint="Optional. A number lets services call you back, and lets you find this report again." />
      <div className="space-y-4">
        <TextField label="Your name" icon={UserRound} optional autoComplete="name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
        <TextField
          label="Phone number"
          icon={Phone}
          optional
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="07X XXX XXXX"
          value={draft.phone}
          onChange={(e) => set({ phone: e.target.value })}
          hint="Only services working on this report see it."
        />
        <input type="text" name="website" tabIndex={-1} autoComplete="off" value={draft.website} onChange={(e) => set({ website: e.target.value })} className="hidden" aria-hidden />
      </div>

      <h2 className="mt-7 mb-2.5 text-sm font-semibold text-ink-2">Check before sending</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-panel bg-surface shadow-card">
        {rows.map((row) => (
          <li key={row.label}>
            <button type="button" onClick={() => onEdit(row.step)} className="flex w-full items-center gap-3 p-3 text-left active:bg-subtle">
              <IconCircle icon={row.icon} size="lg" />
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted">{row.label}</span>
                <span className="block truncate text-[15px] font-medium text-ink">{row.value}</span>
              </span>
              <span className="text-sm font-semibold text-brand-strong">Change</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
