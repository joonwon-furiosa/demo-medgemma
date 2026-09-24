"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, CameraOff, FlipHorizontal, RefreshCw, Timer } from "lucide-react";
import { Button } from "./ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { prepareFromVideo, type Prepared } from "@/lib/image";
import { cn } from "@/lib/utils";

type Phase = "idle" | "starting" | "live" | "denied" | "none" | "error";

export function WebcamCapture({ onCapture }: { onCapture: (p: Prepared) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState<string>("");
  const [mirrored, setMirrored] = useState(true);
  const [useTimer, setUseTimer] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(
    async (id?: string) => {
      setPhase("starting");
      setError(null);
      stopStream();
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setPhase("error");
          // The usual cause is an http:// origin that is not localhost.
          setError(
            "This browser will not expose a camera here. getUserMedia needs a secure context — use localhost or serve the app over HTTPS.",
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: id
            ? { deviceId: { exact: id }, width: { ideal: 1920 }, height: { ideal: 1080 } }
            : { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        // Labels are blank until permission is granted, so enumerate after.
        const list = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === "videoinput",
        );
        setDevices(list);
        const active = stream.getVideoTracks()[0]?.getSettings().deviceId ?? list[0]?.deviceId ?? "";
        setDeviceId(active);
        setPhase("live");
      } catch (e: any) {
        const name = e?.name ?? "";
        if (name === "NotAllowedError" || name === "SecurityError") {
          setPhase("denied");
        } else if (name === "NotFoundError" || name === "OverconstrainedError") {
          setPhase("none");
        } else {
          setPhase("error");
          setError(e?.message ?? "The camera could not be opened.");
        }
      }
    },
    [stopStream],
  );

  useEffect(() => () => stopStream(), [stopStream]);

  const shoot = useCallback(() => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    onCapture(prepareFromVideo(v, mirrored));
  }, [mirrored, onCapture]);

  const capture = useCallback(() => {
    if (!useTimer) {
      shoot();
      return;
    }
    let n = 3;
    setCountdown(n);
    const tick = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(tick);
        setCountdown(null);
        shoot();
      } else {
        setCountdown(n);
      }
    }, 1000);
  }, [shoot, useTimer]);

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="relative flex-1 overflow-hidden rounded-xl border border-line bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className={cn(
            "size-full object-contain transition-opacity",
            phase === "live" ? "opacity-100" : "opacity-0",
            mirrored && "scale-x-[-1]",
          )}
        />

        <AnimatePresence>
          {countdown != null && (
            <motion.div
              initial={{ scale: 0.6, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 1.5, opacity: 0 }}
              className="pointer-events-none absolute inset-0 grid place-items-center"
            >
              <span className="font-mono text-[96px] font-bold text-white drop-shadow-[0_0_30px_rgba(0,0,0,0.9)]">
                {countdown}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {phase !== "live" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center">
            {phase === "idle" && (
              <div className="max-w-sm space-y-3">
                <Camera className="mx-auto size-10 text-faint" />
                <p className="text-sm text-muted">
                  Point a camera at a printed film, a slide, or a skin lesion.
                </p>
                <Button onClick={() => start()}>
                  <Camera /> Start camera
                </Button>
              </div>
            )}
            {phase === "starting" && (
              <p className="animate-pulse text-sm text-muted">Waiting for the camera…</p>
            )}
            {phase === "denied" && (
              <div className="max-w-sm space-y-3">
                <CameraOff className="mx-auto size-10 text-warn" />
                <p className="text-sm font-medium text-ink">Camera permission was refused</p>
                <p className="text-xs text-muted">
                  Allow camera access for this site in the browser&apos;s address bar, then try
                  again. Nothing is uploaded until you press the shutter.
                </p>
                <Button variant="secondary" onClick={() => start(deviceId || undefined)}>
                  <RefreshCw /> Try again
                </Button>
              </div>
            )}
            {phase === "none" && (
              <div className="max-w-sm space-y-3">
                <CameraOff className="mx-auto size-10 text-faint" />
                <p className="text-sm font-medium text-ink">No camera found</p>
                <p className="text-xs text-muted">
                  Use the Upload tab, or plug in a webcam and press retry.
                </p>
                <Button variant="secondary" onClick={() => start()}>
                  <RefreshCw /> Retry
                </Button>
              </div>
            )}
            {phase === "error" && (
              <div className="max-w-sm space-y-3">
                <CameraOff className="mx-auto size-10 text-danger" />
                <p className="text-sm font-medium text-ink">The camera could not start</p>
                <p className="text-xs text-muted">{error}</p>
                <Button variant="secondary" onClick={() => start()}>
                  <RefreshCw /> Retry
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={capture} disabled={phase !== "live" || countdown != null} size="lg">
          <Camera /> Capture
        </Button>
        <Button
          variant={useTimer ? "default" : "secondary"}
          size="icon"
          onClick={() => setUseTimer((v) => !v)}
          title="3-second timer"
          aria-pressed={useTimer}
        >
          <Timer />
        </Button>
        <Button
          variant="secondary"
          size="icon"
          onClick={() => setMirrored((v) => !v)}
          title="Mirror the preview"
          aria-pressed={mirrored}
        >
          <FlipHorizontal />
        </Button>
        {devices.length > 1 && (
          <div className="min-w-[180px] flex-1">
            <Select
              value={deviceId}
              onValueChange={(v) => {
                setDeviceId(v);
                start(v);
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Camera" />
              </SelectTrigger>
              <SelectContent>
                {devices.map((d, i) => (
                  <SelectItem key={d.deviceId} value={d.deviceId}>
                    {d.label || `Camera ${i + 1}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
    </div>
  );
}
