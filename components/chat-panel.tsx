"use client";
import { useEffect, useRef } from "react";
import { MessageSquarePlus, Send, Square, Stethoscope, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { MessageBubble } from "./message";
import { PRESETS, type PresetId } from "@/lib/presets";
import type { Message } from "@/lib/types";
import { cn } from "@/lib/utils";

export function ChatPanel({
  messages,
  streaming,
  hasImage,
  preset,
  lang,
  input,
  kiosk,
  onPreset,
  onLang,
  onInput,
  onSend,
  onStop,
  onReset,
  onRegenerate,
}: {
  messages: Message[];
  streaming: boolean;
  hasImage: boolean;
  preset: PresetId;
  lang: "en" | "ko";
  input: string;
  kiosk: boolean;
  onPreset: (p: PresetId) => void;
  onLang: (l: "en" | "ko") => void;
  onInput: (v: string) => void;
  onSend: (text: string) => void;
  onStop: () => void;
  onReset: () => void;
  onRegenerate: () => void;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const active = PRESETS.find((p) => p.id === preset)!;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <div className="min-w-[170px] flex-1">
          <Select value={preset} onValueChange={(v) => onPreset(v as PresetId)}>
            <SelectTrigger aria-label="Analysis mode">
              <span className="flex items-center gap-2 truncate">
                <Stethoscope className="size-3.5 text-accent" />
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              {PRESETS.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  <span className="flex flex-col">
                    <span>{p.label}</span>
                    <span className="text-[13px] text-faint">{p.blurb}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex rounded-xl border border-line bg-panel2 p-0.5" role="group" aria-label="Answer language">
          {(["en", "ko"] as const).map((l) => (
            <button
              key={l}
              onClick={() => onLang(l)}
              aria-pressed={lang === l}
              className={cn(
                "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                lang === l ? "bg-panel text-ink shadow-sm" : "text-faint hover:text-muted",
              )}
            >
              {l === "en" ? "EN" : "한국어"}
            </button>
          ))}
        </div>

        <Button size="icon" variant="ghost" onClick={onReset} title="Clear conversation" disabled={messages.length === 0}>
          <Trash2 />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <div className="grid size-14 place-items-center rounded-2xl bg-panel2">
              <MessageSquarePlus className="size-6 text-faint" />
            </div>
            <div className="max-w-xs space-y-1">
              <p className="text-sm font-medium text-ink">
                {hasImage ? "Ask about this image" : "Add an image to begin"}
              </p>
              <p className="text-xs text-muted">
                {hasImage
                  ? `Mode: ${active.label}. Pick a suggestion or type your own question.`
                  : "Capture from the camera, drop a file, or pick a sample study on the left."}
              </p>
            </div>
          </div>
        ) : (
          messages.map((m, i) => (
            <MessageBubble
              key={m.id}
              message={m}
              streaming={streaming && i === messages.length - 1 && m.role === "assistant"}
              onRegenerate={
                !streaming && i === messages.length - 1 && m.role === "assistant"
                  ? onRegenerate
                  : undefined
              }
            />
          ))
        )}
        <div ref={endRef} />
      </div>

      {hasImage && !streaming && (
        <div className="flex flex-wrap gap-1.5 border-t border-line px-4 py-2.5">
          {active.chips.map((c) => (
            <button
              key={c.en}
              onClick={() => onSend(lang === "ko" ? c.ko : c.en)}
              className="rounded-full border border-line bg-panel2/60 px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent/40 hover:bg-accent/10 hover:text-ink"
            >
              {lang === "ko" ? c.ko : c.en}
            </button>
          ))}
        </div>
      )}

      <div className="border-t border-line p-3">
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-panel2/50 p-2 focus-within:border-accent/45">
          <textarea
            ref={taRef}
            value={input}
            onChange={(e) => onInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (input.trim() && hasImage && !streaming) onSend(input.trim());
              }
            }}
            rows={kiosk ? 2 : 1}
            placeholder={hasImage ? "Ask about the image…  (Enter to send, Shift+Enter for a new line)" : "Add an image first"}
            disabled={!hasImage}
            className="max-h-32 min-h-[38px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-ink outline-none placeholder:text-faint disabled:cursor-not-allowed"
          />
          {streaming ? (
            <Button variant="danger" onClick={onStop} className="shrink-0">
              <Square /> Stop
            </Button>
          ) : (
            <Button
              onClick={() => input.trim() && onSend(input.trim())}
              disabled={!hasImage || !input.trim()}
              className="shrink-0"
            >
              <Send /> Send
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
