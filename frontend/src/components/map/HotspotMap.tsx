"use client";

import { useEffect, useRef } from "react";
import type { LayerGroup, Map as LeafletMap, TileLayer } from "leaflet";
import "leaflet/dist/leaflet.css";
import { useTheme } from "@/components/theme/ThemeProvider";
import { ATTRIBUTION, TILES, removeMap } from "@/lib/map";
import { cn } from "@/lib/cn";

export type Hotspot = { latitude: number; longitude: number; reports: number; serious: number; fatal: number; injured: number; place: string | null; lastAt: string };
export type Point = { id: number; latitude: number; longitude: number; serious: boolean };

/**
 * Where the period's accidents happened: every report as a small dot (red
 * when serious), and each hotspot as a numbered circle, larger the more
 * reports it holds. `focus` (a hotspot's index) flies the map there.
 */
export function HotspotMap({ points, hotspots, focus, className }: { points: Point[]; hotspots: Hotspot[]; focus: number | null; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const tiles = useRef<TileLayer | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const L = useRef<typeof import("leaflet") | null>(null);
  const { dark } = useTheme();
  const darkRef = useRef(dark);
  darkRef.current = dark;
  const latest = useRef({ points, hotspots });
  latest.current = { points, hotspots };

  const draw = () => {
    const m = map.current;
    const leaflet = L.current;
    if (!m || !leaflet) return;
    layer.current?.remove();
    const group = leaflet.layerGroup().addTo(m);
    layer.current = group;
    const { points: pts, hotspots: spots } = latest.current;
    // coloured by the theme through CSS classes: SVG attributes cannot read CSS variables
    for (const p of pts) {
      leaflet.circleMarker([p.latitude, p.longitude], { radius: p.serious ? 5 : 4, weight: 1.5, className: p.serious ? "ra-dot ra-dot--serious" : "ra-dot", interactive: false }).addTo(group);
    }
    const most = Math.max(1, ...spots.map((s) => s.reports));
    spots.forEach((s, i) => {
      const size = Math.round(34 + 26 * (s.reports / most));
      leaflet
        .marker([s.latitude, s.longitude], {
          icon: leaflet.divIcon({
            className: "ra-pin-wrap",
            html: `<div class="ra-spot${s.serious ? " is-serious" : ""}" style="width:${size}px;height:${size}px"><span>${i + 1}</span></div>`,
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
          }),
          zIndexOffset: 1000 - i,
          keyboard: true,
          title: `Hotspot ${i + 1}: ${s.reports} reports`,
        })
        .bindTooltip(
          `<strong>${i + 1}. ${escape(s.place ?? "Not named")}</strong><br>${s.reports} reports · ${s.serious} serious${s.injured ? ` · ${s.injured} hurt` : ""}`,
          { direction: "top", offset: [0, -size / 2], className: "ra-tip" },
        )
        .addTo(group);
    });
    const all = [...pts.map((p) => [p.latitude, p.longitude] as [number, number])];
    if (all.length === 1) m.setView(all[0], 15);
    else if (all.length) m.fitBounds(leaflet.latLngBounds(all), { padding: [40, 40], maxZoom: 15 });
  };

  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    import("leaflet").then((leaflet) => {
      if (cancelled || !box.current || map.current) return;
      L.current = leaflet;
      const m = leaflet.map(box.current, { zoomControl: false, scrollWheelZoom: false });
      m.attributionControl.setPrefix(false);
      leaflet.control.zoom({ position: "bottomright" }).addTo(m);
      m.setView([-1.944072, 30.061885], 12);
      tiles.current = leaflet.tileLayer((darkRef.current && TILES.dark) || TILES.light, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
      map.current = m;
      observer = new ResizeObserver(() => m.invalidateSize());
      observer.observe(box.current);
      draw();
    });
    return () => {
      cancelled = true;
      observer?.disconnect();
      removeMap(map.current);
      map.current = null;
    };
    // made once; the effects below redraw it
     
  }, []);

  useEffect(() => {
    draw();
     
  }, [points, hotspots]);

  useEffect(() => {
    const s = focus === null ? null : hotspots[focus];
    if (s && map.current) map.current.flyTo([s.latitude, s.longitude], 16, { duration: 0.7 });
  }, [focus, hotspots]);

  useEffect(() => {
    tiles.current?.setUrl((dark && TILES.dark) || TILES.light);
  }, [dark]);

  return (
    <div className={cn("relative isolate overflow-hidden bg-subtle", dark && !TILES.dark && "ra-map-dark", className)}>
      <div ref={box} className="absolute inset-0 z-0" role="application" aria-label="Map of the accidents and hotspots" />
    </div>
  );
}

function escape(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
