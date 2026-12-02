"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AlignLeft, ArrowDownUp, Check, Pencil, Tag, Tags, TriangleAlert, X } from "lucide-react";
import { serviceIcon, useActiveServices } from "@/components/reports/ReportBits";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Card";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { Modal } from "@/components/ui/Modal";
import { FormSkeleton } from "@/components/ui/Skeleton";
import { Toggle } from "@/components/ui/Toggle";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { TYPE_ICON } from "@/lib/report";
import type { AccidentTypeRow } from "@/lib/staffReports";

const EMPTY = { name: "", description: "", icon: "car", sortOrder: "0", serviceIds: [] as number[] };

/**
 * One form to add or edit an accident type: the big button reporters tap,
 * its picture, and the services its reports are sent to.
 */
export function TypeForm({ open, typeId, onClose, onSaved }: { open: boolean; typeId?: number; onClose: () => void; onSaved: (type: AccidentTypeRow) => void }) {
  const editing = typeId !== undefined;
  const services = useActiveServices();
  const [form, setForm] = useState(EMPTY);
  const [extra, setExtra] = useState<AccidentTypeRow["services"]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError("");
    setForm(EMPTY);
    setExtra([]);
    if (typeId === undefined) return;
    setLoading(true);
    api<{ type: AccidentTypeRow }>(`/admin/accident-types/${typeId}`)
      .then(({ type: t }) => {
        if (cancelled) return;
        setForm({ name: t.name, description: t.description ?? "", icon: t.icon, sortOrder: String(t.sortOrder), serviceIds: t.services.map((s) => s.id) });
        // services switched off since still show, so they can be unticked
        setExtra(t.services.filter((s) => !s.active));
      })
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, typeId]);

  const toggle = (id: number) => setForm((f) => ({ ...f, serviceIds: f.serviceIds.includes(id) ? f.serviceIds.filter((x) => x !== id) : [...f.serviceIds, id] }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const body = { ...form, sortOrder: Number(form.sortOrder) || 0 };
      const { type } = await api<{ type: AccidentTypeRow }>(editing ? `/admin/accident-types/${typeId}` : "/admin/accident-types", { method: editing ? "PUT" : "POST", body });
      onSaved(type);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const choices = [...services.map((s) => ({ id: s.id, name: s.name, kind: s.kind, active: true })), ...extra];

  return (
    <Modal
      open={open}
      onClose={onClose}
      locked={saving}
      size="lg"
      icon={editing ? Pencil : Tags}
      title={editing ? "Edit accident type" : "Add accident type"}
      description="A big button reporters tap on their phone. Its reports go to the services ticked below."
      footer={
        <>
          <Button variant="secondary" icon={X} onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="type-form" icon={Check} loading={saving} disabled={loading || form.name.trim().length < 2}>
            {editing ? "Save changes" : "Add type"}
          </Button>
        </>
      }
    >
      {loading ? (
        <FormSkeleton label="Loading the type" fields={4} />
      ) : (
        <form id="type-form" onSubmit={submit} noValidate className="space-y-5">
          {error && (
            <Note icon={TriangleAlert} tone="danger">
              {error}
            </Note>
          )}
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <TextField label="Name" icon={Tag} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Motorcycle" maxLength={80} data-autofocus required />
            <TextField
              label="Order"
              icon={ArrowDownUp}
              type="number"
              min={0}
              max={999}
              value={form.sortOrder}
              onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))}
              hint="Lower comes first"
            />
          </div>
          <TextAreaField
            label="Description"
            icon={AlignLeft}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="e.g. A motorcycle or its passenger"
            hint="Shown under the name on the button."
            maxLength={255}
            rows={2}
            optional
          />

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink-2">Picture</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(TYPE_ICON).map(([key, Icon]) => {
                const chosen = form.icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={chosen}
                    aria-label={key}
                    onClick={() => setForm((f) => ({ ...f, icon: key }))}
                    className={cn("flex size-14 items-center justify-center rounded-panel border transition-colors", chosen ? "border-brand bg-brand-soft text-brand-strong" : "border-line text-ink-2 hover:border-faint")}
                  >
                    <span className={cn("flex size-10 items-center justify-center rounded-full", chosen ? "bg-brand text-on-brand" : "bg-subtle")}>
                      <Icon className="size-5" aria-hidden />
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink-2">Send its reports to</legend>
            {choices.length === 0 ? (
              <p className="text-sm text-muted">No services yet: add them on the Services page first.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {choices.map((s) => {
                  const on = form.serviceIds.includes(s.id);
                  return (
                    <li key={s.id} className="flex items-center gap-3 rounded-panel bg-subtle p-2.5">
                      <IconCircle icon={serviceIcon(s.kind)} size="md" tone={on ? "brand" : "surface"} />
                      <span className="min-w-0 flex-1 text-sm font-medium text-ink">
                        {s.name}
                        {!s.active && <span className="block text-xs font-normal text-muted">Inactive</span>}
                      </span>
                      <Toggle state={on ? "on" : "off"} label={`Send to ${s.name}`} onChange={() => toggle(s.id)} size="sm" />
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">Whatever the type, medical services also get every report where someone is hurt or trapped, and fire and rescue every fire or trapped person.</p>
          </fieldset>
        </form>
      )}
    </Modal>
  );
}
