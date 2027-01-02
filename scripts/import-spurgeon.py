"""Import and repair Charles H. Spurgeon public-domain commentaries.

Sources (placed in the directory passed as argv[1]):
  - TDavid.zip: CrossWire SWORD module v2.1 (Public Domain, Treasury of David)
  - tod_biblehub_raw.json: Supplemental Treasury of David Exposition verses
    for the 29 verses omitted by archive.spurgeon.org plus Psalm 119:1 & 119:122
  - spurgeon_matthew.db: theWord module 7315 (The Gospel of the Kingdom, 1893, PD)
  - chspurgeon-sermons/: CC0-1.0 Markdown edition of The Metropolitan Tabernacle
    Pulpit (https://github.com/lyteword/chspurgeon-sermons)
"""

from collections import defaultdict
from pathlib import Path
import glob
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
    "Jam": "James", "1Pe": "1 Peter", "2Pe": "2 Peter", "1Jo": "1 John",
    "2Jo": "2 John", "3Jo": "3 John", "Jud": "Jude", "Rev": "Revelation",
}
ABBREV_RE = re.compile(r"\b(" + "|".join(BOOK_ABBREVS) + r")_(\d+:\d+(?:-\d+)?)\b")


def sanitize_body(text: str) -> str:
    """Ensure commentary bodies never contain level-2 headings that break commentary.md."""
    lines = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped.startswith("#"):
            heading_text = stripped.lstrip("#").strip()
            lines.append(f"**{heading_text}**" if heading_text else "")
        else:
            lines.append(line.rstrip())
    out = "\n".join(lines).strip()
    out = re.sub(r"\n{3,}", "\n\n", out)
    return out


def rtf_to_text(raw: bytes) -> str:
    if raw.startswith(b"x\xda") or raw.startswith(b"x\x9c"):
        raw = zlib.decompress(raw)
    s = raw.decode("ascii", errors="replace")
    s = s.replace("\\emdash ", "—").replace("\\emdash", "—")
    s = s.replace("\\endash ", "–").replace("\\endash", "–")
    s = s.replace("\\lquote ", "‘").replace("\\rquote ", "’")
    s = s.replace("\\lquote", "‘").replace("\\rquote", "’")
    s = s.replace("\\ldblquote ", "“").replace("\\rdblquote ", "”")
    s = s.replace("\\ldblquote", "“").replace("\\rdblquote", "”")
    s = re.sub(
        r"\\'([0-9a-fA-F]{2})",
        lambda m: bytes([int(m.group(1), 16)]).decode("cp1252", errors="replace"),
        s,
    )
    s = re.sub(r"\\u(-?\d+)\??", lambda m: chr(int(m.group(1)) & 0xFFFF), s)
    s = re.sub(r"\\par\b\s*", "\n\n", s)
    s = re.sub(r"\\line\b\s*", "\n", s)
    s = re.sub(r"\\tab\b\s*", " ", s)
    s = re.sub(r"\\[a-zA-Z]+-?\d* ?", "", s)
    s = s.replace("{", "").replace("}", "")
    s = s.replace("''", '"').replace('" Blessed."', '"Blessed."')
    s = ABBREV_RE.sub(lambda m: f"{BOOK_ABBREVS[m.group(1)]} {m.group(2)}", s)
    # Fix verified OCR/scan artifacts in theWord Matthew module 7315
    for old, new in [
        ("Candle3", "Candles"),
        ("send 2peace", "send peace"),
        ("8ee7eing", "seeking"),
        ("ceas9", "cease"),
        ("Jeau8", "Jesus"),
        ("thing3?", "things?"),
        ("wa3", "was"),
        ("said1':", "said':"),
        ("must bo taken", "must be taken"),
        ("Christ8", "Christs"),
        ("Hallowed le thy name", "Hallowed be thy name"),
        ('"all Jerusalem.\'1', '"all Jerusalem."'),
        ("land of Israel'1,", 'land of Israel",'),
        ("kingdom of heaven.'17", 'kingdom of heaven."'),
        ('for a while."1', 'for a while."'),
        ("for a while.''1", 'for a while."'),
        ('"Jesus the Christ.\'1', '"Jesus the Christ."'),
        ('"Hear ye him.\'1', '"Hear ye him."'),
        ("could not cure him.'1", 'could not cure him."'),
        ("servants cometh.'1", 'servants cometh."'),
        ("thus it must be?'7", 'thus it must be?"'),
        ('"broad\'\\\\', '"broad"'),
        ('"It is good for us"\\\\', '"It is good for us"'),
    ]:
        s = s.replace(old, new)
    return "\n\n".join(" ".join(p.split()) for p in s.split("\n\n") if p.strip())


