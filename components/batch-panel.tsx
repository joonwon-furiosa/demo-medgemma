"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Layers, Play, RotateCcw, Square, Timer } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { TelemetryStrip } from "./telemetry-panel";
import { prepareFromBlob } from "@/lib/image";
import { STUDIES } from "@/lib/studies";
import { cn, fmtMs, fmtNum } from "@/lib/utils";

const MAX_TOKENS = 288;
const DEFAULT_COUNT = 8;

/**
 * How the cards are laid out for each count. Every job has to be on screen at
 * once — a visitor watching eight answers appear together is the entire point,
 * and it does not survive being made to scroll. So the grid is fixed rows and
 * columns sized to the space, never a flowing list.
 */
const GRID: Record<number, { cols: number; rows: number }> = {
  4: { cols: 2, rows: 2 },
  8: { cols: 4, rows: 2 },
  16: { cols: 4, rows: 4 },
};

type Job = {
  id: number;
  file: string;
  label: string;
  modality: string;
  prompt: string;
  preset: string;
  state: "idle" | "waiting" | "streaming" | "done" | "error";
  ttftMs: number | null;
  tokens: number;
  text: string;
  error?: string;
};

type Run = { wallMs: number; tokens: number; tokPerSec: number };

function newJobs(n: number): Job[] {
  return Array.from({ length: n }, (_, i) => {
    const s = STUDIES[i % STUDIES.length];
    const pass = Math.floor(i / STUDIES.length) + 1;
    return {
      id: i,
      file: s.file,
      label: n > STUDIES.length ? `${s.label} #${pass}` : s.label,
      modality: s.modality,
      prompt: s.prompt,
      preset: s.preset,
      state: "idle" as const,
      ttftMs: null,
      tokens: 0,
      text: "",
    };
  });
}

/** The fixed grid is only right when there is width for it. */
function useIsWide(min = 1024) {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const check = () => setWide(window.innerWidth >= min);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [min]);
  return wide;
}

