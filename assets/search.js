// Searches use the same exported data on Pages and the local server.
window.Marrow = (() => {
  const root = window.BIBLEMARROW_ROOT;
  const cache = new Map();
  const CORE_CACHE_KEYS = new Set(["search-index.json", "authors.json", "lexicon.json"]);
  const MAX_DATA_CACHE = 48;
  function data(file) {
    if (!cache.has(file)) {
      const request = fetch(root + "data/" + file)
        .then(async (response) => {
          if (!response.ok) throw Error(file);
          if (!file.endsWith(".gz")) return response.json();
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (bytes[0] !== 31) return JSON.parse(new TextDecoder().decode(bytes));
          if (typeof DecompressionStream === "undefined") {
            throw new Error("This browser does not support DecompressionStream for compressed search data.");
          }
          return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
        })
        .catch((error) => {
          cache.delete(file);
          throw error;
        });
      cache.set(file, request);
      // Limit retained commentary and data payloads on long sessions.
      if (file.endsWith("-notes.gz")) {
        const notes = [...cache.keys()].filter((key) => key.endsWith("-notes.gz"));
        if (notes.length > 24) cache.delete(notes[0]);
      }
      const evictable = [...cache.keys()].filter((key) => !CORE_CACHE_KEYS.has(key));
      while (evictable.length > MAX_DATA_CACHE) cache.delete(evictable.shift());
    }
    return cache.get(file);
  }

  function get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem("bm." + key)) ?? fallback;
    } catch {
      return fallback;
    }
  }
  function put(key, value) {
    try {
      localStorage.setItem("bm." + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  const slug = (book) => book.url.split("/")[0];
  const href = (book, address) => {
    const [chapter, verse] = address.split(":");
    return book.url.replace(/\/1\/$/, "/" + chapter + "/") + "#v" + verse;
  };
  const books = async () => (await data("search-index.json")).filter((x) => x.kind === "book");
  const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  // Give input events a chance to invalidate even a fully cached scan.
  const yieldToInput = () => globalThis.scheduler?.yield?.() ?? new Promise((resolve) => setTimeout(resolve, 0));
  let dictionaryIndex = null;
  let dictionaryByCode = null;
  async function foldedDictionary() {
    if (dictionaryIndex) return dictionaryIndex;
    const dict = await data("dictionary.gz");
    dictionaryIndex = Object.keys(dict).map((code) => {
      const [language, lemma, translit, def, gloss, derivation] = dict[code];
      return {
        code,
        language,
        lemma,
        translit,
        def,
        gloss,
        derivation,
        foldedLemma: fold(lemma),
        foldedTranslit: fold(translit),
        foldedWord: fold(lemma + " " + translit),
        foldedDef: fold(def + " " + gloss),
      };
    });
    dictionaryByCode = new Map(dictionaryIndex.map((entry) => [entry.code, entry]));
    cache.delete("dictionary.gz");
    return dictionaryIndex;
  }
  function makeSnippet(text, { passageHit = false, loose = false, terms = [], firstLoose = null } = {}) {
    if (passageHit) return text.slice(0, 220) + (text.length > 220 ? "…" : "");
    if (loose) {
      const nfd = text.normalize("NFD");
      const hit = firstLoose ? nfd.search(firstLoose) : -1;
      let offset = Math.max(0, Math.max(hit, 0) - 52);
      while (offset > 0 && /\p{M}/u.test(nfd[offset])) offset++;
      let end = offset + 220;
      while (end < nfd.length && /\p{M}/u.test(nfd[end])) end++;
      return (offset ? "…" : "") + nfd.slice(offset, end).normalize("NFC") + (nfd.length > end ? "…" : "");
    }
    const offset = Math.max(0, text.search(terms[0] || /$^/) - 52);
    return (offset ? "…" : "") + text.slice(offset, offset + 220) + (text.length > offset + 220 ? "…" : "");
  }
  async function dictionary(query, lang = "all", limit = 24, whole = false, current = () => true) {
    const dict = await foldedDictionary();
    if (!current()) return [];
    const q = fold(query);
    const test = matcher(q, whole);
    const ranks = [[], [], []];
    const strong = /^[gh]\d+$/.test(q) ? q.toUpperCase() : null;
    let deadline = performance.now() + 8;
    const strongHit = strong ? dictionaryByCode.get(strong) : null;
    for (const entry of strong ? (strongHit ? [strongHit] : []) : dict) {
      if (performance.now() >= deadline) {
        await yieldToInput();
        if (!current()) return [];
        deadline = performance.now() + 8;
      }
      if (lang !== "all" && lang !== entry.language) continue;
      const exact = entry.code === strong;
      if (!exact && !test.test(entry.foldedWord) && !test.test(entry.foldedDef)) continue;
      const rank =
        exact || entry.foldedLemma === q || entry.foldedTranslit === q ? 0 : entry.foldedWord.includes(q) ? 1 : 2;
      if (ranks[rank].length < limit) {
        ranks[rank].push({
          code: entry.code,
          language: entry.language,
          lemma: entry.lemma,
          translit: entry.translit,
          def: entry.def,
          gloss: entry.gloss,
          derivation: entry.derivation,
          rank,
        });
      }
      if (ranks[0].length >= limit) break;
    }
    return ranks.flat().slice(0, limit);
  }

  function filters(input, results, refresh) {
    const bar = document.createElement("div");
    bar.className = "search-scope";
    bar.innerHTML =
      '<select aria-label="Search in"><option value="verse">Scripture</option><option value="notes">Commentary</option><option value="lexicon">Lexicon</option><option value="original">Original text</option></select><select aria-label="Limit to book"><option value="">All books</option></select><select aria-label="Commentator" hidden><option value="">All authors</option></select>';
    const box = input.closest(".finder-box");
    (box || input.closest(".search-modal-bar")).after(bar);
    if (box && results.parentElement !== box.parentElement) box.parentElement.append(results);
    const [scope, book, author] = bar.children;
    const note = document.createElement("p");
    note.className = "search-scope-note";
    note.setAttribute("role", "status");
    note.setAttribute("aria-live", "polite");
    note.hidden = true;
    bar.append(note);
    const updateNotice = () => {
      const allCommentary = scope.value === "notes" && !book.value;
      note.hidden = !allCommentary;
      note.textContent = allCommentary
        ? "All-books commentary search downloads chapter notes on demand — pick a book for faster results."
        : "";
    };
    bar.onchange = () => {
      book.hidden = scope.value === "lexicon";
      author.hidden = scope.value !== "notes";
      input.placeholder =
        scope.value === "notes"
          ? "Search commentary"
          : scope.value === "lexicon"
            ? "Word or Strong’s number"
            : scope.value === "original"
              ? "Greek, Hebrew or Aramaic"
              : "Search a passage or keyword";
      updateNotice();
      refresh();
    };
    const ready = Promise.all([books(), data("authors.json")])
      .then(([library, authors]) => {
        for (const b of library) book.add(new Option(b.title, slug(b)));
        for (const a of authors.filter((a) => a.license === "public_domain")) author.add(new Option(a.name, a.id));
      })
      .catch(() => {});
    const recent = document.createElement("datalist");
    recent.id = input.id + "-recent";
    input.after(recent);
    input.setAttribute("list", recent.id);
    input.addEventListener("focus", () => {
      recent.replaceChildren(...get("recent", []).map((q) => new Option(q, q)));
    });
    results.addEventListener("click", (e) => {
      if (!e.target.closest("a")) return;
      const q = input.value.trim();
      put("recent", [q, ...get("recent", []).filter((s) => s !== q)].slice(0, 8));
    });
    return { scope, book, author, ready };
  }

  // Shared Global Search Engine (used by Home #global-finder and global #search-modal)
  const EXTRA_BOOK_ALIASES = {
    gen: "genesis",
    exod: "exodus",
    ex: "exodus",
    lev: "leviticus",
    num: "numbers",
    deut: "deuteronomy",
    josh: "joshua",
    judg: "judges",
    jdg: "judges",
    "1sam": "1 samuel",
    "2sam": "2 samuel",
    "1kgs": "1 kings",
    "1ki": "1 kings",
    "2kgs": "2 kings",
    "2ki": "2 kings",
    "1chr": "1 chronicles",
    "2chr": "2 chronicles",
    neh: "nehemiah",
    esth: "esther",
    ps: "psalms",
    psalm: "psalms",
    psa: "psalms",
    prov: "proverbs",
    eccl: "ecclesiastes",
    ecc: "ecclesiastes",
    song: "song of solomon",
    "song of songs": "song of solomon",
    canticles: "song of solomon",
    isa: "isaiah",
    jer: "jeremiah",
    lam: "lamentations",
    ezek: "ezekiel",
    eze: "ezekiel",
    dan: "daniel",
    hos: "hosea",
    obad: "obadiah",
    ob: "obadiah",
    mic: "micah",
    nah: "nahum",
    hab: "habakkuk",
    zeph: "zephaniah",
    zep: "zephaniah",
    hag: "haggai",
    zech: "zechariah",
    mal: "malachi",
    mt: "matthew",
    matt: "matthew",
    mk: "mark",
    mrk: "mark",
    lk: "luke",
    luk: "luke",
    jn: "john",
    jhn: "john",
    ac: "acts",
    act: "acts",
    rom: "romans",
    ro: "romans",
    "1co": "1 corinthians",
    "1 cor": "1 corinthians",
    "1cor": "1 corinthians",
    "2co": "2 corinthians",
    "2 cor": "2 corinthians",
    "2cor": "2 corinthians",
    gal: "galatians",
    ga: "galatians",
    eph: "ephesians",
    phil: "philippians",
    php: "philippians",
    col: "colossians",
    "1th": "1 thessalonians",
    "1 thess": "1 thessalonians",
    "1thess": "1 thessalonians",
    "2th": "2 thessalonians",
    "2 thess": "2 thessalonians",
    "2thess": "2 thessalonians",
    "1ti": "1 timothy",
    "1 tim": "1 timothy",
    "1tim": "1 timothy",
    "2ti": "2 timothy",
    "2 tim": "2 timothy",
    "2tim": "2 timothy",
    tit: "titus",
    phlm: "philemon",
    phm: "philemon",
    heb: "hebrews",
    jas: "james",
    jam: "james",
    "1pe": "1 peter",
    "1 pet": "1 peter",
    "1pet": "1 peter",
    "2pe": "2 peter",
    "2 pet": "2 peter",
    "2pet": "2 peter",
    "1jn": "1 john",
    "1 jn": "1 john",
    "1john": "1 john",
    "2jn": "2 john",
    "2 jn": "2 john",
    "2john": "2 john",
    "3jn": "3 john",
    "3 jn": "3 john",
    "3john": "3 john",
    jud: "jude",
    rev: "revelation",
    re: "revelation",
  };
  function bookAliases(books) {
    const aliases = new Map(Object.entries(EXTRA_BOOK_ALIASES));
    for (const book of books) {
      const name = book.title.toLowerCase();
      for (const alias of [name, name.replaceAll(" ", ""), slug(book)]) aliases.set(alias, name);
    }
    return aliases;
  }

  function parsePassageQuery(q, aliases) {
    // Supports "Rom 8:28", "Rom 8:28-30", "John 3", "Jude 3", "1 Cor 13:4-7"
    const m = q.match(
      /^([1-3]?\s*[a-z]+(?:[ -]+[a-z]+)*)\s+(?:v\.?\s*)?(\d+)(?::(\d+)(?:\s*-\s*(\d+))?|\s*-\s*(\d+))?$/,
    );
    if (!m) return null;
    const rawBook = m[1].replace(/\s+/g, " ").trim();
    const book = aliases.get(rawBook) || aliases.get(rawBook.replace(/\s+/g, ""));
    if (!book) return null;
    const singleChapter =
      book === "obadiah" || book === "jude" || book === "philemon" || book === "2 john" || book === "3 john";
    if (m[3]) {
      const chapter = Number(m[2]);
      const start = Number(m[3]);
      const end = m[4] ? Math.max(start, Number(m[4])) : start;
      if (!chapter || !start) return null;
      return { book, chapter, start, end };
    }
    if (singleChapter) {
      const start = Number(m[2]);
      const end = m[5] ? Math.max(start, Number(m[5])) : start;
      if (!start) return null;
      return { book, chapter: 1, start, end };
    }
    // Multi-chapter book + single number -> chapter jump (e.g. "Romans 8" -> Rom 8:1..8)
    const chapter = Number(m[2]);
    if (!chapter) return null;
    return { book, chapter, start: 1, end: 8, chapterOnly: true };
  }

  function matcher(term, whole, loose = false) {
    const src = loose ? fold(term) : term;
    const literal =
      loose && src
        ? [...src].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\p{M}*").join("")
        : src.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(whole ? "(?<![\\p{L}\\p{M}\\p{N}])" + literal + "(?![\\p{L}\\p{M}\\p{N}])" : literal, "iu");
  }
  function searchTerms(q) {
    return (q.replace(/[“”]/g, '"').match(/"[^"]+"|[^\s"]+/g) || []).map((t) => t.replaceAll('"', "")).filter(Boolean);
  }
  async function search(query, version, controls, current, { limit = 24, whole = false, progress } = {}) {
    const scope = controls.scope.value;
    const isOriginal = scope === "original";
    const q = query.toLowerCase().replace(/[“”]/g, '"');
    const rawTerms = searchTerms(q);
    const terms = rawTerms.map((t) => matcher(isOriginal ? fold(t) : t, whole));
    const firstLoose = isOriginal && rawTerms.length ? matcher(rawTerms[0], whole, true) : null;
    if (!terms.length) return [];
    const catalog = await books();
    if (!current()) return [];
    const passage = parsePassageQuery(q, bookAliases(catalog));
    if (scope === "lexicon" || /^[gh]\d+$/.test(q)) {
      const featured = new Set((await data("search-index.json")).filter((x) => x.kind === "lexicon").map((x) => x.id));
      return (await dictionary(q.replaceAll('"', ""), "all", limit, whole, current)).map((x) => ({
        kind: "lexicon",
        title: `${x.lemma} · ${x.code}`,
        subtitle: `${x.language} · ${x.translit}`,
        snippet: x.def || x.gloss,
        url: featured.has(x.code) ? `lexicon/${x.code}/` : `lexicon/#${x.code}`,
      }));
    }
    const library = catalog.filter(
      (b) =>
        (!controls.book.value || slug(b) === controls.book.value) &&
        (!passage || b.title.toLowerCase() === passage.book),
    );
    const notes = scope === "notes";
    const authors = notes ? await data("authors.json") : [];
    const matches =
      limit === 24 && !passage && scope === "verse"
        ? library.filter((b) => b.title.toLowerCase().startsWith(q)).slice(0, 3)
        : [];
    const suffix = scope === "verse" ? version + ".json" : scope + ".json";
    let deadline = performance.now() + 8;
    const consider = (b, row) => {
      const address = row[0],
        text = row.at(-1);
      if (notes && controls.author.value && row[1] !== controls.author.value) return false;
      let passageHit = false;
      if (passage) {
        const [chapter, verse] = address.split(":").map(Number);
        if (
          chapter !== passage.chapter ||
          verse < passage.start ||
          verse > (limit === Infinity && passage.chapterOnly ? Infinity : passage.end)
        )
          return false;
        passageHit = true;
      } else {
        const hay = isOriginal ? fold(text) : text;
        if (!terms.every((t) => t.test(hay))) return false;
      }
      let url = href(b, address);
      if (notes) url = url.split("#")[0] + "#" + slug(b) + "-" + address.replace(":", "-") + "-" + row[1];
      matches.push({
        book: b.title,
        kind: notes ? "commentary" : "verse",
        title: b.title + " " + address,
        subtitle: notes
          ? authors.find((a) => a.id === row[1])?.name || row[1]
          : scope === "original"
            ? "Original text"
            : "Scripture",
        snippet: limit === Infinity ? "" : makeSnippet(text, { passageHit, loose: isOriginal, terms, firstLoose }),
        text: limit === Infinity ? text : undefined,
        passageHit,
        url,
        lang: version,
      });
      return matches.length >= limit;
    };
    if (notes) {
      const jobs = [];
      for (const b of library) {
        const chapters = b.chapters || Number((b.subtitle.match(/(\d+) chapters?/) || [])[1]) || 1;
        if (passage) {
          if (passage.chapter >= 1 && passage.chapter <= chapters) jobs.push({ b, chapter: passage.chapter });
        } else {
          for (let chapter = 1; chapter <= chapters; chapter++) jobs.push({ b, chapter });
        }
      }
      const concurrency = 8;
      for (let i = 0; i < jobs.length && matches.length < limit; i += concurrency) {
        if (!current()) return [];
        progress?.(i, jobs.length, "chapters");
        const window = jobs.slice(i, i + concurrency);
        const batches = await Promise.all(window.map((job) => data(slug(job.b) + "-" + job.chapter + "-notes.gz")));
        if (!current()) return [];
        for (const [j, rows] of batches.entries()) {
          const b = window[j].b;
          for (const row of rows) {
            if (performance.now() >= deadline) {
              await yieldToInput();
              if (!current()) return [];
              deadline = performance.now() + 8;
            }
            if (consider(b, row)) return matches;
          }
        }
      }
      return matches;
    }
    for (let i = 0; i < library.length && matches.length < limit; i += 4) {
      if (!current()) return [];
      progress?.(i, library.length, "books");
      const group = library.slice(i, i + 4);
      const batches = await Promise.all(group.map((b) => data(slug(b) + "-" + suffix)));
      if (!current()) return [];
      for (const [j, rows] of batches.entries()) {
        const b = group[j];
        for (const row of rows) {
          if (performance.now() >= deadline) {
            await yieldToInput();
            if (!current()) return [];
            deadline = performance.now() + 8;
          }
          if (consider(b, row)) return matches;
        }
      }
    }
    return matches;
  }
  function snippetForMatch(item, query, whole = false, loose = false) {
    if (item.snippet) return item.snippet;
    const rawTerms = searchTerms(query.toLowerCase().replace(/[“”]/g, '"'));
    const terms = rawTerms.map((t) => matcher(loose ? fold(t) : t, whole));
    const firstLoose = loose && rawTerms.length ? matcher(rawTerms[0], whole, true) : null;
    return makeSnippet(item.text || "", { passageHit: item.passageHit, loose, terms, firstLoose });
  }
  const SCRIPT_RE =
    /([\u0590-\u05FF]+(?:[\s\u05BE-]+[\u0590-\u05FF]+)*|[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*(?:[\s'’-]+[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*)*)/g;
  const SCRIPT_OR_STRONGS_RE =
    /([GH]\d+|[\u0590-\u05FF]+(?:[\s\u05BE-]+[\u0590-\u05FF]+)*|[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*(?:[\s'’-]+[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*)*)/g;

  function scriptNodes(text, { linkStrongs = false } = {}) {
    const frag = document.createDocumentFragment();
    if (!text) return frag;
    const re = linkStrongs ? SCRIPT_OR_STRONGS_RE : SCRIPT_RE;
    for (const part of String(text).split(re)) {
      if (!part) continue;
      if (linkStrongs && /^[GH]\d+$/.test(part)) {
        const a = document.createElement("a");
        a.className = "lex-strongs-ref";
        a.href = "#" + part;
        a.textContent = part;
        frag.append(a);
      } else if (/[\u0590-\u05FF]/.test(part)) {
        const span = document.createElement("span");
        span.className = "script-he";
        span.lang = "he";
        span.dir = "rtl";
        span.textContent = part;
        frag.append(span);
      } else if (/[\u0370-\u03FF\u1F00-\u1FFF]/.test(part)) {
        const span = document.createElement("span");
        span.className = "script-grc";
        span.lang = "grc";
        span.textContent = part;
        frag.append(span);
      } else {
        frag.append(part);
      }
    }
    return frag;
  }

  return {
    matcher,
    searchTerms,
    bookAliases,
    parsePassageQuery,
    EXTRA_BOOK_ALIASES,
    data,
    get,
    put,
    books,
    slug,
    href,
    dictionary,
    filters,
    search,
    snippetForMatch,
    scriptNodes,
  };
})();
