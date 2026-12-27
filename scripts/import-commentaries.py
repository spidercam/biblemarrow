"""Import eight historic commentaries from local source files listed in README.md."""
from collections import Counter, defaultdict
from contextlib import closing
from tempfile import NamedTemporaryFile
from pathlib import Path
import gzip
import html
import json
import re
import sqlite3
import struct
import sys
import zipfile
import zlib

source = Path(sys.argv[1])
expected = {
    "poole": 24111, "barnes": 18870, "clarke": 21153, "trapp": 27583,
    "hodge": 991, "haldane": 413, "wesley": 17914, "ryle": 415,
}
books = Path("content/books")
order = re.findall(r'if slug == "([\w-]+)" \{ return (\d+) \}', Path("src/model.blood").read_text())
slugs = {int(n): slug for slug, n in order}
assert len(slugs) == 66
notes = defaultdict(dict)


def add(author, book, chapter, verse, paragraphs):
    text = "\n\n".join(filter(None, (" ".join(p.split()) for p in paragraphs)))
    if not text:
        return
    key = (chapter, verse, author)
    entries = notes[slugs[book]]
    if key not in entries:
        entries[key] = text
    elif entries[key] != text:
        entries[key] += "\n\n" + text


def plain(raw):
    return html.unescape(re.sub(r"<[^>]+>", "", raw))


def mysword(author):
    with NamedTemporaryFile() as tmp, gzip.open(source / (author + ".gz")) as archive:
        tmp.write(archive.read())
        tmp.flush()
        with closing(sqlite3.connect(tmp.name)) as db:
            rows = db.execute("""
                SELECT book, chapter, fromverse, data FROM commentary
                WHERE chapter>0 AND fromverse>0 ORDER BY id
            """)
            for b, c, v, raw in rows:
                parts = re.split(r"</p>|<br\s*/?>", raw, flags=re.I)
                add(author, b, c, v, (plain(p) for p in parts))


def theword(author, filename):
    db = sqlite3.connect((source / filename).resolve().as_uri() + "?mode=ro", uri=True)
    # The module's plain text index preserves paragraph boundaries without RVF markup.
    for b, c, v, data in db.execute("""
        SELECT bi, ci, fvi, cast(data AS blob) FROM bible_refs
        JOIN content_search USING(topic_id) WHERE ci>0 AND (fvi>0 OR bi=47)
    """):
        if not v and author != "hodge":
            continue
        if data.startswith(b"x\xda"):
            data = zlib.decompress(data)
        paragraphs = data.decode("utf-16le").splitlines()
        if not v:
            paragraphs[0] = f"2 Corinthians {c} (whole chapter)"
        add(author, b, c, v or 1, paragraphs)
    db.close()


def wesley():
    with zipfile.ZipFile(source / "Wesley.zip") as archive:
        for testament, offset in [("ot", 0), ("nt", 39)]:
            prefix = "modules/comments/zcom4/wesley/" + testament + ".bz"
            data = archive.read(prefix + "z")
            blocks = [zlib.decompress(data[i:i+n]) for i, n, _ in
                      struct.iter_unpack("<III", archive.read(prefix + "s"))]
            # One passage can have multiple pointers to the same OSIS section.
            for k, i, n in dict.fromkeys(struct.iter_unpack("<III", archive.read(prefix + "v"))):
                raw = blocks[k][i:i+n].decode()
                ref = re.search(r'annotateRef="\w+\.(\d+)\.(\d+)', raw)
                if ref:
                    add("wesley", k + offset, int(ref[1]), int(ref[2]),
                        (plain(p) for p in re.split(r'<lb/?>|<div [^>]*type="x-p"[^>]*>', raw)))


def ryle():
    for book, prefix, chapters in [(40, "m", 28), (41, "mark", 16), (42, "l", 24), (43, "j", 21)]:
        for c in range(1, chapters + 1):
            raw = (source / f"{prefix}{c:02}").read_text(encoding="cp1252")
            raw = re.sub(r"<script.*?</script>", "", raw, flags=re.I | re.S)
            raw = raw.replace("MATTHEW 57-68", "MATTHEW 26:57-68").replace("JOHN 1:10-18", "JOHN 10:10-18")
            sections = {}
            for p in re.split(r"<p\b[^>]*>", raw, flags=re.I):
                text = " ".join(plain(p).split())
                if not text or text.lower() == "listen to audio" or text.startswith("Section 3. The Announcement"):
                    continue
                ref = re.match(r"(?:Section \d+\..*?)?(Matthew|Mark|Luke|John)\s*(\d+):\s*(\d+)", text, re.I)
                if ref:
                    assert int(ref[2]) == c, text[:60]
                    verse = int(ref[3])
                    sections[verse] = []
                elif sections:
                    sections[verse].append((text, p))
            assert 1 in sections
            for v, rows in sections.items():
                start = 1
                # The quotation spans several paragraphs in John. Four sections
                # close the italics early. Luke 1:13 includes the quote in the heading.
                if book == 43:
                    start = next((i + 1 for i, (_, p) in enumerate(rows) if "</i>" in p.lower()), 1)
                    start = {(4, 31): 3, (4, 43): 4, (5, 1): 4, (21, 1): 4}.get((c, v), start)
                if book == 42 and (c, v) == (1, 13):
                    start = 0
                add("ryle", book, c, v, (t for t, _ in rows[start:]))


ryle()
for author in ("poole", "barnes", "clarke"):
    mysword(author)
theword("trapp", "trapp.db")
theword("hodge", "hodge.db")
theword("hodge", "hodge2.db")
theword("haldane", "haldane.db")
wesley()

counts = Counter(a for entries in notes.values() for _, _, a in entries)
if counts != expected or len(notes) != 66:
    raise ValueError(f"Check input editions before replacing commentary: {counts}")

for slug, entries in notes.items():
    path = books / slug / "commentary.md"
    book = json.loads(path.with_name("book.json").read_text())
    valid = {(v.get("chapter", 1), v["verse"]) for v in book["verses"]}
    for (c, v, author), body in entries.items():
        if (c, v) not in valid:
            raise ValueError((slug, c, v, author))
    header = re.compile(r"^## (?:v|(\d+):)(\d+) :: (\S+)\n", re.M)
    original = path.read_text()
    headings = list(header.finditer(original))
    assert headings and headings[0].start() == 0
    sections = defaultdict(list)
    for i, match in enumerate(headings):
        c, v, author = match.groups()
        end = headings[i+1].start() if i+1 < len(headings) else len(original)
        key = (int(c or 1), int(v))
        if author not in expected:
            sections[key].append(original[match.start():end].rstrip())
    for (c, v, author), body in entries.items():
        ref = f"v{v}" if book["chapters"] == 1 else f"{c}:{v}"
        sections[c, v].append(f"## {ref} :: {author}\n{body}")
    output = "\n\n".join(section for key in sorted(sections) for section in sections[key])
    if output + "\n" != original:
        path.write_text(output + "\n")
