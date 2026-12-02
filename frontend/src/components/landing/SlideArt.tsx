import { Ambulance, Check, Flame, MapPin, Phone, ShieldAlert, Siren } from "lucide-react";

// The landing page's slides, drawn: small scenes of RoadAlert itself, in
// white glass over each slide's colours. Decorative only (the slide's words
// say the same), so hidden from screen readers. A slide with its own photo
// shows the photo instead.

const glass = "rounded-[18px] bg-white/14 ring-1 ring-white/25 backdrop-blur-md";

/** The phone, with the big report button and its rings. */
export function ReportArt() {
  return (
    <div aria-hidden className="flex h-[78%] aspect-[9/17] flex-col items-center rounded-[34px] bg-black/35 p-3 ring-1 ring-white/25 backdrop-blur-md">
      <span className="mt-1 h-1.5 w-12 rounded-full bg-white/30" />
      <p className="mt-[14%] text-center text-[clamp(11px,1.1vw,15px)] font-semibold text-white">Saw a road accident?</p>
      <div className="relative mt-[16%] flex aspect-square w-[70%] items-center justify-center">
        <span className="ra-ring absolute inset-0 rounded-full bg-white/25" />
        <span className="ra-ring ra-ring-late absolute inset-0 rounded-full bg-white/25" />
        <span className="relative flex aspect-square w-[74%] flex-col items-center justify-center gap-1 rounded-full bg-[#e5480f] text-white shadow-pop">
          <Siren className="size-[38%]" />
        </span>
      </div>
      <div className="mt-auto mb-2 flex gap-1.5">
        {["112", "912"].map((n) => (
          <span key={n} className="flex items-center gap-1 rounded-full bg-white/90 py-1 pr-2.5 pl-1 text-[10px] font-bold text-[#c8281b]">
            <span className="flex size-4 items-center justify-center rounded-full bg-[#c8281b] text-white">
              <Phone className="size-2.5" />
            </span>
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}

/** The services the report reached, one after the other. */
export function AlertArt() {
  const services = [
    { icon: ShieldAlert, name: "Traffic police", status: "On the way" },
    { icon: Ambulance, name: "Ambulance", status: "On the way" },
    { icon: Flame, name: "Fire and rescue", status: "Alerted" },
  ];
  return (
    <div aria-hidden className="w-[78%] space-y-2.5">
      {services.map((s, i) => (
        <div key={s.name} className={`${glass} flex items-center gap-3 p-3`} style={{ transform: `translateX(${(i - 1) * 6}%)` }}>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white text-[#e5480f]">
            <s.icon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-white">{s.name}</span>
            <span className="block text-xs text-white/75">{s.status}</span>
          </span>
          <span className="size-2.5 rounded-full bg-[#6ee7a0] shadow-[0_0_0_4px_rgb(110_231_160/0.25)]" />
        </div>
      ))}
    </div>
  );
}

/** The reporter's page: four steps, three done. */
export function FollowArt() {
  const steps = ["Report received", "Help on the way", "Help at the scene", "Scene cleared"];
  return (
    <div aria-hidden className={`${glass} w-[76%] p-4`}>
      <p className="text-xs font-semibold tracking-[0.18em] text-white/70 uppercase">RA7XK2M9</p>
      <p className="mt-1 text-lg font-semibold text-white">Help is at the scene</p>
      <ol className="mt-4 space-y-3">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-3">
            <span className={`flex size-7 items-center justify-center rounded-full ${i < 3 ? "bg-[#6ee7a0] text-[#0f3d26]" : "bg-white/20"}`}>
              {i < 3 && <Check className="size-4" strokeWidth={3} />}
            </span>
            <span className={`text-sm ${i < 3 ? "font-semibold text-white" : "text-white/60"}`}>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The control center: a dark map with pins, one selected. */
export function ControlArt() {
  const pins = [
    { x: 22, y: 30, c: "#f5a524" },
    { x: 58, y: 22, c: "#e5480f" },
    { x: 70, y: 58, c: "#e5480f", big: true },
    { x: 35, y: 68, c: "#6ee7a0" },
    { x: 82, y: 34, c: "#f5a524" },
  ];
  return (
    <div aria-hidden className="relative aspect-square w-[84%] overflow-hidden rounded-[22px] bg-[#0f1720]/70 ring-1 ring-white/25">
      {/* streets */}
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full" preserveAspectRatio="none">
        <path d="M0 40 C 30 35, 55 60, 100 52" stroke="white" strokeOpacity="0.22" strokeWidth="2.4" fill="none" />
        <path d="M45 0 C 40 30, 60 65, 52 100" stroke="white" strokeOpacity="0.22" strokeWidth="2.4" fill="none" />
        <path d="M0 78 L 100 70" stroke="white" strokeOpacity="0.12" strokeWidth="1.4" fill="none" />
        <path d="M78 0 L 88 100" stroke="white" strokeOpacity="0.12" strokeWidth="1.4" fill="none" />
        <path d="M10 0 L 18 100" stroke="white" strokeOpacity="0.1" strokeWidth="1" fill="none" />
      </svg>
      {pins.map((p) => (
        <span key={`${p.x}-${p.y}`} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
          {p.big && <span className="ra-ring absolute inset-0 rounded-full" style={{ background: p.c }} />}
          <span className={`relative flex items-center justify-center rounded-full ring-[3px] ring-[#0f1720] ${p.big ? "size-9" : "size-6"}`} style={{ background: p.c }}>
            <MapPin className={p.big ? "size-4 text-white" : "size-3 text-white"} />
          </span>
        </span>
      ))}
      <span className="absolute bottom-3 left-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#171614]">Live · 5 in progress</span>
    </div>
  );
}

/** When accidents happen: a week of hours, busiest at rush hour. */
export function LearnArt() {
  // a made-up week: busier on weekday mornings and evenings, and Friday night
  const level = (d: number, h: number) => {
    const rush = (h >= 6 && h <= 8) || (h >= 16 && h <= 19) ? 3 : h >= 21 || h <= 1 ? (d >= 4 ? 3 : 1) : h >= 9 && h <= 15 ? 1 : 0;
    return Math.min(4, rush + ((d * 7 + h * 3) % 5 === 0 ? 1 : 0));
  };
  const shades = ["bg-white/10", "bg-white/30", "bg-white/50", "bg-white/75", "bg-white"];
  return (
    <div aria-hidden className={`${glass} w-[86%] p-4`}>
      <p className="text-xs font-semibold tracking-[0.18em] text-white/70 uppercase">When accidents happen</p>
      <div className="mt-3 grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px]">
        {Array.from({ length: 7 }, (_, d) => Array.from({ length: 24 }, (_, h) => <span key={`${d}-${h}`} className={`aspect-square rounded-[3px] ${shades[level(d, h)]}`} />))}
      </div>
      <div className="mt-2 flex justify-between text-[10px] text-white/60">
        <span>00h</span>
        <span>12h</span>
        <span>23h</span>
      </div>
    </div>
  );
}
