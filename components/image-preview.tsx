"use client";
import { useCallback, useRef, useState } from "react";
import { Crop, Maximize2, Minus, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "./ui/button";
import { cropDataUrl, type Prepared } from "@/lib/image";
import { cn } from "@/lib/utils";

type Rect = { x: number; y: number; w: number; h: number };

export function ImagePreview({
  image,
  onChange,
  onClear,
}: {
  image: Prepared;
  onChange: (p: Prepared) => void;
  onClear: () => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [cropping, setCropping] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const panning = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const reset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRect(null);
  }, []);

  /** Pointer position as a fraction of the rendered image box. */
  const frac = (e: React.PointerEvent) => {
    const b = boxRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)),
      y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)),
    };
  };

  const applyCrop = useCallback(async () => {
    if (!rect || rect.w < 0.02 || rect.h < 0.02) return;
    onChange(await cropDataUrl(image.dataUrl, rect));
    setCropping(false);
    reset();
  }, [image.dataUrl, onChange, rect, reset]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div
        ref={boxRef}
        className={cn(
          "relative flex-1 select-none overflow-hidden rounded-xl border border-line bg-black",
          cropping ? "cursor-crosshair" : zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-default",
        )}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          if (cropping) {
            const p = frac(e);
            drag.current = p;
            setRect({ x: p.x, y: p.y, w: 0, h: 0 });
          } else if (zoom > 1) {
            panning.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          }
        }}
        onPointerMove={(e) => {
          if (cropping && drag.current) {
            const p = frac(e);
            const s = drag.current;
            setRect({
              x: Math.min(s.x, p.x),
              y: Math.min(s.y, p.y),
              w: Math.abs(p.x - s.x),
              h: Math.abs(p.y - s.y),
            });
          } else if (panning.current) {
            const d = panning.current;
            setPan({ x: d.px + (e.clientX - d.x), y: d.py + (e.clientY - d.y) });
          }
        }}
        onPointerUp={() => {
          drag.current = null;
          panning.current = null;
        }}
        onWheel={(e) => {
          if (cropping) return;
          setZoom((z) => Math.min(6, Math.max(1, z - e.deltaY * 0.0015)));
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image.dataUrl}
          alt="Study under review"
          draggable={false}
          className="size-full object-contain transition-transform duration-75"
          style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
        />

        {cropping && rect && rect.w > 0.01 && (
          <>
            <div className="pointer-events-none absolute inset-0 bg-black/55" />
            <div
              className="pointer-events-none absolute border-2 border-accent shadow-[0_0_0_9999px_rgba(0,0,0,0.0)]"
              style={{
                left: `${rect.x * 100}%`,
                top: `${rect.y * 100}%`,
                width: `${rect.w * 100}%`,
                height: `${rect.h * 100}%`,
                boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
              }}
            />
          </>
        )}

        <div className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-1 font-mono text-[12px] text-muted">
          {image.width}×{image.height} · {(image.bytes / 1024).toFixed(0)} KB
          {zoom > 1 && ` · ${zoom.toFixed(1)}×`}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {cropping ? (
          <>
            <Button size="sm" onClick={applyCrop} disabled={!rect || rect.w < 0.02}>
              <Crop /> Apply crop
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setCropping(false);
                setRect(null);
              }}
            >
              Cancel
            </Button>
            <span className="text-[13px] text-faint">Drag a box over the region of interest.</span>
          </>
        ) : (
          <>
            <Button size="sm" variant="secondary" onClick={() => setCropping(true)}>
              <Crop /> Crop
            </Button>
            <Button size="icon" variant="secondary" onClick={() => setZoom((z) => Math.min(6, z + 0.5))} title="Zoom in">
              <Plus />
            </Button>
            <Button size="icon" variant="secondary" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} title="Zoom out">
              <Minus />
            </Button>
            <Button size="icon" variant="secondary" onClick={reset} title="Reset view">
              <RotateCcw />
            </Button>
            <Button size="icon" variant="secondary" onClick={() => setZoom(2)} title="Fit 2x">
              <Maximize2 />
            </Button>
            <div className="flex-1" />
            <Button size="sm" variant="danger" onClick={onClear}>
              <Trash2 /> Remove
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
