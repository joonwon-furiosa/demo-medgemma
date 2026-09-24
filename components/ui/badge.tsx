import * as React from "react";
import { cn } from "@/lib/utils";

export function Badge({
  className,
  tone = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: "default" | "live" | "danger" | "accent" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] font-medium tracking-wide",
        tone === "default" && "border-line bg-panel2 text-muted",
        tone === "live" && "border-live/30 bg-live/10 text-live",
        tone === "danger" && "border-danger/30 bg-danger/10 text-danger",
        tone === "accent" && "border-accent/30 bg-accent/10 text-accent",
        className,
      )}
      {...props}
    />
  );
}
