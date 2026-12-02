import Link from "next/link";
import type { Metadata } from "next";
import { Clock, LogIn, Phone, Search, ShieldCheck, Siren } from "lucide-react";
import { Coverflow } from "@/components/landing/Coverflow";
import { KigaliClock } from "@/components/landing/KigaliClock";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { IconCircle } from "@/components/ui/IconCircle";
import { EMERGENCY_NUMBERS } from "@/lib/report";

export const metadata: Metadata = {
  title: "RoadAlert · Report a road accident",
  description: "Report a road accident in a minute, from your phone, no account needed. Police, ambulance and rescue are alerted the moment you send.",
};

/**
 * The public front door, laid out like a lobby screen: one screen with nothing
 * to scroll on a laptop or wall display. Most visitors come on a phone because
 * they just saw an accident, so the report button comes first there and the
 * slides follow below; on a wide screen the slides turn beside it, and their
 * colours wash the page behind.
 */
export default function LandingPage() {
  return (
    <>
      <div className="hd-backdrop" aria-hidden />
      <LandingHeader />
      <main className="relative mx-auto grid w-full max-w-[1500px] gap-8 px-4 pt-6 pb-8 sm:px-6 lg:h-[calc(100dvh-4.5rem)] lg:min-h-[640px] lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)] lg:items-center lg:gap-6 lg:py-4">
        <section className="flex animate-rise flex-col items-center text-center lg:items-start lg:text-left">
          <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
            <p className="hd-glass inline-flex items-center gap-2.5 rounded-full py-1 pr-3 pl-2.5 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              <span className="hd-live-dot" aria-hidden />
              Open day and night
            </p>
            <p className="hd-glass inline-flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-xs font-semibold text-ink-2">
              <IconCircle icon={Clock} size="xs" tone="brand" />
              <span>
                Kigali · <KigaliClock />
              </span>
            </p>
          </div>

          <h1 className="mt-4 text-[clamp(2.2rem,4.6vw,3.9rem)] leading-[1.03] font-semibold tracking-tight text-balance text-ink">
            Saw a road accident? <span className="text-brand-strong">Report it in a minute.</span>
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-muted sm:text-base">
            From your phone, no account needed. Police, ambulance and fire and rescue are alerted the moment you send, and you can follow help as it comes.
          </p>

          <div className="mt-7 flex w-full max-w-sm flex-col gap-2.5 sm:max-w-none sm:flex-row sm:justify-center lg:justify-start">
            <Link
              href="/report"
              className="flex h-14 items-center justify-center gap-2.5 rounded-full bg-brand pr-6 pl-2 text-base font-semibold text-on-brand shadow-pop transition-transform active:scale-[0.97]"
            >
              <IconCircle icon={Siren} size="lg" tone="inherit" />
              Report an accident
            </Link>
            <Link
              href="/track"
              className="hd-glass flex h-14 items-center justify-center gap-2.5 rounded-full border border-line/60 pr-6 pl-2 text-base font-semibold text-ink transition-colors hover:bg-surface"
            >
              <IconCircle icon={Search} size="lg" tone="surface" />
              Find my report
            </Link>
          </div>

          <p className="mt-6 text-sm font-medium text-muted">Someone in danger right now? Call too:</p>
          <div className="mt-2 flex flex-wrap justify-center gap-2 lg:justify-start">
            {EMERGENCY_NUMBERS.map((n) => (
              <a key={n.number} href={`tel:${n.number}`} className="flex h-12 items-center gap-2 rounded-full bg-danger-soft pr-4 pl-1.5 font-semibold text-danger active:scale-95">
                <span className="flex size-9 items-center justify-center rounded-full bg-danger text-on-danger">
                  <Phone className="size-4" aria-hidden />
                </span>
                <span className="text-left leading-tight">
                  <span className="block text-base">{n.number}</span>
                  <span className="block text-[11px] font-medium opacity-80">{n.label}</span>
                </span>
              </a>
            ))}
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted lg:justify-start">
            <span className="inline-flex items-center gap-1.5">
              <IconCircle icon={ShieldCheck} size="xs" tone="success" />
              Your location is only used for your report
            </span>
            <Link href="/login" className="inline-flex items-center gap-1.5 font-semibold text-ink-2 hover:text-ink">
              <IconCircle icon={LogIn} size="xs" /> Police, medics and control room: sign in
            </Link>
          </div>
        </section>

        <div className="flex min-h-[520px] animate-rise flex-col [animation-delay:120ms] lg:h-full lg:min-h-0">
          <Coverflow />
        </div>
      </main>
    </>
  );
}
