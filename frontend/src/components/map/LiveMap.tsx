"use client";

import { useEffect, useRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Map as LeafletMap, Marker, TileLayer } from "leaflet";
import "leaflet/dist/leaflet.css";
import { useTheme } from "@/components/theme/ThemeProvider";
import { ATTRIBUTION, TILES, removeMap } from "@/lib/map";
import { cn } from "@/lib/cn";
import { typeIcon } from "@/lib/report";
import type { StaffReport } from "@/lib/staffReports";

/** How a report's pin looks: amber while waiting, the accent while help works, green once cleared, grey when finished. */
export function pinTone(status: StaffReport["status"]): "waiting" | "working" | "cleared" | "done" {
  if (status === "received" || status === "verified") return "waiting";
  if (status === "responding" || status === "on_scene") return "working";
  if (status === "cleared") return "cleared";
  return "done";
}

const serious = (r: StaffReport) => r.severity === "severe" || r.severity === "fatal";

function pinHtml(r: StaffReport, selected: boolean, fresh: boolean) {
  const Icon = typeIcon(r.typeIcon);
  const tone = pinTone(r.status);
  const svg = renderToStaticMarkup(<Icon width={18} height={18} strokeWidth={2.2} aria-hidden />);
  // pulsing: new, or serious and still waiting for help
  const pulse = fresh || (serious(r) && tone === "waiting");
  return `<div class="ra-pin ra-pin--${tone}${selected ? " is-selected" : ""}${serious(r) ? " is-serious" : ""}">${pulse ? '<span class="ra-pin-ring"></span>' : ""}<span class="ra-pin-dot">${svg}</span></div>`;
}

/**
 * The control center's big map: one pin per report, coloured by where it
 * stands. A tap selects a report (the map flies to it); `fitSignal` changing
 * frames every report in progress.
 */
export function LiveMap({
  reports,
  selectedId,
  fresh,
  fitSignal,
  onSelect,
  className,
}: {
  reports: StaffReport[];
  selectedId: number | null;
  /** Reports that just arrived: their pins pulse */
  fresh: Set<number>;
  fitSignal: number;
  onSelect: (id: number) => void;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const tiles = useRef<TileLayer | null>(null);
  const markers = useRef(new Map<number, { marker: Marker; html: string }>());
  const L = useRef<typeof import("leaflet") | null>(null);
  const fitted = useRef(false);
  const resize = useRef<ResizeObserver | null>(null);
  const { dark } = useTheme();
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const latest = useRef({ reports, selectedId, fresh });
  latest.current = { reports, selectedId, fresh };

  /** Frames the reports in progress (all of them when none is). */
  const fit = () => {
    const m = map.current;
    const leaflet = L.current;
    if (!m || !leaflet) return;
    const all = latest.current.reports;
    const open = all.filter((r) => pinTone(r.status) !== "done");
    const shown = open.length ? open : all;
    if (!shown.length) return;
    if (shown.length === 1) m.setView([shown[0].latitude, shown[0].longitude], 15);
    else m.fitBounds(leaflet.latLngBounds(shown.map((r) => [r.latitude, r.longitude])), { padding: [60, 60], maxZoom: 15 });
  };

  /** Adds, moves, restyles and removes pins to match the reports. */
  const sync = () => {
    const m = map.current;
    const leaflet = L.current;
    if (!m || !leaflet) return;
    const { reports: list, selectedId: sel, fresh: newOnes } = latest.current;
    const seen = new Set<number>();
    // finished ones under, the selected one on top
    for (const r of list) {
      seen.add(r.id);
      const html = pinHtml(r, r.id === sel, newOnes.has(r.id));
      const z = r.id === sel ? 1000 : pinTone(r.status) === "done" ? -100 : serious(r) ? 200 : 0;
      const known = markers.current.get(r.id);
      if (known) {
        known.marker.setLatLng([r.latitude, r.longitude]);
        if (known.html !== html) {
          known.marker.setIcon(leaflet.divIcon({ html, className: "ra-pin-wrap", iconSize: [40, 40], iconAnchor: [20, 20] }));
          known.html = html;
        }
        known.marker.setZIndexOffset(z);
        known.marker.setTooltipContent(tip(r));
      } else {
        const marker = leaflet
          .marker([r.latitude, r.longitude], {
            icon: leaflet.divIcon({ html, className: "ra-pin-wrap", iconSize: [40, 40], iconAnchor: [20, 20] }),
            zIndexOffset: z,
            keyboard: true,
            title: `${r.typeName ?? "Accident"} ${r.reference}`,
          })
          .bindTooltip(tip(r), { direction: "top", offset: [0, -18], className: "ra-tip" })
          .on("click", () => onSelectRef.current(r.id))
          .addTo(m);
        markers.current.set(r.id, { marker, html });
      }
    }
    for (const [id, { marker }] of markers.current) {
      if (!seen.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }
  };

  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((leaflet) => {
      if (cancelled || !box.current || map.current) return;
      L.current = leaflet;
      const m = leaflet.map(box.current, { zoomControl: false });
      m.attributionControl.setPrefix(false);
      leaflet.control.zoom({ position: "bottomright" }).addTo(m);
      m.setView([-1.944072, 30.061885], 13);
      tiles.current = leaflet.tileLayer((darkRef.current && TILES.dark) || TILES.light, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
      map.current = m;
      // the panel changes size with the window and the sidebar: keep the map filling it
      resize.current = new ResizeObserver(() => m.invalidateSize());
      resize.current.observe(box.current);
      sync();
      if (latest.current.reports.length) {
        fit();
        fitted.current = true;
      }
    });
    const pins = markers.current;
    return () => {
      cancelled = true;
      resize.current?.disconnect();
      removeMap(map.current);
      map.current = null;
      pins.clear();
    };
    // made once; the effects below keep it in step
     
  }, []);

  useEffect(() => {
    sync();
    // the first reports to arrive frame the map
    if (!fitted.current && reports.length && map.current) {
      fit();
      fitted.current = true;
    }
     
  }, [reports, selectedId, fresh]);

  useEffect(() => {
    if (fitSignal) fit();
     
  }, [fitSignal]);

  // a report chosen in the list: fly to it
  useEffect(() => {
    const r = reports.find((x) => x.id === selectedId);
    if (!r || !map.current) return;
    map.current.flyTo([r.latitude, r.longitude], Math.max(map.current.getZoom(), 16), { duration: 0.7 });
    // only when the choice changes, not on every refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  useEffect(() => {
    tiles.current?.setUrl((dark && TILES.dark) || TILES.light);
  }, [dark]);

  return (
    <div className={cn("relative isolate overflow-hidden bg-subtle", dark && !TILES.dark && "ra-map-dark", className)}>
      <div ref={box} className="absolute inset-0 z-0" role="application" aria-label="Map of the reports" />
    </div>
  );
}

function tip(r: StaffReport) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<strong>${esc(r.typeName ?? "Accident")}</strong> · ${esc(r.reference)}${r.place ? `<br>${esc(r.place.slice(0, 60))}` : ""}`;
}
