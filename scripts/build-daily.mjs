import { mkdir, readFile, writeFile } from "node:fs/promises";
import { puzzle } from "../assets/daily.js";

// Cover the study-check dates and the current reading-plan year with a margin.
const startDay = Date.UTC(2026, 0, 1) / 86400000;
const endDay = Date.UTC(2030, 11, 31) / 86400000;
const books = new Map();

async function load(book) {
  if (!books.has(book)) {
    books.set(book, JSON.parse(await readFile(`dist/data/${book}-BSB.json`, "utf8")));
  }
  return books.get(book);
}

await mkdir("dist/data/daily", { recursive: true });
let written = 0;
for (let day = startDay; day <= endDay; day++) {
  const iso = new Date(day * 86400000).toISOString().slice(0, 10);
  const rounds = await puzzle(day, load);
  await writeFile(`dist/data/daily/${iso}.json`, JSON.stringify(rounds));
  written++;
}
console.log(`Wrote ${written} Daily Verse puzzles`);
