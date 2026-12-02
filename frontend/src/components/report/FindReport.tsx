"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Hash, Info, Phone, Search, TriangleAlert } from "lucide-react";
import { Note } from "@/components/ui/Card";
import { TextField } from "@/components/ui/Field";
import { ApiError, api, errorMessage } from "@/lib/api";
import { BigButton, StepTitle } from "./FlowChrome";
import { SavedList } from "./SavedList";

const REFERENCE = /^RA[A-Z2-9]{6}$/;

/** "ra 7xk-2m9" → "RA7XK2M9"; the six characters alone get their "RA". */
export function cleanReference(value: string) {
  const plain = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return plain.length === 6 && !plain.startsWith("RA") ? `RA${plain}` : plain;
}

/**
 * For someone who lost their report's link: the reference and the phone
 * number given when reporting open it again. Reports opened on this phone are
 * listed below, one tap away.
 */
export function FindReport() {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ref = cleanReference(reference);
  const ready = REFERENCE.test(ref) && phone.replace(/\D/g, "").length >= 7;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const { key } = await api<{ key: string }>("/public/reports/find", { method: "POST", body: { reference: ref, phone } });
      router.push(`/r/${key}`);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 0 ? "No signal. Try again when you are back online." : errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-[600] border-b border-line bg-canvas/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-xl items-center gap-2 px-3">
          <Link href="/report" aria-label="Back to reporting" className="flex size-10 items-center justify-center rounded-full bg-subtle text-ink active:scale-95">
            <ArrowLeft className="size-5" aria-hidden />
          </Link>
          <p className="px-1 text-[15px] font-semibold text-ink">Find a report</p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 animate-rise px-4 pt-5 pb-8">
        <StepTitle title="Find your report" hint="Enter its reference (it starts with RA) and the phone number you gave when you sent it." />
        <form onSubmit={submit} noValidate className="space-y-4 rounded-card bg-surface p-4 shadow-card">
          {error && (
            <Note icon={TriangleAlert} tone="danger">
              {error}
            </Note>
          )}
          <TextField
            label="Reference"
            icon={Hash}
            placeholder="RA7XK2M9"
            value={reference}
            onChange={(e) => setReference(e.target.value.toUpperCase())}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            maxLength={12}
            className="h-14 text-lg font-semibold tracking-[0.14em] uppercase placeholder:tracking-[0.14em]"
            required
          />
          <TextField
            label="Phone number"
            icon={Phone}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="07…"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-14 text-lg"
            required
          />
          <BigButton type="submit" disabled={!ready || busy} icon={<Search className="size-5" aria-hidden />}>
            {busy ? "Looking…" : "Open my report"}
          </BigButton>
        </form>

        <Note icon={Info} className="mt-4">
          Sent without a phone number? Then only the report&apos;s link opens it: look in your messages for the link you shared or saved.
        </Note>

        <SavedList limit={6} />
      </main>
    </div>
  );
}
