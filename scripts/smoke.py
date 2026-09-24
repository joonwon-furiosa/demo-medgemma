#!/usr/bin/env python3
"""End-to-end check against a running demo server.

    python3 scripts/smoke.py [base_url]

Exercises the same proxy route the browser uses: image + question, streaming,
then a follow-up turn on the same conversation. Prints the timings the
performance panel shows, so a claim about TTFT can be checked rather than
believed.
"""
import base64
import json
import os
import sys
import time
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3000"
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAMPLE = os.path.join(HERE, "public", "samples", "chest-xray.jpg")


def data_url(path):
    return "data:image/jpeg;base64," + base64.b64encode(open(path, "rb").read()).decode()


def ask(messages, label, preset="radiology", lang="en"):
    body = json.dumps({"messages": messages, "preset": preset, "lang": lang}).encode()
    req = urllib.request.Request(
        BASE + "/api/chat", data=body, headers={"Content-Type": "application/json"}
    )
    t0 = time.time()
    ttft = None
    text = ""
    done = None
    err = None
    with urllib.request.urlopen(req, timeout=300) as r:
        for raw in r:
            line = raw.decode("utf-8").strip()
            if not line.startswith("data:"):
                continue
            payload = line[5:].strip()
            if payload == "[DONE]":
                break
            ev = json.loads(payload)
            kind = ev.get("type")
            if kind == "delta":
                if ttft is None:
                    ttft = time.time() - t0
                text += ev["text"]
            elif kind == "done":
                done = ev
            elif kind == "error":
                err = ev["message"]
    total = time.time() - t0
    usage = (done or {}).get("usage", {})
    ct = usage.get("completion_tokens")
    tps = (ct / (total - ttft)) if (ct and ttft and total > ttft) else None
    print(f"[{label}]")
    print(f"    TTFT        {ttft * 1000:.0f} ms" if ttft else "    TTFT        —")
    print(f"    total       {total:.2f} s")
    print(f"    tokens      {ct}  (prompt {usage.get('prompt_tokens')}, "
          f"cached {usage.get('cached_tokens')})")
    print(f"    throughput  {tps:.1f} tok/s" if tps else "    throughput  —")
    if err:
        print(f"    ERROR       {err}")
    print(f"    text        {text[:150].strip()}...")
    print()
    return text, err


def main():
    print(f"target: {BASE}\n")
    health = json.load(urllib.request.urlopen(BASE + "/api/health", timeout=10))
    print(f"health: {health}\n")

    img = data_url(SAMPLE)
    t1, e1 = ask(
        [{"role": "user", "content": "Write a structured report for this study.", "image": img}],
        "turn 1 — image + question",
    )
    t2, e2 = ask(
        [
            {"role": "user", "content": "Write a structured report for this study.", "image": img},
            {"role": "assistant", "content": t1},
            {"role": "user", "content": "In one sentence: is the heart size normal?"},
        ],
        "turn 2 — follow-up on the same image",
    )
    ok = bool(t1) and bool(t2) and not e1 and not e2
    print("RESULT:", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
