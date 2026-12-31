"""Rebuild checked-in study resources. See SOURCES.md for dependencies and inputs."""
from collections import defaultdict
from pathlib import Path
import gzip
import html
import json
import re
import sys
import zipfile

source = Path(sys.argv[1])
out = Path("assets/study")
out.mkdir(exist_ok=True)
books = {}
for path in Path("content/books").glob("*/book.json"):
    book = json.loads(path.read_text())
    books[book["short_title"]] = book


def write(name, value):
    data = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()
    (out / (name + ".gz")).write_bytes(gzip.compress(data, compresslevel=6, mtime=0))


def normalize(name):
    return "Psalms" if name == "Psalm" else name


with zipfile.ZipFile(source / "bsb_usfm.zip") as archive:
    for filename in archive.namelist():
        text = archive.read(filename).decode("utf-8-sig")
        book = books[normalize(re.search(r"\\h (.+)", text)[1].strip())]
        sections = []
        heading = None
        for line in text.splitlines():
            if line.startswith("\\c "):
                chapter = int(line[3:])
                heading = None
            if line.startswith("\\s1 "):
                heading = line[4:].strip()
            verse = re.search(r"\\v (\d+)", line)
            if verse and heading:
                start = int(verse[1])
                assert "\\" not in heading, heading
                sections.append(dict(chapter=chapter, start=start, title=heading, range=f"{chapter}:{start}"))
                heading = None
        if book["chapters"] > 1:
            target = Path("content/books") / book["slug"] / "headings.json"
            target.write_text(json.dumps(sections, ensure_ascii=False, indent=2) + "\n")


def rows():
    import openpyxl
    workbook = openpyxl.load_workbook(source / "bsb_tables.xlsx", read_only=True, data_only=True)
    for row in workbook["biblosinterlinear96"].iter_rows(min_row=2, values_only=True):
        yield [row[i] for i in (0, 1, 4, 5, 7, 9, 10, 11, 12, 18)]


def clean(text):
    return html.unescape(re.sub("<[^>]*>", "", str(text or ""))).strip()


def clean_kjv_def(text):
    s = re.sub(r"(^|[,;(\s])X\s+", r"\1", str(text or ""))
    s = re.sub(r"(^|[,;(\s])\+\s+", r"\1", s)
    return re.sub(r"\s{2,}", " ", s).strip()


dictionary = {}
for lang in ["hebrew", "greek"]:
    path = source / f"node_modules/strongs/{lang}/strongs-{lang}-dictionary.js"
    raw = path.read_text()
    entries = json.loads(raw[raw.index("= {") + 2:raw.rindex("}") + 1])
    for key, item in entries.items():
        language = "Greek" if key.startswith("G") else "Hebrew"
        if "Aramaic" in item.get("derivation", "") or "Chaldee" in item.get("derivation", ""):
            language = "Aramaic"
        dictionary[key] = [language, item.get("lemma", ""), item.get("translit") or item.get("xlit", ""),
                           item.get("strongs_def", "").replace("\ufffd", "").strip(),
                           clean_kjv_def(item.get("kjv_def", "").replace("\ufffd", "")),
                           item.get("derivation", "")]

concordance = defaultdict(lambda: defaultdict(list))
tokens = defaultdict(list)
valid = {f"{name} {v.get('chapter', 1)}:{v['verse']}" for name, book in books.items() for v in book['verses']}
seen = set()


def flush(slug):
    if slug:
        write(slug, {k: [t[1:] for t in sorted(v, key=lambda t: t[0])] for k, v in tokens.items()})
        tokens.clear()


completed = set()
slug = None
for heb, grk, lang, form, translit, parsing, h, g, ref, gloss in rows():
    if ref:
        name, address = ref.rsplit(" ", 1)
        name = normalize(name)
        label = f"{name} {address}"
        assert label in valid and label not in seen, label
        seen.add(label)
        if books[name]["slug"] != slug:
            flush(slug)
            slug = books[name]["slug"]
            assert slug not in completed
            completed.add(slug)
    if not form or lang == "z":
        continue
    code = f"H{h}" if h else f"G{g}" if g else ""
    tokens[address].append([grk if lang == "Greek" else heb, form, translit or "", clean(gloss), parsing or "", code])
    if code:
        refs = concordance[code[:1] + str(int(code[1:]) // 100)][code]
        if not refs or refs[-1] != label:
            refs.append(label)
        if lang == "Aramaic" and code in dictionary:
            dictionary[code][0] = lang
flush(slug)
for key, index in concordance.items():
    write("refs-" + key, index)
write("dictionary", dictionary)
print(len(dictionary), "entries,", len(seen), "references. Unaligned:", sorted(valid-seen))
