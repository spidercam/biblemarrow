# Bible Marrow

**Live Site:** [biblemarrow.org](https://www.biblemarrow.org) · [John](https://www.biblemarrow.org/john/) · [Grace](https://www.biblemarrow.org/topics/grace/) · [Matthew Henry](https://www.biblemarrow.org/authors/matthew-henry/) · [Strong’s G3056](https://www.biblemarrow.org/lexicon/G3056/)

A verse-by-verse Reformed Bible study platform covering all **66 books** of the Protestant Bible (**1,189 chapters**, **31,102 verses**) with a calm, typography-first reading and study experience—built in the [Blood](https://blood-lang.org/) programming language.

## Highlights

- **Complete 66-Book Library:** Browse by testament and book, or jump directly to any passage via search (e.g., `Gen 1:1`, `Psalm 23`, `Song of Songs 2:1`, `Obad 15`). Multi-chapter books live at `/<book>/<chapter>/#v<number>` and single-chapter books at `/<book>/#v<number>`.
- **Three English Translations + Diff:** Switch seamlessly between **BSB** (default), **KJV**, and **WEB** in the library or above any passage, compare translations side-by-side, and share translation-specific links such as [Jude 5 in the BSB](https://www.biblemarrow.org/jude/?version=BSB#v5).
- **Original-Language Interlinears & Lexicon:**
  - **Old Testament:** Right-to-left Hebrew and Biblical Aramaic (Westminster Leningrad Codex) plus **Greek Septuagint (LXX)** interlinears across all 39 OT books.
  - **New Testament:** Word-by-word Koine Greek interlinear with glosses, morphological parsing, and interactive original-to-English word highlighting.
  - **Strong's Dictionary & Concordance:** 14,197 Hebrew (`H...`), Aramaic (`H...`), and Greek (`G...`) entries with grammar details and concordance references grouped by book. Verse Study also highlights 50 featured lexicon notes with longer expository comments.
- **28 Historic Public-Domain Commentaries + Curated Modern Voices:**
  - **Public-domain collections (full text, searchable by author):** John Calvin, Martin Luther, Geneva Bible Notes, John Flavel, Matthew Henry, William Burkitt, John Gill, Charles H. Spurgeon, Alexander Maclaren, Jamieson, Fausset & Brown, Keil & Delitzsch, A. T. Robertson, John Trapp, Matthew Poole, John Wesley, Adam Clarke, Robert Haldane, Charles Hodge, Albert Barnes, J. C. Ryle, Thomas Manton, John Lightfoot, Henry Alford, Robert Leighton, J. B. Lightfoot, Marvin R. Vincent, Johann Albrecht Bengel, and Charles Bridges.
  - **Curated external links (copyright-respectful):** D. A. Carson, R. C. Sproul, J. Vernon McGee, and Francis A. Schaeffer, checked weekly via GitHub Actions.
- **Calm, Focused Reading & Study UX:**
  - Continuous chapter reading with editorial passage headings, inline verse numbers, and an inline **Verse Study** workspace (original text, interlinear, word studies, translation comparison, Treasury of Scripture Knowledge cross-references, and an author selector).
  - Keyboard-friendly navigation: `/` to search verses, commentary, or lexicon entries; `j` / `k` to step between verses; arrow keys and `Enter` in search results.
  - Study settings to toggle individual tools, light/dark themes, reading progress bar, sidebar outline & verse-grid scrollspy, per-verse **Copy** & **Link** buttons, offline caching via service worker (`sw.js`), and print-friendly study-sheet CSS.
  - Typography built on fluid `clamp()` sizing with self-hosted `Newsreader`, `Gentium Plus` (Greek), `Frank Ruhl Libre` (Hebrew/Aramaic), `Inter`, and `JetBrains Mono`.
- **Dual Mode in Blood (`v0.0.30`):**
  - **Static Site Generator (`blood run --release`):** Generates a zero-ops static site in `dist/`, verified in parallel by Blood (`src/check_export.blood`, `src/check_content.blood`) and deployed via `.github/workflows/deploy.yml`.
  - **Native Blood HTTP + SQLite Server (`mise run server` / `mise run dev`):** Powered by Blood's first-party `http`, `bsqlite`, `fuzzy`, `cache`, and `watch`, indexing verses, commentary, and lexicon entries into `.biblemarrow-search.db` and exposing `/api/search?q=...` with an LRU query cache and fuzzy fallback.

## Study tools

- Select a verse to open Study directly below it. Select it again to close. **Expand** opens a larger workspace and **Esc** returns to the chapter. Keys **1–4** switch between commentary, comparison, original languages and cross-references. The active tool follows you between verses.
- Blood embeds introductions, reading times and translation word matches in chapter HTML. Commentary bodies load from one compressed file per chapter when you open Commentary or search chapter text. Visited files can be cached offline. Direct commentary links select the cited author.

- Read **Bible in a Year at `/plan/`** with the 2027 Tabletalk plan. Each weekday has an Old Testament and New Testament reading; weekends share one catch-up assignment. Check off each passage as you finish it, move through the calendar, and keep progress in this browser. Create a private sync code on that page to share the same checkmarks across devices without an account.
- Play **Daily Verse at `/daily/`** to fill in one missing word in each of five BSB passages. Everyone gets the same five rounds for their local date. Hints remove one option and halve the points for a correct answer. Finish all five to extend your streak, copy a spoiler-free score, or open each passage in context. Scores and progress stay in this browser.

- Use **View all results** or `/search/` for shareable searches grouped by testament and book. Quotation marks match phrases. Whole words excludes partial matches. Searching every historic commentary can transfer a large amount of data, so choose a book first on a limited connection.
- Open **Introduction** on any chapter, browse `/topics/`, or compare references and translations at `/compare/`. See `/about/` for the editorial approach.
- Press **F** to read without controls or verse numbers, **Esc** to exit, and **?** for shortcuts. Appearance controls editorial headings. Reading times assume 220 words per minute.
- Use **My study** for daily plans, notes and recent sessions. Continue reading restores the study panel from local browser history. Favorite commentators appear first. Verse Study includes Markdown copying and a link to draft a correction on GitHub.
- Download individual books or a whole translation at `/offline/` over HTTPS or localhost. Return to that page to read or remove downloaded Scripture. Browser storage can be cleared or evicted. Commentary and language tools are outside these downloads.

## Quick Start

This repository uses [mise](https://mise.jdx.dev/) for task management and automatically adds `~/.blood/bin` to `PATH`.

```sh
# Install the Blood toolchain if needed
mise run install-blood

# Local dev server with automatic rebuild on file edits
mise run dev

# Or run the native Blood HTTP + bsqlite search server
mise run server
```

Open [http://localhost:4301](http://localhost:4301), [http://localhost:4301/genesis/1/](http://localhost:4301/genesis/1/), [http://localhost:4301/john/3/](http://localhost:4301/john/3/), or [http://localhost:4301/jude/](http://localhost:4301/jude/). Override the port with `PORT=3000 mise run dev`.

### Available `mise` Tasks

| Command | Description |
|---|---|
| `mise run dev` | Build with Blood, watch `src/`, `content/`, and `assets/`, and serve on `http://localhost:4301` |
| `mise run server` | Run native Blood `pkg/http` + `pkg/bsqlite` server with `/api/search?q=...` |
| `mise run build` | Generate the static site into `dist/` (`blood run --release`) |
| `mise run serve` | Build once and serve `dist/` without watching |
| `mise run test` | Run all Blood unit, Markdown, `MemFs` SSG, and `bsqlite` tests |
| `mise run check` | Type-check and lint (`blood check && blood lint`) |
| `mise run check-links` | Verify external commentator links are live and serve expected content |
| `mise run ci` | Run Blood `test`, `check`, `lint`, JS lint, and `build` |
| `mise run verify` | Run lint, content checks, `ci`, export checks, and Playwright site/study checks |
| `mise run clean` | Remove generated `dist/` output |
| `mise run install-blood` | Install the pinned Blood 0.0.30 toolchain into `~/.blood` after verifying the release checksum |

## Project Structure

```text
src/                 Blood source (SSG, HTML templates, Markdown parser, Scripture refs, SQLite + fuzzy search,
                     HTTP server, native `watch` dev server, parallel export/content/link checkers, `verify` property tests)
content/
  introductions.json Book introductions and key passages rendered at build time
  authors.json       Metadata for all 28 public-domain commentators and 4 external resources
  lexicon.json       Featured lexicon entries
  plan-2027.json     Tabletalk 2027 Bible in a Year assignments
  books/<slug>/      Per-book data (book.json, headings.json, commentary.md) discovered automatically
assets/
  app.js, reader.js, search.js, resources.js, daily.js, plan.js, study-panel.js, sw.js, style.css
  study/             Compressed Strong's dictionary, concordance buckets, and Hebrew/Greek/LXX interlinears
scripts/
  check-study.mjs         Playwright end-to-end study tools & offline reading check
  import-batch2.py        Refresh Calvin/Henry fixes plus Leighton, J. B. Lightfoot, Vincent, and Bridges
  import-bengel.py        Refresh Bengel's Gnomon of the New Testament commentary Markdown
  import-commentaries.py  Refresh historic public-domain commentary Markdown from source archives
  import-reformed.py      Refresh Manton, Lightfoot, and Alford commentary Markdown
  import-spurgeon.py      Refresh Charles H. Spurgeon commentary Markdown from public-domain sources
  import-study.py         Rebuild checked-in headings, Strong's dictionary, concordance, and interlinears
  pages-checks.sh         Parallel CI check runner
.github/workflows/
  deploy.yml              Build, verify, and deploy the Worker, sync API, and static site (`cf build` then `cf deploy --prebuilt`)
  check-links.yml         Weekly external link verification
```

## Sources & Attribution

All text, commentary, and study data needed for builds are checked into the repository; running `mise run build` requires no network downloads. Rebuild inputs for the import scripts are listed in [SOURCES.md](SOURCES.md). Site editorial material is licensed under [CC BY-NC-SA 4.0](LICENSE).

### English translations

Each verse stores three required fields, keyed by book and verse number. Notes and original-language tools are shared across translations; external Bible Gateway references use WEB.

- `bsb` — [Berean Standard Bible](https://bereanbible.com/bsb.txt), [dedicated to the public domain](https://berean.bible/terms.htm).
- `kjv` — [King James Version](https://ebible.org/Scriptures/eng-kjv_vpl.zip) from eBible.org. Supplied words are retained without editorial brackets. Public domain in the US; [UK Crown rights apply](https://ebible.org/details.php?id=eng-kjv).
- `text` — [World English Bible](https://ebible.org/Scriptures/eng-web_vpl.zip) from eBible.org.

### Old Testament & original-language sources

The 39 Old Testament books contain 929 chapters and 23,145 verses, following English verse numbering. Hebrew and Aramaic text comes from the [Westminster Leningrad Codex](https://github.com/scrollmapper/bible_databases/blob/master/formats/json/WLC.json), aligned using [SIL’s English versification](https://github.com/sillsdev/libpalaso/blob/master/SIL.Scripture/Resources/eng.vrs.txt). Psalm headings appear with the first verse, and Nehemiah 7:68 has no separate verse in this edition.

Old Testament books also include Greek Septuagint (LXX) interlinear data alongside Hebrew/Aramaic word studies. Cross-reference chips draw on the [Treasury of Scripture Knowledge](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=TSK).

### Historic commentary sources

Verse-by-verse exposition lives in `content/books/<slug>/commentary.md` using `## <chapter>:<verse> :: <author>` headings (`## v<num> :: <author>` for single-chapter books). Search indexes each note at its starting verse. When no note starts at the selected verse, Verse Study shows passage commentary with the source range and original citation. Matthew Henry’s sections run to the next entry in the chapter or chapter end. Explicit ranges in `passageNotes` in `assets/app.js` cover additional notes by John Gill and Matthew Poole, including the genealogy in Luke 3 where Henry’s last note concerns the baptism.

To refresh the eight imported collections below, save the source files in a local directory under the indicated names and run `python3 scripts/import-commentaries.py /path/to/sources` from the repository root. The importer validates entry counts before replacing those authors’ notes and preserves all other authors.

- [MySword](https://mysword.info/download-mysword/commentaries) provides Matthew Poole, Albert Barnes, and Adam Clarke. Save the compressed commentary modules as `poole.gz`, `barnes.gz`, and `clarke.gz`. The Poole and Barnes collections include work by other contributors.
- [John Wesley’s Notes](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=Wesley) uses CrossWire’s [SWORD archive](https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/Wesley.zip) (`Wesley.zip`, version 2.0). Shared passages appear at their first verse.
- TheWord modules supply [John Trapp](https://www.theword-commentary-modules.com/john-trapp-complete-commentary/) (`trapp.db`, all books except Jude), [Robert Haldane on Romans](https://www.theword-commentary-modules.com/haldane-commentary-on-romans/) (`haldane.db`), [Charles Hodge on Romans, 1 Corinthians and Ephesians](https://www.theword-commentary-modules.com/hodge-commentary-on-on-romans-ephesians-and-first-corinthians/) (`hodge.db`), and [Hodge on 2 Corinthians](https://www.theword-commentary-modules.com/hodge-charles-commentary-on-second-corinthians/) (`hodge2.db`). Save the SQLite modules from downloads 5495, 4904, 4953, and 4957 respectively. Hodge’s 2 Corinthians chapters appear at verse 1.
- [Grace Gems](https://www.gracegems.org/19/literature.htm) provides J. C. Ryle’s Gospel expositions. Save the chapter pages from [Matthew](https://www.gracegems.org/Ryle/Matthew.htm), [Mark](https://www.gracegems.org/Ryle/Mark.htm), [Luke](https://www.gracegems.org/Ryle/Luke.htm), and [John](https://www.gracegems.org/Ryle/John.htm) as `m01`–`m28`, `mark01`–`mark16`, `l01`–`l24`, and `j01`–`j21` (without the `.htm` suffix). Only the exposition is indexed.
- Charles H. Spurgeon’s commentary (`scripts/import-spurgeon.py`) draws on CrossWire’s [TDavid](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=TDavid) v2.1 (`TDavid.zip`, Exposition only on Psalms 1–150, supplemented for the 29 verses omitted by `archive.spurgeon.org`), theWord’s [Spurgeon Matthew Commentary](https://www.theword-commentary-modules.com/spurgeon-matthew-commentary/) (`spurgeon_matthew.db`, download 7315, *The Gospel of the Kingdom*, 1893), and the CC0-1.0 [Metropolitan Tabernacle Pulpit](https://github.com/lyteword/chspurgeon-sermons) single-passage expositions across 51 additional books.
- Three additional Reformed and Protestant collections (`scripts/import-reformed.py`) draw on theWord modules for [Thomas Manton on Jude](https://www.theword-commentary-modules.com/manton-thomas-exposition-on-jude/) (`manton_jude.raw`, download 5424) and [Henry Alford’s *The Greek Testament*](https://www.theword-commentary-modules.com/alford-greek-new-testament-commentary/) (`alford.raw`, download 2062), plus CrossWire’s [John Lightfoot](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=Lightfoot) SWORD archive (`Lightfoot.zip`).
- Additional New Testament and Proverbs collections plus Calvin/Henry fixes (`scripts/import-batch2.py`, `scripts/import-bengel.py`) draw on CrossWire’s [CalvinCommentaries](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=CalvinCommentaries) and [MHC](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=MHC) archives, the keyed 1693–1694 EEBO-TCP text of [Robert Leighton on 1 Peter](https://whcjb.github.io/leighton/1peter/en/), Project Gutenberg [#50857](https://www.gutenberg.org/ebooks/50857) for J. B. Lightfoot on Colossians and Philemon, [MySword VWS](https://mysword.info/download-mysword/commentaries) (`vws.gz`) for Marvin R. Vincent’s *Word Studies in the New Testament*, theWord download 5967 for [Johann Albrecht Bengel’s *Gnomon of the New Testament*](https://www.theword-commentary-modules.com/bengel-john-gnomon-of-the-nt-commentary-dictionary-5-vols/) (1860 English edition), and the unmodernized 1846 text of [Charles Bridges on Proverbs](https://morningproverb.com/commentary/charles-bridges/proverbs/1).

## Local verification

Run Blood checks, build the site and validate the export with `mise run verify`. Install Blood first. Install Node 24, run `npm ci`, then `npx playwright install chromium`.

### Performance and accessibility

Run `mise run test:site` after building to check the current export at 390 and 1440 pixels. Playwright checks rendering, keyboard focus on interactive pages, horizontal overflow, images and axe WCAG A/AA rules. Automated checks cover the configured routes only.

[Site budgets](.github/site-budget.json) limit the export size and each route's initial local assets. Sizes use KiB, with gzip estimates for text, combined JavaScript and CSS totals, and the largest individual image and font. The load timer measures local navigation through font and content readiness. CI also times the production build and saves measurements in the run summary. Review the failing route and asset changes before adjusting a limit.

### Editorial checks

Run `mise run check:content` to check the source books in Blood without a build. It checks chapter and verse order, the known BSB and WEB omissions, heading targets, commentary attribution and license, resource URLs and Scripture cross-references using `src/refs.blood`. A broken reference reports its source and target. The full `mise run verify` also compares every exported translation search row against the source verse.
