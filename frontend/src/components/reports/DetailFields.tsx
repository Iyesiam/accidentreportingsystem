"use client";

import type { LucideIcon } from "lucide-react";
import { Car, Construction, Flame, Minus, Plus, Tag, TriangleAlert, Users } from "lucide-react";
import { SelectField } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { Toggle } from "@/components/ui/Toggle";
import { cn } from "@/lib/cn";
import { SEVERITY } from "@/lib/report";
import type { AccidentType, Severity } from "@/lib/report";

/** What staff can set about an accident: the same answers a reporter gives. */
export type DetailValues = {
  typeId: number | null;
  severity: Severity;
  injuredCount: number | null;
  vehiclesCount: number | null;
  peopleTrapped: boolean;
  onFire: boolean;
  blockingRoad: boolean;
};

const SEVERITY_ON = { success: "border-success bg-success-soft", warning: "border-warning bg-warning-soft", danger: "border-danger bg-danger-soft" } as const;

function Count({ label, icon, value, onChange }: { label: string; icon: LucideIcon; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="flex items-center gap-3 rounded-panel bg-subtle p-2.5">
      <IconCircle icon={icon} size="md" tone="surface" />
      <span className="min-w-0 flex-1 text-sm font-medium text-ink">{label}</span>
      <button
        type="button"
        onClick={() => onChange(value === null || value === 0 ? null : value - 1)}
        disabled={value === null}
        aria-label={`${label}: one fewer`}
        className="flex size-8 items-center justify-center rounded-full bg-surface text-ink shadow-card disabled:opacity-40"
      >
        <Minus className="size-3.5" aria-hidden />
      </button>
      <span className="w-6 text-center text-sm font-semibold text-ink tabular-nums" aria-live="polite" title={value === null ? "Not known" : undefined}>
        {value === null ? "–" : value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min((value ?? 0) + 1, 99))}
        aria-label={`${label}: one more`}
        className="flex size-8 items-center justify-center rounded-full bg-ink text-on-ink"
      >
        <Plus className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

function Flag({ label, icon, on, onChange }: { label: string; icon: LucideIcon; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center gap-3 rounded-panel bg-subtle p-2.5">
      <IconCircle icon={icon} size="md" tone={on ? "danger" : "surface"} />
      <span className="min-w-0 flex-1 text-sm font-medium text-ink">{label}</span>
      <Toggle state={on ? "on" : "off"} onChange={() => onChange(!on)} label={label} size="sm" />
    </div>
  );
}

export function DetailFields({ value, onChange, types }: { value: DetailValues; onChange: (change: Partial<DetailValues>) => void; types: AccidentType[] }) {
  return (
    <div className="space-y-4">
      <SelectField label="What happened" icon={Tag} value={value.typeId ?? ""} onChange={(e) => onChange({ typeId: e.target.value ? Number(e.target.value) : null })} required>
        <option value="">Choose a type</option>
        {types.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </SelectField>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink-2">Is anyone hurt?</legend>
        <div className="grid grid-cols-2 gap-2">
          {SEVERITY.map((s) => {
            const chosen = value.severity === s.value;
            return (
              <button
                key={s.value}
                type="button"
                aria-pressed={chosen}
                onClick={() => onChange({ severity: s.value, ...(s.value === "minor" ? { injuredCount: 0 } : value.injuredCount === 0 ? { injuredCount: null } : {}) })}
                className={cn("flex items-center gap-2.5 rounded-panel border p-2.5 text-left transition-colors", chosen ? SEVERITY_ON[s.tone] : "border-line hover:border-faint")}
              >
                <IconCircle icon={s.icon} size="md" tone={chosen ? s.tone : "subtle"} />
                <span className="text-sm font-semibold text-ink">{s.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-2 sm:grid-cols-2">
        {value.severity !== "minor" && <Count label="People hurt" icon={Users} value={value.injuredCount} onChange={(injuredCount) => onChange({ injuredCount })} />}
        <Count label="Vehicles" icon={Car} value={value.vehiclesCount} onChange={(vehiclesCount) => onChange({ vehiclesCount })} />
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <Flag label="Someone trapped" icon={TriangleAlert} on={value.peopleTrapped} onChange={(peopleTrapped) => onChange({ peopleTrapped })} />
        <Flag label="Fire or smoke" icon={Flame} on={value.onFire} onChange={(onFire) => onChange({ onFire })} />
        <Flag label="Road blocked" icon={Construction} on={value.blockingRoad} onChange={(blockingRoad) => onChange({ blockingRoad })} />
      </div>
    </div>
  );
}
