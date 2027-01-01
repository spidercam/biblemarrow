#!/usr/bin/env python3
"""Expand the Tabletalk 2027 reading list into site JSON and check Bible coverage."""

from __future__ import annotations

import json
import re
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "scripts" / "plan-2027.txt"
BOOKS_DIR = ROOT / "content" / "books"
OUT = ROOT / "content" / "plan-2027.json"

BOOKS = {
    "genesis": ("genesis", "Genesis"),
    "exodus": ("exodus", "Exodus"),
    "leviticus": ("leviticus", "Leviticus"),
    "numbers": ("numbers", "Numbers"),
    "deuteronomy": ("deuteronomy", "Deuteronomy"),
    "joshua": ("joshua", "Joshua"),
    "judges": ("judges", "Judges"),
    "ruth": ("ruth", "Ruth"),
    "1 samuel": ("1-samuel", "1 Samuel"),
    "2 samuel": ("2-samuel", "2 Samuel"),
    "1 kings": ("1-kings", "1 Kings"),
    "2 kings": ("2-kings", "2 Kings"),
    "1 chronicles": ("1-chronicles", "1 Chronicles"),
    "2 chronicles": ("2-chronicles", "2 Chronicles"),
    "ezra": ("ezra", "Ezra"),
    "nehemiah": ("nehemiah", "Nehemiah"),
    "esther": ("esther", "Esther"),
    "job": ("job", "Job"),
    "psalms": ("psalms", "Psalms"),
    "psalm": ("psalms", "Psalms"),
    "proverbs": ("proverbs", "Proverbs"),
    "ecclesiastes": ("ecclesiastes", "Ecclesiastes"),
    "song of solomon": ("song-of-solomon", "Song of Solomon"),
    "isaiah": ("isaiah", "Isaiah"),
    "jeremiah": ("jeremiah", "Jeremiah"),
    "lamentations": ("lamentations", "Lamentations"),
    "ezekiel": ("ezekiel", "Ezekiel"),
    "daniel": ("daniel", "Daniel"),
    "hosea": ("hosea", "Hosea"),
    "joel": ("joel", "Joel"),
    "amos": ("amos", "Amos"),
    "obadiah": ("obadiah", "Obadiah"),
    "jonah": ("jonah", "Jonah"),
    "micah": ("micah", "Micah"),
    "nahum": ("nahum", "Nahum"),
    "habakkuk": ("habakkuk", "Habakkuk"),
    "zephaniah": ("zephaniah", "Zephaniah"),
    "haggai": ("haggai", "Haggai"),
    "zechariah": ("zechariah", "Zechariah"),
    "malachi": ("malachi", "Malachi"),
    "matthew": ("matthew", "Matthew"),
    "mark": ("mark", "Mark"),
    "luke": ("luke", "Luke"),
    "john": ("john", "John"),
    "acts": ("acts", "Acts"),
    "romans": ("romans", "Romans"),
    "1 corinthians": ("1-corinthians", "1 Corinthians"),
    "2 corinthians": ("2-corinthians", "2 Corinthians"),
    "galatians": ("galatians", "Galatians"),
    "ephesians": ("ephesians", "Ephesians"),
    "philippians": ("philippians", "Philippians"),
    "colossians": ("colossians", "Colossians"),
    "1 thessalonians": ("1-thessalonians", "1 Thessalonians"),
    "2 thessalonians": ("2-thessalonians", "2 Thessalonians"),
    "1 timothy": ("1-timothy", "1 Timothy"),
    "2 timothy": ("2-timothy", "2 Timothy"),
    "titus": ("titus", "Titus"),
    "philemon": ("philemon", "Philemon"),
    "hebrews": ("hebrews", "Hebrews"),
    "james": ("james", "James"),
    "1 peter": ("1-peter", "1 Peter"),
    "2 peter": ("2-peter", "2 Peter"),
    "1 john": ("1-john", "1 John"),
    "2 john": ("2-john", "2 John"),
    "3 john": ("3-john", "3 John"),
    "jude": ("jude", "Jude"),
    "revelation": ("revelation", "Revelation"),
}

CANON = []
seen = set()
for slug, title in BOOKS.values():
    if slug not in seen:
        CANON.append(slug)
        seen.add(slug)

BOOK_RE = re.compile(
    r"^(?P<book>(?:[1-3] )?[A-Za-z]+(?: [A-Za-z]+)*)"
    r"(?: (?P<chapter>\d+)(?::(?P<verse>\d+))?)?$"
)
RANGE_RE = re.compile(
    r"^(?P<start>.+?)(?:-(?P<end>.+))?$"
)


