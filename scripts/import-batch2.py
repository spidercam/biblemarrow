"""Replace synthetic Calvin/Henry placeholders and import Leighton, J. B. Lightfoot, Vincent, and Bridges.

Sources (placed in the directory passed as argv[1]):
  - CalvinCommentaries.zip: CrossWire SWORD module (PD) — replaces synthetic Calvin in Jude & Philemon
  - MHC.zip: CrossWire SWORD module (PD) — replaces synthetic Henry in Jude, Philemon & 3 John
  - leighton_1peter.json: Keyed 1693-94 EEBO-TCP text of Robert Leighton on 1 Peter (all 5 chapters)
  - jb_lightfoot_col_phm.txt: Project Gutenberg #50857 (J. B. Lightfoot, Colossians & Philemon, PD)
  - vws.gz: MySword VWS (Marvin R. Vincent, Word Studies in the New Testament, 1887-1900, PD)
  - bridges_mp_pages.json: Unmodernized 1846 text of Charles Bridges on Proverbs (all 31 chapters, PD)
"""

from collections import defaultdict
from contextlib import closing
from pathlib import Path
from tempfile import NamedTemporaryFile
import gzip
import html
import json
import re
import sqlite3
import struct
import sys
import zipfile
import zlib

BOOKS_DIR = Path("content/books")
ORDER_RE = re.compile(r'if slug == "([\w-]+)" \{ return (\d+) \}')

NT_SLUGS = [
    "matthew", "mark", "luke", "john", "acts", "romans",
    "1-corinthians", "2-corinthians", "galatians", "ephesians",
    "philippians", "colossians", "1-thessalonians", "2-thessalonians",
    "1-timothy", "2-timothy", "titus", "philemon", "hebrews",
    "james", "1-peter", "2-peter", "1-john", "2-john", "3-john", "jude", "revelation",
]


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


def build_nt_sword_map(meta: dict):
    idx_map = {}
    pos = 2
    for slug in NT_SLUGS:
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
    return idx_map


def sanitize_body(text: str) -> str:
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if re.fullmatch(r"-{10,}", stripped):
            continue
        if stripped.startswith("#"):
            h = stripped.lstrip("#").strip()
            lines.append(f"**{h}**" if h else "")
        else:
            lines.append(line.rstrip())
    out = "\n".join(lines).strip()
    out = re.sub(r"\n{3,}", "\n\n", out)
    return out


def clean_sword_html(raw: str) -> str:
    parts = re.split(r"</p>|<br\s*/?>|<lb\s*/?>|<div[^>]*type=\"x-p\"[^>]*>", raw, flags=re.I)
    cleaned = []
    for p in parts:
        t = html.unescape(re.sub(r"<[^>]+>", "", p))
        t = " ".join(t.split())
        if t:
            cleaned.append(t)
    return sanitize_body("\n\n".join(cleaned))


def import_calvin_fixes(source_dir: Path, idx_map: dict):
    """Extract genuine CrossWire Calvin notes for Jude and Philemon, trimming trailing book/section dumps."""
    with zipfile.ZipFile(source_dir / "CalvinCommentaries.zip") as z:
        data = z.read("modules/comments/zcom/calvincommentaries/nt.bzz")
        bzs = z.read("modules/comments/zcom/calvincommentaries/nt.bzs")
        bzv = z.read("modules/comments/zcom/calvincommentaries/nt.bzv")
    blocks = [zlib.decompress(data[i:i + n]) for i, n, _ in struct.iter_unpack("<III", bzs)]
    entries = list(struct.iter_unpack("<IIH", bzv))

    result = defaultdict(dict)
    seen = set()
    for idx, (k, i, n) in enumerate(entries):
        if n == 0 or (k, i, n) in seen:
            continue
        ref = idx_map.get(idx)
        if not ref or ref[0] not in ("jude", "philemon") or ref[2] == 0:
            continue
        seen.add((k, i, n))
        raw = blocks[k][i:i + n].decode("utf-8", errors="replace")
        # Strip trailing next-book or end-of-epistle dumps from CrossWire CalvinCommentaries.zip
        raw = re.split(r"END OF THE (?:EPISTLE|COMMENTARIES)", raw, maxsplit=1)[0]
        raw = re.sub(r"<[a-zA-Z]*$", "", raw)
        body = clean_sword_html(raw)
        # Strip trailing next-section KJV+Latin block (e.g., "\n\nJude 3-4\n\n3. Beloved...")
        book_label = "Jude" if ref[0] == "jude" else "Philemon"
        m_next = re.search(rf"\n\n{book_label}\s+(\d+)[-–]\d+\b", body)
        if m_next and int(m_next.group(1)) > ref[2]:
            body = body[:m_next.start()].strip()
        if body:
            result[ref[0]][(ref[1], ref[2])] = body
    return result