def load_books_meta():
    meta = {}
    name_to_slug = {}
    for p in sorted(BOOKS_DIR.glob("*/book.json")):
        b = json.loads(p.read_text())
        slug = b["slug"]
        meta[slug] = {
            "chapters": b["chapters"],
            "valid": {(v.get("chapter", 1), v["verse"]) for v in b["verses"]},
            "title": b["title"],
        }
        for alias in (b["title"], b["short_title"], slug.replace("-", " ")):
            name_to_slug[alias.lower()] = slug
    name_to_slug.update({
        "psalm": "psalms",
        "psalms": "psalms",
        "song of solomon": "song-of-solomon",
        "song of songs": "song-of-solomon",
        "canticles": "song-of-solomon",
        "the epistle of jude": "jude",
        "the general epistle of jude": "jude",
        "epistle of jude": "jude",
        "the epistle to philemon": "philemon",
        "epistle to philemon": "philemon",
        "acts of the apostles": "acts",
        "the acts": "acts",
        "revelations": "revelation",
        "the revelation": "revelation",
        "i samuel": "1-samuel", "ii samuel": "2-samuel",
        "i kings": "1-kings", "ii kings": "2-kings",
        "i chronicles": "1-chronicles", "ii chronicles": "2-chronicles",
        "i corinthians": "1-corinthians", "ii corinthians": "2-corinthians",
        "i thessalonians": "1-thessalonians", "ii thessalonians": "2-thessalonians",
        "i timothy": "1-timothy", "ii timothy": "2-timothy",
        "i peter": "1-peter", "ii peter": "2-peter",
        "i john": "1-john", "ii john": "2-john", "iii john": "3-john",
    })
    return meta, name_to_slug


def extract_tdavid_ps119_and_ps1v2(tdavid_zip: Path):
    """Extract all 174 Exposition blocks for Psalm 119 plus Psalm 1:2 from TDavid.zip v2.1."""
    with zipfile.ZipFile(tdavid_zip) as z:
        data = z.read("modules/comments/zcom/tdavid/ot.bzz")
        bzs = z.read("modules/comments/zcom/tdavid/ot.bzs")
        bzv = z.read("modules/comments/zcom/tdavid/ot.bzv")
    blocks = [zlib.decompress(data[i:i + n]) for i, n, _ in struct.iter_unpack("<III", bzs)]
    entries = list(struct.iter_unpack("<III", bzv))

    # Psalm 1:2
    k, i, n = entries[14440]
    ps1 = blocks[k][i:i + n].decode("utf-8", errors="replace")
    exp1 = re.split(r"EXPLANATORY NOTES", re.split(r"EXPOSITION\.?</title>", ps1)[1])[0]
    idx_v2 = exp1.find('"His delight')
    if idx_v2 == -1:
        idx_v2 = exp1.find("His delight")
    end_v2 = exp1.find("Verse 3", idx_v2)
    ps1_v2 = " ".join(html.unescape(re.sub(r"<[^>]+>", " ", exp1[idx_v2:end_v2])).split())

    # Psalm 119 (174 verses in TDavid EXPOSITION blocks; v1 and v122 come from BibleHub TOD)
    k, i, n = entries[16517]
    ps119 = blocks[k][i:i + n].decode("utf-8", errors="replace")
    parts = re.split(r"<title[^>]*>EXPOSITION\.?</title>", ps119)
    ps119_verses = {}
    # Known stanza-intro blocks whose verse number is implied by position in the 8-verse octrain
    stanza_block_to_verse = {
        40: 41, 48: 49, 56: 57, 64: 65, 72: 73, 80: 81,
        135: 137, 143: 145, 151: 153, 167: 169,
    }
    for idx, part in enumerate(parts[1:], 1):
        body = re.split(r"<title[^>]*>(?:EXPLANATORY NOTES|HINTS TO|WORKS UPON)", part)[0]
        paras = re.split(r'<div[^>]*type="x-p"[^>]*/>|<lb\s*/?>', body)
        cleaned = []
        for p in paras:
            t = html.unescape(re.sub(r"<[^>]+>", "", p))
            t = " ".join(t.split())
            if t:
                cleaned.append(t)
        full = "\n\n".join(cleaned)
        m = re.match(r"^(?:Ver\.?|Verse)\s*(\d+)\b\.?\s*", full)
        if m:
            v = int(m.group(1))
        elif idx in stanza_block_to_verse:
            v = stanza_block_to_verse[idx]
        else:
            raise ValueError(f"Unmapped Psalm 119 EXPOSITION block {idx}: {full[:100]}")
        ps119_verses[v] = full

    return ps1_v2, ps119_verses


