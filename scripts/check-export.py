"""Verify representative public routes and the reader's data files."""
import json
from pathlib import Path

root = Path("dist")
for route in ("index.html", "john/3/index.html", "lexicon/index.html", "404.html"):
    html = (root / route).read_text(encoding="utf-8")
    if "<title>" not in html or "</html>" not in html:
        raise SystemExit(f"Incomplete document: {route}")
    if route.startswith("john/") and 'id="v16"' not in html:
        raise SystemExit("John 3:16 is missing its anchor")
for asset in ("assets/app.js", "assets/style.css"):
    if not (root / asset).stat().st_size:
        raise SystemExit(f"Empty asset: {asset}")
for name, key in (("search-index", "url"), ("lexicon", "strongs")):
    rows = json.loads((root / "data" / f"{name}.json").read_bytes())
    if not isinstance(rows, list) or not rows or not all(row.get(key) for row in rows):
        raise SystemExit(f"Invalid {name} data")
    print(f"{name}: {len(rows)} entries")
