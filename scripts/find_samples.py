#!/usr/bin/env python3
"""Search Wikimedia Commons for medical images with a known finding, keep the
ones whose licence allows reuse, and ask MedGemma to read each one.

    python3 scripts/find_samples.py /root/cand [--no-model]

A demo image is only worth using if two things hold: the licence permits it, and
the model actually names the finding. This prints both so the choice is made on
evidence rather than on the file's title.
"""
import base64
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else "/root/cand"
RUN_MODEL = "--no-model" not in sys.argv
ENDPOINT = os.environ.get("MEDGEMMA_URL", "http://127.0.0.1:8001/v1")
UA = {"User-Agent": "medgemma-rngd-demo/1.0 (sample discovery)"}
OK_LICENCE = re.compile(r"^(cc0|public domain|cc by(?!-nc)|cc-by(?!-nc))", re.I)

# A file whose title says it is annotated usually has the answer drawn on it in
# words. The model then reads the caption, not the image — which is a demo that
# proves nothing. Rejected on the title, and the finalists are looked at by eye.
BANNED_TITLE = re.compile(
    r"annotat|arrow|label|marked|legend|diagram|scheme|illustration|caption", re.I
)
MIN_WIDTH = 640

# (key, search query, expected finding, preset, question)
WANTED = [
    ("lung-mass", "lung cancer mass chest radiograph", "lung mass", "radiology",
     "Describe this chest X-ray. Give FINDINGS and IMPRESSION."),
    ("scoliosis", "scoliosis spine radiograph curvature", "scoliosis", "radiology",
     "Describe this spine radiograph. Give FINDINGS and IMPRESSION."),
    ("cataract", "cataract human eye photograph", "cataract", "general",
     "Describe this eye photograph. What pathology is present?"),
    ("dental-panoramic", "panoramic dental radiograph teeth", "dental caries / impaction",
     "radiology", "Describe this panoramic dental radiograph. Give FINDINGS and IMPRESSION."),
    ("diabetic-foot", "diabetic foot ulcer clinical photograph", "diabetic foot ulcer",
     "dermatology", "Describe this clinical photograph and give a differential diagnosis."),
    ("cervical-spine", "cervical spine radiograph degenerative", "degenerative change",
     "radiology", "Describe this cervical spine radiograph. Give FINDINGS and IMPRESSION."),
]

SYSTEM = {
    "radiology": "You are an expert radiologist.",
    "dermatology": "You are an expert dermatologist.",
    "pathology": "You are an expert pathologist.",
    "general": "You are an expert clinician reviewing a medical image.",
}


def get(url, tries=5):
    for attempt in range(tries):
        try:
            return urllib.request.urlopen(
                urllib.request.Request(url, headers=UA), timeout=120
            ).read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or attempt == tries - 1:
                raise
            time.sleep(4 * (attempt + 1))
    raise RuntimeError("unreachable")


def search(query, limit=8):
    q = urllib.parse.urlencode({
        "action": "query", "list": "search", "srsearch": f'filetype:bitmap {query}',
        "srnamespace": "6", "srlimit": str(limit), "format": "json",
    })
    data = json.loads(get("https://commons.wikimedia.org/w/api.php?" + q))
    return [r["title"] for r in data.get("query", {}).get("search", [])]


def info(title):
    q = urllib.parse.urlencode({
        "action": "query", "titles": title, "prop": "imageinfo",
        "iiprop": "url|extmetadata|size", "format": "json",
    })
    data = json.loads(get("https://commons.wikimedia.org/w/api.php?" + q))
    for page in data.get("query", {}).get("pages", {}).values():
        ii = (page.get("imageinfo") or [{}])[0]
        em = ii.get("extmetadata", {})
        return {
            "title": title,
            "url": (ii.get("url") or "").split("?")[0],
            "width": ii.get("width"), "height": ii.get("height"),
            "license": em.get("LicenseShortName", {}).get("value", "?"),
            "artist": re.sub("<[^>]+>", "", em.get("Artist", {}).get("value", "") or "").strip(),
            "page": "https://commons.wikimedia.org/wiki/" + title.replace(" ", "_"),
        }
    return None


def ask(path, preset, question, max_tokens=260):
    b64 = base64.b64encode(open(path, "rb").read()).decode()
    body = json.dumps({
        "model": "google/medgemma-4b-it",
        "messages": [
            {"role": "system", "content": SYSTEM[preset]},
            {"role": "user", "content": [
                {"type": "text", "text": question},
                {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + b64}},
            ]},
        ],
        "max_tokens": max_tokens, "temperature": 0,
    }).encode()
    req = urllib.request.Request(
        ENDPOINT + "/chat/completions", data=body, headers={"Content-Type": "application/json"}
    )
    r = json.load(urllib.request.urlopen(req, timeout=600))
    return r["choices"][0]["message"]["content"].strip()


def main():
    os.makedirs(OUT, exist_ok=True)
    found = {}
    for key, query, expect, preset, question in WANTED:
        print("=" * 78)
        print(f"{key}   (looking for: {expect})")
        print("=" * 78)
        try:
            titles = search(query)
        except Exception as e:
            print(f"  search failed: {e}\n")
            continue
        time.sleep(1.2)
        picked = None
        for t in titles:
            try:
                m = info(t)
            except Exception:
                time.sleep(2)
                continue
            time.sleep(1.2)
            if not m or not m["url"]:
                continue
            if not OK_LICENCE.match(m["license"]):
                print(f"  skip  {t[:58]:60s} {m['license']}")
                continue
            if BANNED_TITLE.search(t):
                print(f"  skip  {t[:58]:60s} annotated/labelled title")
                continue
            if (m.get("width") or 0) < MIN_WIDTH:
                print(f"  skip  {t[:58]:60s} too small ({m.get(chr(119)+chr(105)+chr(100)+chr(116)+chr(104))}px)")
                continue
            try:
                raw = get(m["url"])
                im = Image.open(io.BytesIO(raw)).convert("RGB")
            except Exception as e:
                print(f"  skip  {t[:58]:60s} download/decode failed")
                continue
            im.thumbnail((1024, 1024), Image.LANCZOS)
            path = os.path.join(OUT, key + ".jpg")
            im.save(path, "JPEG", quality=88)
            m["file"] = key + ".jpg"
            m["expect"] = expect
            m["preset"] = preset
            m["question"] = question
            m["size"] = im.size
            picked = m
            print(f"  USE   {t[:58]:60s} {m['license']}  {im.size}")
            break
        if not picked:
            print("  nothing usable\n")
            continue
        if RUN_MODEL:
            try:
                answer = ask(os.path.join(OUT, picked["file"]), preset, question)
            except Exception as e:
                answer = f"[model call failed: {e}]"
            picked["answer"] = answer
            print(f"  --- MedGemma ---")
            for line in answer.splitlines():
                print(f"  {line}")
        found[key] = picked
        print()
        json.dump(found, open(os.path.join(OUT, "_candidates.json"), "w"), indent=2)
    print(f"\n{len(found)} candidates in {OUT}")


if __name__ == "__main__":
    main()