def load_psalms_patches(source_dir: Path):
    """Load verified Exposition-only patches from tod_biblehub_raw.json."""
    raw = json.loads((source_dir / "tod_biblehub_raw.json").read_text())
    # Explicit index overrides where BibleHub has multiple matching anchors on the page
    pick_index = {
        "119:1": 3,
        "119:54": 3,
        "119:87": 2,
        "119:97": 5,
        "119:149": 4,
        "119:153": 2,
        "132:9": 8,
    }
    skip = {"1:2", "105:11", "105:12"}  # Handled directly from TDavid / repo split
    patches = {}
    for ref, candidates in raw.items():
        if ref in skip:
            continue
        idx = pick_index.get(ref, -1)
        text = candidates[idx]
        # Fix verified OCR typos in the BibleHub TOD edition
        for old, new in [
            ("Lord sayeth his anointed", "Lord saveth his anointed"),
            ("Quicken me, O Lomb,", "Quicken me, O Lord,"),
            ("broken In pieces", "broken in pieces"),
            ("in tile house of my pilgrimage", "in the house of my pilgrimage"),
            ("that we Shall not die", "that we shall not die"),
            ("his own descryings", "his own deservings"),
            ("When God hears player", "When God hears prayer"),
        ]:
            text = text.replace(old, new)
        ch, v = map(int, ref.split(":"))
        patches[(ch, v)] = sanitize_body(text)
    return patches


def build_psalms_spurgeon(source_dir: Path, valid_verses: set[tuple[int, int]]):
    """Repair existing Psalms Spurgeon notes and add Psalm 119 + 29 missing verses."""
    ps_path = BOOKS_DIR / "psalms" / "commentary.md"
    original = ps_path.read_text()
    header = re.compile(r"^## (\d+):(\d+) :: (\S+)\n", re.M)
    headings = list(header.finditer(original))

    existing = {}
    for i, m in enumerate(headings):
        c, v, author = int(m.group(1)), int(m.group(2)), m.group(3)
        if author != "spurgeon":
            continue
        end = headings[i + 1].start() if i + 1 < len(headings) else len(original)
        existing[(c, v)] = original[m.end():end].strip()

    ps1_v2, ps119_verses = extract_tdavid_ps119_and_ps1v2(source_dir / "TDavid.zip")
    patches = load_psalms_patches(source_dir)

    # 1. Insert Psalm 1:2 from TDavid
    existing[(1, 2)] = sanitize_body(ps1_v2)

    # 2. Insert all 174 Psalm 119 verses from TDavid
    for v, body in ps119_verses.items():
        existing[(119, v)] = sanitize_body(body)

    # 3. Apply BibleHub Exposition patches (includes 20:6, 20:7, 98:5, 119:1, 119:122, and 26 other missing verses)
    for (c, v), body in patches.items():
        existing[(c, v)] = body

    # 4. Split 105:11 into 105:11 and 105:12 (removing Samuel Chandler from 105:12)
    t105_11 = existing[(105, 11)]
    split_marker = "When they were but a few men in number"
    idx_split = t105_11.find(split_marker)
    if idx_split > 0:
        existing[(105, 11)] = t105_11[:idx_split].strip()
        existing[(105, 12)] = t105_11[idx_split:].strip()

    # 5. Strip spliced Thomas Chalmers paragraph from 137:3
    t137_3 = existing[(137, 3)]
    end_marker = "holy songs which they dared not profane to such a purpose"
    idx_end = t137_3.find(end_marker)
    if idx_end > 0:
        existing[(137, 3)] = t137_3[:idx_end + len(end_marker)] + "."

    # 6. Repair broken range headers
    range_fixes = {
        (8, 3): (", 4.** ", "**Verses 3, 4.** "),
        (10, 16): (", 17, 18. ", "**Verses 16, 17, 18.** "),
        (12, 3): (", 4.** ", "**Verses 3, 4.** "),
        (17, 3): (", *\"Thou hast proved mine heart.\"*", "*\"Thou hast proved mine heart.\"*"),
        (18, 39): ("and 40. ", "**Verses 39 and 40.** "),
    }
    for key, (old, new) in range_fixes.items():
        if existing[key].startswith(old):
            existing[key] = new + existing[key][len(old):]

    # 7. Fix verified OCR typos
    ocr_fixes = {
        (1, 1): [("psalmists's", "psalmist's")],
        (107, 31): [("praise the Loud", "praise the Lord")],
        (119, 2): [("How good to those who seek I", "How good to those who seek!")],
        (119, 36): [("offer this player", "offer this prayer")],
        (119, 43): [("if We cannot support", "if we cannot support")],
        (119, 149): [("his own descryings", "his own deservings"), ("When God hears player", "When God hears prayer")],
        (131, 1): [("lips asa truthful", "lips as a truthful")],
        (150, 1): [("He slays not to argue", "He stays not to argue")],
    }
    for key, pairs in ocr_fixes.items():
        for old, new in pairs:
            existing[key] = existing[key].replace(old, new)

    for key in existing:
        assert key in valid_verses, f"Invalid Psalms ref: {key}"
        assert existing[key].strip(), f"Empty Psalms body at {key}"
    return existing


