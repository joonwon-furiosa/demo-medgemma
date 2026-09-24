"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ClipboardPaste, FileImage, Loader2, Upload } from "lucide-react";
import { Button } from "./ui/button";
import { dicomToPrepared, isDicom, prepareFromBlob, type Prepared } from "@/lib/image";
import { cn } from "@/lib/utils";

const ACCEPT = "image/jpeg,image/png,image/webp,.dcm,application/dicom";

export function UploadDropzone({ onImage }: { onImage: (p: Prepared) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const take = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      try {
        onImage(isDicom(file) ? await dicomToPrepared(file) : await prepareFromBlob(file));
      } catch (e: any) {
        setError(e?.message ?? "That file could not be read.");
      } finally {
        setBusy(false);
      }
    },
    [onImage],
  );

  // Paste anywhere on the page — the fastest path at a booth is Cmd-V.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? [])[0];
      if (file) {
        e.preventDefault();
        void take(file);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [take]);

  return (
    <div className="flex h-full flex-col gap-3">
      <motion.div
        animate={{ scale: over ? 1.01 : 1 }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void take(f);
        }}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        className={cn(
          "group relative flex min-h-[150px] flex-1 cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-5 text-center transition-colors",
          over
            ? "border-accent bg-accent/[0.07]"
            : "border-line bg-panel2/30 hover:border-accent/50 hover:bg-panel2/60",
        )}
      >
        <div
          className={cn(
            "grid size-12 place-items-center rounded-2xl transition-colors",
            over ? "bg-accent/20" : "bg-panel2 group-hover:bg-accent/10",
          )}
        >
          {busy ? (
            <Loader2 className="size-7 animate-spin text-accent" />
          ) : (
            <Upload className={cn("size-7", over ? "text-accent" : "text-faint")} />
          )}
        </div>
        <div className="space-y-1">
          <p className="text-sm font-medium text-ink">
            {busy ? "Preparing the image…" : "Drop an image here"}
          </p>
          <p className="text-xs text-muted">
            or click to browse · <ClipboardPaste className="inline size-3" /> paste from clipboard
          </p>
          <p className="text-[13px] text-faint">
            JPG · PNG · WebP · uncompressed DICOM (.dcm) · resized to 1024 px before sending
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void take(f);
            e.target.value = "";
          }}
        />
      </motion.div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 p-3 text-xs text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div className="flex-1">{error}</div>
          <Button size="sm" variant="ghost" onClick={() => setError(null)}>
            Dismiss
          </Button>
        </div>
      )}

      <p className="flex shrink-0 items-center gap-1.5 text-[12px] text-faint">
        <FileImage className="size-3" />
        Held in memory only — nothing is written to disk.
      </p>
    </div>
  );
}
