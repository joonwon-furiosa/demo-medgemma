"use client";
import { useEffect, useState } from "react";
import { Activity, Cpu, ShieldAlert } from "lucide-react";
import { Badge } from "./ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";
import type { Health } from "@/lib/types";
import { cn } from "@/lib/utils";

export function Header({ kiosk }: { kiosk: boolean }) {
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      try {
        const r = await fetch("/api/health", { cache: "no-store" });
        const j = (await r.json()) as Health;
        if (alive) setHealth(j);
      } catch {
        if (alive) setHealth({ ok: false, model: null, mock: false, latencyMs: null, detail: "The demo server is not answering." });
      }
    };
    check();
    const t = setInterval(check, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const ok = health?.ok ?? false;

  return (
    <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-panel/60 px-4 py-3 backdrop-blur-xl sm:px-6">
      <div className="flex items-center gap-3">
        <div className="flex size-9 items-center justify-center rounded-xl bg-accent/12 ring-1 ring-accent/25">
          <Activity className="size-5 text-accent" />
        </div>
        <div className="leading-tight">
          <div className="flex items-center gap-2">
            <h1 className={cn("font-semibold tracking-tight", kiosk ? "text-2xl" : "text-lg")}>
              MedGemma Vision
            </h1>
            <Badge tone="accent" className="hidden sm:inline-flex">
              <Cpu className="size-3" />
              Powered by FuriosaAI RNGD
            </Badge>
          </div>
          <p className="text-[13px] text-faint">Multimodal medical image Q&amp;A · research demo</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {health?.mock && (
          <Badge tone="danger">
            <ShieldAlert className="size-3" />
            MOCK MODE
          </Badge>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-full border border-line bg-panel2 px-3 py-1.5 text-[13px] font-medium"
              aria-label={ok ? "Inference server connected" : "Inference server unreachable"}
            >
              <span className="relative flex size-2">
                <span
                  className={cn(
                    "absolute inline-flex size-2 rounded-full",
                    ok ? "bg-live animate-pulse-dot" : "bg-danger",
                  )}
                />
              </span>
              <span className={ok ? "text-live" : "text-danger"}>
                {ok ? "RNGD online" : "RNGD offline"}
              </span>
              {health?.latencyMs != null && ok && (
                <span className="font-mono text-faint">{health.latencyMs} ms</span>
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {ok ? (
              <>
                Serving <span className="font-mono text-ink">{health?.model}</span>. Checked every
                30 s against <span className="font-mono">/v1/models</span>.
              </>
            ) : (
              health?.detail ?? "No answer from the inference server."
            )}
          </TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}
