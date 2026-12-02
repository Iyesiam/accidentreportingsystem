"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Check, MapPin, Pencil, Phone, PhoneCall, Search, TriangleAlert, UserRound, X } from "lucide-react";
import { MapPicker } from "@/components/map/MapPicker";
import { Button } from "@/components/ui/Button";
import { Note } from "@/components/ui/Card";
import { TextAreaField, TextField } from "@/components/ui/Field";
import { IconCircle } from "@/components/ui/IconCircle";
import { Modal } from "@/components/ui/Modal";
import { api, errorMessage } from "@/lib/api";
import { findPlaces, placeName } from "@/lib/map";
import type { PlaceHit } from "@/lib/map";
import { DEFAULT_CENTER } from "@/lib/report";
import type { ReportDetail } from "@/lib/staffReports";
import { DetailFields } from "./DetailFields";
import type { DetailValues } from "./DetailFields";
import { useActiveTypes } from "./ReportBits";

type Point = { latitude: number; longitude: number };

const EMPTY: DetailValues = { typeId: null, severity: "moderate", injuredCount: null, vehiclesCount: null, peopleTrapped: false, onFire: false, blockingRoad: false };

/**
 * An accident someone phoned in (or staff saw), logged by staff on a PC: find
 * the place by name or move the map, say what happened, and who called. It is
 * routed to the services like any report.
 */
export function LogReportForm({ open, onClose, onLogged }: { open: boolean; onClose: () => void; onLogged: (id: number, message: string) => void }) {
  const types = useActiveTypes();
  const [details, setDetails] = useState<DetailValues>(EMPTY);
  const [point, setPoint] = useState<Point | null>(null);
  const [target, setTarget] = useState<Point | null>(null);
  const [place, setPlace] = useState("");
  const [guess, setGuess] = useState<string | null>(null);
  const [searchText, setSearchText] = useState("");
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [description, setDescription] = useState("");
  const [caller, setCaller] = useState({ name: "", phone: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const geocode = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setDetails(EMPTY);
    setPoint(null);
    setTarget(null);
    setPlace("");
    setGuess(null);
    setSearchText("");
    setHits(null);
    setDescription("");
    setCaller({ name: "", phone: "" });
    setError("");
  }, [open]);

  const describe = (p: Point) => {
    geocode.current?.abort();
    const c = new AbortController();
    geocode.current = c;
    placeName(p.latitude, p.longitude, c.signal).then((words) => !c.signal.aborted && setGuess(words));
  };

  const search = async () => {
    setSearching(true);
    setHits(await findPlaces(searchText));
    setSearching(false);
  };

  const ready = details.typeId !== null && point !== null && !saving;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !point) return;
    setSaving(true);
    setError("");
    try {
      const res = await api<ReportDetail>("/admin/reports", {
        method: "POST",
        body: {
          ...details,
          latitude: point.latitude,
          longitude: point.longitude,
          place: ([place.trim(), guess].filter(Boolean).join(" · ") || null)?.slice(0, 255),
          description,
          name: caller.name,
          phone: caller.phone,
        },
      });
      onLogged(res.report.id, `${res.report.reference} logged. ${res.message ?? ""}`.trim());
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
      icon={PhoneCall}
      title="Log a call"
      description="An accident someone phoned in or staff saw. It goes to the services like any report."
      footer={
        <>
          <Button variant="secondary" icon={X} onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="log-report" icon={Check} loading={saving} disabled={!ready}>
            Log and alert services
          </Button>
        </>
      }
    >
      <form id="log-report" onSubmit={submit} noValidate className="space-y-5">
        {error && (
          <Note icon={TriangleAlert} tone="danger">
            {error}
          </Note>
        )}

        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <IconCircle icon={MapPin} size="sm" /> Where
          </h3>
          <div className="flex items-end gap-2">
            <TextField
              label="Find a place"
              icon={Search}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  search();
                }
              }}
              placeholder="e.g. Nyabugogo bus park, KN 3 Rd, Remera"
              className="min-w-0"
              data-autofocus
            />
            <Button variant="secondary" icon={Search} onClick={search} loading={searching} disabled={searchText.trim().length < 3}>
              Find
            </Button>
          </div>
          {hits && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Places found">
              {hits.length === 0 ? (
                <li className="text-xs text-muted">Nothing found by that name. Move the map to the place instead.</li>
              ) : (
                hits.map((h) => (
                  <li key={`${h.latitude},${h.longitude}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setTarget({ latitude: h.latitude, longitude: h.longitude });
                        setHits(null);
                      }}
                      className="inline-flex h-8 max-w-xs items-center gap-1.5 rounded-full border border-line bg-surface pr-3 pl-1 text-xs font-medium text-ink hover:border-faint"
                    >
                      <IconCircle icon={MapPin} size="xs" tone="brand" />
                      <span className="truncate">{h.name}</span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
          <MapPicker
            center={DEFAULT_CENTER}
            fix={null}
            target={target}
            onChange={(p, byHand) => {
              // the map's first view is not a choice; a search or a drag is
              if (!byHand && !target) return;
              setPoint(p);
              describe(p);
            }}
            className="h-72 rounded-panel"
          />
          <p className="text-xs text-muted">
            {point ? (
              <>
                Pin at <span className="font-medium text-ink">{guess ?? `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`}</span>. Move the map to correct it.
              </>
            ) : (
              "Search for the place or move the map so the pin is on it."
            )}
          </p>
          <TextField label="Landmark" icon={MapPin} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. in front of the petrol station" maxLength={150} optional />
        </section>

        <section className="space-y-3 border-t border-line pt-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <IconCircle icon={Pencil} size="sm" /> What happened
          </h3>
          <DetailFields value={details} onChange={(c) => setDetails((d) => ({ ...d, ...c }))} types={types} />
          <TextAreaField label="What the caller said" icon={Pencil} rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} optional />
        </section>

        <section className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
          <TextField label="Caller's name" icon={UserRound} value={caller.name} onChange={(e) => setCaller((c) => ({ ...c, name: e.target.value }))} autoComplete="off" optional />
          <TextField label="Caller's phone" icon={Phone} type="tel" value={caller.phone} onChange={(e) => setCaller((c) => ({ ...c, phone: e.target.value }))} autoComplete="off" optional />
        </section>
      </form>
    </Modal>
  );
}
