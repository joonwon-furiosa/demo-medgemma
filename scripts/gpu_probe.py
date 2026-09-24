#!/usr/bin/env python3
"""The same probe as accuracy_probe.py, run locally on a GPU with transformers.

    python3 scripts/gpu_probe.py /root/medgemma-model /root/samples

Same weights, same images, same prompts, greedy decoding on both sides. Any
difference in the answers is then the runtime, not the model — which is the
only question this script exists to settle.
"""
import os
import sys
import time

import torch
from PIL import Image
from transformers import AutoProcessor, Gemma3ForConditionalGeneration

MODEL_DIR = sys.argv[1] if len(sys.argv) > 1 else "/root/medgemma-model"
IMG_DIR = sys.argv[2] if len(sys.argv) > 2 else "/root/samples"

CASES = [
    (
        "skin-lesion.jpg",
        "Melanoma (Wikimedia file title)",
        "You are an expert dermatologist.",
        "Describe this lesion and give your differential diagnosis, most likely first.",
    ),
    (
        "mammogram.jpg",
        "Breast cancer, arrows mark the lesion (Wikimedia file title)",
        "You are an expert radiologist.",
        "Describe this mammogram. Is there a suspicious finding? Give a BI-RADS category.",
    ),
    (
        "histology.jpg",
        "Emphysema, H&E (Wikimedia file title)",
        "You are an expert pathologist.",
        "What tissue is this and what pathology, if any, does it show?",
    ),
    (
        "chest-xray.jpg",
        "Normal chest radiograph (control)",
        "You are an expert radiologist.",
        "Describe this chest X-ray and give your impression.",
    ),
]

t0 = time.time()
model = Gemma3ForConditionalGeneration.from_pretrained(
    MODEL_DIR, dtype=torch.bfloat16, device_map="cuda"
).eval()
proc = AutoProcessor.from_pretrained(MODEL_DIR)
print(f"loaded in {time.time() - t0:.1f}s  dtype={model.dtype}  device={model.device}\n", flush=True)

for image, truth, system, question in CASES:
    img = Image.open(os.path.join(IMG_DIR, image)).convert("RGB")
    messages = [
        {"role": "system", "content": [{"type": "text", "text": system}]},
        {
            "role": "user",
            "content": [{"type": "text", "text": question}, {"type": "image", "image": img}],
        },
    ]
    inputs = proc.apply_chat_template(
        messages, add_generation_prompt=True, tokenize=True,
        return_dict=True, return_tensors="pt",
    ).to(model.device, dtype=torch.bfloat16)
    n_in = inputs["input_ids"].shape[-1]
    t = time.time()
    with torch.inference_mode():
        out = model.generate(**inputs, max_new_tokens=320, do_sample=False)
    text = proc.decode(out[0][n_in:], skip_special_tokens=True).strip()
    print("=" * 78)
    print(f"{image}")
    print(f"  ground truth : {truth}")
    print(f"  asked        : {question}")
    print(f"  ({out.shape[-1] - n_in} tok in {time.time() - t:.1f}s)")
    print("=" * 78)
    print(text)
    print(flush=True)
