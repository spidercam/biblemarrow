"""Verify that external source links in content/authors.json are live and display expected content."""
from concurrent.futures import ThreadPoolExecutor
import html
import json
from pathlib import Path
import re
import sys
import time
import urllib.error
import urllib.request

AUTHORS_PATH = Path("content/authors.json")

# Per-author expected substrings (case-insensitive) in the fetched page text/HTML.
# Any author not listed here defaults to matching the last word of their name.
EXPECTED_CONTENT: dict[str, list[str]] = {
    "geneva": ["geneva"],
    "jfb": ["jamieson", "fausset"],
    "keil_delitzsch": ["keil", "delitzsch"],
    "carson": ["gospel coalition", "commentary"],
    "sproul": ["ligonier", "scripture"],
    "mcgee": ["radio-base-favicon", "ttb"],  # SPA shell served at ttb.org
    "schaeffer": ["l'abri"],
}

# Soft-404 / error markers in <title> that indicate a broken page even with HTTP 200.
BAD_TITLE_MARKERS = (
    "page not found",
    "404 not found",
    "not acceptable",
    "access denied",
    "just a moment",
)

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
}


def fetch_with_retries(url: str, attempts: int = 3, timeout: int = 15) -> tuple[int, str, str]:
    last_err = None
    for attempt in range(1, attempts + 1):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read(250_000)
                text = raw.decode("utf-8", errors="replace")
                return resp.status, resp.geturl(), text
        except urllib.error.HTTPError as e:
            last_err = f"HTTP {e.code}"
            if e.code < 500 and e.code != 429:
                return e.code, url, ""
        except Exception as e:
            last_err = str(e)
        if attempt < attempts:
            time.sleep(attempt * 2)
    raise RuntimeError(last_err or "request failed")


def expected_terms(author: dict) -> list[str]:
    if author["id"] in EXPECTED_CONTENT:
        return EXPECTED_CONTENT[author["id"]]
    # Default: surname (last token of name)
    return [author["name"].split()[-1].lower()]


def check_author(author: dict) -> tuple[str, bool, str]:
    aid = author["id"]
    url = author["url"]
    try:
        status, final_url, body = fetch_with_retries(url)
    except Exception as e:
        return aid, False, f"{url} -> ERROR: {e}"

    if status != 200:
        return aid, False, f"{url} -> HTTP {status}"

    m = re.search(r"<title[^>]*>(.*?)</title>", body, re.I | re.S)
    title = html.unescape(re.sub(r"\s+", " ", m.group(1)).strip()) if m else ""
    title_l = title.lower()

    for bad in BAD_TITLE_MARKERS:
        if bad in title_l:
            return aid, False, f"{url} -> suspicious title {title!r}"

    haystack = html.unescape(body).lower()
    terms = expected_terms(author)
    if not any(term in haystack for term in terms):
        return aid, False, (
            f"{url} -> content mismatch (none of {terms!r} found; title={title!r}, final={final_url})"
        )

    redirect_note = f" (redirected -> {final_url})" if final_url.rstrip("/") != url.rstrip("/") else ""
    return aid, True, f"ok: {url}{redirect_note}"


def main() -> int:
    authors = json.loads(AUTHORS_PATH.read_text(encoding="utf-8"))
    with ThreadPoolExecutor(max_workers=8) as ex:
        results = list(ex.map(check_author, authors))

    failures = []
    for aid, ok, msg in results:
        prefix = "PASS" if ok else "FAIL"
        print(f"[{prefix}] {aid}: {msg}")
        if not ok:
            failures.append((aid, msg))

    print(f"\nChecked {len(results)} author links: {len(results) - len(failures)} passed, {len(failures)} failed.")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
