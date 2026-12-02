"use client";

import Link from "next/link";
import { LogIn, Moon, Siren, Sun } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { useTheme } from "@/components/theme/ThemeProvider";
import { IconButton } from "@/components/ui/Button";
import { IconCircle } from "@/components/ui/IconCircle";

/** The floating bar over the landing page: the name, light or dark, log in, and the report button. */
export function LandingHeader() {
  const { dark, setMode } = useTheme();
  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="hd-glass hd-float mx-auto flex h-14 max-w-[1500px] items-center justify-between gap-3 rounded-full border border-line/60 px-2 shadow-card">
        <Link href="/" className="rounded-full pr-2" aria-label="RoadAlert, home">
          <Logo />
        </Link>
        <p className="hidden text-xs font-semibold tracking-[0.2em] text-muted uppercase lg:block">Road accidents, reported in a minute</p>
        <div className="flex items-center gap-1.5">
          <IconButton label={dark ? "Switch to light mode" : "Switch to dark mode"} icon={dark ? Sun : Moon} onClick={() => setMode(dark ? "light" : "dark")} />
          <Link href="/login" className="flex h-10 items-center gap-2 rounded-full bg-subtle pr-4 pl-1.5 text-sm font-semibold text-ink-2 transition-colors hover:bg-line">
            <IconCircle icon={LogIn} size="md" tone="surface" />
            Log in
          </Link>
          <Link
            href="/report"
            className="hidden h-10 items-center gap-2 rounded-full bg-brand pr-4 pl-1.5 text-sm font-semibold text-on-brand transition-transform active:scale-[0.97] sm:flex"
          >
            <IconCircle icon={Siren} size="md" tone="inherit" />
            Report an accident
          </Link>
        </div>
      </div>
    </header>
  );
}
