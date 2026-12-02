"use client";

import { useEffect } from "react";
import { Play, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Attachment } from "@/lib/types";

/** Photos and videos in a grid; a tap opens one full screen. */
export function MediaGrid({ files, onOpen, className }: { files: Attachment[]; onOpen: (file: Attachment) => void; className?: string }) {
  const media = files.filter((f) => f.isImage || f.isVideo);
  if (!media.length) return null;
  return (
    <ul className={cn("grid grid-cols-3 gap-1.5", className)}>
      {media.map((f) => (
        <li key={f.id}>
          <button type="button" onClick={() => onOpen(f)} className="relative block aspect-square w-full overflow-hidden rounded-[14px] bg-subtle" aria-label={`Open ${f.name}`}>
            {f.isVideo ? (
              <>
                <video src={`${f.url}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex size-9 items-center justify-center rounded-full bg-black/55 text-white">
                    <Play className="size-4 fill-current" aria-hidden />
                  </span>
                </span>
              </>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={f.url} alt="" loading="lazy" className="size-full object-cover" />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One photo or video, full screen; a tap outside or Escape closes it. */
export function Lightbox({ file, onClose }: { file: Attachment; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[1000] flex animate-fade items-center justify-center bg-black/92 p-3" role="dialog" aria-modal aria-label={file.name} onClick={onClose}>
      <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-white/15 text-white">
        <X className="size-5" aria-hidden />
      </button>
      {file.isVideo ? (
        <video src={file.url} controls autoPlay playsInline className="max-h-full max-w-full rounded-panel" onClick={(e) => e.stopPropagation()} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={file.url} alt={file.name} className="max-h-full max-w-full rounded-panel object-contain" />
      )}
    </div>
  );
}