def load_books():
    catalog = {}
    for slug in CANON:
        data = json.loads((BOOKS_DIR / slug / "book.json").read_text())
        chapters = {}
        for verse in data["verses"]:
            chapter = verse.get("chapter", 1)
            chapters[chapter] = max(chapters.get(chapter, 0), verse["verse"])
        catalog[slug] = {
            "title": data.get("short_title") or data["title"],
            "chapters": data["chapters"],
            "verses": chapters,
            "single": data["chapters"] == 1,
        }
    return catalog


def parse_ref(text: str, default_book: str | None, catalog: dict):
    text = text.strip()
    match = BOOK_RE.match(text)
    if match and match.group("book").lower() in BOOKS:
        slug, title = BOOKS[match.group("book").lower()]
        chapter = match.group("chapter")
        verse = match.group("verse")
        info = catalog[slug]
        if chapter is None:
            return {
                "slug": slug,
                "book": title,
                "chapter": 1,
                "verse": 1,
                "end_chapter": info["chapters"],
                "end_verse": info["verses"][info["chapters"]],
                "whole_book": True,
            }
        chapter_n = int(chapter)
        if info["single"] and verse is None and chapter_n != 1 and chapter_n <= info["verses"][1]:
            # "Jude 3" is unusual here; treat bare numbers as chapters for multi-chapter books only.
            pass
        if verse is None:
            return {
                "slug": slug,
                "book": title,
                "chapter": chapter_n,
                "verse": 1,
                "end_chapter": chapter_n,
                "end_verse": info["verses"][chapter_n],
                "whole_book": False,
            }
        verse_n = int(verse)
        return {
            "slug": slug,
            "book": title,
            "chapter": chapter_n,
            "verse": verse_n,
            "end_chapter": chapter_n,
            "end_verse": verse_n,
            "whole_book": False,
        }

    if default_book is None:
        raise ValueError(f"Missing book name in {text!r}")
    slug, title = BOOKS[default_book]
    info = catalog[slug]
    if ":" in text:
        chapter_s, verse_s = text.split(":", 1)
        chapter_n, verse_n = int(chapter_s), int(verse_s)
        return {
            "slug": slug,
            "book": title,
            "chapter": chapter_n,
            "verse": verse_n,
            "end_chapter": chapter_n,
            "end_verse": verse_n,
            "whole_book": False,
        }
    number = int(text)
    if info["single"]:
        return {
            "slug": slug,
            "book": title,
            "chapter": 1,
            "verse": number,
            "end_chapter": 1,
            "end_verse": number,
            "whole_book": False,
        }
    return {
        "slug": slug,
        "book": title,
        "chapter": number,
        "verse": 1,
        "end_chapter": number,
        "end_verse": info["verses"][number],
        "whole_book": False,
    }


def parse_reading(label: str, catalog: dict):
    original = label
    label = label.replace("–", "-").replace("—", "-").strip()
    match = RANGE_RE.match(label)
    if not match:
        raise ValueError(label)
    start = parse_ref(match.group("start"), None, catalog)
    end_text = match.group("end")
    if not end_text:
        end = dict(start)
        if start["whole_book"]:
            end["chapter"] = start["end_chapter"]
            end["verse"] = start["end_verse"]
        passages = expand(start, end, catalog)
        return pretty_label(original, passages), passages

    end_book_match = BOOK_RE.match(end_text.strip())
    default_book = None if end_book_match and end_book_match.group("book").lower() in BOOKS else start["book"].lower()
    # A bare end number after a verse start stays in the same chapter: Matthew 11:1-15
    if (
        default_book
        and ":" not in end_text
        and ":" in match.group("start")
        and not catalog[start["slug"]]["single"]
        and end_text.strip().isdigit()
    ):
        end = {
            "slug": start["slug"],
            "book": start["book"],
            "chapter": start["chapter"],
            "verse": int(end_text),
            "end_chapter": start["chapter"],
            "end_verse": int(end_text),
            "whole_book": False,
        }
    else:
        end = parse_ref(end_text, default_book, catalog)
    # Same-chapter verse range written as 11:1-15 is already handled.
    # Cross-chapter verse range: Matthew 15:29-16:4
    if default_book and ":" in end_text and ":" in match.group("start"):
        pass
    passages = expand(start, end, catalog)
    return pretty_label(original, passages), passages


