"use client";

import type { ReactNode } from "react";
import { ArrowLeft, Phone, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { EMERGENCY_NUMBERS } from "@/lib/report";

/** The flow's top bar: back, how far along, a call button for emergencies, and close. */
export function FlowTopBar({ step, steps, onBack, onClose }: { step: number; steps: number; onBack: () => void; onClose: () => void }) {
  return (
    <header className="sticky top-0 z-[600] border-b border-line bg-canvas/90 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-3">
        <button type="button" onClick={onBack} aria-label="Back" className="flex size-10 items-center justify-center rounded-full bg-subtle text-ink active:scale-95">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <div className="flex flex-1 items-center gap-1.5 px-1" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={steps} aria-valuenow={step + 1}>
          {Array.from({ length: steps }, (_, i) => (
            <span key={i} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-300", i <= step ? "bg-brand" : "bg-line")} />
          ))}
        </div>
        <a
          href={`tel:${EMERGENCY_NUMBERS[0].number}`}
          className="flex h-10 items-center gap-1.5 rounded-full bg-danger-soft pr-3 pl-1.5 text-sm font-semibold text-danger active:scale-95"
          aria-label={`Call the police on ${EMERGENCY_NUMBERS[0].number}`}
        >
          <span className="flex size-7 items-center justify-center rounded-full bg-danger/15">
            <Phone className="size-3.5" aria-hidden />
          </span>
          {EMERGENCY_NUMBERS[0].number}
        </a>
        <button type="button" onClick={onClose} aria-label="Stop reporting" className="flex size-10 items-center justify-center rounded-full bg-subtle text-ink active:scale-95">
          <X className="size-5" aria-hidden />
        </button>
      </div>
    </header>
  );
}

/** The action bar at the bottom, in reach of the thumb. */
export function FlowBottomBar({ children }: { children: ReactNode }) {
  return (
    <div className="ra-safe-bottom sticky bottom-0 z-[600] border-t border-line bg-canvas/92 pt-3 backdrop-blur-xl">
      <div className="mx-auto flex max-w-xl flex-col gap-2 px-4">{children}</div>
    </div>
  );
}

/** A step's question, large: on a phone it is the first thing read. */
export function StepTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="mb-5">
      <h1 className="text-[1.65rem] leading-tight font-semibold tracking-tight text-ink">{title}</h1>
      {hint && <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

/** The big buttons of the flow: 56px tall, full width. */
export function BigButton({
  children,
  onClick,
  disabled,
  tone = "brand",
  type = "button",
  icon,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: "brand" | "plain";
  type?: "button" | "submit";
  icon?: ReactNode;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-14 w-full items-center justify-center gap-2.5 rounded-full text-base font-semibold transition-transform active:scale-[0.98] disabled:opacity-45",
        tone === "brand" ? "bg-brand text-on-brand shadow-pop" : "bg-subtle text-ink",
      )}
    >
      {icon}
      {children}
    </button>
  );
}
