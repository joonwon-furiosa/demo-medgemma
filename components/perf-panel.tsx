"use client";
import type * as React from "react";
import { motion } from "framer-motion";
import { Gauge, Timer, Hash, Zap, Database } from "lucide-react";
import type { Stats } from "@/lib/types";
import { cn, fmtMs, fmtNum } from "@/lib/utils";

/**
 * The point of the panel: a visitor should be able to watch tokens/sec settle
 * while the answer streams, not read a number after the fact.
 */
function Stat({
  icon: Icon,
  label,
  value,
  unit,
  hint,
  emphasis,
}: {
  icon: any;
  label: string;
  value: string;
  unit?: string;
  hint?: string;
  emphasis?: boolean;
}) {
  return (
    <div
      className={cn(
        // min-w keeps the five tiles from crushing into one unreadable row at
        // phone width; with flex-wrap they fall into two rows instead.
        "flex min-w-[136px] flex-1 items-center gap-3 rounded-xl border px-3 py-2.5",
        emphasis ? "border-data/25 bg-data/[0.06]" : "border-line bg-panel2/50",
      )}
    >
      <Icon className={cn("size-4 shrink-0", emphasis ? "text-data" : "text-faint")} />
      <div className="min-w-0">
        <div className="text-[12px] uppercase tracking-[0.08em] text-faint">{label}</div>
        <div className="flex items-baseline gap-1">
          <motion.span
            key={value}
            initial={{ opacity: 0.55 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15 }}
            className={cn(
              "truncate font-mono text-[18px] font-semibold tabular-nums",
              emphasis ? "text-data" : "text-ink",
            )}
          >
            {value}
          </motion.span>
          {unit && <span className="text-[13px] text-faint">{unit}</span>}
        </div>
        {hint && <div className="truncate text-[12px] text-faint">{hint}</div>}
      </div>
    </div>
  );
}

export function PerfPanel({
  stats,
  streaming,
  extra,
}: {
  stats: Stats;
  streaming: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <div className="relative z-10 flex flex-wrap items-stretch gap-2 border-b border-line bg-panel/40 px-4 py-3 sm:px-6">
      <div className="flex w-full items-center gap-2 sm:w-auto sm:pr-2">
        <Gauge className={cn("size-4", streaming ? "text-accent" : "text-faint")} />
        <span className="text-xs font-medium tracking-tight text-muted">
          {streaming ? "Generating on RNGD…" : "Inference metrics"}
        </span>
        <div className="ml-auto sm:ml-2">{extra}</div>
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-1">
        <Stat
          icon={Timer}
          label="TTFT"
          value={fmtMs(stats.ttftMs)}
          hint="time to first token"
        />
        <Stat
          icon={Zap}
          label="Throughput"
          value={fmtNum(stats.tokensPerSec)}
          unit="tok/s"
          hint="decode rate"
          emphasis
        />
        <Stat
          icon={Hash}
          label="Generated"
          value={stats.completionTokens?.toString() ?? "—"}
          unit="tok"
          hint={stats.promptTokens != null ? `${stats.promptTokens} prompt` : "output tokens"}
        />
        <Stat icon={Timer} label="Total" value={fmtMs(stats.totalMs)} hint="end to end" />
        <Stat
          icon={Database}
          label="Prefix cache"
          value={stats.cachedTokens != null ? stats.cachedTokens.toString() : "—"}
          unit="tok"
          hint="reused from KV cache"
        />
      </div>
    </div>
  );
}
