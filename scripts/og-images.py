#!/usr/bin/env python3
"""Write unique Open Graph cards and point each HTML page at its card."""

from __future__ import annotations

import html
import os
import re
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
OG_DIR = DIST / "og"
ORIGIN = "https://www.biblemarrow.org"
W, H = 1200, 630


def font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    for candidate in (
        "/System/Library/Fonts/Supplemental/Georgia.ttf",
        "/Library/Fonts/Georgia.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf",
    ):
        if Path(candidate).exists():
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def wrap(draw: ImageDraw.ImageDraw, text: str, face: ImageFont.ImageFont, width: int) -> list[str]:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        trial = word if not current else f"{current} {word}"
        if draw.textlength(trial, font=face) <= width:
            current = trial
        else:
            if current:
                lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines[:4]


def card(title: str, subtitle: str, dest: Path) -> None:
    img = Image.new("RGB", (W, H), "#f6efe4")
    draw = ImageDraw.Draw(img)
    draw.rectangle((0, 0, 28, H), fill="#9e1e2f")
    draw.rectangle((0, H - 18, W, H), fill="#9e1e2f")
    title_font = font(64)
    sub_font = font(32)
    brand_font = font(28)
    y = 150
    for line in wrap(draw, title, title_font, 1040):
        draw.text((80, y), line, fill="#2b2118", font=title_font)
        y += 78
    y += 12
    for line in wrap(draw, subtitle, sub_font, 1040)[:2]:
        draw.text((80, y), line, fill="#6a5646", font=sub_font)
        y += 42
    draw.text((80, 540), "Bible Marrow", fill="#9e1e2f", font=brand_font)
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "PNG", optimize=True)


def page_meta(path: Path) -> tuple[str, str]:
    text = path.read_text(encoding="utf-8")
    title = re.search(r"<title>(.*?)</title>", text, re.S)
    desc = re.search(r'<meta name="description" content="(.*?)"', text)
    raw_title = html.unescape(title.group(1) if title else "Bible Marrow")
    raw_desc = html.unescape(desc.group(1) if desc else "Verse-by-verse Bible commentary")
    return raw_title.replace(" — Bible Marrow", "").replace(" · Bible Marrow", ""), raw_desc


def og_name(rel: str) -> str:
    if rel == "index.html":
        return "home.png"
    return rel.replace("/index.html", "").replace("/", "-") + ".png"


def rewrite(path: Path, image_url: str) -> None:
    text = path.read_text(encoding="utf-8")
    text = re.sub(
        r'(<meta property="og:image" content=")[^"]+(">)',
        rf"\1{image_url}\2",
        text,
        count=1,
    )
    text = re.sub(
        r'(<meta name="twitter:image" content=")[^"]+(">)',
        rf"\1{image_url}\2",
        text,
        count=1,
    )
    path.write_text(text, encoding="utf-8")


def write_card(job: tuple[str, str, str]) -> None:
    title, desc, dest = job
    card(title, desc, Path(dest))


def main() -> None:
    pages = [DIST / "index.html"]
    pages += sorted(DIST.glob("*/index.html"))
    pages += sorted(DIST.glob("*/*/index.html"))
    cards: dict[str, tuple[str, str, str]] = {}
    rewrites: list[tuple[Path, str]] = []
    for page in pages:
        if not page.exists() or page.name != "index.html":
            continue
        rel = str(page.relative_to(DIST))
        # Keep chapter cards on the book image to limit export size.
        parts = Path(rel).parts
        if len(parts) == 3 and parts[1].isdigit():
            book_rel = f"{parts[0]}/index.html"
            image_name = og_name(book_rel)
            image_path = OG_DIR / image_name
            if str(image_path) not in cards and (DIST / book_rel).exists():
                title, desc = page_meta(DIST / book_rel)
                cards[str(image_path)] = (title, desc, str(image_path))
            rewrites.append((page, f"{ORIGIN}/og/{image_name}"))
            continue
        title, desc = page_meta(page)
        image_name = og_name(rel)
        image_path = OG_DIR / image_name
        cards[str(image_path)] = (title, desc, str(image_path))
        rewrites.append((page, f"{ORIGIN}/og/{image_name}"))
    OG_DIR.mkdir(parents=True, exist_ok=True)
    workers = min(4, os.cpu_count() or 1)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        list(pool.map(write_card, cards.values()))
    for page, image_url in rewrites:
        rewrite(page, image_url)
    print(f"Wrote Open Graph cards for {len(pages)} pages")


if __name__ == "__main__":
    main()