export function BatchPanel() {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [jobs, setJobs] = useState<Job[]>(() => newJobs(DEFAULT_COUNT));
  const [running, setRunning] = useState<null | "concurrent" | "sequential">(null);
  const [runs, setRuns] = useState<Record<string, Run>>({});
  const [elapsed, setElapsed] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const imageCache = useRef<Map<string, string>>(new Map());
  const wide = useIsWide();

  const reset = (n = count) => {
    setCount(n);
    setJobs(newJobs(n));
    setRuns({});
    setElapsed(0);
  };

  /** Fetched and downscaled once, then reused — the demo measures the card, not
   *  the browser's JPEG decoder. */
  const imageFor = useCallback(async (file: string) => {
    const hit = imageCache.current.get(file);
    if (hit) return hit;
    const blob = await (await fetch(`/samples/${file}`)).blob();
    const prepared = await prepareFromBlob(blob);
    imageCache.current.set(file, prepared.dataUrl);
    return prepared.dataUrl;
  }, []);

  const runOne = useCallback(
    async (job: Job, signal: AbortSignal) => {
      const image = await imageFor(job.file);
      const t0 = performance.now();
      let ttft: number | null = null;
      let text = "";
      let tokens = 0;

      setJobs((prev) => prev.map((j) => (j.id === job.id ? { ...j, state: "waiting" } : j)));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: job.prompt, image }],
          preset: job.preset,
          lang: "en",
          maxTokens: MAX_TOKENS,
        }),
        signal,
      });
      if (!res.body) throw new Error("no stream");

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const frames = buf.split("\n\n");
        buf = frames.pop() ?? "";
        for (const frame of frames) {
          const line = frame.split("\n").find((l) => l.startsWith("data:"));
          if (!line) continue;
          const payload = line.slice(5).trim();
          if (payload === "[DONE]") continue;
          let ev: any;
          try {
            ev = JSON.parse(payload);
          } catch {
            continue;
          }
          if (ev.type === "delta") {
            if (ttft == null) ttft = performance.now() - t0;
            text += ev.text;
            tokens = Math.max(1, Math.round(text.length / 4));
            setJobs((prev) =>
              prev.map((j) =>
                j.id === job.id ? { ...j, state: "streaming", ttftMs: ttft, tokens, text } : j,
              ),
            );
          } else if (ev.type === "done") {
            tokens = ev.usage?.completion_tokens ?? tokens;
            setJobs((prev) =>
              prev.map((j) =>
                j.id === job.id ? { ...j, state: "done", ttftMs: ttft, tokens, text } : j,
              ),
            );
          } else if (ev.type === "error") {
            setJobs((prev) =>
              prev.map((j) => (j.id === job.id ? { ...j, state: "error", error: ev.message } : j)),
            );
          }
        }
      }
      return tokens;
    },
    [imageFor],
  );

  const run = useCallback(
    async (mode: "concurrent" | "sequential") => {
      const ctl = new AbortController();
      abortRef.current = ctl;
      const fresh = newJobs(count);
      setJobs(fresh);
      setRunning(mode);
      setElapsed(0);

      const t0 = performance.now();
      const ticker = setInterval(() => setElapsed(performance.now() - t0), 100);
      let total = 0;
      try {
        if (mode === "concurrent") {
          // Everything leaves at once. The server decides how to batch it; that
          // is the whole point of the comparison.
          const counts = await Promise.all(fresh.map((j) => runOne(j, ctl.signal)));
          total = counts.reduce((a, b) => a + b, 0);
        } else {
          for (const j of fresh) total += await runOne(j, ctl.signal);
        }
        const wallMs = performance.now() - t0;
        setRuns((prev) => ({
          ...prev,
          [mode]: { wallMs, tokens: total, tokPerSec: (total / wallMs) * 1000 },
        }));
      } catch (e: any) {
        if (e?.name !== "AbortError") {
          setJobs((prev) =>
            prev.map((j) =>
              j.state === "done" ? j : { ...j, state: "error", error: e?.message ?? "failed" },
            ),
          );
        }
      } finally {
        clearInterval(ticker);
        setRunning(null);
        abortRef.current = null;
      }
    },
    [count, runOne],
  );

  const conc = runs.concurrent;
  const seq = runs.sequential;
  const speedup = conc && seq ? seq.wallMs / conc.wallMs : null;
  const liveTokens = jobs.reduce((a, j) => a + j.tokens, 0);
  const grid = GRID[count] ?? { cols: 4, rows: Math.ceil(count / 4) };

  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)} className="shrink-0">
        <Layers /> Batch demo
      </Button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!v) abortRef.current?.abort();
          setOpen(v);
        }}
      >
        <DialogContent className="flex h-[96vh] w-[98vw] max-w-none flex-col gap-0 p-4">
          {/* header */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
              <Layers className="size-5 text-accent" />
              {count} studies · {count} questions · one card
            </DialogTitle>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl border border-line bg-panel2 p-0.5" role="group">
                {[4, 8, 16].map((n) => (
                  <button
                    key={n}
                    disabled={!!running}
                    onClick={() => reset(n)}
                    className={cn(
                      "rounded-lg px-3 py-1 text-[13px] font-medium transition-colors disabled:opacity-40",
                      count === n ? "bg-panel text-ink shadow-sm" : "text-faint hover:text-muted",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <Button onClick={() => run("concurrent")} disabled={!!running}>
                <Play /> Run all at once
              </Button>
              <Button variant="secondary" onClick={() => run("sequential")} disabled={!!running}>
                <Timer /> One by one
              </Button>
              {running ? (
                <Button variant="danger" onClick={() => abortRef.current?.abort()}>
                  <Square /> Stop
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => reset()}>
                  <RotateCcw /> Reset
                </Button>
              )}
            </div>
          </div>

          {/* scoreboard */}
          <div className="mt-3 grid shrink-0 gap-2 sm:grid-cols-4">
            <Score title="One by one" run={seq} active={running === "sequential"} />
            <Score title="All at once" run={conc} active={running === "concurrent"} emphasis />
            <Score
              title="Speed-up"
              big={speedup ? `${speedup.toFixed(2)}×` : "—"}
              hint={speedup ? "wall clock, same work" : "run both to compare"}
              tone="accent"
            />
            <Score
              title={running ? "Elapsed" : "Tokens generated"}
              big={running ? `${(elapsed / 1000).toFixed(1)} s` : String(liveTokens || "—")}
              hint={running ? `${liveTokens} tokens so far` : "across all studies"}
            />
          </div>

          {/* the answers — every one on screen, no scrolling */}
          <div
            className={cn(
              "mt-3 min-h-0 flex-1 gap-2.5",
              wide ? "grid" : "flex flex-col overflow-y-auto",
            )}
            style={
              wide
                ? {
                    gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))`,
                  }
                : undefined
            }
          >
            {jobs.map((j) => (
              <JobCard key={j.id} job={j} dense={count === 16} />
            ))}
          </div>

          {/* one line, not a panel: here the card is the caption, not the subject */}
          <div className="mt-2.5 shrink-0 rounded-xl border border-line bg-panel2/30 px-3 py-2">
            <TelemetryStrip />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Score({
  title,
  run,
  active,
  emphasis,
  big,
  hint,
  tone,
}: {
  title: string;
  run?: Run;
  active?: boolean;
  emphasis?: boolean;
  big?: string;
  hint?: string;
  tone?: "accent";
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2 transition-colors",
        active
          ? "border-accent/45 bg-accent/[0.06]"
          : tone === "accent"
            ? "border-accent/35 bg-accent/[0.07]"
            : emphasis
              ? "border-data/25 bg-data/[0.05]"
              : "border-line bg-panel2/40",
      )}
    >
      <div className="text-[12px] uppercase tracking-[0.08em] text-faint">{title}</div>
      <div className="flex items-baseline gap-2">
        <span
          className={cn(
            "font-mono text-[26px] font-semibold leading-tight tabular-nums",
            tone === "accent" ? "text-accent" : emphasis ? "text-data" : "text-ink",
          )}
        >
          {big ?? (run ? (run.wallMs / 1000).toFixed(2) : active ? "…" : "—")}
        </span>
        {!big && <span className="text-[12px] text-faint">s wall</span>}
      </div>
      <div className="truncate font-mono text-[12px] text-faint">
        {hint ?? (run ? `${run.tokens} tok · ${fmtNum(run.tokPerSec)} tok/s aggregate` : " ")}
      </div>
    </div>
  );
}

function JobCard({ job, dense }: { job: Job; dense?: boolean }) {
  const bodyRef = useRef<HTMLDivElement>(null);

  // Follow the text as it streams, the way a terminal would — then jump back to
  // the top when it finishes, so the reader sees the beginning of the report
  // rather than wherever the tail happened to stop.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    if (job.state === "streaming") el.scrollTop = el.scrollHeight;
    else if (job.state === "done") el.scrollTop = 0;
  }, [job.text, job.state]);

  const dot =
    job.state === "done"
      ? "bg-live"
      : job.state === "streaming"
        ? "bg-accent animate-pulse-dot"
        : job.state === "error"
          ? "bg-danger"
          : job.state === "waiting"
            ? "bg-warn animate-pulse-dot"
            : "bg-line";

  return (
    <div
      data-job-card=""
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-xl border transition-colors",
        job.state === "streaming"
          ? "border-accent/45 bg-accent/[0.05]"
          : job.state === "done"
            ? "border-live/25 bg-panel2/40"
            : "border-line bg-panel2/25",
      )}
    >
      <div className={cn("flex shrink-0 items-center gap-2.5 border-b border-line/70", dense ? "p-2" : "p-2.5")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/samples/${job.file}`}
          alt=""
          className={cn("shrink-0 rounded-lg object-cover", dense ? "size-9" : "size-12")}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={cn("size-2 shrink-0 rounded-full", dot)} />
            <span className={cn("truncate font-medium text-ink", dense ? "text-[13px]" : "text-[14px]")}>
              {job.label}
            </span>
          </div>
          <p className={cn("truncate text-muted", dense ? "text-[11px]" : "text-[12px]")}>
            “{job.prompt}”
          </p>
        </div>
        <div className="shrink-0 text-right font-mono leading-tight">
          <div className={cn("font-semibold tabular-nums", job.tokens ? "text-data" : "text-faint", dense ? "text-[14px]" : "text-[16px]")}>
            {job.tokens || "—"}
            <span className="ml-0.5 text-[11px] text-faint">tok</span>
          </div>
          <div className="text-[11px] text-faint">
            {job.ttftMs != null ? fmtMs(job.ttftMs) : " "}
          </div>
        </div>
      </div>

      <div
        ref={bodyRef}
        className={cn(
          "min-h-0 flex-1 overflow-y-auto px-3 py-2 leading-relaxed text-ink",
          dense ? "text-[13px]" : "text-[15px]",
        )}
      >
        {job.error ? (
          <span className="text-[13px] text-danger">{job.error}</span>
        ) : job.text ? (
          <div className="prose-medical">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{job.text}</ReactMarkdown>
            {job.state === "streaming" && (
              <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-caret bg-accent align-middle" />
            )}
          </div>
        ) : (
          <span className="text-[13px] text-faint">
            {job.state === "waiting" ? "queued on the card…" : "ready"}
          </span>
        )}
      </div>
    </div>
  );
}
