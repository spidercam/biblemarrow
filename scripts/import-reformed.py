"""Import three classic public-domain Reformed/Protestant commentaries.

Sources (placed in the directory passed as argv[1]):
  - manton_jude.raw: theWord download 5424 (Thomas Manton, Exposition on Jude, 1658, PD)
  - Lightfoot.zip: CrossWire SWORD module (John Lightfoot, NT from Talmud & Hebraica, PD)
  - alford.raw: theWord download 2062 (Henry Alford, The Greek Testament, 1849-1861, PD)
"""

from collections import defaultdict
from pathlib import Path
import html
import json
import re
import sqlite3
import struct
import sys
import zipfile
import zlib

BOOKS_DIR = Path("content/books")

BOOK_ABBREVS = {
    "Gen": "Genesis", "Exo": "Exodus", "Lev": "Leviticus", "Num": "Numbers",
    "Deu": "Deuteronomy", "Jos": "Joshua", "Jdg": "Judges", "Rut": "Ruth",
    "1Sa": "1 Samuel", "2Sa": "2 Samuel", "1Ki": "1 Kings", "2Ki": "2 Kings",
    "1Ch": "1 Chronicles", "2Ch": "2 Chronicles", "Ezr": "Ezra", "Neh": "Nehemiah",
    "Est": "Esther", "Job": "Job", "Psa": "Psalm", "Pro": "Proverbs",
    "Ecc": "Ecclesiastes", "Sol": "Song of Solomon", "Isa": "Isaiah",
    "Jer": "Jeremiah", "Lam": "Lamentations", "Eze": "Ezekiel", "Dan": "Daniel",
    "Hos": "Hosea", "Joe": "Joel", "Amo": "Amos", "Oba": "Obadiah",
    "Jon": "Jonah", "Mic": "Micah", "Nah": "Nahum", "Hab": "Habakkuk",
    "Zep": "Zephaniah", "Hag": "Haggai", "Zec": "Zechariah", "Mal": "Malachi",
    "Mat": "Matthew", "Mar": "Mark", "Luk": "Luke", "Joh": "John",
    "Act": "Acts", "Rom": "Romans", "1Co": "1 Corinthians", "2Co": "2 Corinthians",
    "Gal": "Galatians", "Eph": "Ephesians", "Php": "Philippians", "Col": "Colossians",
    "1Th": "1 Thessalonians", "2Th": "2 Thessalonians", "1Ti": "1 Timothy",
    "2Ti": "2 Timothy", "Tit": "Titus", "Phm": "Philemon", "Heb": "Hebrews",
    "Jam": "James", "Jas": "James", "1Pe": "1 Peter", "2Pe": "2 Peter",
    "1Jo": "1 John", "2Jo": "2 John", "3Jo": "3 John", "Jud": "Jude", "Rev": "Revelation",
}
ABBREV_RE = re.compile(r"\b(" + "|".join(BOOK_ABBREVS) + r")_(\d+:\d+(?:-\d+)?)\b")

MANAGED_AUTHORS = {"bridges", "manton", "lightfoot", "alford"}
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
            "verses": b["verses"],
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
    out = re.sub(r"\n{3,}", "\n\n", out)
    out = ABBREV_RE.sub(lambda m: f"{BOOK_ABBREVS[m.group(1)]} {m.group(2)}", out)
    return out


