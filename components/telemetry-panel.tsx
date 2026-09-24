"use client";
import { useEffect, useRef, useState } from "react";
import { Cpu, Flame, MemoryStick, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

type Device = {
  device: string;
  firmware?: string;
  temp_c: number | null;
  power_w: number | null;
  mem_used_gib?: number;
  mem_total_gib?: number;
  core_util?: number[];
};

const HISTORY = 72; // ~72 s of bars at 1 Hz — a full booth conversation
const POLL_MS = 1000;

/** One poller, two presentations: the full panel on the main page and a single
 *  line inside the batch dialog, where the answers need the room. */
function useTelemetry() {
  const [dev, setDev] = useState<Device | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [power, setPower] = useState<number[]>([]);
  const [temp, setTemp] = useState<number[]>([]);
  const peak = useRef({ power: 0, temp: 0 });

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const r = await fetch("/api/telemetry", { cache: "no-store" });
        const j = await r.json();
        if (!alive) return;
        if (j.error && (!j.devices || j.devices.length === 0)) {
          setError(String(j.error));
          return;
        }
        const d: Device | undefined = j.devices?.[0];
        if (!d) {
          setError("no device reported");
          return;
        }
        setError(null);
        setDev(d);
        if (d.power_w != null) {
          peak.current.power = Math.max(peak.current.power, d.power_w);
          setPower((p) => [...p, d.power_w!].slice(-HISTORY));
        }
        if (d.temp_c != null) {
          peak.current.temp = Math.max(peak.current.temp, d.temp_c);
          setTemp((p) => [...p, d.temp_c!].slice(-HISTORY));
        }
      } catch (e: any) {
        if (alive) setError(e?.message ?? "unreachable");
      }
    };
    void tick();
    const id = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const busy = (dev?.core_util ?? []).some((c) => c > 1);
  // The card idles near 40 W; a scale that starts at zero would make the whole
  // demo look like a flat line, so the track is scaled to something it can fill.
  const powerMax = Math.max(120, Math.ceil((peak.current.power + 20) / 20) * 20);
  const tempMax = Math.max(70, Math.ceil((peak.current.temp + 10) / 10) * 10);

  return { dev, error, power, temp, peak: peak.current, busy, powerMax, tempMax };
}

/** Bars, newest on the right. Deliberately not a line chart: a visitor should be
 *  able to see the card pick up work from across the aisle. */
function BarTrack({
  values,
  max,
  color,
  label,
  className,
  slots = HISTORY,
}: {
  values: number[];
  max: number;
  color: string;
  label: string;
  className?: string;
  slots?: number;
}) {
  const recent = values.slice(-slots);
  const bars = [...Array(Math.max(0, slots - recent.length)).fill(null), ...recent];
  return (
    <div className={cn("flex items-end gap-[2px]", className ?? "h-10")} aria-label={label} role="img">
      {bars.map((v, i) => {
        const h = v == null ? 0 : Math.max(2, Math.min(100, (v / max) * 100));
        return (
          <div
            key={i}
            className="flex-1 rounded-[1px] transition-[height] duration-300 ease-out"
            style={{
              height: `${h}%`,
              background: v == null ? "hsl(var(--line))" : color,
              opacity: v == null ? 0.25 : 0.45 + 0.55 * (i / bars.length),
            }}
          />
        );
      })}
    </div>
  );
}