def expand(start, end, catalog):
    start_idx = CANON.index(start["slug"])
    end_idx = CANON.index(end["slug"])
    if (end_idx, end["end_chapter"], end["end_verse"]) < (start_idx, start["chapter"], start["verse"]):
        raise ValueError(f"Range ends before it starts: {start} -> {end}")
    passages = []
    for idx in range(start_idx, end_idx + 1):
        slug = CANON[idx]
        info = catalog[slug]
        first_chapter = start["chapter"] if idx == start_idx else 1
        last_chapter = end["end_chapter"] if idx == end_idx else info["chapters"]
        for chapter in range(first_chapter, last_chapter + 1):
            from_verse = start["verse"] if idx == start_idx and chapter == first_chapter else 1
            to_verse = end["end_verse"] if idx == end_idx and chapter == last_chapter else info["verses"][chapter]
            if chapter not in info["verses"]:
                raise ValueError(f"{slug} missing chapter {chapter}")
            if from_verse < 1 or to_verse > info["verses"][chapter] or from_verse > to_verse:
                raise ValueError(f"Bad verse range {slug} {chapter}:{from_verse}-{to_verse}")
            passages.append(
                {
                    "slug": slug,
                    "book": info["title"],
                    "chapter": chapter,
                    "fromVerse": from_verse,
                    "toVerse": to_verse,
                }
            )
    return passages


def pretty_label(original: str, passages: list[dict]) -> str:
    text = original.replace("-", "–")
    text = text.replace("Psalms 119:", "Psalm 119:")
    if text.startswith("Psalms ") and "–" not in text and ":" not in text:
        text = "Psalm " + text.split(" ", 1)[1]
    return text


def daterange_days():
    day = date(2027, 1, 1)
    while day.year == 2027:
        yield day
        day += timedelta(days=1)


def main():
    catalog = load_books()
    assignments = []
    covered = {slug: {chapter: set() for chapter in catalog[slug]["verses"]} for slug in catalog}
    lines = [line.strip() for line in SOURCE.read_text().splitlines() if line.strip() and not line.startswith("#")]
    used_dates = set()

    for line in lines:
        left, ot, nt = [part.strip() for part in line.split("|")]
        weekend = left.startswith("WE ")
        stamp = left[3:] if weekend else left
        month, day = map(int, stamp.split("-"))
        start = date(2027, month, day)
        end = start + timedelta(days=1) if weekend else start
        if weekend and start.weekday() != 5:
            raise SystemExit(f"{start} is marked WE but is not a Saturday")
        if not weekend and start.weekday() >= 5:
            raise SystemExit(f"{start} is a weekend date without WE")
        for current in (start, end) if weekend else (start,):
            if current in used_dates:
                raise SystemExit(f"Duplicate date {current}")
            used_dates.add(current)

        readings = []
        for kind, raw in (("ot", ot), ("nt", nt)):
            label, passages = parse_reading(raw, catalog)
            readings.append({"id": kind, "label": label, "passages": passages})
            for passage in passages:
                for verse in range(passage["fromVerse"], passage["toVerse"] + 1):
                    covered[passage["slug"]][passage["chapter"]].add(verse)

        assignments.append(
            {
                "id": start.isoformat(),
                "start": start.isoformat(),
                "end": end.isoformat(),
                "weekend": weekend,
                "readings": readings,
            }
        )

    missing_dates = [day.isoformat() for day in daterange_days() if day not in used_dates]
    extra_dates = sorted(day.isoformat() for day in used_dates if day.year != 2027)
    if missing_dates or extra_dates:
        raise SystemExit(f"Date coverage error missing={missing_dates} extra={extra_dates}")

    gaps = []
    for slug in CANON:
        info = catalog[slug]
        for chapter, last in info["verses"].items():
            have = covered[slug][chapter]
            missing = [verse for verse in range(1, last + 1) if verse not in have]
            if missing:
                gaps.append(f"{info['title']} {chapter}: missing {missing[:8]}{'…' if len(missing) > 8 else ''}")
    if gaps:
        raise SystemExit("Coverage gaps:\n" + "\n".join(gaps[:40]))

    payload = {
        "id": "tabletalk-2027",
        "year": 2027,
        "title": "Bible in a Year",
        "source": "Tabletalk Magazine",
        "assignments": assignments,
    }
    OUT.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
    print(f"Wrote {OUT} with {len(assignments)} assignments covering {len(used_dates)} days")


if __name__ == "__main__":
    main()