def rtf_to_text(
    raw: bytes,
    greek_font: str | None = None,
    hebrew_font: str | None = None,
) -> str:
    """Decode RTF to clean UTF-8 text, skipping metadata/hyperlink groups."""
    if raw.startswith(b"x\xda") or raw.startswith(b"x\x9c"):
        raw = zlib.decompress(raw)
    s = raw.decode("ascii", errors="replace")

    out = []
    stack = []
    skip_depth = None
    cur_enc = "cp1252"
    buf = bytearray()
    n = len(s)
    i = 0

    SKIP_DESTS = {
        "fonttbl", "colortbl", "stylesheet", "info", "pict", "object",
        "header", "footer", "fldinst", "generator", "listtable",
        "listoverridetable", "revtbl", "rsidtbl", "mmathPr",
    }

    def flush():
        if buf:
            out.append(buf.decode(cur_enc, errors="replace"))
            buf.clear()

    while i < n:
        ch = s[i]
        if ch == "{":
            flush()
            stack.append(cur_enc)
            if skip_depth is None:
                m = re.match(r"\{\s*(?:\\\*\\([a-zA-Z]+)|\\([a-zA-Z]+))", s[i:i + 40])
                if m:
                    dest = m.group(1) or m.group(2)
                    if m.group(1) is not None or dest in SKIP_DESTS:
                        skip_depth = len(stack)
            i += 1
        elif ch == "}":
            flush()
            if skip_depth is not None and len(stack) == skip_depth:
                skip_depth = None
            if stack:
                cur_enc = stack.pop()
            i += 1
        elif skip_depth is not None:
            i += 1
        elif ch == "\\":
            i += 1
            if i >= n:
                break
            nxt = s[i]
            if nxt in ("\\", "{", "}"):
                flush()
                out.append(nxt)
                i += 1
            elif nxt == "'":
                hex_part = s[i + 1:i + 3]
                if len(hex_part) == 2 and all(c in "0123456789abcdefABCDEF" for c in hex_part):
                    buf.append(int(hex_part, 16))
                    i += 3
                else:
                    i += 1
            elif nxt == "~":
                flush()
                out.append(" ")
                i += 1
            elif nxt in ("-", "_"):
                flush()
                out.append("-" if nxt == "_" else "")
                i += 1
            elif nxt in ("\r", "\n"):
                flush()
                out.append("\n")
                i += 1
            elif nxt.isalpha():
                m = re.match(r"([a-zA-Z]+)(-?\d+)? ?", s[i:])
                word = m.group(1)
                arg = m.group(2)
                i += m.end()
                if word == "par":
                    flush()
                    out.append("\n\n")
                elif word == "line":
                    flush()
                    out.append("\n")
                elif word == "tab":
                    flush()
                    out.append(" ")
                elif word == "emdash":
                    flush()
                    out.append("—")
                elif word == "endash":
                    flush()
                    out.append("–")
                elif word == "lquote":
                    flush()
                    out.append("‘")
                elif word == "rquote":
                    flush()
                    out.append("’")
                elif word == "ldblquote":
                    flush()
                    out.append("“")
                elif word == "rdblquote":
                    flush()
                    out.append("”")
                elif word == "u" and arg is not None:
                    flush()
                    out.append(chr(int(arg) & 0xFFFF))
                    if i < n and s[i] == "?":
                        i += 1
                elif word == "f" and arg is not None:
                    flush()
                    if greek_font is not None and arg == greek_font:
                        cur_enc = "cp1253"
                    elif hebrew_font is not None and arg == hebrew_font:
                        cur_enc = "cp1255"
                    else:
                        cur_enc = "cp1252"
            else:
                i += 1
        elif ch in ("\r", "\n"):
            i += 1
        else:
            flush()
            out.append(ch)
            i += 1

    flush()
    txt = "".join(out)
    # Strip any flat HYPERLINK field instructions that were outside a skipped group
    txt = re.sub(r'HYPERLINK\s+(?:\\l\s+)?"[^"]*"\s*', " ", txt)
    return "\n\n".join(" ".join(p.split()) for p in txt.split("\n\n") if p.strip())


def import_manton(source_dir: Path, valid_jude: set[tuple[int, int]]):
    db = sqlite3.connect(str(source_dir / "manton_jude.raw"))
    rows = db.execute(
        "SELECT t.subject, cast(c.data AS blob) FROM topics t JOIN content c ON t.id=c.topic_id ORDER BY t.rel_order"
    ).fetchall()
    db.close()

    entries = {}
    for subj, data in rows:
        m = re.match(r"^\s*Jude\s+1\.(\d+)", subj)
        if not m or not data:
            continue
        vn = int(m.group(1))
        assert (1, vn) in valid_jude
        txt = rtf_to_text(data, greek_font="1")
        # Fix verified OCR/markup typos in Manton Jude
        for old, new in [
            ("able to Jceep you", "able to keep you"),
            ("what they knoiu naturally", "what they know naturally"),
            ("body of Moses}", "body of Moses"),
        ]:
            txt = txt.replace(old, new)
        # Drop standalone numeric page-number lines
        paras = [p for p in txt.split("\n\n") if not re.fullmatch(r"\d{1,4}", p.strip())]
        body = sanitize_body("\n\n".join(paras))
        if body:
            entries[(1, vn)] = body
    return {"jude": entries}