def import_henry_fixes(source_dir: Path, idx_map: dict):
    """Extract genuine CrossWire Matthew Henry notes for Jude, Philemon, and 3 John."""
    with zipfile.ZipFile(source_dir / "MHC.zip") as z:
        data = z.read("modules/comments/zcom4/mhc/nt.bzz")
        bzs = z.read("modules/comments/zcom4/mhc/nt.bzs")
        bzv = z.read("modules/comments/zcom4/mhc/nt.bzv")
    blocks = [zlib.decompress(data[i:i + n]) for i, n, _ in struct.iter_unpack("<III", bzs)]
    entries = list(struct.iter_unpack("<III", bzv))

    result = defaultdict(dict)
    seen = set()
    for idx, (k, i, n) in enumerate(entries):
        if n == 0 or (k, i, n) in seen:
            continue
        ref = idx_map.get(idx)
        if not ref or ref[0] not in ("jude", "philemon", "3-john") or ref[2] == 0:
            continue
        seen.add((k, i, n))
        raw = blocks[k][i:i + n].decode("utf-8", errors="replace")
        body = clean_sword_html(raw)
        body = re.sub(r"^(Completed by [^.\n]+?)\s+\.", r"\1.", body)
        if body:
            result[ref[0]][(ref[1], ref[2])] = body
    return result


def import_leighton(source_dir: Path, valid_1pet: set[tuple[int, int]]):
    raw = json.loads((source_dir / "leighton_1peter.json").read_text())
    entries = {}
    for ref, body in raw.items():
        ch, v = map(int, ref.split(":"))
        assert (ch, v) in valid_1pet, f"Invalid 1 Peter ref: {ref}"
        clean = sanitize_body(body)
        if clean:
            entries[(ch, v)] = clean
    return {"1-peter": entries}


def parse_jb_lightfoot_section(section: str, valid_verses: set[tuple[int, int]], is_single: bool):
    paras = [p.strip() for p in re.split(r"\r?\n\r?\n+", section) if p.strip()]
    ch = 1
    cur_v = None
    entries = {}
    roman_to_int = {"I": 1, "II": 2, "III": 3, "IV": 4}
    for p in paras:
        if p.startswith("[Sidenote:") or re.fullmatch(r"\[?\d+\]?", p) or re.fullmatch(r"-{10,}", p):
            continue
        if p.startswith("Footnote "):
            continue
        m_ch = re.match(r"^(?:CHAPTER\s+)?(II|III|IV)\.\s*$", p)
        if m_ch:
            ch = roman_to_int[m_ch.group(1)]
            cur_v = None
            continue
        # Match "II. 9, 10]" or "IV. 18]" style Roman+verse headings
        m_rv = re.match(r"^(I|II|III|IV)\.\s*(\d{1,2})(?:\s*[-–,]\s*\d{1,2})*\]", p)
        if m_rv and not is_single:
            new_ch = roman_to_int[m_rv.group(1)]
            vn = int(m_rv.group(2))
            if (new_ch, vn) in valid_verses:
                ch = new_ch
                cur_v = vn
                clean = " ".join(p.split())
                entries[(ch, cur_v)] = (entries[(ch, cur_v)] + "\n\n" + clean) if (ch, cur_v) in entries else clean
                continue
        # Match "1. ἀπόστολος]" or "18. ‘I add this salutation..."
        m_v = re.match(r"^(\d{1,2})(?:\s*[-–,]\s*\d{1,2})*\.\s+(?:[^\n]{1,140}\]|‘)", p)
        if m_v:
            vn = int(m_v.group(1))
            if not is_single and cur_v is not None and vn <= 2 and cur_v >= 15 and (ch + 1, vn) in valid_verses:
                ch += 1
                cur_v = None
            if (ch, vn) in valid_verses and (cur_v is None or vn >= cur_v):
                cur_v = vn
                clean = " ".join(p.split())
                entries[(ch, cur_v)] = (entries[(ch, cur_v)] + "\n\n" + clean) if (ch, cur_v) in entries else clean
                continue
        if cur_v is not None and not p.startswith("‘") and len(p) > 40:
            greek_ratio = sum(1 for c in p if "\u0370" <= c <= "\u1fff") / max(1, len(p))
            if greek_ratio < 0.65:
                clean = " ".join(p.split())
                entries[(ch, cur_v)] += "\n\n" + clean
    return {k: sanitize_body(v) for k, v in entries.items()}


