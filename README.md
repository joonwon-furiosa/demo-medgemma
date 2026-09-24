# MedGemma Vision — a multimodal medical imaging demo on FuriosaAI RNGD

Ask MedGemma about a medical image — from a webcam, a file, or a bundled sample —
and watch the answer stream off an RNGD card while the card's own power,
temperature and PE utilisation move underneath it.

![Completed report with live card telemetry](docs/screenshots/05-answer.png)

The demo exists to make three things visible in one screen: that the model reads
the image, that the card answers fast (TTFT and tokens/sec, counting up live),
and that the silicon doing it is an RNGD sitting a metre away.

**New here? Go straight to [Quick start](#quick-start) and pick one of the three
paths.** The first one needs nothing but this repo and two minutes.

---

## What it does

| | |
|---|---|
| **Image in** | webcam capture (device picker, 3-second timer, mirror toggle), file drop / browse / clipboard paste, uncompressed DICOM, eight bundled studies |
| **Before sending** | resized to 1024 px on the long edge and JPEG-compressed in the browser; zoom and crop in the preview |
| **Ask** | streaming answers, multi-turn follow-ups on the same image, suggestion chips, English / Korean toggle |
| **Modes** | General Q&A · Radiology report · Skin lesion · Pathology slide — each one a different system prompt |
| **Metrics** | TTFT, tokens/sec, generated tokens, wall time, and prefix-cache reuse, updated while the answer streams |
| **Card telemetry** | power and temperature as 72-second bar tracks, per-PE utilisation, HBM usage — polled once a second |
| **Batch demo** | fire 4, 8 or 16 studies at once against the same card and compare the wall clock with running them one by one |
| **Booth** | `?kiosk=1` for fullscreen, larger type and a 90-second idle reset |
| **When things break** | red status badge, an error card with a retry, and `MOCK_MODE=true` for a scripted stream with no card at all |

---

## Quick start

**In a hurry? Pick the line that describes you.**

| You have… | Go to |
|---|---|
| Nothing but this repo, and you want to see the UI | [Path A — no accelerator needed](#path-a--just-show-me-the-ui-2-minutes) |
| A machine with an RNGD card in it | [Path B — app and card on the same host](#path-b--app-and-card-on-the-same-host) |
| A laptop, and the RNGD is on a server somewhere | [Path C — laptop at the booth](#path-c--laptop-at-the-booth-this-is-the-webcam-one) |

You need **Node 20 or newer** for all three. Check with `node -v`. If you do not
have it, install from [nodejs.org](https://nodejs.org/) or `brew install node`.

---

### Path A — "just show me the UI" (2 minutes)

No card, no server, no network. The app serves a scripted answer so you can
click through every screen.

```bash
git clone https://github.com/joonwon-furiosa/demo-medgemma.git
cd demo-medgemma
npm install
echo "MOCK_MODE=true" > .env.local
npm run dev
```

Open **http://localhost:3000**. The header will show a red `MOCK MODE` badge —
that is correct, and it means nothing is being sent anywhere. Click a sample
study on the left, then a suggested question, and watch the fake answer stream.

---

### Path B — app and card on the same host

**Step 1 — start MedGemma on the card.** On the machine with the RNGD:

```bash
furiosa-llm serve /path/to/medgemma-model \
  --served-model-name google/medgemma-4b-it \
  --fxb /path/to/medgemma-4b-w16a16-....fxb \
  --devices "npu:0:*" --host 127.0.0.1 --port 8001 \
  --enable-prefix-caching --mm-processor-cache-gb 4
```

Wait until it prints `Application startup complete`, then check it:

```bash
curl http://127.0.0.1:8001/v1/models
```

You should see `google/medgemma-4b-it`. If you do not, nothing below will work —
fix this first.

> `--enable-prefix-caching` is what makes the **PREFIX CACHE** number in the demo
> move. Leave it on; it is most of why a follow-up question answers in 39 ms.

**Step 2 — start the telemetry feed** (this is what draws the power and
temperature bars). Same machine, second terminal:

```bash
python3 scripts/rngd_telemetry.py --port 8002
```

Standard library only — nothing to install. Check it:

```bash
curl http://127.0.0.1:8002/telemetry
```

**Step 3 — start the app.** Same machine, third terminal:

```bash
npm install
cp .env.example .env.local        # the defaults already point at 8001 and 8002
npm run dev
```

Open **http://localhost:3000**. The badge in the top right should say
**RNGD online** in green.

---

### Path C — laptop at the booth (this is the webcam one)

The browser has to run on the machine the camera is plugged into, so the app
runs on your laptop and reaches the card over an SSH tunnel.

**Step 1 — on the RNGD server**, do Step 1 and Step 2 from Path B (furiosa-llm on
8001, telemetry on 8002). Both bound to `127.0.0.1` — the tunnel is what reaches
them, so nothing is exposed to the network.

**Step 2 — on your laptop**, open a terminal and leave it running:

```bash
ssh -N -L 8001:127.0.0.1:8001 -L 8002:127.0.0.1:8002 you@your-rngd-host
```

Nothing prints. That is what success looks like. If the link is flaky, wrap it so
it comes back on its own:

```bash
while true; do ssh -N -o ServerAliveInterval=15 \
  -L 8001:127.0.0.1:8001 -L 8002:127.0.0.1:8002 you@your-rngd-host; sleep 5; done
```

**Step 3 — in a second terminal on your laptop:**

```bash
git clone https://github.com/joonwon-furiosa/demo-medgemma.git
cd demo-medgemma
npm install
cp .env.example .env.local
npm run dev
```

Open **http://localhost:3000** and allow the camera when the browser asks.

> Use `localhost`, not your laptop's IP address. Browsers only hand over a camera
> on `https://` or on `localhost`, so opening `http://192.168.1.20:3000` from
> another device will show the camera tab's "this browser will not expose a
> camera here" message. That is the browser's rule, not a bug here.

---

### Try it in this order

1. **Click a sample study** on the left — the question it is normally asked is
   filled in for you. Press **Send**.
2. Watch the metrics strip: **TTFT** lands in ~50 ms, **throughput** settles
   around 90 tok/s.
3. **Ask a follow-up** ("Is the heart size normal?"). Watch **PREFIX CACHE** jump
   — the image is not re-encoded, and TTFT drops to about a third.
4. Switch the mode dropdown to **Radiology report** and ask the same thing again.
   Same model, different job.
5. Press **한국어** and ask again.
6. Hit **Batch demo** in the metrics strip, then **One by one**, then **Run all
   at once**. Eight studies, two wall clocks, and the power bars at the bottom
   going from 41 W to 137 W.
7. **Camera tab** → *Start camera* → point it at a printed film or a screen →
   *Capture* → ask about it.
8. Add `?kiosk=1` to the URL for the stand: bigger type, and it clears itself
   after 90 seconds of nobody touching it.

---

### If something does not work

| What you see | What it means | What to do |
|---|---|---|
| Red **RNGD offline** badge | The app cannot reach furiosa-llm | `curl http://127.0.0.1:8001/v1/models` — if that fails, the server or the tunnel is down |
| `ECONNREFUSED` in the error card | Nothing is listening on that port | Path C: your `ssh -L` terminal died. Restart it |
| Camera tab says the browser will not expose a camera | You opened the app by IP, not `localhost` | Use `http://localhost:3000`, or serve over HTTPS |
| Telemetry says "unavailable" | `rngd_telemetry.py` is not running, or port 8002 is not tunnelled | Start it on the card host, add `-L 8002:127.0.0.1:8002` |
| Answers arrive but are very short | A different model is being served | The header tooltip shows what `/v1/models` reported |
| `npm install` fails | Node is too old | `node -v` must be 20 or newer |
| Everything is fine but you want to rehearse offline | — | Put `MOCK_MODE=true` in `.env.local` and restart |

### Environment variables

Copy `.env.example` to `.env.local` and edit. Every one has a working default.

| Variable | Default | What it is for |
|---|---|---|
| `MEDGEMMA_BASE_URL` | `http://127.0.0.1:8001/v1` | The furiosa-llm endpoint. Keep the `/v1` |
| `MEDGEMMA_MODEL` | `google/medgemma-4b-it` | Preferred model id. If the server serves something else, that is used instead and a warning is logged |
| `MEDGEMMA_API_KEY` | *(empty)* | Only if a gateway in front needs one |
| `MEDGEMMA_TIMEOUT_S` | `120` | Give up on a generation after this long |
| `MOCK_MODE` | `false` | `true` = scripted answers, no card contacted |
| `RNGD_TELEMETRY_URL` | `http://127.0.0.1:8002/telemetry` | The power/temperature feed. `local` if the app itself can run `furiosa-smi` |

### For a permanent install

```bash
npm run build && npm start        # production server on :3000
```

or with Docker:

```bash
docker compose up --build
```

`docker-compose.yml` defaults `MEDGEMMA_BASE_URL` to `host.docker.internal`, with
an `extra_hosts` line so that resolves on Linux too.

## What was verified, and how

Checked against a live RNGD (`furiosa-llm 2026.3.0`, firmware `2026.4.0-rc1`,
MedGemma-4B W16A16), not asserted:

| Check | Result |
|---|---|
| Upload → streaming answer | `scripts/smoke.py` — TTFT **148 ms**, 88 tokens, **82 tok/s** |
| Multi-turn follow-up | TTFT **39 ms**, 466/486 prompt tokens served from the prefix cache |
| Webcam capture → answer | `scripts/webcam-check.mjs` drives Chromium with a synthetic camera through getUserMedia → shutter → resize → answer |
| Metrics panel | TTFT / tok/s / tokens / total / cached all populate from the stream's own `usage` |
| Server down | badge turns red, error card names the address, retry works |
| `MOCK_MODE=true` | health reports `mock: true`, scripted stream plays with no card |
| Batch panel | `scripts/batch-check.mjs` — 8 studies: 13.33 s sequential vs **3.05 s concurrent**, 4.38x, aggregate 103 -> 451 tok/s |
| Batch layout | all 8 cards inside the viewport at 1920x1080 and 1600x1000; all 16 at 1920x1080 |
| Responsive | no horizontal overflow at 390 / 768 / 1280 / 1920 px |
| `npm run build` | passes, including type-check and lint |

Reproduce:

```bash
python3 scripts/smoke.py http://127.0.0.1:3000     # end-to-end, prints the timings
node scripts/screenshots.mjs http://127.0.0.1:3000 ./shots    # needs playwright
node scripts/webcam-check.mjs                                  # synthetic camera path
node scripts/batch-check.mjs http://127.0.0.1:3000 8           # sequential vs concurrent
```

### Batch throughput

![Batch panel](docs/screenshots/19-batch-result.png)

The **Batch demo** button opens a panel that runs **eight different studies with
eight different questions** — first one after another, then all at once. Every
card is on screen the whole time: the answers appear together, which is the
thing worth watching, and that does not survive being made to scroll.

Measured on one RNGD, 8 studies at 1920×1080:

```
one by one    13.33 s   1,376 tok   103.3 tok/s aggregate
all at once    3.05 s   1,372 tok   450.5 tok/s aggregate
speed-up       4.38x
card power     41 W idle  ->  137 W peak during the concurrent run
(288 max tokens per study, greedy)
```

At 16 studies the gap widens to **4.02×**. Reproduce, including the
all-cards-visible check:

```bash
node scripts/batch-check.mjs http://127.0.0.1:3000 8  ./shots 1920 1080
node scripts/batch-check.mjs http://127.0.0.1:3000 16 ./shots 1920 1080
```

The check fails if any card falls outside the viewport, so the layout claim is
tested rather than eyeballed.

### Screens

| | |
|---|---|
| ![empty](docs/screenshots/02-empty.png) | ![streaming](docs/screenshots/04-streaming.png) |
| Empty state with live telemetry | Streaming, power climbing |
| ![mobile](docs/screenshots/09-mobile-image.png) | ![offline](docs/screenshots/13-offline-error.png) |
| 390 px | Inference server unreachable |

More in [`docs/screenshots/`](docs/screenshots): first-run disclaimer, kiosk mode,
camera states, mock mode, follow-up turns.

---

## Safety and data handling

- A disclaimer modal on first visit, and a standing line in the footer: research
  and demonstration only, not a medical device, not for diagnosis.
- In kiosk mode the disclaimer is shown to **every** visitor — the
  acknowledgement is deliberately not remembered.
- Images are held in memory for the life of the request and forwarded to the
  model. Nothing is written to disk, and no base64 is ever logged.

### Where the safety context lives, and where it does not

The mode prompts ask the model to do the clinical work properly: commit to an
impression, rank a differential, give the standard category when one applies.

An earlier version of this app told the model *"you are a research assistant,
not a clinician; never state a definitive diagnosis"*. It behaved exactly as
instructed — the same chest radiograph came back as 106 tokens of hedging
instead of a 284-token structured read — which suppressed the one thing a
clinician at a booth wants to see. That instruction was removed. **The framing
belongs in the interface, where the visitor reads it, not in a gag on the model
whose judgement is the thing being demonstrated.**

What the prompts still carry is the off-topic case: at a booth people point the
camera at faces, badges and coffee cups, so each prompt ends with an instruction
to say plainly when the image is not a medical one.

Generation is greedy (`temperature: 0`), so the same question gives the same
answer twice in front of a customer.
## Sample images

In `public/samples/`, downscaled to 1024 px. `scripts/find_samples.py` picks
them: it searches Wikimedia Commons, keeps only CC0 / public-domain / CC BY
licences, **rejects any file whose title says it is annotated** — an X-ray with
"Kerley B lines" written across it proves nothing, because the model reads the
caption — and then asks MedGemma to read each candidate. The finalists were also
looked at by eye, and the ones the model got wrong were dropped.

| File | Study | Documented finding | Source | Licence |
|---|---|---|---|---|
| `pneumonia.jpg` | Lobar pneumonia | lobar pneumonia | [X-ray of lobar pneumonia](https://commons.wikimedia.org/wiki/File:X-ray_of_lobar_pneumonia.jpg) — Mikael Häggström | CC0 |
| `heart-failure.jpg` | Congestive heart failure | cardiomegaly, pulmonary congestion | [Chest radiograph of a lung with Kerley B lines](https://commons.wikimedia.org/wiki/File:Chest_radiograph_of_a_lung_with_Kerley_B_lines.jpg) — Mikael Häggström | CC0 |
| `subdural.jpg` | Head trauma | subdural haematoma | [Trauma subdural arrow](https://commons.wikimedia.org/wiki/File:Trauma_subdural_arrow.jpg) — Glitzy queen00 | Public domain |
| `mammogram.jpg` | Mammogram | breast carcinoma | [Mammo breast cancer wArrows](https://commons.wikimedia.org/wiki/File:Mammo_breast_cancer_wArrows.jpg) — Bakerstmd | CC BY-SA 4.0 |
| `skin-lesion.jpg` | Pigmented skin lesion | melanoma | [Melanoma](https://commons.wikimedia.org/wiki/File:Melanoma.jpg) | Public domain |
| `breast-histo.jpg` | Lymph node biopsy | metastatic invasive ductal carcinoma | [Histopathology of a lymph node with metastatic invasive ductal carcinoma](https://commons.wikimedia.org/wiki/File:Histopathology_of_a_lymph_node_with_metastatic_invasive_ductal_carcinoma_from_the_breast,_Original.jpg) — Mikael Häggström | CC0 |
| `chest-xray.jpg` | Chest radiograph | normal (control) | [Chest Xray PA 3-8-2010](https://commons.wikimedia.org/wiki/File:Chest_Xray_PA_3-8-2010.png) — Stillwaterising | CC0 |
| `dental-panoramic.jpg` | Panoramic dental | normal dentition (control) | [Basic panoramic radiograph](https://commons.wikimedia.org/wiki/File:Basic_panoramic_radiograph.jpg) — Coronation Dental Specialty Group | CC BY 3.0 |

CC BY and CC BY-SA files require attribution; the links above are it, and the
terms are on each file page. Two of the eight are marked with an arrow
(`subdural`, `mammogram`) — the arrow localises but does not name the finding,
and the model's reads name it. Full metadata in `public/samples/_source-meta.json`.

**This is a curated set, and it is worth saying so.** Six studies with a
documented finding and two normal films were kept because the model reads them
correctly; candidates it got wrong — a miliary TB film, a bowel obstruction, a
colonic adenocarcinoma, a psoriasis plaque — were dropped rather than shipped.
It demonstrates what MedGemma does well. It is not an evaluation; the misses,
and the RNGD-versus-GPU comparison that shows they are the model rather than the
runtime, are in [`docs/accuracy.md`](docs/accuracy.md).

Each study carries the question it is normally asked, in `lib/studies.ts`.
Clicking a thumbnail loads the image, selects the matching mode and pre-fills
that question; the batch panel runs all eight at once.
Model weights are not included. MedGemma comes from Google under the Health AI
Developer Foundations terms.

---

## Layout

```
app/
  page.tsx                 layout, state, kiosk mode
  api/chat/route.ts        SSE proxy to furiosa-llm; the only path images take
  api/health/route.ts      /v1/models probe behind the status badge
  api/telemetry/route.ts   card telemetry, from the sampler or furiosa-smi
components/
  webcam-capture · upload-dropzone · image-preview   image in
  chat-panel · message                                conversation
  perf-panel · telemetry-panel · batch-panel          the numbers
  ui/                                                 small shadcn-style primitives
lib/
  image.ts                 resize, crop, DICOM decode — all in the browser
  presets.ts               the four system prompts
  use-chat.ts              streaming, metrics, stop / regenerate
scripts/
  rngd_telemetry.py        run this on the RNGD host
  smoke.py                 end-to-end check
  screenshots.mjs · webcam-check.mjs · batch-check.mjs   playwright drivers
```

The shadcn-style primitives in `components/ui/` are written out rather than
pulled through the CLI, so the app installs from `package.json` alone with no
generator step.
