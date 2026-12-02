"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Check, MapPin, Pencil, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { api, errorMessage } from "@/lib/api";
import type { ReportDetail, StaffReport } from "@/lib/staffReports";
import { DetailFields } from "./DetailFields";
import type { DetailValues } from "./DetailFields";
import { useActiveTypes } from "./ReportBits";

const pick = (r: StaffReport): DetailValues & { place: string } => ({
  typeId: r.typeId,
  severity: r.severity,
  injuredCount: r.injuredCount,
  vehiclesCount: r.vehiclesCount,
  peopleTrapped: r.peopleTrapped,
  onFire: r.onFire,
  blockingRoad: r.blockingRoad,
  place: r.place ?? "",
});

/** Correcting what a report says once a service has seen the scene. Each change is noted in the history. */
export function EditDetailsForm({ open, report, onClose, onSaved }: { open: boolean; report: StaffReport; onClose: () => void; onSaved: (detail: ReportDetail) => void }) {
  const types = useActiveTypes();
  const [form, setForm] = useState(() => pick(report));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(pick(report));
      setError("");
    }
    // filled when it opens, not on every refresh behind it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const before = pick(report);
  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k] !== before[k]);
  // a type switched off since still shows on its reports
  const options = report.typeId && !types.some((t) => t.id === report.typeId) ? [{ id: report.typeId, name: report.typeName ?? "", description: null, icon: report.typeIcon ?? "alert" }, ...types] : types;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      onSaved(await api<ReportDetail>(`/admin/reports/${report.id}/details`, { method: "PUT", body: { ...form, place: form.place.trim() || null } }));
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
      size="lg"
      icon={Pencil}
      title={`Edit ${report.reference}`}
      description="Correct what the report says. Each change is noted in its history."
      footer={
        <>
          <Button variant="secondary" icon={X} onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="edit-report" icon={Check} loading={saving} disabled={!dirty || form.typeId === null}>
            Save changes
          </Button>
        </>
      }
    >
      <form id="edit-report" onSubmit={submit} noValidate className="space-y-4">
        {error && (
          <Note icon={TriangleAlert} tone="danger">
            {error}
          </Note>
        )}
        <DetailFields value={form} onChange={(c) => setForm((f) => ({ ...f, ...c }))} types={options} />
        <TextField label="Place" icon={MapPin} value={form.place} onChange={(e) => setForm((f) => ({ ...f, place: e.target.value }))} maxLength={255} optional />
      </form>
    </Modal>
  );
}
