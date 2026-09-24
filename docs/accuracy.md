# Is the accelerator changing the answers?

A demo that shows a medical model on new silicon invites one question before any
other: are these the real weights, and is the runtime giving the same answers a
GPU would? Both were checked rather than assumed.

Measured 2026-09-24 against furiosa-llm 2026.3.0 (firmware 2026.4.0-rc1) on one
RNGD, and transformers 5.17 on one RTX PRO 6000 Blackwell (96 GB).

## The weights are byte-identical to the published model

`huggingface_hub` reports the upstream sha256 for each shard. Both hosts were
compared against it, and against each other.

| | shard 1 | shard 2 |
|---|---|---|
| upstream `google/medgemma-4b-it`, rev `290cda5e` | `acd1c5fbeda43edb…` | `1bed82e64597da81…` |
| RNGD host | identical | identical |
| RTX PRO 6000 | identical | identical |

Sizes match too (4,961,251,752 and 3,639,026,128 bytes). The served artefact is
`medgemma-4b-w16a16-*.fxb` — 16-bit weights, 16-bit activations, so there is no
quantisation step to blame either.

## The two runtimes reach the same conclusions

Same images, same system prompts, greedy decoding, bf16 on both sides. Three of
the samples state their pathology in the source file's own title, so they serve
as a rough ground truth.

| Case | Documented finding | RNGD | RTX PRO 6000 |
|---|---|---|---|
| Pigmented skin lesion | melanoma | melanoma, ranked first | melanoma, ranked first |
| Mammogram | breast carcinoma | suspicious, BI-RADS 4 | BI-RADS 4 |
| Lung histology | emphysema | granulomatous inflammation | granulomatous inflammation |
| Chest radiograph | normal | normal | normal |

**Four out of four agree, including the one they both get wrong.** The emphysema
miss is the model, not the accelerator — a 4B model on a 528×393 crop.

### The outputs are not bit-identical, and should not be expected to be

Greedy on both sides, yet the text diverges:

| Case | Common prefix | RNGD length | GPU length |
|---|---|---|---|
| skin lesion | 175 chars | 1451 | 1447 |
| mammogram | 33 chars | 1471 | 1455 |
| histology | 156 chars | 1635 | 1485 |
| chest X-ray | 718 chars | 1273 | 948 |

Different bf16 kernels disagree in the last bits of a logit; one token flips and
the sentence after it differs. The conclusions did not move, but any comparison
that assumes identical strings will be measuring numerics, not quality.

## What this does and does not show

It shows that RNGD is not degrading MedGemma. It is **not** an evaluation of
MedGemma: n=4, one prompt each, and the judging is by reading.

The bundled sample set is curated — candidates the model read incorrectly were
dropped. Among the rejects: a miliary tuberculosis film read as cardiomegaly
with oedema, a small bowel obstruction called unremarkable, a colonic
adenocarcinoma called villous atrophy, a psoriasis plaque called pityriasis
rosea, a pneumothorax missed, a meningioma missed. A demo shows what a model
does well; a claim about accuracy needs a labelled test set, which this is not.

One near-miss is worth recording. The first congestive-heart-failure candidate
had **the findings written across the image** — "Kerley B lines", "Pleural
effusion", "Increased cardiothoracic ratio", with arrows. The model's read of it
looked spectacular, and was worthless: it was reading the caption, and it
invented a "Caplan line" while paraphrasing. `scripts/find_samples.py` now
rejects files whose title mentions annotation, and every finalist is opened and
looked at.

## Reproducing

```bash
python3 scripts/accuracy_probe.py http://127.0.0.1:8001/v1   # against furiosa-llm
python3 scripts/app_accuracy.py  http://127.0.0.1:3000       # through the app's presets
python3 scripts/gpu_probe.py /path/to/medgemma-model ./samples   # transformers on a GPU
python3 scripts/prompt_ab.py     http://127.0.0.1:8001/v1    # system-prompt A/B
```
