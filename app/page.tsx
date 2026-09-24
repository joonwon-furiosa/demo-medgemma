"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, ImageIcon } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Header } from "@/components/header";
import { PerfPanel } from "@/components/perf-panel";
import { WebcamCapture } from "@/components/webcam-capture";
import { UploadDropzone } from "@/components/upload-dropzone";
import { ImagePreview } from "@/components/image-preview";
import { ChatPanel } from "@/components/chat-panel";
import { DisclaimerModal } from "@/components/disclaimer-modal";
import { SampleGallery, type Sample } from "@/components/sample-gallery";
import { TelemetryPanel } from "@/components/telemetry-panel";
import { BatchPanel } from "@/components/batch-panel";
import { useChat } from "@/lib/use-chat";
import type { Prepared } from "@/lib/image";
import type { PresetId } from "@/lib/presets";
import { STUDIES } from "@/lib/studies";
import type { Message } from "@/lib/types";

const SAMPLES: Sample[] = STUDIES.map((s) => ({
  file: s.file,
  label: s.label,
  preset: s.preset,
}));

/** No input for this long in kiosk mode and the stand resets itself. */
const KIOSK_IDLE_MS = 90_000;

function Demo() {
  const [kiosk, setKiosk] = useState(false);
  const [image, setImage] = useState<Prepared | null>(null);
  const [tab, setTab] = useState("upload");
  const [preset, setPreset] = useState<PresetId>("general");
  const [lang, setLang] = useState<"en" | "ko">("en");
  const [input, setInput] = useState("");
  const { messages, setMessages, streaming, live, run, stop, reset } = useChat();
  const idleTimer = useRef<number | null>(null);

  // Read ?kiosk=1 without useSearchParams so the page stays statically shaped.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    setKiosk(p.get("kiosk") === "1");
  }, []);

  const clearAll = useCallback(() => {
    reset();
    setImage(null);
    setInput("");
  }, [reset]);

  // Kiosk idle reset. Any real interaction restarts the clock; a generation in
  // flight holds it off, so a long answer is never wiped mid-sentence.
  useEffect(() => {
    if (!kiosk) return;
    const arm = () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => {
        if (!streaming) clearAll();
      }, KIOSK_IDLE_MS);
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => {
      events.forEach((e) => window.removeEventListener(e, arm));
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
  }, [kiosk, streaming, clearAll]);

  useEffect(() => {
    document.documentElement.classList.toggle("kiosk", kiosk);
  }, [kiosk]);

  const send = useCallback(
    (text: string) => {
      if (!image || streaming) return;
      setInput("");
      const first = messages.length === 0;
      const turn: Message = {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
        // The image rides only on the first turn; follow-ups reuse it through
        // the conversation, which is also what makes the prefix cache pay.
        ...(first ? { image: image.dataUrl } : {}),
      };
      void run([...messages, turn], { preset, lang });
    },
    [image, lang, messages, preset, run, streaming],
  );

  const regenerate = useCallback(() => {
    const idx = messages.findLastIndex((m) => m.role === "user");
    if (idx < 0) return;
    void run(messages.slice(0, idx + 1), { preset, lang });
  }, [lang, messages, preset, run]);

  const onNewImage = useCallback(
    (p: Prepared) => {
      setImage(p);
      reset();
      setTab("preview");
    },
    [reset],
  );

  const panelTitle = useMemo(
    () => (image ? "Study" : tab === "camera" ? "Camera" : "Image input"),
    [image, tab],
  );

  return (
    <TooltipProvider delayDuration={200}>
      <DisclaimerModal kiosk={kiosk} />
      {/* On a desktop the whole thing is meant to fit the screen: the booth
          visitor should never have to scroll to see the telemetry. Below lg it
          goes back to a normal scrolling page. */}
      <div className="relative z-10 flex min-h-screen flex-col lg:h-screen lg:min-h-0 lg:overflow-hidden">
        <Header kiosk={kiosk} />
        <PerfPanel stats={live} streaming={streaming} extra={<BatchPanel />} />

        <main className="mx-auto grid w-full max-w-[1500px] min-h-0 flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:overflow-hidden lg:p-6">
          <div className="flex min-h-0 flex-col gap-4">
          <Card className="flex min-h-[420px] flex-1 flex-col lg:min-h-0">
            <CardHeader>
              <CardTitle>{panelTitle}</CardTitle>
              {!image && (
                <Tabs value={tab} onValueChange={setTab}>
                  <TabsList>
                    <TabsTrigger value="upload">
                      <ImageIcon className="size-3.5" /> Upload
                    </TabsTrigger>
                    <TabsTrigger value="camera">
                      <Camera className="size-3.5" /> Camera
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              )}
            </CardHeader>
            <CardBody className="flex min-h-0 flex-1 flex-col gap-3">
              <AnimatePresence mode="wait">
                {image ? (
                  <motion.div
                    key="preview"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex min-h-0 flex-1 flex-col overflow-y-auto"
                  >
                    <ImagePreview image={image} onChange={setImage} onClear={clearAll} />
                  </motion.div>
                ) : (
                  <motion.div
                    key={tab}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex min-h-0 flex-1 flex-col overflow-y-auto"
                  >
                    {tab === "camera" ? (
                      <WebcamCapture onCapture={onNewImage} />
                    ) : (
                      <UploadDropzone onImage={onNewImage} />
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {!image && (
                <div className="shrink-0">
                <SampleGallery
                  samples={SAMPLES}
                  onPick={(p, s) => {
                    onNewImage(p);
                    setPreset(s.preset as PresetId);
                    // Pre-load the question this study is normally asked, so a
                    // visitor can press Enter instead of thinking of one.
                    setInput(STUDIES.find((x) => x.file === s.file)?.prompt ?? "");
                  }}
                />
                </div>
              )}
            </CardBody>
          </Card>

          <Card className="shrink-0">
            <CardBody className="py-3">
              <TelemetryPanel />
            </CardBody>
          </Card>
          </div>

          <Card className="flex min-h-[520px] flex-col lg:min-h-0">
            <ChatPanel
              messages={messages}
              streaming={streaming}
              hasImage={!!image}
              preset={preset}
              lang={lang}
              input={input}
              kiosk={kiosk}
              onPreset={setPreset}
              onLang={setLang}
              onInput={setInput}
              onSend={send}
              onStop={stop}
              onReset={() => setMessages([])}
              onRegenerate={regenerate}
            />
          </Card>
        </main>

        <footer className="relative z-10 shrink-0 border-t border-line bg-panel/40 px-4 py-3 text-center text-[13px] text-faint sm:px-6">
          Research and demonstration only — this system does not provide medical advice and must
          not be used for diagnosis or treatment. MedGemma served on FuriosaAI RNGD.
        </footer>
      </div>
    </TooltipProvider>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Demo />
    </Suspense>
  );
}
