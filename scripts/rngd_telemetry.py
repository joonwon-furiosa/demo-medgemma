#!/usr/bin/env python3
"""Card telemetry for the demo, served as JSON from the RNGD host.

    python3 scripts/rngd_telemetry.py [--port 8002] [--interval 0.5]

Why a separate service: the web app usually runs somewhere that has no
`furiosa-smi` — a laptop at the booth, or a container. This process sits on the
host that owns the card, samples it on a timer, and hands the last reading to
whoever asks. Sampling on a timer rather than per request means ten browsers
polling do not turn into ten `furiosa-smi` invocations a second.

Only what the panel draws is exposed: power, temperature, utilisation, memory.
"""
import argparse
import json
import re
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

STATE = {"ts": 0.0, "devices": [], "error": None}
LOCK = threading.Lock()


def parse_info(text):
    """Rows of `furiosa-smi info` look like:

    | rngd | npu0 | 2026.4.0(rc1), fae1ad4 | 44.08°C | 41.00 W | 0000:03:00.0 |
    """
    out = []
    for line in text.splitlines():
        if "|" not in line or "rngd" not in line:
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 5:
            continue
        temp = re.search(r"([\d.]+)\s*°?C", cells[3])
        power = re.search(r"([\d.]+)\s*W", cells[4])
        out.append(
            {
                "device": cells[1],
                "firmware": cells[2],
                "temp_c": float(temp.group(1)) if temp else None,
                "power_w": float(power.group(1)) if power else None,
            }
        )
    return out


def parse_status(text, devices):
    """`furiosa-smi status` carries memory and per-core utilisation.

    The device name sits on one row of a multi-row block (whichever row the
    table centres it on), while the core rows sit above and below it. Reading
    the block as a unit rather than line by line is what keeps cores 0-2 from
    being dropped for belonging to a device that had not been "seen" yet.
    """
    by_name = {d["device"]: d for d in devices}
    block = []
    blocks = []
    for line in text.splitlines():
        if line.startswith("+--"):
            if block:
                blocks.append(block)
                block = []
            continue
        block.append(line)
    if block:
        blocks.append(block)

    for blk in blocks:
        body = "\n".join(blk)
        name = re.search(r"\bnpu\d+\b", body)
        if not name or name.group(0) not in by_name:
            continue
        d = by_name[name.group(0)]
        mem = re.search(r"([\d.]+)\s*/\s*([\d.]+)\s*GiB", body)
        if mem:
            d["mem_used_gib"] = float(mem.group(1))
            d["mem_total_gib"] = float(mem.group(2))
        cores = {}
        for m in re.finditer(r"Core\s+(\d+):\s*(?:([\d.]+)%|-)", body):
            cores[int(m.group(1))] = float(m.group(2) or 0.0)
        d["core_util"] = [cores[k] for k in sorted(cores)]
    for d in devices:
        d.setdefault("core_util", [])
    return devices
def sample_once():
    info = subprocess.run(
        ["furiosa-smi", "info"], capture_output=True, text=True, timeout=10
    )
    if info.returncode != 0:
        raise RuntimeError(info.stderr.strip() or "furiosa-smi info failed")
    devices = parse_info(info.stdout)
    status = subprocess.run(
        ["furiosa-smi", "status"], capture_output=True, text=True, timeout=10
    )
    if status.returncode == 0:
        devices = parse_status(status.stdout, devices)
    return devices


def sampler(interval):
    while True:
        try:
            devices = sample_once()
            with LOCK:
                STATE.update(ts=time.time(), devices=devices, error=None)
        except Exception as e:  # keep serving the last good reading
            with LOCK:
                STATE["error"] = str(e)
        time.sleep(interval)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass  # one line per poll at 1 Hz is noise

    def do_GET(self):
        if self.path.split("?")[0] not in ("/telemetry", "/"):
            self.send_error(404)
            return
        with LOCK:
            body = json.dumps(
                {
                    "ts": STATE["ts"],
                    "age_s": round(time.time() - STATE["ts"], 2) if STATE["ts"] else None,
                    "devices": STATE["devices"],
                    "error": STATE["error"],
                }
            ).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8002)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--interval", type=float, default=0.5)
    a = ap.parse_args()
    threading.Thread(target=sampler, args=(a.interval,), daemon=True).start()
    time.sleep(a.interval + 0.4)  # serve a real reading on the first request
    print(f"telemetry on http://{a.host}:{a.port}/telemetry every {a.interval}s", flush=True)
    ThreadingHTTPServer((a.host, a.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