def import_jb_lightfoot(source_dir: Path, meta: dict):
    txt = (source_dir / "jb_lightfoot_col_phm.txt").read_text()
    col_start = txt.find("1. ἀπόστολος]")
    col_end = txt.find("_On some Various Readings in the Epistle", col_start)
    phm_start = txt.find("1. δέσμιος]")
    # Stop Philemon before ADDITIONS AND CORRECTIONS or INDEX.
    phm_end = txt.find("ADDITIONS AND CORRECTIONS", phm_start)
    if phm_end == -1:
        phm_end = txt.find("INDEX.", phm_start)
    assert col_start > 0 and col_end > col_start
    assert phm_start > 0 and phm_end > phm_start

    return {
        "colossians": parse_jb_lightfoot_section(txt[col_start:col_end], meta["colossians"]["valid"], False),
        "philemon": parse_jb_lightfoot_section(txt[phm_start:phm_end], meta["philemon"]["valid"], True),
    }


def import_vincent(source_dir: Path, num_to_slug: dict, meta: dict):
    result = defaultdict(dict)
    spionic_fixes = [
        ("(criw, to anoint)", "(χρίω, to anoint)"),
        ("in ajrch, beginning", "in ἀρχή, beginning"),
        ("use of hn, was", "use of ἦν, was"),
        ("polumerhv", "πολυμερής"),
        ("ejnergeia", "ἐνέργεια"),
        ("1 Eph 1:1; Ephesians Eph 1:4", "1 John 1:1; Ephesians 1:4"),
        ("1Pe 14:26; 1Pe 16:7; 1 Eph 2:13", "John 14:26; John 16:7; 1 John 2:13"),
        ("2 Gal 11:7", "2 Corinthians 11:7"),
    ]
    with NamedTemporaryFile() as tmp, gzip.open(source_dir / "vws.gz") as archive:
        tmp.write(archive.read())
        tmp.flush()
        with closing(sqlite3.connect(tmp.name)) as db:
            rows = db.execute(
                "SELECT book, chapter, fromverse, data FROM commentary "
                "WHERE chapter>0 AND fromverse>0 ORDER BY id"
            )
            for b, c, v, raw in rows:
                slug = num_to_slug[b]
                if (c, v) not in meta[slug]["valid"]:
                    continue
                # Unescape HTML entities first so escaped <font ...> tags are stripped cleanly
                unescaped = html.unescape(raw)
                parts = re.split(r"</p>|<br\s*/?>", unescaped, flags=re.I)
                cleaned = []
                for p in parts:
                    t = re.sub(r"<[^>]+>", "", p)
                    t = " ".join(t.split())
                    # Drop misfiled Heb 13:17 sub-note inside Heb 13:7
                    if slug == "hebrews" and (c, v) == (13, 7) and t.startswith("Heb 13:17"):
                        continue
                    if t:
                        cleaned.append(t)
                body = sanitize_body("\n\n".join(cleaned))
                for old, new in spionic_fixes:
                    body = body.replace(old, new)
                if not body:
                    continue
                key = (c, v)
                if key in result[slug]:
                    if result[slug][key] != body:
                        result[slug][key] += "\n\n" + body
                else:
                    result[slug][key] = body
    return result


