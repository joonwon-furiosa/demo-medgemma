#!/usr/bin/env python3
"""Ask the same image the same question under different system prompts.

    python3 scripts/prompt_ab.py [base_url] [image]

The demo's own prompt tells the model to hedge and never to state a diagnosis.
If the answers look weak, that instruction is the first thing to rule out — it
is a property of this app, not of MedGemma.
"""
import base64
import json
import os
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8001/v1"
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, "public/samples/chest-xray.jpg")
MODEL = "google/medgemma-4b-it"

GUARD = (
    "You are a research assistant, not a clinician. Never state a definitive "
    "diagnosis. Note uncertainty where the image quality or field of view limits "
    "what can be said. If the image is not a medical image, say so plainly and "
    "describe what it actually shows."
)

CASES = [
    (
        "A · demo prompt, temp 0.2",
        "You are MedGemma assisting a radiologist. Read the supplied study and answer in "
        "report form: a FINDINGS section that walks the image systematically, then an "
        "IMPRESSION section with a short numbered list. Use standard radiological "
        f"terminology. {GUARD}\n\nAnswer in English.",
        0.2,
    ),
    (
        "B · demo prompt, greedy",
        "You are MedGemma assisting a radiologist. Read the supplied study and answer in "
        "report form: a FINDINGS section that walks the image systematically, then an "
        "IMPRESSION section with a short numbered list. Use standard radiological "
        f"terminology. {GUARD}\n\nAnswer in English.",
        0.0,
    ),
    (
        "C · model-card style, greedy",
        "You are an expert radiologist.",
        0.0,
    ),
    ("D · no system prompt, greedy", None, 0.0),
]

QUESTION = "Describe this chest X-ray and give your impression."


def ask(system, temperature, max_tokens=400):
    b64 = base64.b64encode(open(IMG, "rb").read()).decode()
    msgs = []
    if system:
        msgs.append({"role": "system", "content": system})
    msgs.append(
        {
            "role": "user",
            "content": [
                {"type": "text", "text": QUESTION},
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}},
            ],
        }
    )
    body = json.dumps(
        {"model": MODEL, "messages": msgs, "max_tokens": max_tokens, "temperature": temperature}
    ).encode()
    req = urllib.request.Request(
        BASE + "/chat/completions", data=body, headers={"Content-Type": "application/json"}
    )
    r = json.load(urllib.request.urlopen(req, timeout=300))
    return r["choices"][0]["message"]["content"], r.get("usage", {})


def main():
    print(f"image : {os.path.basename(IMG)}")
    print(f"ask   : {QUESTION}\n")
    for label, system, temp in CASES:
        text, usage = ask(system, temp)
        print("=" * 78)
        print(label, f"  ({usage.get('completion_tokens')} tok)")
        print("=" * 78)
        print(text.strip())
        print()


if __name__ == "__main__":
    main()
