"use client";
import { useState } from "react";
import { motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, Check, Copy, RefreshCw, Sparkles, User } from "lucide-react";
import { Button } from "./ui/button";
import type { Message as Msg } from "@/lib/types";
import { cn, fmtMs, fmtNum } from "@/lib/utils";

export function MessageBubble({
  message,
  streaming,
  onRegenerate,
}: {
  message: Msg;
  streaming: boolean;
  onRegenerate?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className={cn("flex gap-3", isUser && "flex-row-reverse")}
    >
      <div
        className={cn(
          "mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg",
          isUser ? "bg-panel2 text-muted" : "bg-accent/12 text-accent ring-1 ring-accent/25",
        )}
      >
        {isUser ? <User className="size-3.5" /> : <Sparkles className="size-3.5" />}
      </div>

      <div className={cn("min-w-0 max-w-[88%] space-y-2", isUser && "flex flex-col items-end")}>
        {message.image && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={message.image}
            alt="Attached study"
            className="max-h-36 rounded-lg border border-line object-contain"
          />
        )}

        {(isUser || message.content || streaming) && (
        <div
          className={cn(
            "rounded-2xl px-4 py-3 text-[15px]",
            isUser
              ? "bg-panel2 text-ink"
              : "border border-line bg-panel/70 text-ink prose-medical",
          )}
        >
          {isUser ? (
            <span className="whitespace-pre-wrap">{message.content}</span>
          ) : (
            <>
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
              {streaming && (
                <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-caret bg-accent align-middle" />
              )}
            </>
          )}
        </div>
        )}

        {message.error && (
          <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-2.5 text-xs text-danger">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <div className="flex-1">{message.error}</div>
            {onRegenerate && (
              <Button size="sm" variant="ghost" onClick={onRegenerate}>
                <RefreshCw /> Retry
              </Button>
            )}
          </div>
        )}

        {!isUser && !streaming && message.content && (
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(message.content);
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy"}
            </Button>
            {onRegenerate && (
              <Button size="sm" variant="ghost" onClick={onRegenerate}>
                <RefreshCw /> Regenerate
              </Button>
            )}
            {message.stats?.tokensPerSec != null && (
              <span className="ml-1 font-mono text-[12px] text-faint">
                {fmtNum(message.stats.tokensPerSec)} tok/s · TTFT {fmtMs(message.stats.ttftMs)}
              </span>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
}
