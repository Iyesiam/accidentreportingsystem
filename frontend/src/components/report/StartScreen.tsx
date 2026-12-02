"use client";

import Link from "next/link";
import { LogIn, Phone, Search, Siren } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { IconCircle } from "@/components/ui/IconCircle";
import { EMERGENCY_NUMBERS } from "@/lib/report";
import { SavedList } from "./SavedList";

/**
 * Where reporting starts: one big button, the emergency numbers beside it,
 * and the reports already sent from this phone.
 */
export function StartScreen({ onStart }: { onStart: () => void }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-xl items-center justify-between px-4">
        <Logo />
        <Link href="/login" className="flex h-10 items-center gap-1.5 rounded-full bg-subtle pr-3.5 pl-1.5 text-sm font-semibold text-ink-2">
          <IconCircle icon={LogIn} size="md" tone="surface" />
          Sign in
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 pb-8">
        <section className="flex flex-1 flex-col items-center justify-center py-6 text-center">
          <h1 className="text-[2rem] leading-tight font-semibold tracking-tight text-ink">Saw a road accident?</h1>
          <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-muted">Report it in under a minute. Police, ambulance and rescue are alerted the moment you send.</p>

          {/* the button, in rings that spread like a signal */}
          <div className="relative my-10 flex size-60 items-center justify-center">
            <span className="ra-ring absolute inset-0 rounded-full bg-brand/25" aria-hidden />
            <span className="ra-ring ra-ring-late absolute inset-0 rounded-full bg-brand/25" aria-hidden />
            <span className="absolute inset-5 rounded-full bg-brand/15" aria-hidden />
            <button
              type="button"
              onClick={onStart}
              className="relative flex size-44 flex-col items-center justify-center gap-2 rounded-full bg-brand text-on-brand shadow-pop transition-transform active:scale-95"
            >
              <Siren className="size-11" aria-hidden />
              <span className="text-lg leading-tight font-semibold">
                Report an
                <br />
                accident
              </span>
            </button>
          </div>

          <p className="mb-2.5 text-sm font-medium text-muted">Someone in danger right now? Call too:</p>
          <div className="flex flex-wrap justify-center gap-2">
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
        </section>

        <SavedList />

        <Link href="/track" className="mt-4 flex items-center justify-center gap-1.5 py-2 text-sm font-semibold text-ink-2">
          <Search className="size-4" aria-hidden /> Find a report with its reference
        </Link>
      </main>
    </div>
  );
}
