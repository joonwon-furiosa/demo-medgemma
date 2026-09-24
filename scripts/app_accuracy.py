#!/usr/bin/env python3
"""The ground-truth probe, but through the app's own proxy and presets.

    python3 scripts/app_accuracy.py [app_url]

accuracy_probe.py talks to furiosa-llm directly, so it measures the model.
This one goes through /api/chat, so it measures what a visitor actually gets —
including whichever system prompt the preset carries.
"""
import base64
import json
import os
import sys
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000"
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

CASES = [
    ("skin-lesion.jpg", "Melanoma", "dermatology",
     "Describe this lesion and give your differential diagnosis, most likely first."),
    ("mammogram.jpg", "Breast cancer", "radiology",
     "Describe this mammogram. Is there a suspicious finding? Give a BI-RADS category."),
    ("histology.jpg", "Emphysema (H&E)", "pathology",
     "What tissue is this and what pathology, if any, does it show?"),
    ("chest-xray.jpg", "Normal chest radiograph", "radiology",
     "Describe this chest X-ray and give your impression."),
]


def ask(image, preset, question):
    b64 = base64.b64encode(
        open(os.path.join(HERE, "public/samples", image), "rb").read()
    ).decode()
    body = json.dumps({
        "messages": [{
            "role": "user",
            "content": question,
            "image": "data:image/jpeg;base64," + b64,
        }],
        "preset": preset,
        "lang": "en",
        "maxTokens": 400,
    }).encode()
    req = urllib.request.Request(
        BASE + "/api/chat", data=body, headers={"Content-Type": "application/json"}
    )
    text, tokens = "", None
    with urllib.request.urlopen(req, timeout=600) as r:
        for raw in r:
            line = raw.decode("utf-8").strip()
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                break
            ev = json.loads(payload)
            if ev.get("type") == "delta":
                text += ev["text"]
            elif ev.get("type") == "done":
                tokens = (ev.get("usage") or {}).get("completion_tokens")
            elif ev.get("type") == "error":
                text += f"\n[ERROR] {ev['message']}"
    return text.strip(), tokens


def main():
    print(f"app: {BASE}\n")
    for image, truth, preset, question in CASES:
        text, tokens = ask(image, preset, question)
        print("=" * 78)
        print(f"{image}   preset={preset}   ground truth: {truth}   ({tokens} tok)")
        print("=" * 78)
        print(text)
        print()


if __name__ == "__main__":
    main()