def import_bridges(source_dir: Path, valid_prov: set[tuple[int, int]]):
    """Parse unmodernized 1846 Charles Bridges on Proverbs from Morning Proverb chapter HTML."""
    pages = json.loads((source_dir / "bridges_mp_pages.json").read_text())
    entries = {}
    for ch in range(1, 32):
        raw = pages[str(ch)]
        m_art = re.search(r"<article\b[^>]*>(.*?)</article>", raw, re.S)
        if not m_art:
            continue
        art = m_art.group(1)
        cur_v = None
        buckets = defaultdict(list)
        for p_html in re.findall(r"<p\b[^>]*>(.*?)</p>", art, re.S):
            t = html.unescape(re.sub(r"<[^>]+>", "", p_html))
            t = " ".join(t.split())
            if not t:
                continue
            m_v = re.match(rf"^{ch}:(\d+)(?:\s*[–-]\s*\d+)?\s*[—–-]\s*", t)
            if m_v:
                vn = int(m_v.group(1))
                if (ch, vn) in valid_prov and (cur_v is None or vn >= cur_v):
                    cur_v = vn
            if cur_v is not None:
                buckets[cur_v].append(t)
        for vn, paras in buckets.items():
            body = sanitize_body("\n\n".join(paras))
            if body:
                entries[(ch, vn)] = body
    return {"proverbs": entries}


def replace_book_authors(slug: str, chapters: int, author_map: dict[str, dict[tuple[int, int], str]]):
    path = BOOKS_DIR / slug / "commentary.md"
    original = path.read_text()
    header = re.compile(r"^## (?:v|(\d+):)(\d+) :: (\S+)\n", re.M)
    headings = list(header.finditer(original))
    assert headings and headings[0].start() == 0

    replace_set = set(author_map.keys())
    sections = defaultdict(list)
    for i, match in enumerate(headings):
        c, v, author = match.groups()
        end = headings[i + 1].start() if i + 1 < len(headings) else len(original)
        key = (int(c or 1), int(v))
        if author not in replace_set:
            sections[key].append(original[match.start():end].rstrip())

    for author, entries in author_map.items():
        for (c, v), body in sorted(entries.items()):
            ref = f"v{v}" if chapters == 1 else f"{c}:{v}"
            assert "\n## " not in body and not body.startswith("## "), f"Embedded ## in {slug} {ref} {author}"
            sections[(c, v)].append(f"## {ref} :: {author}\n{body}")

    output = "\n\n".join(s for key in sorted(sections) for s in sections[key]) + "\n"
    if output != original:
        path.write_text(output)
        return True
    return False


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python3 scripts/import-batch2.py /path/to/batch2_sources")
    source_dir = Path(sys.argv[1])
    num_to_slug, meta = load_books()
    idx_map = build_nt_sword_map(meta)

    per_book = defaultdict(dict)

    for slug, items in import_calvin_fixes(source_dir, idx_map).items():
        per_book[slug]["calvin"] = items
        print(f"  calvin fix  ({slug:10s}): {len(items):4d} entries")

    for slug, items in import_henry_fixes(source_dir, idx_map).items():
        per_book[slug]["henry"] = items
        print(f"  henry fix   ({slug:10s}): {len(items):4d} entries")

    for slug, items in import_leighton(source_dir, meta["1-peter"]["valid"]).items():
        per_book[slug]["leighton"] = items
        print(f"  leighton    ({slug:10s}): {len(items):4d} entries")

    for slug, items in import_jb_lightfoot(source_dir, meta).items():
        per_book[slug]["jb_lightfoot"] = items
        print(f"  jb_lightfoot({slug:10s}): {len(items):4d} entries")

    vincent = import_vincent(source_dir, num_to_slug, meta)
    total_v = 0
    for slug, items in vincent.items():
        per_book[slug]["vincent"] = items
        total_v += len(items)
    print(f"  vincent     (27 NT books): {total_v:4d} entries")

    for slug, items in import_bridges(source_dir, meta["proverbs"]["valid"]).items():
        per_book[slug]["bridges"] = items
        print(f"  bridges     ({slug:10s}): {len(items):4d} entries")

    changed = 0
    for slug, author_map in sorted(per_book.items()):
        if replace_book_authors(slug, meta[slug]["chapters"], author_map):
            changed += 1
    print(f"Updated {changed} books total")


if __name__ == "__main__":
    main()
