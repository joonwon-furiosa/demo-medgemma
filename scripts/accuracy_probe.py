#!/usr/bin/env python3
"""Ask the bundled studies that carry a known answer, and print both.

    python3 scripts/accuracy_probe.py [base_url] [--greedy]

Three of the samples state their pathology in the source file's own title, so
they can be used as a rough ground truth. This is a sanity probe, not a
benchmark: n=3, one prompt each, and the judging is left to the reader.
"""
import base64
import json
import os
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001/v1"
TEMP = 0.0
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL = os.environ.get("PROBE_MODEL", "google/medgemma-4b-it")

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


def ask(image, system, question, max_tokens=320):
    b64 = base64.b64encode(open(os.path.join(HERE, "public/samples", image), "rb").read()).decode()
    body = json.dumps(
        {
            "model": MODEL,
            "messages": [
                {"role": "system", "content": system},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": question},
                        {
                            "type": "image_url",
                            "image_url": {"url": "data:image/jpeg;base64," + b64},
                        },
                    ],
                },
            ],
            "max_tokens": max_tokens,
            "temperature": TEMP,
        }
    ).encode()
    req = urllib.request.Request(
        BASE + "/chat/completions", data=body, headers={"Content-Type": "application/json"}
    )
    r = json.load(urllib.request.urlopen(req, timeout=600))
    return r["choices"][0]["message"]["content"].strip()


def main():
    print(f"endpoint: {BASE}   model: {MODEL}   temperature: {TEMP}\n")
    for image, truth, system, question in CASES:
        print("=" * 78)
        print(f"{image}")
        print(f"  ground truth : {truth}")
        print(f"  asked        : {question}")
        print("=" * 78)
        print(ask(image, system, question))
        print()


if __name__ == "__main__":
    main()
