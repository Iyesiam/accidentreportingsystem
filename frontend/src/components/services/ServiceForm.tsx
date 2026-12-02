"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { AlignLeft, Check, Pencil, Phone, Shapes, TriangleAlert, UsersRound, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Card";
import { SelectField, TextAreaField, TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { FormSkeleton } from "@/components/ui/Skeleton";
import { api, errorMessage } from "@/lib/api";
import { SERVICE_KINDS } from "@/lib/staffReports";
import type { Service } from "@/lib/staffReports";

const EMPTY = { name: "", kind: "police", description: "", phone: "" };

/** One form to add or edit a service. With `serviceId` it loads the saved one. */
export function ServiceForm({ open, serviceId, onClose, onSaved }: { open: boolean; serviceId?: number; onClose: () => void; onSaved: (service: Service) => void }) {
  const editing = serviceId !== undefined;
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError("");
    setForm(EMPTY);
    if (serviceId === undefined) return;
    setLoading(true);
    api<{ service: Service }>(`/admin/services/${serviceId}`)
      .then(({ service: s }) => !cancelled && setForm({ name: s.name, kind: s.kind, description: s.description ?? "", phone: s.phone ?? "" }))
      .catch((err) => !cancelled && setError(errorMessage(err)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [open, serviceId]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const { service } = await api<{ service: Service }>(editing ? `/admin/services/${serviceId}` : "/admin/services", { method: editing ? "PUT" : "POST", body: form });
      onSaved(service);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      locked={saving}
      icon={editing ? Pencil : UsersRound}
      title={editing ? "Edit service" : "Add service"}
      description="A body reports are sent to: a police unit, an ambulance service, fire and rescue…"
      footer={
        <>
          <Button variant="secondary" icon={X} onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="service-form" icon={Check} loading={saving} disabled={loading || form.name.trim().length < 2}>
            {editing ? "Save changes" : "Add service"}
          </Button>
        </>
      }
    >
      {loading ? (
        <FormSkeleton label="Loading the service" fields={4} />
      ) : (
        <form id="service-form" onSubmit={submit} noValidate className="space-y-4">
          {error && (
            <Note icon={TriangleAlert} tone="danger">
              {error}
            </Note>
          )}
          <TextField label="Name" icon={UsersRound} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Traffic police" maxLength={100} data-autofocus required />
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label="Kind" icon={Shapes} value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))} hint="Medical: every report with someone hurt. Fire: every fire or trapped person.">
              {SERVICE_KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </SelectField>
            <TextField
              label="Phone"
              icon={Phone}
              type="tel"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="e.g. 112"
              hint="Reporters get a button to call it."
              optional
            />
          </div>
          <TextAreaField
            label="Description"
            icon={AlignLeft}
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="e.g. Rwanda National Police, traffic and road safety"
            maxLength={255}
            rows={3}
            optional
          />
        </form>
      )}
    </Modal>
  );
}
