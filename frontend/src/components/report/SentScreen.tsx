"use client";

import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import { Ambulance, Check, Construction, Copy, Flame, Phone, Share2, Shield, ShieldAlert, Siren } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { IconCircle } from "@/components/ui/IconCircle";
import { Note } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import type { ReporterPage } from "@/lib/report";
import { shareLink } from "./share";

export const SERVICE_ICON: Record<string, LucideIcon> = {
  police: ShieldAlert,
  medical: Ambulance,
  fire: Flame,
  roads: Construction,
  insurance: Shield,
  other: Siren,
};

/** After sending: who was alerted, the reference, and the link to follow it. */
export function SentScreen({ page }: { page: ReporterPage }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const { report, key } = page;
  const link = typeof window === "undefined" ? `/r/${key}` : `${window.location.origin}/r/${key}`;

  const share = async () => {
    const result = await shareLink(link, `Accident report ${report.reference}`);
    if (result === "copied") {
      setCopied(true);
      toast.success("Link copied");
    } else if (result === "failed") toast.error("Could not copy. Keep the reference instead.");
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pt-10 pb-8">
      <div className="flex flex-col items-center text-center">
        <div className="relative flex size-28 items-center justify-center">
          <span className="ra-ring absolute inset-0 rounded-full bg-success/25" aria-hidden />
          <span className="relative flex size-20 animate-pop items-center justify-center rounded-full bg-success text-white shadow-pop">
            <Check className="size-10" strokeWidth={3} aria-hidden />
          </span>
        </div>
        <h1 className="mt-5 text-[1.75rem] leading-tight font-semibold tracking-tight text-ink">Report sent</h1>
        <p className="mt-1.5 text-[15px] text-muted">{report.services.length ? "These services have been alerted:" : "The control room has it and will send help."}</p>
      </div>

      {report.services.length > 0 && (
        <ul className="mt-5 space-y-2">
          {report.services.map((s, i) => (
            <li key={s.name} style={{ animationDelay: `${120 + i * 80}ms` }} className="flex animate-rise items-center gap-3 rounded-panel bg-surface p-3 shadow-card">
              <IconCircle icon={SERVICE_ICON[s.kind] ?? Siren} size="xl" tone="brand" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-ink">{s.name}</span>
                <span className="block text-xs text-muted">{s.statusLabel}</span>
              </span>
              {s.phone && (
                <a href={`tel:${s.phone}`} aria-label={`Call ${s.name}`} className="flex size-11 items-center justify-center rounded-full bg-subtle text-ink">
                  <Phone className="size-4" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 rounded-card bg-surface p-5 text-center shadow-card">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Your reference</p>
        <p className="mt-1 text-3xl font-semibold tracking-[0.12em] text-ink tabular-nums select-all">{report.reference}</p>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          {report.hasPhone ? "With it and your phone number you can find this report again." : "Keep the link below: without a phone number, it is the only way back to this report."}
        </p>
      </div>

      <div className="mt-auto space-y-2.5 pt-8">
        <ButtonLink href={`/r/${key}`} className="h-14 w-full text-base" icon={Siren}>
          Follow this report
        </ButtonLink>
        <button type="button" onClick={share} className="flex h-14 w-full items-center justify-center gap-2.5 rounded-full bg-subtle text-base font-semibold text-ink active:scale-[0.98]">
          <IconCircle icon={copied ? Check : typeof navigator !== "undefined" && "share" in navigator ? Share2 : Copy} size="md" tone="surface" />
          {copied ? "Copied" : "Share or save the link"}
        </button>
        <Note icon={Shield} className="mt-3">
          Stay safe: keep away from traffic and from any fire or leaking fuel while help comes.
        </Note>
      </div>
    </main>
  );
}
