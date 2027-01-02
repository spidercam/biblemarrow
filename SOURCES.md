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

## Commentary (`scripts/import-commentaries.py`, `scripts/import-spurgeon.py`, `scripts/import-reformed.py`, `scripts/import-batch2.py`, `scripts/import-bengel.py`)

See the README section **Historic commentary sources** for the expected local filenames. To refresh the eight collections handled by `scripts/import-commentaries.py`, run:

```sh
python3 scripts/import-commentaries.py /path/to/sources
```

To rebuild Charles H. Spurgeon’s commentary (*The Treasury of David* Exposition on Psalms 1–150, *The Gospel of the Kingdom* on Matthew, and single-passage expositions from *The Metropolitan Tabernacle Pulpit*), place `TDavid.zip` (CrossWire SWORD v2.1), `tod_biblehub_raw.json`, `spurgeon_matthew.db` (theWord download 7315), and a checkout of `lyteword/chspurgeon-sermons` (CC0-1.0) in a local directory and run:

```sh
python3 scripts/import-spurgeon.py /path/to/spurgeon-sources
```

To rebuild Thomas Manton (Jude), John Lightfoot (Gospels), and Henry Alford (*The Greek Testament*), place `manton_jude.raw` (theWord download 5424), `Lightfoot.zip` (CrossWire SWORD), and `alford.raw` (theWord download 2062) in a local directory and run:

```sh
python3 scripts/import-reformed.py /path/to/reformed-sources
```

To rebuild the Calvin/Henry fixes (Jude, Philemon, 3 John) plus Robert Leighton (1 Peter), J. B. Lightfoot (Colossians & Philemon), Marvin R. Vincent (*Word Studies in the New Testament*), and Charles Bridges (1846 Proverbs), place `CalvinCommentaries.zip`, `MHC.zip`, `leighton_1peter.json`, `jb_lightfoot_col_phm.txt` (Gutenberg #50857), `vws.gz` (MySword), and `bridges_mp_pages.json` in a local directory and run:

```sh
python3 scripts/import-batch2.py /path/to/batch2-sources
```

To rebuild Johann Albrecht Bengel’s *Gnomon of the New Testament* (1860 English edition), place `bengel.raw` (theWord download 5967) in a local directory and run:

```sh
python3 scripts/import-bengel.py /path/to/reformed-sources
```

## Fonts

Self-hosted WOFF2 files live in `assets/fonts/`. Families are Cookie, Frank Ruhl Libre, Gentium Plus, Inter, JetBrains Mono, and Newsreader, all under the SIL Open Font License.

## Other checked-in sources

- English: Berean Standard Bible, King James Version, World English Bible
- Hebrew/Aramaic: Westminster Leningrad Codex
- Greek New Testament and Septuagint interlinears as described in the README
- Cross-references: Treasury of Scripture Knowledge

## Library cover artwork

The arched covers use cropped historical paintings from Wikimedia Commons and AI-generated illustrations. The links below identify the source files for each historical detail. The other covers are AI-generated. Both sizes are stored in `assets/covers/`.

| Book | Historical painting |
| --- | --- |
| Exodus | [Aivazovsky](https://commons.wikimedia.org/wiki/File:Aivazovsky_Passage_of_the_Jews_through_the_Red_Sea.jpg) |
| Deuteronomy | [Rembrandt](https://commons.wikimedia.org/wiki/File:Rembrandt_Harmensz._van_Rijn_079.jpg) |
| Judges | [Rubens](https://commons.wikimedia.org/wiki/File:Samson_and_Delilah_by_Rubens.jpg) |
| 1 Chronicles | [Honthorst](https://commons.wikimedia.org/wiki/File:Gerard_van_Honthorst_-_King_David_Playing_the_Harp_-_Google_Art_Project.jpg) |
| Ecclesiastes | [Steenwijck](https://commons.wikimedia.org/wiki/File:Harmen_Steenwijck_-_Vanitas_Still-Life_-_WGA21768.jpg) |
| Hosea | [Rembrandt](https://commons.wikimedia.org/wiki/File:Rembrandt_Harmensz._van_Rijn_-_Portret_van_een_paar_als_oudtestamentische_figuren%2C_genaamd_'Het_Joodse_bruidje'_-_Google_Art_Project.jpg) |
| Obadiah | [Thomas Cole](https://commons.wikimedia.org/wiki/File:Cole_Thomas_The_Course_of_Empire_Desolation_1836.jpg) |
| Habakkuk | [Caspar David Friedrich](https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Der_M%C3%B6nch_am_Meer_-_Google_Art_Project.jpg) |
| Zephaniah | [John Martin](https://commons.wikimedia.org/wiki/File:John_Martin_-_The_Great_Day_of_His_Wrath_-_Google_Art_Project.jpg) |
| Malachi | [Turner](https://commons.wikimedia.org/wiki/File:Joseph_Mallord_William_Turner_-_Norham_Castle%2C_Sunrise_-_WGA23182.jpg) |
| Mark | [Rembrandt](https://commons.wikimedia.org/wiki/File:Rembrandt_Christ_in_the_Storm_on_the_Lake_of_Galilee.jpg) |
| Luke | [Rembrandt](https://commons.wikimedia.org/wiki/File:Rembrandt_Harmensz_van_Rijn_-_Return_of_the_Prodigal_Son_-_Google_Art_Project.jpg) |
| 1 Corinthians | [Rottmann](https://commons.wikimedia.org/wiki/File:Carl_Anton_Joseph_Rottmann_-_Corinth_with_Akrocorinth_-_WGA20150.jpg) |
| Titus | [Claude Lorrain](https://commons.wikimedia.org/wiki/File:Claude_Lorrain_-_Seaport_with_the_Embarkation_of_Saint_Ursula.jpg) |
| 3 John | [Caravaggio](https://commons.wikimedia.org/wiki/File:1602-3_Caravaggio%2CSupper_at_Emmaus_National_Gallery%2C_London.jpg) |
