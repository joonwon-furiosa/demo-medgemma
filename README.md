# MedGemma Vision — a multimodal medical imaging demo on FuriosaAI RNGD

Ask MedGemma about a medical image — from a webcam, a file, or a bundled sample —
and watch the answer stream off an RNGD card while the card's own power,
temperature and PE utilisation move underneath it.

![Completed report with live card telemetry](docs/screenshots/05-answer.png)

The demo exists to make three things visible in one screen: that the model reads
the image, that the card answers fast (TTFT and tokens/sec, counting up live),
and that the silicon doing it is an RNGD sitting a metre away.

---

## What it does

| | |
|---|---|
| **Image in** | webcam capture (device picker, 3-second timer, mirror toggle), file drop / browse / clipboard paste, uncompressed DICOM, four bundled samples |
| **Before sending** | resized to 1024 px on the long edge and JPEG-compressed in the browser; zoom and crop in the preview |
| **Ask** | streaming answers, multi-turn follow-ups on the same image, suggestion chips, English / Korean toggle |
| **Modes** | General Q&A · Radiology report · Skin lesion · Pathology slide — each one a different system prompt |
| **Metrics** | TTFT, tokens/sec, generated tokens, wall time, and prefix-cache reuse, updated while the answer streams |
| **Card telemetry** | power and temperature as 72-second bar tracks, per-PE utilisation, HBM usage — polled once a second |
| **Batch demo** | fire 4, 8 or 16 studies at once against the same card and compare the wall clock with running them one by one |
| **Booth** | `?kiosk=1` for fullscreen, larger type and a 90-second idle reset |
| **When things break** | red status badge, an error card with a retry, and `MOCK_MODE=true` for a scripted stream with no card at all |

---

## Running it

The web app never talks to the card directly. It calls an OpenAI-compatible
`furiosa-llm` endpoint, and every browser request goes through a Next.js API
route — so the RNGD address stays server-side and CORS never enters the picture.

### 1. The inference server (on the RNGD host)

```bash
furiosa-llm serve /path/to/medgemma-model \
  --served-model-name google/medgemma-4b-it \
  --fxb medgemma-4b-w16a16-....fxb \
  --devices "npu:0:*" --host 127.0.0.1 --port 8001 \
  --enable-prefix-caching --mm-processor-cache-gb 4
```

`--enable-prefix-caching` is what makes the **PREFIX CACHE** tile in the metrics
strip move: a follow-up question on the same image reuses the image tokens
instead of re-encoding them. Measured on this setup, a follow-up reused 466 of
486 prompt tokens and its TTFT fell from 148 ms to 39 ms.

### 2. Card telemetry (on the same host)

```bash
python3 scripts/rngd_telemetry.py --port 8002 --host 127.0.0.1 --interval 0.5
```

Standard library only. It samples `furiosa-smi` on a timer and serves the last
reading at `/telemetry`, so a room full of browsers does not turn into a
`furiosa-smi` fork bomb.

### 3. The web app

```bash
cp .env.example .env.local     # then edit it
npm install
npm run dev                    # http://localhost:3000
```

```bash
npm run build && npm start     # production
```

### Running the app on a laptop, with the card on a server

This is the usual booth arrangement, and the one the webcam needs — the browser
has to run on the machine the camera is plugged into. Tunnel both ports:

```bash
ssh -N -L 8001:127.0.0.1:8001 -L 8002:127.0.0.1:8002 user@rngd-host
```

and point `.env.local` at the local ends:

```ini
MEDGEMMA_BASE_URL=http://127.0.0.1:8001/v1
RNGD_TELEMETRY_URL=http://127.0.0.1:8002/telemetry
```

### Environment

| Variable | Default | Meaning |
|---|---|---|
| `MEDGEMMA_BASE_URL` | `http://127.0.0.1:8001/v1` | OpenAI-compatible base, including `/v1` |
| `MEDGEMMA_MODEL` | `google/medgemma-4b-it` | Preferred model id. Checked against `/v1/models` at runtime; if the server does not serve it, the first id it reports is used and a warning is logged |
| `MEDGEMMA_API_KEY` | *(empty)* | Only needed behind a gateway |
| `MEDGEMMA_TIMEOUT_S` | `120` | Per-request generation timeout |
| `MOCK_MODE` | `false` | `true` serves a scripted stream and contacts nothing |
| `RNGD_TELEMETRY_URL` | `http://127.0.0.1:8002/telemetry` | Telemetry source, or `local` to shell out to `furiosa-smi` directly |

### Webcam needs a secure context

`getUserMedia` is only available on `https://` or on `localhost`. Opening the
app at `http://192.168.x.x:3000` from another machine will show the camera tab's
"this browser will not expose a camera here" state, which is the browser's rule,
not a bug in the demo. Use `localhost`, an SSH tunnel, or put it behind HTTPS.

### Docker

```bash
docker compose up --build        # or: docker build -t medgemma-demo . && docker run -p 3000:3000 ...
```

`docker-compose.yml` defaults `MEDGEMMA_BASE_URL` to `host.docker.internal`, with
an `extra_hosts` mapping so it also resolves on Linux.

---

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
