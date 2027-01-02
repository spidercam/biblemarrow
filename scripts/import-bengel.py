"""Import Johann Albrecht Bengel's Gnomon of the New Testament (1860 T. & T. Clark, PD).

Source (placed in the directory passed as argv[1]):
  - bengel.raw: theWord download 5967 (Bengel's Gnomon of the NT, Fausset/Lewis ed., 1860, PD)
"""

from collections import defaultdict
from pathlib import Path
import json
import re
import sqlite3
import sys
import zlib

BOOKS_DIR = Path("content/books")
ORDER_RE = re.compile(r'if slug == "([\w-]+)" \{ return (\d+) \}')


def load_books():
    order = ORDER_RE.findall(Path("src/model.blood").read_text())
    num_to_slug = {int(n): slug for slug, n in order}
    assert len(num_to_slug) == 66
    meta = {}
    for p in sorted(BOOKS_DIR.glob("*/book.json")):
        b = json.loads(p.read_text())
        meta[b["slug"]] = {
            "chapters": b["chapters"],
            "valid": {(v.get("chapter", 1), v["verse"]) for v in b["verses"]},
        }
    return num_to_slug, meta


def sanitize_body(text: str) -> str:
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("#"):
            h = stripped.lstrip("#").strip()
            lines.append(f"**{h}**" if h else "")
        else:
            lines.append(line.rstrip())
    out = "\n".join(lines).strip()
    return re.sub(r"\n{3,}", "\n\n", out)


def decode_rvf(raw: bytes) -> str:
    if raw.startswith(b"x\xda") or raw.startswith(b"x\x9c"):
        raw = zlib.decompress(raw)
    lines = raw.split(b"\r\n")
    start = 0
    for idx, ln in enumerate(lines):
        if ln == b"RVStyle2":
            start = idx + 2

    paras = []
    cur = []
    next_is_new_para = True
    for ln in lines[start:]:
        sep = ln.rfind(b"\x29\x20")
        if sep != -1:
            text_bytes = ln[:sep]
            hdr = ln[sep + 2:].decode("ascii", errors="ignore").strip()
            if text_bytes and len(text_bytes) % 2 == 0:
                txt = text_bytes.decode("utf-16le", errors="replace")
                if next_is_new_para and cur:
                    paras.append("".join(cur))
                    cur = []
                cur.append(txt)
            parts = hdr.split()
            if len(parts) >= 3:
                try:
                    next_is_new_para = int(parts[2]) >= 0
                except ValueError:
                    pass
        else:
            parts = ln.decode("ascii", errors="ignore").strip().split()
            if len(parts) >= 6 and all(p.lstrip("-").isdigit() for p in parts[:5]):
                next_is_new_para = int(parts[2]) >= 0
            elif len(ln) >= 2 and len(ln) % 2 == 0 and b"\x00" in ln:
                txt = ln.decode("utf-16le", errors="replace")
                if next_is_new_para and cur:
                    paras.append("".join(cur))
                    cur = []
                cur.append(txt)
    if cur:
        paras.append("".join(cur))
    cleaned = [" ".join(p.split()) for p in paras if " ".join(p.split())]
    return sanitize_body("\n\n".join(cleaned))


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python3 scripts/import-bengel.py /path/to/reformed_sources")
    source_dir = Path(sys.argv[1])
    num_to_slug, meta = load_books()

    db = sqlite3.connect(str(source_dir / "bengel.raw"))
    rows = db.execute(
        "SELECT bi, ci, fvi, cast(data AS blob) FROM bible_refs JOIN content USING(topic_id) "
        "WHERE ci>0 AND fvi>0 ORDER BY bi, ci, fvi"
    ).fetchall()
    db.close()

    by_book = defaultdict(dict)
    for bi, ci, fvi, raw in rows:
        slug = num_to_slug[bi]
        if (ci, fvi) not in meta[slug]["valid"]:
            continue
        body = decode_rvf(raw)
        if not body:
            continue
        key = (ci, fvi)
        if key in by_book[slug]:
            if by_book[slug][key] != body:
                by_book[slug][key] += "\n\n" + body
        else:
            by_book[slug][key] = body

    changed = 0
    total = 0
    for slug, entries in sorted(by_book.items()):
        path = BOOKS_DIR / slug / "commentary.md"
        original = path.read_text()
        header = re.compile(r"^## (?:v|(\d+):)(\d+) :: (\S+)\n", re.M)
        headings = list(header.finditer(original))
        assert headings and headings[0].start() == 0

        sections = defaultdict(list)
        for i, match in enumerate(headings):
            c, v, author = match.groups()
            end = headings[i + 1].start() if i + 1 < len(headings) else len(original)
            key = (int(c or 1), int(v))
            if author != "bengel":
                sections[key].append(original[match.start():end].rstrip())

        chapters = meta[slug]["chapters"]
        for (c, v), body in sorted(entries.items()):
            ref = f"v{v}" if chapters == 1 else f"{c}:{v}"
            assert "\n## " not in body and not body.startswith("## "), f"Embedded ## in {slug} {ref}"
            sections[(c, v)].append(f"## {ref} :: bengel\n{body}")
            total += 1

        output = "\n\n".join(s for key in sorted(sections) for s in sections[key]) + "\n"
        if output != original:
            path.write_text(output)
            changed += 1

    print(f"Imported Bengel Gnomon: {total} entries across {changed} books")


if __name__ == "__main__":
    main()
