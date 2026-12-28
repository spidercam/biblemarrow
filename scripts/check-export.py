"""Verify exported pages, internal links, Scripture translations, study data, and budgets."""
from collections import Counter
import gzip
import json
import os
from pathlib import Path
import re

root = Path("dist")

# 1. Core assets
for asset in ("assets/app.js", "assets/style.css", "reader.js", "search.js", "resources.js", "introductions.json", "sw.js"):
    p = root / asset
    if not p.exists() or not p.stat().st_size:
        raise SystemExit(f"Missing or empty asset: {asset}")

# 2. Validate every HTML page for completeness, duplicate IDs, and internal links/anchors
html_files = sorted(root.rglob("*.html"))
if len(html_files) < 1100:
    raise SystemExit(f"Expected full Bible export, found only {len(html_files)} HTML pages")

ids = {}
links = []
duplicates = []
for f in html_files:
    html = f.read_text(encoding="utf-8")
    key = str(f.relative_to(root))
    if "<title>" not in html or "</html>" not in html:
        raise SystemExit(f"Incomplete HTML document: {key}")
    found_ids = re.findall(r'\sid="([^"]+)"', html)
    if len(found_ids) != len(set(found_ids)):
        duplicates.append((key, Counter(found_ids).most_common(1)[0]))
    ids[key] = set(found_ids)
    for url in re.findall(r'<a [^>]*?href="([^"]*)"', html):
        if ":" in url.split("/")[0] or url.startswith("//"):
            continue
        path, _, hashid = url.partition("#")
        if path.startswith("/"):
            page = path.lstrip("/").rstrip("/") + "/index.html" if path != "/" else "index.html"
        elif path:
            page = os.path.normpath(os.path.join(os.path.dirname(key), path))
            if not page.endswith(".html"):
                page = os.path.normpath(os.path.join(page, "index.html"))
        else:
            page = key
        links.append((key, url, page, hashid))

if duplicates:
    raise SystemExit(f"Duplicate element IDs found: {duplicates[:5]}")

broken = [(src, url, page, h) for src, url, page, h in links if page not in ids or (h and h not in ids[page])]
if broken:
    raise SystemExit(f"Broken internal links ({len(broken)}): {broken[:10]}")

# Representative route checks
john3 = (root / "john/3/index.html").read_text(encoding="utf-8")
if 'id="v16"' not in john3:
    raise SystemExit("John 3:16 is missing its anchor")
if "Jesus and Nicodemus" not in john3:
    raise SystemExit("John 3 is missing Berean editorial passage heading")

# Verify that the reader and commentary search agree on author identities.
historic = {a["id"]: a["name"] for a in json.loads((root / "data/authors.json").read_bytes())
            if a["license"] == "public_domain"}
for slug, expected in {
    "romans": ("poole", "barnes", "clarke", "wesley", "trapp", "hodge", "haldane"),
    "john": ("ryle",),
    "2-corinthians": ("hodge",),
}.items():
    page = (root / slug / "1/index.html").read_text(encoding="utf-8")
    notes = json.load(gzip.open(root / "data" / f"{slug}-notes.gz"))
    opening = {author for ref, author, text in notes if ref == "1:1" and text.strip()}
    for author in expected:
        if author not in opening or author not in historic:
            raise SystemExit(f"Missing {author} in commentary search for {slug} 1:1")
        if f'data-author="{author}" data-author-name="{historic[author]}"' not in page:
            raise SystemExit(f"Missing commentator name for {author} in {slug} 1")

# 3. Search index budget & completeness
search_index_path = root / "data/search-index.json"
search_size = search_index_path.stat().st_size
if search_size > 512_000:
    raise SystemExit(f"search-index.json exceeds 500 KB budget: {search_size} bytes")

search_rows = json.loads(search_index_path.read_bytes())
books = [r for r in search_rows if r.get("kind") == "book"]
if len(books) != 66:
    raise SystemExit(f"Expected 66 books in search-index.json, found {len(books)}")

