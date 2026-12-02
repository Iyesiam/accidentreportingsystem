import { Siren } from "lucide-react";
import { cn } from "@/lib/cn";

const SIZES = {
  sm: ["size-9", "size-[18px]"],
  md: ["size-10", "size-5"],
  lg: ["size-14", "size-7"],
} as const;

/** The RoadAlert mark: a siren, in a brand circle. */
export function LogoMark({
  size = "md",
  fixed = false,
  className,
}: {
  size?: keyof typeof SIZES;
  /** Always dark on light, whatever the theme (inside QR codes) */
  fixed?: boolean;
  className?: string;
}) {
  const [circle, glyph] = SIZES[size];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full", !fixed && "bg-brand text-on-brand", circle, className)}
      style={fixed ? { background: "#171614", color: "#ffffff" } : undefined}
      aria-hidden
    >
      <Siren className={glyph} strokeWidth={2.2} />
    </span>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      {!compact && (
        <span className="text-lg font-semibold tracking-tight text-ink">
          Road<span className="text-brand-strong">Alert</span>
        </span>
      )}
    </span>
  );
}
