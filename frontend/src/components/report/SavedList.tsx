"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { IconCircle } from "@/components/ui/IconCircle";
import { savedReports } from "@/lib/myReports";
import type { SavedReport } from "@/lib/myReports";
import { typeIcon } from "@/lib/report";
import { formatWhen } from "./time";

/** The reports sent from (or opened on) this phone, newest first. Nothing when there are none. */
export function SavedList({ limit = 4, title = "Your reports on this phone" }: { limit?: number; title?: string }) {
  const [mine, setMine] = useState<SavedReport[]>([]);
  useEffect(() => {
    setMine(savedReports());
  }, []);
  if (!mine.length) return null;

  return (
    <section className="mt-4">
      <h2 className="mb-2 text-sm font-semibold text-ink-2">{title}</h2>
      <ul className="divide-y divide-line overflow-hidden rounded-panel bg-surface shadow-card">
        {mine.slice(0, limit).map((r) => (
          <li key={r.key}>
            <Link href={`/r/${r.key}`} className="flex items-center gap-3 p-3 active:bg-subtle">
              <IconCircle icon={typeIcon(r.typeIcon)} size="lg" tone="brand" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium text-ink">{r.typeName ?? "Accident"}</span>
                <span className="block text-xs text-muted">
                  {r.reference} · {formatWhen(r.createdAt)}
                </span>
              </span>
              <ChevronRight className="size-4 text-faint" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