lexicon_rows = json.loads((root / "data/lexicon.json").read_bytes())
if not isinstance(lexicon_rows, list) or not all(r.get("strongs") for r in lexicon_rows):
    raise SystemExit("Invalid lexicon.json data")

# 4. Per-book translation integrity, notes, original text, and interlinear data
introductions = json.loads((root / "introductions.json").read_bytes())
if len(introductions) != len(books):
    raise SystemExit("Expected one introduction per book")
for book in books:
    slug = book["url"].split("/")[0]
    source = json.loads((Path("content/books") / slug / "book.json").read_bytes())
    author, overview, outline = introductions[slug]
    addresses = {f"{v.get('chapter', 1)}:{v['verse']}" for v in source["verses"]}
    if not author or not overview or len(outline) < 3:
        raise SystemExit(f"Incomplete introduction for {slug}")
    for item in outline:
        ref, label = item.split(" ", 1)
        if ref not in addresses or not label.strip():
            raise SystemExit(f"Invalid introduction link for {slug}: {item}")
    versions = {}
    for ver in ("BSB", "KJV", "WEB"):
        p = root / "data" / f"{slug}-{ver}.json"
        if not p.exists():
            raise SystemExit(f"Missing translation search data: {p}")
        rows = json.loads(p.read_bytes())
        if not rows:
            raise SystemExit(f"Empty translation search data: {p}")
        key = {"BSB": "bsb", "KJV": "kjv", "WEB": "text"}[ver]
        if len(rows) != len(source["verses"]):
            raise SystemExit(f"{p}: expected {len(source['verses'])} verses, got {len(rows)}")
        for row, verse in zip(rows, source["verses"]):
            ref = f"{verse.get('chapter', 1)}:{verse['verse']}"
            if row != [ref, verse[key]]:
                raise SystemExit(f"{p}: search record differs from source at {ref}")
        versions[ver] = [r[1] for r in rows]
    if versions["BSB"] == versions["KJV"] or versions["BSB"] == versions["WEB"]:
        raise SystemExit(f"Translation data for {slug} is identical to BSB")
    notes_gz = root / "data" / f"{slug}-notes.gz"
    if not notes_gz.exists() or not json.load(gzip.open(notes_gz)):
        raise SystemExit(f"Missing or empty commentary search data: {notes_gz}")
    original_json = root / "data" / f"{slug}-original.json"
    if not original_json.exists():
        raise SystemExit(f"Missing study data: {original_json}")
    interlinear = root / "data" / f"{slug}.gz"
    if not interlinear.exists() or not json.load(gzip.open(interlinear)):
        raise SystemExit(f"Missing or empty interlinear data: {interlinear}")

# 5. Dictionary and concordance integrity
dictionary = json.load(gzip.open(root / "data/dictionary.gz"))
ref_keys = set()
for ref_file in (root / "data").glob("refs-*.gz"):
    ref_keys.update(json.load(gzip.open(ref_file)))
missing_dict = ref_keys - dictionary.keys()
if missing_dict:
    raise SystemExit(f"Concordance references {len(missing_dict)} missing dictionary keys: {sorted(missing_dict)[:10]}")

# 6. Cloudflare Workers Static Assets single-file limit (25 MiB)
MAX_ASSET_BYTES = 25 * 1024 * 1024
oversized = [(str(p.relative_to(root)), p.stat().st_size) for p in root.rglob("*") if p.is_file() and p.stat().st_size > MAX_ASSET_BYTES]
if oversized:
    raise SystemExit(f"Exported files exceed Cloudflare 25 MiB asset limit: {oversized[:5]}")

print(
    f"ok: {len(html_files)} pages, {len(links)} internal links (0 broken, 0 duplicate IDs), "
    f"{len(books)} books x 3 distinct translations, {len(dictionary)} dictionary entries, "
    f"search-index.json={search_size // 1024} KB"
)
