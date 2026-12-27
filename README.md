# Bible Marrow

**Live Site:** https://www.biblemarrow.org

A verse-by-verse Reformed Bible study website with a calm, modern, typography-first UI/UX—built in the [Blood](https://blood-lang.org/) programming language.

The library covers all 66 books of the Protestant Bible. Choose a testament and book, or search for a passage such as `Gen 1:1`, `Psalm 23`, `Song of Songs 2:1`, or `Obad 15`. Multi-chapter books use `/<book>/<chapter>/#v<number>`. Single-chapter books use `/<book>/#v<number>`.

## Old Testament sources

The 39 Old Testament books contain 929 chapters and 23,145 verses. The reader follows English verse numbering. Hebrew and Aramaic text comes from the [Westminster Leningrad Codex](https://github.com/scrollmapper/bible_databases/blob/master/formats/json/WLC.json), aligned using [SIL’s English versification](https://github.com/sillsdev/libpalaso/blob/master/SIL.Scripture/Resources/eng.vrs.txt). Psalm headings appear with the first verse. Nehemiah 7:68 has no separate verse in this edition. The Original Text tab shows right-to-left text and links to selected entries in the local lexicon.

The Old Testament uses the same commentary collections as the New Testament. John Gill, the Geneva Bible notes, Matthew Henry and John Calvin are indexed at the verse where each note starts. Some notes discuss a passage. Verses without a dedicated note link to nearby commentary where available. Cross-reference chips draw on the [Treasury of Scripture Knowledge](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=TSK).

## Historic commentary sources

The checked-in Markdown includes verse and passage notes. The build needs no downloads. To refresh the eight collections below, run `python3 scripts/import-commentaries.py /path/to/sources` from the repository root. Save the source files under the indicated names in that directory. The importer checks the entry counts before replacing these authors’ notes and keeps all other authors.

- [MySword](https://mysword.info/download-mysword/commentaries) provides Matthew Poole, Albert Barnes and Adam Clarke. Save the compressed commentary modules as `poole.gz`, `barnes.gz` and `clarke.gz`. The Poole and Barnes collections include work by other contributors.
- [John Wesley’s Notes](https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=Wesley) uses CrossWire’s [SWORD archive](https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/Wesley.zip) (`Wesley.zip`, version 2.0). Shared passages appear at their first verse.
- TheWord modules supply [John Trapp](https://www.theword-commentary-modules.com/john-trapp-complete-commentary/) (`trapp.db`, all books except Jude), [Robert Haldane on Romans](https://www.theword-commentary-modules.com/haldane-commentary-on-romans/) (`haldane.db`), [Charles Hodge on Romans, 1 Corinthians and Ephesians](https://www.theword-commentary-modules.com/hodge-commentary-on-on-romans-ephesians-and-first-corinthians/) (`hodge.db`) and [Hodge on 2 Corinthians](https://www.theword-commentary-modules.com/hodge-charles-commentary-on-second-corinthians/) (`hodge2.db`). Save the SQLite modules from downloads 5495, 4904, 4953 and 4957 respectively. Hodge’s 2 Corinthians chapters appear at verse 1.
- [Grace Gems](https://www.gracegems.org/19/literature.htm) provides J. C. Ryle’s Gospel expositions. Save the chapter pages from [Matthew](https://www.gracegems.org/Ryle/Matthew.htm), [Mark](https://www.gracegems.org/Ryle/Mark.htm), [Luke](https://www.gracegems.org/Ryle/Luke.htm) and [John](https://www.gracegems.org/Ryle/John.htm) as `m01`–`m28`, `mark01`–`mark16`, `l01`–`l24` and `j01`–`j21` (remove the `.htm` suffix). Only the exposition is indexed.

## English translations

Choose BSB, KJV, or WEB in the library or above a passage. The reader remembers the choice locally. Shared links such as [Jude 5 in the BSB](https://www.biblemarrow.org/jude/?version=BSB#v5) open in the specified translation. The default is BSB. Notes and original-language tools are shared across translations. External Bible Gateway references use WEB.

Each verse stores three required fields, keyed by book and verse number.

- `text` holds the [World English Bible](https://ebible.org/Scriptures/eng-web_vpl.zip) from eBible.org.
- `bsb` holds the [Berean Standard Bible](https://bereanbible.com/bsb.txt), [dedicated to the public domain](https://berean.bible/terms.htm).
- `kjv` holds the [King James Version](https://ebible.org/Scriptures/eng-kjv_vpl.zip) from eBible.org. Supplied words are retained without the source’s editorial brackets. The KJV is public domain in the US. [UK Crown rights apply](https://ebible.org/details.php?id=eng-kjv).

## Features

- **Multi-Book Discovery (`content/books/`):** Automatically discovers every book under `content/books/<slug>/` (`book.json` + `commentary.md`), generates each book's page, and cross-links Scripture citations locally between books (e.g., `Jude 1:24` and `Phlm 1:18`).
- **Markdown Commentary Authoring:** Write verse-by-verse exposition in clean `commentary.md` files (`## v18 :: spurgeon`) supporting paragraphs, blockquotes, lists, bold/italic/code, and auto-linked Scripture references.
- **Word-by-Word Interactive Greek Interlinear:** Stacked Koine Greek tokens (`surface`, `gloss`, `morph`) that open the slide-over **Original-Language Lexicon Drawer** on click, alongside clickable Greek (`G...`), Hebrew (`H...`), and Biblical Aramaic (`H...`) Strong's pills.
- **Reading and study**
  - Continuous chapter reading with inline verse numbers; select any verse to open the slide-over Verse Study drawer with Greek, interlinear, word studies, cross-references, and commentary.
  - Press `/` to search verses, commentary, or words. Use the arrow keys and Enter to open a result.
  - **Study settings** lets you toggle individual study tools (Greek text, interlinear, word studies, and cross-references) inside the drawer.
  - Piccalilli `.flow` vertical rhythm, fluid `clamp()` type scale, `Newsreader` + `Gentium Plus` (Greek) + `Frank Ruhl Libre` (Hebrew/Aramaic) + `Inter` + `JetBrains Mono`.
  - Reading progress bar, sidebar outline & verse-grid scrollspy, `j` / `k` keyboard navigation, per-verse **Copy** & **Link** buttons, light/dark themes, and print-friendly study-sheet CSS.
- **Copyright-Respectful Commentator Model:**
  - **Historic Protestant commentary** includes 20 public-domain collections searchable by author.
  - **Modern Reformed & Evangelical Voices (Curated External Links):** D. A. Carson, R. C. Sproul, J. Vernon McGee, and Francis A. Schaeffer.
- **Dual Mode in Blood (`v0.0.24`):**
  - **Static Site Generator (`blood run`):** Zero-ops static HTML/CSS/JS output in `dist/` (auto-deployed via `.github/workflows/deploy.yml`).
  - **Native Blood HTTP + SQLite Server (`mise run server`):** Powered by Blood's first-party `pkg/http` and `pkg/bsqlite`, indexing every verse, commentary, and lexicon entry into `dist/data/search.db` and exposing `/api/search?q=...`.

## Quick Start

This repo uses [mise](https://mise.jdx.dev/) for task management and automatically adds `~/.blood/bin` to `PATH`.

```sh
# Install Blood toolchain if needed
mise run install-blood

# Local dev server with automatic rebuild on file edits
mise run dev

# Or run the native Blood HTTP + bsqlite search server
mise run server
```

Open [http://localhost:8080](http://localhost:8080), [http://localhost:8080/jude/](http://localhost:8080/jude/), or [http://localhost:8080/philemon/](http://localhost:8080/philemon/). Override the port with `PORT=3000 mise run dev`.

### Available `mise` Tasks

| Command | Description |
|---|---|
| `mise run dev` | Build with Blood, watch `src/`, `content/`, and `assets/`, and serve on `http://localhost:8080` |
| `mise run server` | Run native Blood `pkg/http` + `pkg/bsqlite` server with `/api/search?q=...` |
| `mise run build` | Generate the static site into `dist/` (`blood run`) |
| `mise run serve` | Build once and serve `dist/` without watching |
| `mise run test` | Run all Blood unit, Markdown, `MemFs` SSG, and `bsqlite` tests |
| `mise run check` | Type-check and lint (`blood check && blood lint`) |
| `mise run ci` | Run `test`, `check`, and `build` |
| `mise run clean` | Remove generated `dist/` output |
| `mise run install-blood` | Install the Blood toolchain into `~/.blood` |
