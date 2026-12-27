import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

// Use the reader's actual alias table and parser for editorial references.
globalThis.window = {};
await import("../assets/search.js");
const { bookAliases, parsePassageQuery } = window.Marrow;
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const authors = new Map();
for (const author of read("content/authors.json")) {
  const { id, name, work, license, url } = author;
  assert(
    id && !authors.has(id) && name.trim() && work.trim(),
    `Invalid or duplicate author: ${id}`,
  );
  assert(
    ["public_domain", "external_link"].includes(license),
    `${id}: missing license`,
  );
  assert.equal(new URL(url).protocol, "https:", id);
  authors.set(id, author);
}

// These editions retain KJV numbering where a verse has no separate text.
const omitted = {
  bsb: new Set([
    "matthew 17:21",
    "matthew 18:11",
    "matthew 23:14",
    "mark 7:16",
    "mark 9:44",
    "mark 9:46",
    "mark 11:26",
    "mark 15:28",
    "luke 17:36",
    "luke 23:17",
    "john 5:4",
    "acts 8:37",
    "acts 15:34",
    "acts 24:7",
    "acts 28:29",
    "romans 16:24",
  ]),
  text: new Set(["acts 8:37", "acts 15:34", "acts 24:7", "luke 17:36"]),
};
const catalog = [];
const addresses = new Map();
const links = new Map();
let notes = 0;
let chapters = 0;
let verses = 0;
for (const slug of readdirSync("content/books").sort()) {
  const dir = "content/books/" + slug;
  if (!existsSync(dir + "/book.json")) continue;
  const book = read(dir + "/book.json");
  assert.equal(book.slug, slug);
  const name = book.short_title.toLowerCase();
  assert(name && !addresses.has(name), `Duplicate book: ${slug}`);
  catalog.push({ title: name, url: slug + "/" });
  const refs = new Set();
  addresses.set(name, refs);
  let chapter = 0,
    verse = 0;
  for (const row of book.verses) {
    const number = row.chapter ?? 1;
    if (chapter !== number) {
      assert.equal(number, chapter + 1, slug + " chapter sequence");
      chapter++;
      verse = 0;
    }
    const ref = chapter + ":" + row.verse;
    const where = slug + " " + ref;
    assert.equal(row.verse, ++verse, where);
    assert(row.kjv.trim(), where + " missing KJV text");
    for (const [key, exceptions] of Object.entries(omitted)) {
      assert.equal(
        row[key].trim() === "",
        exceptions.has(where),
        where + " " + key,
      );
    }
    refs.add(ref);
    for (const link of row.cross_refs) links.set(link, where);
  }
  assert.equal(chapter, book.chapters, slug);
  assert.equal(refs.size, book.verse_count, slug);
  verses += refs.size;
  chapters += chapter;
  const headings = dir + "/headings.json";
  for (const h of [
    ...book.outline,
    ...(existsSync(headings) ? read(headings) : []),
  ]) {
    const ref = (h.chapter ?? 1) + ":" + h.start;
    assert(
      h.title.trim() && refs.has(ref),
      `${slug}: invalid heading at ${ref}`,
    );
  }
  for (const r of book.book_modern_resources ?? []) {
    assert(
      authors.has(r.author_id) && r.title.trim(),
      slug + " resource " + r.author_id,
    );
    assert.equal(new URL(r.url).protocol, "https:", slug);
  }
  const seen = new Set();
  for (const section of readFileSync(dir + "/commentary.md", "utf8")
    .split(/^## /m)
    .slice(1)) {
    const header = section.split("\n", 1)[0].trim();
    const match = /^(?:(\d+):|v)(\d+) :: ([\w-]+)$/.exec(header);
    const where = slug + " " + header;
    assert(match && section.slice(header.length).trim(), where);
    const [, ch, v, author] = match;
    const ref = (ch ?? "1") + ":" + v;
    assert(refs.has(ref) && (ch || chapter === 1), where);
    assert.equal(authors.get(author)?.license, "public_domain", where);
    assert(!seen.has(ref + ":" + author), "Duplicate commentary: " + where);
    seen.add(ref + ":" + author);
  }
  assert(seen.size, slug + " has no commentary");
  notes += seen.size;
}
assert.deepEqual([catalog.length, chapters, verses], [66, 1189, 31102]);
const aliases = bookAliases(catalog);
assert.equal(parsePassageQuery("jude 3", aliases)?.start, 3);
assert.deepEqual(parsePassageQuery("1 cor 13:4-7", aliases), {
  book: "1 corinthians",
  chapter: 13,
  start: 4,
  end: 7,
});
const broken = [];
for (const [link, source] of links) {
  const target = parsePassageQuery(link.toLowerCase(), aliases);
  if (
    !target ||
    !addresses.get(target.book)?.has(target.chapter + ":" + target.start)
  )
    broken.push(source + " → " + link);
}
assert(
  !broken.length,
  `${broken.length} unresolved targets: ${broken.slice(0, 10).join(", ")}`,
);
console.log(
  `${verses} verses, ${links.size} cross-reference targets, ${notes} commentaries and ${authors.size} authors verified`,
);