def import_lightfoot(source_dir: Path, meta: dict):
    nt_slugs = [
        "matthew", "mark", "luke", "john", "acts", "romans",
        "1-corinthians", "2-corinthians", "galatians", "ephesians",
        "philippians", "colossians", "1-thessalonians", "2-thessalonians",
        "1-timothy", "2-timothy", "titus", "philemon", "hebrews",
        "james", "1-peter", "2-peter", "1-john", "2-john", "3-john", "jude", "revelation",
    ]
    idx_map = {}
    pos = 2
    for slug in nt_slugs:
        idx_map[pos] = (slug, 0, 0)
        pos += 1
        by_ch = defaultdict(list)
        for v in meta[slug]["verses"]:
            by_ch[v.get("chapter", 1)].append(v["verse"])
        for ch in sorted(by_ch):
            idx_map[pos] = (slug, ch, 0)
            pos += 1
            for vn in by_ch[ch]:
                idx_map[pos] = (slug, ch, vn)
                pos += 1

    with zipfile.ZipFile(source_dir / "Lightfoot.zip") as z:
        data = z.read("modules/comments/zcom/lightfoot/nt.bzz")
        bzs = z.read("modules/comments/zcom/lightfoot/nt.bzs")
        bzv = z.read("modules/comments/zcom/lightfoot/nt.bzv")
    blocks = [zlib.decompress(data[i:i + n]) for i, n, _ in struct.iter_unpack("<III", bzs)]
    raw_entries = list(struct.iter_unpack("<IIH", bzv))

    # The 2001 Lightfoot.zip module placed Matthew 28:1, 28:9, 28:19 at Matthew 27:1, 27:9, 27:19.
    matt28_remap = {
        ("matthew", 27, 1): ("matthew", 28, 1),
        ("matthew", 27, 9): ("matthew", 28, 9),
        ("matthew", 27, 19): ("matthew", 28, 19),
    }

    seen_ptrs = set()
    result = defaultdict(dict)
    for idx, (k, i, n) in enumerate(raw_entries):
        if n == 0:
            continue
        ptr = (k, i, n)
        if ptr in seen_ptrs:
            continue
        seen_ptrs.add(ptr)
        ref = idx_map.get(idx)
        if not ref or ref[1] == 0 or ref[2] == 0:
            continue
        slug, ch, vn = matt28_remap.get(ref, ref)
        raw_bytes = blocks[k][i:i + n]
        try:
            raw_html = raw_bytes.decode("utf-8")
        except UnicodeDecodeError:
            raw_html = raw_bytes.decode("cp1252", errors="replace")

        # Strip non-Lightfoot encyclopedia appendix in Matthew 6:7
        if (slug, ch, vn) == ("matthew", 6, 7):
            cut = raw_html.find("Universal Standard Encyclopedia")
            if cut > 0:
                p_cut = raw_html.rfind("<p>", 0, cut)
                raw_html = raw_html[:p_cut if p_cut > 0 else cut]

        parts = re.split(r"</p>|<br\s*/?>", raw_html, flags=re.I)
        cleaned = []
        for p in parts:
            t = html.unescape(re.sub(r"<[^>]+>", "", p))
            t = " ".join(t.split())
            if t:
                cleaned.append(t)
        body = sanitize_body("\n\n".join(cleaned))
        if body:
            result[slug][(ch, vn)] = body
    return result


def import_alford(source_dir: Path, num_to_slug: dict, meta: dict):
    db = sqlite3.connect(str(source_dir / "alford.raw"))
    rows = db.execute(
        "SELECT bi, ci, fvi, cast(data AS blob) FROM bible_refs JOIN content USING(topic_id) "
        "WHERE ci>0 AND fvi>0 ORDER BY bi, ci, fvi"
    ).fetchall()
    db.close()

    result = defaultdict(dict)
    for bi, ci, fvi, data in rows:
        slug = num_to_slug[bi]
        if (ci, fvi) not in meta[slug]["valid"]:
            continue
        body = sanitize_body(rtf_to_text(data, greek_font="1", hebrew_font="2"))
        if not body:
            continue
        key = (ci, fvi)
        if key in result[slug]:
            result[slug][key] += "\n\n" + body
        else:
            result[slug][key] = body
    return result


def write_authors(book_notes: dict[str, dict[tuple[int, int, str], str]], meta: dict):
    changed = 0
    for slug in sorted(meta):
        path = BOOKS_DIR / slug / "commentary.md"
        original = path.read_text()
        entries = book_notes.get(slug, {})
        # Skip untouched books that have neither new entries nor old managed-author entries
        if not entries and not any(f" :: {a}\n" in original for a in MANAGED_AUTHORS):
            continue

        header = re.compile(r"^## (?:v|(\d+):)(\d+) :: (\S+)\n", re.M)
        headings = list(header.finditer(original))
        assert headings and headings[0].start() == 0

        sections = defaultdict(list)
        for i, match in enumerate(headings):
            c, v, author = match.groups()
            end = headings[i + 1].start() if i + 1 < len(headings) else len(original)
            key = (int(c or 1), int(v))
            if author not in MANAGED_AUTHORS:
                sections[key].append(original[match.start():end].rstrip())

        chapters = meta[slug]["chapters"]
        for (c, v, author), body in sorted(entries.items()):
            ref = f"v{v}" if chapters == 1 else f"{c}:{v}"
            assert "\n## " not in body and not body.startswith("## "), f"Embedded ## in {slug} {ref} {author}"
            sections[(c, v)].append(f"## {ref} :: {author}\n{body}")

        output = "\n\n".join(s for key in sorted(sections) for s in sections[key]) + "\n"
        if output != original:
            path.write_text(output)
            changed += 1
    return changed


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python3 scripts/import-reformed.py /path/to/reformed_sources")
    source_dir = Path(sys.argv[1])
    num_to_slug, meta = load_books()

    by_book = defaultdict(dict)

    manton = import_manton(source_dir, meta["jude"]["valid"])
    lightfoot = import_lightfoot(source_dir, meta)
    alford = import_alford(source_dir, num_to_slug, meta)

    for author, data in [
        ("manton", manton),
        ("lightfoot", lightfoot),
        ("alford", alford),
    ]:
        count = 0
        for slug, items in data.items():
            for (c, v), body in items.items():
                by_book[slug][(c, v, author)] = body
                count += 1
        print(f"  {author:10s}: {count:5d} entries across {len(data):2d} book(s)")

    changed = write_authors(by_book, meta)
    print(f"Updated {changed} books total")


if __name__ == "__main__":
    main()