/** A single line: everything the batch dialog needs, 40 px tall. */
export function TelemetryStrip() {
  const { dev, error, power, temp, peak, busy, powerMax, tempMax } = useTelemetry();

  if (error && !dev) {
    return (
      <div className="text-[12px] text-faint">
        Card telemetry unavailable ({error}) — start{" "}
        <code className="font-mono">scripts/rngd_telemetry.py</code> on the RNGD host.
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span className="flex items-center gap-1.5 text-[12px] uppercase tracking-[0.08em] text-faint">
        <Cpu className="size-3.5" />
        RNGD {dev?.device ?? "npu"}
      </span>
      <span
        className={cn(
          "rounded-full border px-2 py-0.5 text-[11px] font-medium",
          busy ? "border-accent/35 bg-accent/10 text-accent" : "border-line bg-panel2 text-faint",
        )}
      >
        {busy ? "compute active" : "idle"}
      </span>

      <div className="flex min-w-[168px] flex-1 items-center gap-2">
        <Zap className="size-3.5 shrink-0 text-data" />
        <span className="w-[62px] shrink-0 font-mono text-[15px] font-semibold tabular-nums text-data">
          {dev?.power_w != null ? dev.power_w.toFixed(0) : "—"}
          <span className="ml-0.5 text-[11px] text-faint">W</span>
        </span>
        <BarTrack
          values={power}
          max={powerMax}
          color="hsl(var(--data))"
          label="Card power"
          className="h-7 flex-1"
          slots={40}
        />
        <span className="shrink-0 font-mono text-[11px] text-faint">pk {peak.power.toFixed(0)}</span>
      </div>

      <div className="flex min-w-[168px] flex-1 items-center gap-2">
        <Flame className="size-3.5 shrink-0 text-warn" />
        <span className="w-[62px] shrink-0 font-mono text-[15px] font-semibold tabular-nums text-warn">
          {dev?.temp_c != null ? dev.temp_c.toFixed(1) : "—"}
          <span className="ml-0.5 text-[11px] text-faint">°C</span>
        </span>
        <BarTrack
          values={temp}
          max={tempMax}
          color="hsl(var(--warn))"
          label="Card temperature"
          className="h-7 flex-1"
          slots={40}
        />
      </div>

      {(dev?.core_util?.length ?? 0) > 0 && (
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="text-[11px] text-faint">PE</span>
          <div className="flex h-6 items-end gap-[3px]">
            {dev!.core_util!.map((c, i) => (
              <div key={i} className="flex h-6 w-[7px] items-end rounded-[2px] bg-line/40">
                <div
                  className="w-full rounded-[2px] bg-live transition-[height] duration-300"
                  style={{ height: `${Math.max(6, c)}%` }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {dev?.mem_total_gib != null && (
        <span className="shrink-0 font-mono text-[11px] text-faint">
          {(dev.mem_used_gib ?? 0).toFixed(1)}/{dev.mem_total_gib.toFixed(1)} GiB
        </span>
      )}
    </div>
  );
}

export function TelemetryPanel({ compact }: { compact?: boolean }) {
  const { dev, error, power, temp, peak, busy, powerMax, tempMax } = useTelemetry();

  if (error && !dev) {
    return (
      <div className="rounded-xl border border-line bg-panel2/40 px-3 py-2.5 text-[13px] text-faint">
        Card telemetry unavailable ({error}). Start{" "}
        <code className="font-mono">scripts/rngd_telemetry.py</code> on the RNGD host.
      </div>
    );
  }

  const w = dev?.power_w ?? null;
  const t = dev?.temp_c ?? null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[13px] uppercase tracking-[0.08em] text-faint">
          <Cpu className="size-3" />
          RNGD {dev?.device ?? "npu"} · live telemetry
        </div>
        <span
          className={cn(
            "rounded-full border px-2 py-0.5 text-[12px] font-medium",
            busy ? "border-accent/35 bg-accent/10 text-accent" : "border-line bg-panel2 text-faint",
          )}
        >
          {busy ? "compute active" : "idle"}
        </span>
      </div>

      <div className={cn("grid gap-3", compact ? "grid-cols-1" : "sm:grid-cols-2")}>
        <div className="rounded-xl border border-line bg-panel2/40 p-3">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="flex items-center gap-1.5 text-[13px] text-muted">
              <Zap className="size-3 text-data" /> Power
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums text-data">
              {w != null ? w.toFixed(0) : "—"}
              <span className="ml-0.5 text-[12px] text-faint">W</span>
            </span>
          </div>
          <BarTrack values={power} max={powerMax} color="hsl(var(--data))" label="Card power over the last minute" />
          <div className="mt-1 flex justify-between font-mono text-[12px] text-faint">
            <span>0</span>
            <span>peak {peak.power.toFixed(0)} W</span>
            <span>{powerMax} W</span>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-panel2/40 p-3">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="flex items-center gap-1.5 text-[13px] text-muted">
              <Flame className="size-3 text-warn" /> Temperature
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums text-warn">
              {t != null ? t.toFixed(1) : "—"}
              <span className="ml-0.5 text-[12px] text-faint">°C</span>
            </span>
          </div>
          <BarTrack values={temp} max={tempMax} color="hsl(var(--warn))" label="Card temperature over the last minute" />
          <div className="mt-1 flex justify-between font-mono text-[12px] text-faint">
            <span>0</span>
            <span>peak {peak.temp.toFixed(1)} °C</span>
            <span>{tempMax} °C</span>
          </div>
        </div>
      </div>

      {(dev?.core_util?.length ?? 0) > 0 && (
        <div className="rounded-xl border border-line bg-panel2/40 p-3">
          <div className="mb-2 flex items-center justify-between text-[13px] text-muted">
            <span>PE utilisation</span>
            <span className="font-mono text-[12px] text-faint">{dev!.core_util!.length} cores</span>
          </div>
          <div className="flex h-8 items-end gap-1">
            {dev!.core_util!.map((c, i) => (
              <div key={i} className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-6 w-full items-end rounded-[2px] bg-line/40">
                  <div
                    className="w-full rounded-[2px] bg-live transition-[height] duration-300"
                    style={{ height: `${Math.max(2, c)}%` }}
                  />
                </div>
                <span className="font-mono text-[11px] text-faint">{i}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {dev?.mem_total_gib != null && (
        <div className="flex items-center gap-2 text-[13px] text-faint">
          <MemoryStick className="size-3" />
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line/50">
            <div
              className="h-full rounded-full bg-accent/70 transition-[width] duration-500"
              style={{ width: `${((dev.mem_used_gib ?? 0) / dev.mem_total_gib) * 100}%` }}
            />
          </div>
          <span className="font-mono">
            {(dev.mem_used_gib ?? 0).toFixed(1)}/{dev.mem_total_gib.toFixed(1)} GiB
          </span>
        </div>
      )}
    </div>
  );
}
