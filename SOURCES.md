# Sources and rebuild inputs

Checked-in `content/` and `assets/study/` files are enough to build the site. The scripts below refresh those files from local source archives.

## Study data (`scripts/import-study.py`)

```sh
python3 -m pip install openpyxl
python3 scripts/import-study.py /path/to/sources
```

The source directory must contain:

| File | Origin |
|---|---|
| `bsb_usfm.zip` | [Berean Bible downloads](https://bereanbible.com/downloads.htm) USFM archive, used for editorial headings |
| `bsb_tables.xlsx` | Berean Bible interlinear tables, sheet `biblosinterlinear96` |
| `node_modules/strongs/hebrew/strongs-hebrew-dictionary.js` | [Open Scriptures Strong's](https://github.com/openscriptures/strongs) |
| `node_modules/strongs/greek/strongs-greek-dictionary.js` | Open Scriptures Strong's |

The importer writes `content/books/<slug>/headings.json` for multi-chapter books and gzip JSON under `assets/study/`: per-book interlinears, `lxx-<slug>.gz` where present, `dictionary.gz`, and `refs-*.gz` concordance buckets.

## Commentary (`scripts/import-commentaries.py`, `scripts/import-spurgeon.py`)

See the README section **Historic commentary sources** for the expected local filenames. To refresh the eight collections handled by `scripts/import-commentaries.py`, run:

```sh
python3 scripts/import-commentaries.py /path/to/sources
```

To rebuild Charles H. Spurgeon’s commentary (*The Treasury of David* Exposition on Psalms 1–150, *The Gospel of the Kingdom* on Matthew, and single-passage expositions from *The Metropolitan Tabernacle Pulpit*), place `TDavid.zip` (CrossWire SWORD v2.1), `tod_biblehub_raw.json`, `spurgeon_matthew.db` (theWord download 7315), and a checkout of `lyteword/chspurgeon-sermons` (CC0-1.0) in a local directory and run:

```sh
python3 scripts/import-spurgeon.py /path/to/spurgeon-sources
```

## Fonts

Self-hosted WOFF2 files live in `assets/fonts/`. Families are Cookie, Frank Ruhl Libre, Gentium Plus, Inter, JetBrains Mono, and Newsreader, all under the SIL Open Font License.

## Other checked-in sources

- English: Berean Standard Bible, King James Version, World English Bible
- Hebrew/Aramaic: Westminster Leningrad Codex
- Greek New Testament and Septuagint interlinears as described in the README
- Cross-references: Treasury of Scripture Knowledge
