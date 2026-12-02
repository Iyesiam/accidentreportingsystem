"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Ambulance, ArrowLeft, ArrowRight, ArrowUpRight, ChartColumn, MapPinned, Pause, Play, Route, Siren } from "lucide-react";
import { IconCircle } from "@/components/ui/IconCircle";
import { cn } from "@/lib/cn";
import { AlertArt, ControlArt, FollowArt, LearnArt, ReportArt } from "./SlideArt";

// Each slide stays this long; the move to the next takes TURN_MS of it
const INTERVAL_MS = 6000;
const TURN_MS = 1100;

type Slide = {
  eyebrow: string;
  icon: LucideIcon;
  title: string;
  text: string;
  /** A photo in public/images; without one the slide shows its drawn scene (`art`) in its colours */
  photo?: string;
  art: ReactNode;
  /** keeps the photo's subject in the card */
  focus?: string;
  /** the photo's colours, for the glows behind the page */
  tint: [string, string, string];
  cta: { label: string; href: string };
};

const SLIDES: Slide[] = [
  {
    eyebrow: "Report",
    icon: Siren,
    title: "Saw an accident? Report it in a minute.",
    text: "From your phone, no account needed: what happened, is anyone hurt, and the place on the map.",
    art: <ReportArt />,
    tint: ["#3a1408", "#e5480f", "#f5a524"],
    cta: { label: "Report an accident", href: "/report" },
  },
  {
    eyebrow: "Alert",
    icon: Ambulance,
    title: "The right help, at once.",
    text: "Police, ambulance and fire and rescue are alerted the moment you send, by what you saw.",
    art: <AlertArt />,
    tint: ["#2a0f12", "#c8281b", "#e8457a"],
    cta: { label: "Report an accident", href: "/report" },
  },
  {
    eyebrow: "Follow",
    icon: Route,
    title: "Know where help is.",
    text: "Your report's private page shows each step, and the services can write to you there.",
    art: <FollowArt />,
    tint: ["#0f2e22", "#2e8b6e", "#6ee7a0"],
    cta: { label: "Find my report", href: "/track" },
  },
  {
    eyebrow: "Respond",
    icon: MapPinned,
    title: "Every report, live on one map.",
    text: "Each service works its own queue; the control room watches every accident in progress.",
    art: <ControlArt />,
    tint: ["#0f1d33", "#1aa3f0", "#e5480f"],
    cta: { label: "Staff sign in", href: "/login" },
  },
  {
    eyebrow: "Prevent",
    icon: ChartColumn,
    title: "See where roads need fixing.",
    text: "Hotspots, the hours with most accidents and how fast help comes, exported to Excel or PDF.",
    art: <LearnArt />,
    tint: ["#1f1638", "#7c5cd6", "#e5480f"],
    cta: { label: "Staff sign in", href: "/login" },
  },
];

/** The shortest way round from `index` to `i`, e.g. -1 for the slide just before. */
function offsetOf(i: number, index: number, count: number) {
  let offset = i - index;
  if (offset > count / 2) offset -= count;
  if (offset < -count / 2) offset += count;
  return offset;
}

/**
 * The landing page's slides: the current one large in the middle, its
 * neighbours smaller and dimmer on each side. It turns by itself (unless the
 * visitor prefers less motion, the tab is hidden or they paused it), by the
 * arrows, the keyboard, a swipe or the dots. The page behind takes the colours
 * of the photo in the middle.
 */
