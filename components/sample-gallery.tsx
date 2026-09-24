"use client";
import { useState } from "react";
import { Images, Loader2 } from "lucide-react";
import { prepareFromBlob, type Prepared } from "@/lib/image";
import { cn } from "@/lib/utils";

export type Sample = { file: string; label: string; preset: string };

export function SampleGallery({
  samples,
  onPick,
}: {
  samples: Sample[];
  onPick: (p: Prepared, s: Sample) => void;
}) {
  const [loading, setLoading] = useState<string | null>(null);

  if (samples.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[13px] uppercase tracking-[0.08em] text-faint">
        <Images className="size-3" />
        Sample studies
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {samples.map((s) => (
          <button
            key={s.file}
            onClick={async () => {
              setLoading(s.file);
              try {
                const res = await fetch(`/samples/${s.file}`);
                if (!res.ok) throw new Error();
                onPick(await prepareFromBlob(await res.blob()), s);
              } catch {
                /* a missing sample should never break the demo */
              } finally {
                setLoading(null);
              }
            }}
            className={cn(
              "group relative size-14 shrink-0 overflow-hidden rounded-lg border border-line bg-panel2 transition-all hover:border-accent/60 hover:ring-2 hover:ring-accent/20",
            )}
            title={s.label}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/samples/${s.file}`}
              alt={s.label}
              className="size-full object-cover opacity-80 transition-opacity group-hover:opacity-100"
            />
            {loading === s.file && (
              <div className="absolute inset-0 grid place-items-center bg-black/60">
                <Loader2 className="size-4 animate-spin text-accent" />
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