def build_matthew_spurgeon(source_dir: Path, valid_verses: set[tuple[int, int]]):
    """Import The Gospel of the Kingdom (1893) from spurgeon_matthew.db."""
    db = sqlite3.connect(str(source_dir / "spurgeon_matthew.db"))
    rows = list(db.execute(
        "SELECT bi, ci, fvi, tvi, cast(data AS blob) "
        "FROM bible_refs JOIN content USING(topic_id) ORDER BY ci, fvi"
    ))
    db.close()

    entries = {}
    for _, c, fv, _, raw in rows:
        txt = rtf_to_text(raw)
        cur_v = fv
        buckets = defaultdict(list)
        for p in txt.split("\n\n"):
            m = re.match(r"^Matthew\s+(\d+):(\d+)(?:[-,]\d+)*\.?\s*", p)
            if m and int(m.group(1)) == c and (c, int(m.group(2))) in valid_verses:
                cur_v = int(m.group(2))
            buckets[cur_v].append(p)
        for v, paras in buckets.items():
            key = (c, v)
            body = sanitize_body("\n\n".join(paras))
            if key in entries:
                entries[key] += "\n\n" + body
            else:
                entries[key] = body

    for key in entries:
        assert key in valid_verses, f"Invalid Matthew ref: {key}"
    return entries


