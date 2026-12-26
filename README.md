# Bible Marrow

A verse-by-verse Reformed Bible study website—inspired by the expository depth of [Precept Austin](https://www.preceptaustin.org/) with a calm, modern, typography-first UI/UX—built as a static site generator in the [Blood](https://blood-lang.org/) programming language.

Starting with **The Epistle of Jude (vv. 1–25)**, complete with Koine Greek, Biblical Hebrew, and Biblical Aramaic original-language study tools.

## Features

- **Verse-by-Verse Exposition (Jude 1:1–25):** World English Bible (WEB, public domain) Scripture paired with multi-author Reformed commentary, pericope outlines, and auto-linked inline Scripture cross-references.
- **Original-Language Study Tools (Greek · Hebrew · Aramaic):**
  - Inline Koine Greek text with toggleable display.
  - Clickable Strong's pills (`G...` Greek, `H...` Hebrew, and `H...` Biblical Aramaic) that open an interactive slide-over **Lexicon Drawer** with morphology, definitions, and expository notes.
  - Dedicated **Original-Language Workbench** (`/lexicon/`) filterable by Greek, Hebrew, and Aramaic.
- **Copyright-Respectful Commentator Model:**
  - **Public Domain Reformed Commentators (Full Inline Notes):** John Calvin, 1599 Geneva Bible Study Notes, Matthew Henry, John Gill, Charles H. Spurgeon, and A. T. Robertson.
  - **Modern Reformed & Evangelical Voices (Curated External Links):** D. A. Carson (The Gospel Coalition), R. C. Sproul (Ligonier Ministries), J. Vernon McGee (Thru the Bible), and Francis A. Schaeffer (L'Abri Fellowship)—honored via clearly badged external links so the site can be freely published publicly.
- **Built in Blood (`v0.0.24`):**
  - Portable JSON content (`content/`) cleanly decoupled from Blood code (`src/`).
  - `@derive(std.Json)` deserialization and search-index generation.
  - Typed `needs { std.sys.Fs }` pipeline tested completely in-memory via `provide { std.sys.MemFs }`.
  - Custom Scripture reference parser & inline auto-linker (`src/refs.blood`).
  - Capability-scoped manifest (`caps: [.Fs, .Stdio, .Env]`).

## Project Structure

```text
biblemarrow/
├── package.blood          # Blood package manifest (pinned toolchain + caps)
├── content/               # Portable Bible & commentary data (separate from code)
│   ├── authors.json       # Public-domain commentators & curated modern resources
│   ├── lexicon.json       # Greek, Hebrew, and Aramaic lexicon entries
│   └── books/
│       └── jude.json      # Complete 25-verse Jude study
├── assets/                # Editorial CSS & progressive enhancement JS
│   ├── style.css
│   └── app.js
└── src/                   # Blood static site generator
    ├── main.blood         # CLI entry point
    ├── model.blood        # @derive(std.Json) domain types
    ├── refs.blood         # Scripture reference parser & inline auto-linker
    ├── html.blood         # Semantic HTML renderers
    └── build.blood        # SSG pipeline + MemFs integration test
```

## Quick Start

This repo uses [mise](https://mise.jdx.dev/) for task management and automatically adds `~/.blood/bin` to `PATH`.

If you don't have the [Blood](https://blood-lang.org/) toolchain installed yet:

```sh
mise run install-blood
```

Then run a local copy with live rebuild on file changes:

```sh
mise run dev
```

Open [http://localhost:8080](http://localhost:8080) (and [http://localhost:8080/jude/](http://localhost:8080/jude/)). To use a different port: `PORT=3000 mise run dev`.

### Available `mise` Tasks

| Command | Description |
|---|---|
| `mise run dev` | Build with Blood, watch `src/`, `content/`, and `assets/` for changes, and serve on `http://localhost:8080` |
| `mise run build` | Generate the static site into `dist/` (`blood run`) |
| `mise run serve` | Build once and serve `dist/` without watching |
| `mise run test` | Run Blood unit & in-memory SSG tests (`blood test`) |
| `mise run check` | Type-check and lint (`blood check && blood lint`) |
| `mise run ci` | Run `test`, `check`, and `build` |
| `mise run clean` | Remove generated `dist/` output |
| `mise run install-blood` | Install the Blood toolchain into `~/.blood` |

## Roadmap

- Add **Philemon** and **2–3 John** using the same portable JSON schema.
- Optional local Blood HTTP server (`pkg/http` + `pkg/bsqlite`) for full-text search across multiple books.
- Automated Strong's interlinear tagging per word from open-license Greek (SBLGNT / OpenGNT) and Hebrew/Aramaic (OSHB) datasets.
