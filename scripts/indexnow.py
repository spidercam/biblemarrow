#!/usr/bin/env python3
"""Ping IndexNow with the current sitemap URLs after a production deploy."""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

DIST = Path(__file__).resolve().parents[1] / "dist"
HOST = "www.biblemarrow.org"
ORIGIN = f"https://{HOST}"


def main() -> None:
    keys = [p for p in DIST.glob("*.txt") if len(p.stem) == 32]
    if not keys:
        raise SystemExit("IndexNow key file missing from dist/")
    key = keys[0].stem
    sitemap = (DIST / "sitemap.xml").read_text(encoding="utf-8")
    urls = [line.split("<loc>", 1)[1].split("</loc>", 1)[0] for line in sitemap.splitlines() if "<loc>" in line]
    payload = {
        "host": HOST,
        "key": key,
        "keyLocation": f"{ORIGIN}/{key}.txt",
        "urlList": urls[:10000],
    }
    req = urllib.request.Request(
        "https://api.indexnow.org/indexnow",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        print(f"IndexNow {response.status} for {len(payload['urlList'])} URLs")


if __name__ == "__main__":
    main()
