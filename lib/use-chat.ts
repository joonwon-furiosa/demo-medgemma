"use client";
import { useCallback, useRef, useState } from "react";
import type { Message, Stats } from "./types";
import type { PresetId } from "./presets";

const empty: Stats = {
  ttftMs: null,
  totalMs: null,
  completionTokens: null,
  tokensPerSec: null,
  promptTokens: null,
  cachedTokens: null,
};

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [live, setLive] = useState<Stats>(empty);
  const abortRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }, []);

  const reset = useCallback(() => {
    stop();
    setMessages([]);
    setLive(empty);
  }, [stop]);

  /**
   * `history` is the whole conversation to send. Passing it in (rather than
   * reading state) is what makes "regenerate" a one-liner: drop the last
   * assistant turn and send the same history again.
   */
  const run = useCallback(
    async (history: Message[], opts: { preset: PresetId; lang: "en" | "ko" }) => {
      const ctl = new AbortController();
      abortRef.current = ctl;
      setStreaming(true);
      setLive(empty);

      const id = crypto.randomUUID();
      setMessages([...history, { id, role: "assistant", content: "" }]);

      const t0 = performance.now();
      let ttft: number | null = null;
      let text = "";
      // Counted locally so tokens/sec moves while the answer streams; the
      // server's own count replaces it at the end.
      let approxTokens = 0;
      let raf = 0;

      const paint = () => {
        const elapsed = performance.now() - t0;
        setMessages((prev) =>
          prev.map((m) => (m.id === id ? { ...m, content: text } : m)),
        );
        setLive((s) => ({
          ...s,
          ttftMs: ttft,
          totalMs: elapsed,
          completionTokens: approxTokens,
          tokensPerSec:
            ttft != null && elapsed > ttft
              ? (approxTokens / (elapsed - ttft)) * 1000
              : null,
        }));
        raf = 0;
      };
      const schedule = () => {
        if (!raf) raf = requestAnimationFrame(paint);
      };

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: history.map((m) => ({
              role: m.role,
              content: m.content,
              image: m.image,
            })),
            preset: opts.preset,
            lang: opts.lang,
          }),
          signal: ctl.signal,
        });
        if (!res.body) throw new Error("The proxy returned no stream.");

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
              // ~4 characters a token is close enough for a live counter, and
              // the exact figure lands from the server a moment later.
              approxTokens = Math.max(1, Math.round(text.length / 4));
              schedule();
            } else if (ev.type === "done") {
              const elapsed = ev.totalMs ?? performance.now() - t0;
              const ct = ev.usage?.completion_tokens ?? approxTokens;
              const final: Stats = {
                ttftMs: ttft,
                totalMs: elapsed,
                completionTokens: ct,
                tokensPerSec:
                  ttft != null && elapsed > ttft ? (ct / (elapsed - ttft)) * 1000 : null,
                promptTokens: ev.usage?.prompt_tokens ?? null,
                cachedTokens: ev.usage?.cached_tokens ?? null,
              };
              setLive(final);
              setMessages((prev) =>
                prev.map((m) => (m.id === id ? { ...m, content: text, stats: final } : m)),
              );
            } else if (ev.type === "error") {
              setMessages((prev) =>
                prev.map((m) => (m.id === id ? { ...m, content: text, error: ev.message } : m)),
              );
            }
          }
        }
        if (raf) cancelAnimationFrame(raf);
        paint();
      } catch (e: any) {
        if (raf) cancelAnimationFrame(raf);
        if (e?.name === "AbortError") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === id ? { ...m, content: text || "_(stopped)_" } : m,
            ),
          );
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === id
                ? { ...m, content: text, error: e?.message ?? "Request failed." }
                : m,
            ),
          );
        }
      } finally {
        abortRef.current = null;
        setStreaming(false);
      }
    },
    [],
  );

  return { messages, setMessages, streaming, live, run, stop, reset };
}
