"use client";
import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { Button } from "./ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";

const KEY = "medgemma-demo-ack-v1";

export function DisclaimerModal({ kiosk }: { kiosk: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // In kiosk mode the notice is shown to every visitor, because every visitor
    // is a new person — remembering the acknowledgement would defeat it.
    if (kiosk) {
      setOpen(true);
      return;
    }
    try {
      if (!localStorage.getItem(KEY)) setOpen(true);
    } catch {
      setOpen(true);
    }
  }, [kiosk]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <div className="mb-3 grid size-11 place-items-center rounded-xl bg-warn/12 ring-1 ring-warn/25">
          <ShieldAlert className="size-5 text-warn" />
        </div>
        <DialogTitle className="text-lg font-semibold">Research and demonstration only</DialogTitle>
        <DialogDescription className="mt-2 space-y-3 text-sm leading-relaxed text-muted">
          <span className="block">
            This demonstration runs MedGemma on a FuriosaAI RNGD accelerator. It is intended to
            show multimodal inference throughput and behaviour.
          </span>
          <span className="block font-medium text-ink">
            It does not provide medical advice and must not be used for diagnosis or treatment
            decisions.
          </span>
          <span className="block">
            Images you supply are held in memory for the duration of the request and forwarded to
            the model. They are not written to disk and not retained.
          </span>
        </DialogDescription>
        <div className="mt-5 flex justify-end">
          <DialogClose asChild>
            <Button
              onClick={() => {
                try {
                  if (!kiosk) localStorage.setItem(KEY, "1");
                } catch {
                  /* private mode — show it again next time, which is the safe default */
                }
              }}
            >
              I understand
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