def build_mtp_expositions(source_dir: Path, books_meta: dict, name_to_slug: dict):
    """Extract single-passage expositions from CC0 chspurgeon-sermons (excl. Psalms & Matthew)."""
    book_pat = "|".join(re.escape(k) for k in sorted(name_to_slug, key=len, reverse=True))
    ref_re = re.compile(rf"^(?P<book>{book_pat})(?:\s+(?P<ch>\d+)(?::(?P<v>\d+))?)?", re.I)

    parsed = defaultdict(dict)  # slug -> (c, v) -> (sermon_num, heading, body)
    sermons_dir = source_dir / "chspurgeon-sermons"
    for f in sorted(glob.glob(str(sermons_dir / "volume-*" / "*.md"))):
        txt = Path(f).read_text()
        m = re.search(r"(?im)^#+\s*Exposition by C\.?\s*H\.?\s*Spurgeon[:\s]*(.+)$", txt)
        if not m:
            continue
        heading = m.group(1).strip().rstrip(".")
        if ";" in heading or "&" in heading or " and " in heading.lower():
            continue
        if "," in heading:
            after_comma = [p.strip().lower() for p in heading.split(",")[1:]]
            if any(re.match(rf"^(?:{book_pat})\b", p, re.I) for p in after_comma):
                continue
        rm = ref_re.match(heading)
        if not rm:
            continue
        slug = name_to_slug[rm.group("book").lower()]
        if slug in ("psalms", "matthew"):
            continue
        meta = books_meta[slug]
        if meta["chapters"] == 1:
            ch = 1
            if rm.group("v"):
                v = int(rm.group("v"))
            elif rm.group("ch"):
                v = int(rm.group("ch"))
            else:
                v = 1
        else:
            if not rm.group("ch"):
                continue
            ch = int(rm.group("ch"))
            v = int(rm.group("v")) if rm.group("v") else 1
        if (ch, v) not in meta["valid"]:
            continue
        body = txt[m.end():].strip()
        body = re.split(r"(?im)^#+\s*(?:HYMN|PORTION OF SCRIPTURE|END OF VOLUME)", body)[0].strip()
        if len(body) < 100:
            continue
        sermon_m = re.search(r"sermon[_-](\d+[A-Za-z]?)", Path(f).name)
        sermon_num = sermon_m.group(1) if sermon_m else Path(f).stem
        key = (ch, v)
        if key not in parsed[slug] or len(body) > len(parsed[slug][key][2]):
            parsed[slug][key] = (sermon_num, heading, body)

    result = defaultdict(dict)
    for slug, items in parsed.items():
        for key, (sermon_num, heading, body) in items.items():
            clean = sanitize_body(body)
            # Fix verified upstream truncation/OCR in chspurgeon-sermons
            if slug == "john" and key == (19, 14) and clean.endswith("so mind that you do not think little of the"):
                clean += " Old Testament which He so highly prized."
            clean = clean.replace("tinkling symbol", "tinkling cymbal")
            result[slug][key] = (
                f"*Exposition of {heading} (Metropolitan Tabernacle Pulpit, Sermon #{sermon_num})*\n\n"
                + clean
            )
    return result


def write_book_spurgeon(slug: str, chapters: int, entries: dict[tuple[int, int], str]):
    """Replace all `:: spurgeon` sections in content/books/<slug>/commentary.md."""
    path = BOOKS_DIR / slug / "commentary.md"
    original = path.read_text()
    header = re.compile(r"^## (?:v|(\d+):)(\d+) :: (\S+)\n", re.M)
    headings = list(header.finditer(original))
    assert headings and headings[0].start() == 0, f"Unexpected commentary.md format in {slug}"

    sections = defaultdict(list)
    for i, match in enumerate(headings):
        c, v, author = match.groups()
        end = headings[i + 1].start() if i + 1 < len(headings) else len(original)
        key = (int(c or 1), int(v))
        if author != "spurgeon":
            sections[key].append(original[match.start():end].rstrip())

    for (c, v), body in sorted(entries.items()):
        ref = f"v{v}" if chapters == 1 else f"{c}:{v}"
        assert "\n## " not in body and not body.startswith("## "), f"Embedded ## in {slug} {ref}"
        sections[(c, v)].append(f"## {ref} :: spurgeon\n{body}")

    output = "\n\n".join(section for key in sorted(sections) for section in sections[key]) + "\n"
    if output != original:
        path.write_text(output)
        return True
    return False


def main():
    if len(sys.argv) < 2:
        raise SystemExit("Usage: python3 scripts/import-spurgeon.py /path/to/spurgeon_sources")
    source_dir = Path(sys.argv[1])
    books_meta, name_to_slug = load_books_meta()

    psalms_entries = build_psalms_spurgeon(source_dir, books_meta["psalms"]["valid"])
    matthew_entries = build_matthew_spurgeon(source_dir, books_meta["matthew"]["valid"])
    mtp_entries = build_mtp_expositions(source_dir, books_meta, name_to_slug)

    all_books = {"psalms": psalms_entries, "matthew": matthew_entries}
    for slug, items in mtp_entries.items():
        all_books[slug] = items

    changed = 0
    total_entries = 0
    for slug, items in sorted(all_books.items()):
        if write_book_spurgeon(slug, books_meta[slug]["chapters"], items):
            changed += 1
        total_entries += len(items)

    print(f"Updated {changed} books; total Spurgeon entries: {total_entries} across {len(all_books)} books")
    print(f"  psalms: {len(psalms_entries)} entries across {len({c for c, _ in psalms_entries})}/150 chapters")
    print(f"  matthew: {len(matthew_entries)} entries across {len({c for c, _ in matthew_entries})}/28 chapters")
    print(f"  MTP expositions: {sum(len(v) for v in mtp_entries.values())} entries across {len(mtp_entries)} books")


if __name__ == "__main__":
    main()
