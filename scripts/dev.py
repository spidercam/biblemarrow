#!/usr/bin/env python3
"""Local dev server for Bible Marrow: builds with Blood, watches files, serves dist/."""

from __future__ import annotations

import functools
import http.server
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WATCH_DIRS = (ROOT / "src", ROOT / "content", ROOT / "assets")
DIST_DIR = ROOT / "dist"
PORT = int(os.environ.get("PORT", "8080"))


def snapshot_mtimes() -> dict[Path, float]:
    state: dict[Path, float] = {}
    for directory in WATCH_DIRS:
        if not directory.exists():
            continue
        for path in directory.rglob("*"):
            if path.is_file():
                try:
                    state[path] = path.stat().st_mtime
                except OSError:
                    pass
    return state


def run_build() -> bool:
    print("[dev] Building with blood run...", flush=True)
    result = subprocess.run(["blood", "run"], cwd=ROOT)
    if result.returncode == 0:
        print(f"[dev] Ready -> http://localhost:{PORT}/", flush=True)
        return True
    print(f"[dev] Build failed (exit {result.returncode}); waiting for next edit...", flush=True)
    return False


def watch_loop(stop_event: threading.Event) -> None:
    last = snapshot_mtimes()
    while not stop_event.is_set():
        time.sleep(0.5)
        current = snapshot_mtimes()
        if current != last:
            changed = sorted(
                {str(p.relative_to(ROOT)) for p in set(current) ^ set(last)}
                | {str(p.relative_to(ROOT)) for p in current if p in last and current[p] != last[p]}
            )
            last = current
            print(f"[dev] Changed: {', '.join(changed[:5])}", flush=True)
            run_build()


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:
        sys.stderr.write(f"[http] {self.address_string()} - {format % args}\n")


def main() -> int:
    if not run_build():
        return 1

    stop_event = threading.Event()
    watcher = threading.Thread(target=watch_loop, args=(stop_event,), daemon=True)
    watcher.start()

    handler = functools.partial(QuietHandler, directory=str(DIST_DIR))
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler)

    print(f"[dev] Serving {DIST_DIR} at http://localhost:{PORT}/ (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n[dev] Shutting down...", flush=True)
    finally:
        stop_event.set()
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