export function Coverflow() {
  const [index, setIndex] = useState(0);
  const [hiddenTab, setHiddenTab] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  // With reduced motion the slides stay put until the visitor turns them
  const [still, setStill] = useState(false);
  const drag = useRef<{ x: number } | null>(null);
  // where each card was on the last turn, to spot the one that wraps round
  const lastOffsets = useRef(new Map<number, number>());
  const count = SLIDES.length;
  const current = SLIDES[index];

  const go = useCallback((step: number) => setIndex((i) => (i + step + count) % count), [count]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setStill(media.matches);
    const onChange = () => setStill(media.matches);
    media.addEventListener("change", onChange);
    const onVisibility = () => setHiddenTab(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      media.removeEventListener("change", onChange);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // the page's glows follow the slide in the middle
  useEffect(() => {
    const root = document.documentElement.style;
    current.tint.forEach((c, i) => root.setProperty(`--land-${i + 1}`, c));
  }, [current]);

  useEffect(() => {
    lastOffsets.current = new Map(SLIDES.map((_, i) => [i, offsetOf(i, index, count)]));
  }, [index, count]);

  const playing = !still && !userPaused && !hiddenTab && !dragging;

  // Any turn (arrow, swipe, dot) restarts the count from that slide
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => go(1), INTERVAL_MS);
    return () => clearTimeout(timer);
  }, [index, playing, go]);

  const onPointerDown = (e: ReactPointerEvent) => {
    drag.current = { x: e.clientX };
    setDragging(true);
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    const start = drag.current;
    drag.current = null;
    setDragging(false);
    if (!start) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="What RoadAlert does"
      className="flex min-h-0 flex-1 flex-col"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(1);
        if (e.key === "ArrowLeft") go(-1);
      }}
    >
      {/* The stage: cards placed by their distance from the middle */}
      <div
        className="relative -mx-4 min-h-[340px] flex-1 touch-pan-y overflow-x-clip select-none [--step:clamp(92px,15vw,250px)] lg:[--step:clamp(92px,11vw,210px)] sm:-mx-6"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
        }}
      >
        {SLIDES.map((slide, i) => {
          const offset = offsetOf(i, index, count);
          const distance = Math.abs(offset);
          const isCurrent = offset === 0;
          const before = lastOffsets.current.get(i);
          const wraps = before !== undefined && Math.abs(offset - before) > 1;
          return (
            <div
              key={slide.title}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}: ${slide.title}`}
              aria-hidden={!isCurrent}
              className={cn("absolute top-1/2 left-1/2 h-[min(100%,540px)] w-auto", wraps && "hd-wrap-in")}
              style={{
                aspectRatio: "4 / 5",
                transform: `translate(-50%, -50%) translateX(calc(var(--step) * ${offset})) scale(${1 - distance * 0.16})`,
                transition: wraps ? "none" : `transform ${TURN_MS}ms cubic-bezier(0.65, 0, 0.35, 1)`,
                zIndex: 10 - distance,
              }}
            >
              <Link
                href={slide.cta.href}
                tabIndex={isCurrent ? 0 : -1}
                draggable={false}
                onClick={(e) => {
                  // a side card comes to the middle first
                  if (isCurrent) return;
                  e.preventDefault();
                  setIndex(i);
                }}
                className="group relative isolate block size-full overflow-hidden rounded-[28px] bg-night outline-offset-4"
                style={{
                  boxShadow: isCurrent ? `0 30px 80px -28px ${slide.tint[1]}` : "var(--shadow-card)",
                  transition: `box-shadow ${TURN_MS}ms ease`,
                }}
              >
{slide.photo ? (
                <Image
                  src={slide.photo}
                  alt=""
                  fill
                  draggable={false}
                  priority={distance <= 1}
                  sizes="(min-width: 1024px) 460px, 80vw"
                  // the slide on show drifts slowly closer; the others ease back
                  className={cn(
                    "object-cover",
                    isCurrent && playing ? "scale-[1.06] [transition:transform_5s_cubic-bezier(0.2,0.6,0.3,1)]" : "scale-100 [transition:transform_1.1s_ease]",
                  )}
                  style={{ objectPosition: slide.focus }}
                />
                ) : (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-0 flex items-center justify-center",
                      isCurrent && playing ? "scale-[1.06] [transition:transform_5s_cubic-bezier(0.2,0.6,0.3,1)]" : "scale-100 [transition:transform_1.1s_ease]",
                    )}
                    style={{
                      background: `radial-gradient(120% 90% at 20% 15%, ${slide.tint[1]} 0%, transparent 55%), radial-gradient(110% 80% at 85% 90%, ${slide.tint[2]} 0%, transparent 60%), ${slide.tint[0]}`,
                    }}
                  >
                    {slide.art}
                  </span>
                )}
                <span className="pointer-events-none absolute inset-0 bg-canvas" style={{ opacity: distance * 0.18, transition: `opacity ${TURN_MS}ms ease` }} aria-hidden />
                {/* the slide's number, like a lobby screen's counter */}
                <span className="absolute top-4 left-4 rounded-full bg-night/45 px-2.5 py-1 text-xs font-semibold text-white tabular-nums backdrop-blur-sm" aria-hidden>
                  {String(i + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
                </span>
                <span
                  className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-white/90 text-[#171614] opacity-0 shadow-pop transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                  hidden={!isCurrent}
                  aria-hidden
                >
                  <ArrowUpRight className="size-5" />
                </span>
              </Link>
            </div>
          );
        })}
      </div>

      {/* What is in the middle, and the controls */}
      <div className="mx-auto mt-5 flex w-full max-w-4xl flex-col items-center gap-4 px-4 sm:flex-row sm:justify-between">
        <div key={current.title} className="min-w-0 animate-rise text-center sm:text-left" aria-live={playing ? "off" : "polite"}>
          <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.2em] text-brand-strong uppercase">
            <IconCircle icon={current.icon} size="xs" tone="brand" />
            {current.eyebrow}
          </p>
          <h2 className="mt-1 line-clamp-2 text-xl font-semibold tracking-tight text-balance text-ink">{current.title}</h2>
          <p className="mt-0.5 text-sm text-muted">{current.text}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <RoundButton label="Previous slide" onClick={() => go(-1)}>
            <ArrowLeft className="size-4" aria-hidden />
          </RoundButton>
          {!still && (
            <RoundButton label={userPaused ? "Play the slides" : "Pause the slides"} onClick={() => setUserPaused((p) => !p)} subtle>
              {userPaused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
            </RoundButton>
          )}
          <RoundButton label="Next slide" onClick={() => go(1)}>
            <ArrowRight className="size-4" aria-hidden />
          </RoundButton>
          <Link
            href={current.cta.href}
            className="ml-1 flex h-11 items-center gap-2 rounded-full bg-ink pr-5 pl-1.5 text-sm font-semibold whitespace-nowrap text-on-ink transition-transform active:scale-[0.97]"
          >
            <IconCircle icon={ArrowUpRight} size="md" tone="inherit" />
            {current.cta.label}
          </Link>
        </div>
      </div>

      {/* Where we are in the set; the active dot fills until the next turn */}
      <div className="mt-2 flex justify-center">
        {SLIDES.map((s, i) => (
          <button
            key={s.title}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Show "${s.title}"`}
            aria-current={i === index ? "true" : undefined}
            // the bar is thin; the button around it is a full touch target
            className="group flex h-8 min-w-8 items-center justify-center px-1"
          >
            <span className={cn("relative block h-1.5 overflow-hidden rounded-full transition-all duration-500", i === index ? "w-8 bg-faint/40" : "w-1.5 bg-faint/60 group-hover:bg-faint")}>
              {i === index && (
                <span
                  key={`${index}-${playing}`}
                  className="absolute inset-y-0 left-0 rounded-full bg-ink"
                  style={playing ? { animation: `hd-fill ${INTERVAL_MS}ms linear forwards` } : { width: "100%" }}
                />
              )}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

function RoundButton({ label, onClick, subtle, children }: { label: string; onClick: () => void; subtle?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        "flex size-11 items-center justify-center rounded-full border text-ink transition-[background-color,transform] active:scale-95",
        subtle ? "border-transparent bg-subtle/80 hover:bg-line" : "hd-glass border-ink/70 hover:bg-subtle",
      )}
    >
      {children}
    </button>
  );
}
