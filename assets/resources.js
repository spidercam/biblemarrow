// Loaded only on the library's dedicated study pages.
document.addEventListener("DOMContentLoaded", async () => {
  const bm = window.Marrow;
  const host = document.getElementById("resource");
  const params = new URLSearchParams(location.search);
  const versions = ["BSB", "KJV", "WEB"];
  const node = (tag, text, cls) => {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  };
  function link(text, href) {
    return Object.assign(node("a", text), { href });
  }
  function button(text, action) {
    return Object.assign(node("button", text, "reader-nav-btn"), { type: "button", onclick: action });
  }
  function choice(name, options, initial) {
    const select = node("select");
    select.name = name;
    select.setAttribute("aria-label", name);
    for (const key of options) select.add(new Option(key, key, false, key === initial));
    return select;
  }
  const status = node("p");
  status.setAttribute("role", "status");
  const output = node("section", null, "flow");
  host.append(status, output);
  let books, aliases;
  const version = choice("version", versions, params.get("version") || bm.version());
  const field = (name, value) => Object.assign(node("input"), { name, value, required: true, maxLength: 160 });
  function passage(ref) {
    const parsed = bm.parsePassageQuery(ref.trim().toLowerCase().replaceAll("–", "-"), aliases);
    if (!parsed) throw Error("Use a reference such as John 3:16–18.");
    const book = books.find((b) => b.title.toLowerCase() === parsed.book);
    return { ...parsed, book };
  }
  function reference(ref, v) {
    const { book, chapter, start, end, chapterOnly } = passage(ref);
    const url = new URL("../" + bm.href(book, chapter + ":" + start), location.href);
    if (!chapterOnly && end > start) url.hash += "-" + end;
    url.searchParams.set("version", v);
    const a = link(ref, url);
    a.className = "xref-chip xref-local";
    return a;
  }
  async function results() {
    const form = node("form");
    const box = node("div", null, "finder-box reader-row");
    const query = field("q", params.get("q") || "");
    query.id = "full-query";
    query.setAttribute("aria-label", "Search terms");
    const submit = button("Search");
    submit.type = "submit";
    box.append(query, submit);
    form.append(box);
    host.prepend(form);
    const controls = bm.filters(query, box, () => {});
    const whole = node("input");
    whole.type = "checkbox";
    whole.name = "whole";
    whole.checked = params.has("whole");
    const label = node("label");
    label.append(whole, " Whole words");
    const bar = form.querySelector(".search-scope");
    bar.append(version, label);
    await controls.ready;
    for (const key of ["scope", "book", "author"]) {
      const select = controls[key];
      select.name = key;
      select.value = params.get(key) || "";
      if (select.selectedIndex < 0) select.selectedIndex = 0;
    }
    bar.onchange();
    status.textContent = "Put an exact phrase in quotation marks, or enter a passage such as Romans 8.";
    const q = query.value.trim();
    if (!q) return;
    // Keep these results and links tied to the submitted URL while filters are edited.
    const submitted = version.value;
    const filters = Object.fromEntries(["scope", "book", "author"].map((k) => [k, { value: controls[k].value }]));
    const words = whole.checked;
    const rows = await bm.search(q, submitted, filters, () => true, {
      limit: Infinity,
      whole: words,
      progress: (n, total, unit = "books") => (status.textContent = "Searching " + unit + " · " + n + " of " + total),
    });
    status.textContent = rows.length.toLocaleString() + " matches for “" + q + "”";
    const loose = filters.scope.value === "original";
    const patterns = bm.searchTerms(q).map((t) => bm.matcher(t, words, loose).source);
    const match = patterns.length ? new RegExp(patterns.join("|"), "giu") : null;
    const groups = new Map();
    for (const row of rows) {
      const name = row.book || "Lexicon";
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(row);
    }
    const nt = books.findIndex((b) => bm.slug(b) === "matthew");
    let last = "";
    for (const [name, items] of groups) {
      const testament =
        name === "Lexicon" ? "" : books.findIndex((b) => b.title === name) < nt ? "Old Testament" : "New Testament";
      if (last !== testament) output.append(node("h2", testament));
      last = testament;
      const group = node("details");
      group.append(node("summary", name + " · " + items.length.toLocaleString()));
      output.append(group);
      let index = 0;
      const more = button("Show more", () => {
        more.remove();
        for (const item of items.slice(index, index + 30)) {
          const url = new URL("../" + item.url, location.href);
          url.searchParams.set("version", submitted);
          const article = node("article");
          const text = node("p");
          const snippet = bm.snippetForMatch(item, q, words, loose);
          const source = loose ? snippet.normalize("NFD") : snippet;
          let offset = 0;
          if (match)
            for (const m of source.matchAll(match)) {
              const before = source.slice(offset, m.index);
              const hit = m[0];
              text.append(loose ? before.normalize("NFC") : before, node("mark", loose ? hit.normalize("NFC") : hit));
              offset = m.index + hit.length;
            }
          const rest = source.slice(offset);
          text.append(loose ? rest.normalize("NFC") : rest);
          article.append(link(item.title, url), " · " + item.subtitle, text);
          group.append(article);
        }
        index += 30;
        if (index < items.length) group.append(more);
      });
      group.ontoggle = () => {
        if (group.open && !index) more.click();
      };
      group.open = groups.size === 1 || group === output.querySelector("details");
    }
  }
  async function compare() {
    const form = node("form", null, "parallel");
    host.prepend(form);
    output.className = "parallel";
    const pairs = ["left", "right"].map((name, i) => {
      const ref = field(name, params.get(name) ?? (i ? "Luke 11:2-4" : "Matthew 6:9-13"));
      ref.setAttribute("aria-label", name + " passage");
      const v = choice(name + "Version", versions, params.get(name + "Version") || version.value);
      const row = node("div", null, "reader-row");
      row.append(ref, v);
      form.append(row);
      return [ref.value, v.value];
    });
    const submit = button("Compare");
    submit.type = "submit";
    form.append(submit);
    status.textContent = "Enter a chapter or verse range for each passage.";
    await Promise.all(
      pairs.map(async ([ref, v]) => {
        const column = node("article");
        output.append(column);
        try {
          const { book, chapter, start, end, chapterOnly } = passage(ref);
          const rows = await bm.data(bm.slug(book) + "-" + v + ".json");
          const selected = rows.filter(([address]) => {
            const [c, n] = address.split(":").map(Number);
            return c === chapter && n >= start && (chapterOnly || n <= end);
          });
          if (!selected.length || (!chapterOnly && selected.length !== end - start + 1))
            throw Error("Check the chapter and verse range.");
          column.append(reference(ref, v), " · " + v);
          for (const [address, text] of selected) {
            const p = node("p");
            p.append(node("sup", address.split(":")[1]), " " + (text || "No separate verse in this edition."));
            column.append(p);
          }
        } catch (e) {
          column.textContent = e.message;
        }
      }),
    );
  }
  function topics() {
    status.textContent = "A selection of starting points. Open a passage to read the surrounding chapter.";
    const topics = {
      Adoption: ["Romans 8:14-17", "Galatians 4:4-7", "Ephesians 1:3-6"],
      Anxiety: ["Psalms 56:3-4", "Matthew 6:25-34", "Philippians 4:4-9"],
      Creation: ["Genesis 1:1-5", "Psalms 19:1-6", "John 1:1-5", "Colossians 1:15-17"],
      Covenant: ["Genesis 17:1-8", "Jeremiah 31:31-34", "Luke 22:19-20", "Hebrews 8:6-13"],
      Faith: ["Genesis 15:6", "Habakkuk 2:4", "Romans 4:1-5", "Hebrews 11:1-6"],
      Forgiveness: ["Psalms 32:1-5", "Matthew 18:21-35", "Ephesians 4:31-32"],
      Grace: ["Exodus 34:6-7", "John 1:14-17", "Ephesians 2:1-10", "Titus 2:11-14"],
      Hope: ["Lamentations 3:21-26", "Romans 5:1-5", "1 Peter 1:3-9"],
      Justice: ["Deuteronomy 16:18-20", "Micah 6:8", "James 2:1-9"],
      Justification: ["Isaiah 53:11", "Romans 3:21-28", "Galatians 2:15-21"],
      Love: ["Deuteronomy 6:4-9", "Mark 12:28-34", "1 Corinthians 13", "1 John 4:7-21"],
      Prayer: ["Psalms 51", "Matthew 6:5-13", "Romans 8:26-27"],
      Resurrection: ["Daniel 12:2", "John 11:21-27", "1 Corinthians 15:12-28"],
      Rest: ["Genesis 2:1-3", "Matthew 11:28-30", "Hebrews 4:1-11"],
      Suffering: ["Job 2:7-13", "Psalms 22", "Romans 8:18-25", "1 Peter 4:12-19"],
      Wisdom: ["Proverbs 1:1-7", "1 Corinthians 1:18-31", "James 3:13-18"],
    };
    for (const [name, refs] of Object.entries(topics)) {
      const group = node("article");
      group.id = name.toLowerCase();
      group.append(node("h2", name));
      for (const ref of refs) group.append(reference(ref, version.value), " ");
      output.append(group);
    }
  }
  async function offline() {
    if (!window.caches || !navigator.serviceWorker)
      throw Error("Offline reading requires a secure browser with site storage enabled.");
    const cache = await caches.open("marrow-downloads-v1");
    const book = choice("Book", ["Entire Bible", ...books.map((b) => b.title)]);
    const row = node("div", null, "reader-row");
    const reader = node("article");
    const key = (b, v) => new URL("../data/" + bm.slug(b) + "-" + v + ".json", location.href).href;
    const read = async (b, v) => {
      const response = await cache.match(key(b, v));
      if (!response) return refresh();
      const rows = await response.json();
      const chapters = choice("Chapter", [...new Set(rows.map(([ref]) => ref.split(":")[0]))]);
      const text = node("section");
      chapters.onchange = () => {
        text.replaceChildren();
        for (const [ref, verse] of rows)
          if (ref.startsWith(chapters.value + ":")) {
            text.append(node("sup", ref.split(":")[1]), " " + verse + " ");
          }
      };
      chapters.onchange();
      reader.replaceChildren(node("h2", b.title + " · " + v), "Chapter ", chapters, text);
      reader.scrollIntoView();
    };
    async function refresh() {
      output.replaceChildren();
      let bytes = 0;
      const keys = new Set((await cache.keys()).map((r) => r.url));
      for (const b of books)
        for (const v of versions) {
          const url = key(b, v);
          if (!keys.has(url)) continue;
          const response = await cache.match(url);
          if (!response) continue;
          bytes += Number(response.headers.get("x-size"));
          const line = node("div", null, "reader-row");
          line.append(
            button("Read " + b.title + " · " + v, () => read(b, v)),
            button("Remove", async () => {
              await cache.delete(url);
              reader.replaceChildren();
              await refresh();
            }),
          );
          output.append(line);
        }
      status.textContent = output.children.length + " books downloaded · " + (bytes / 1048576).toFixed(2) + " MB";
    }
    const save = button("Download", async () => {
      save.disabled = book.disabled = version.disabled = true;
      const list = books.filter((b) => !book.selectedIndex || b.title === book.value);
      try {
        const registration = await navigator.serviceWorker.register("../sw.js");
        if (!registration.active) await navigator.serviceWorker.ready;
        for (const [i, b] of list.entries()) {
          status.textContent = "Downloading " + b.title + " · " + (i + 1) + " of " + list.length;
          const url = key(b, version.value);
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) throw Error();
          const bytes = await response.arrayBuffer();
          if (!Array.isArray(JSON.parse(new TextDecoder().decode(bytes)))) throw Error();
          await cache.put(
            url,
            new Response(bytes, {
              headers: { "content-type": "application/json", "x-size": String(bytes.byteLength) },
            }),
          );
        }
        await refresh();
      } catch {
        await refresh();
        status.append(" · Download interrupted. Check your connection and storage.");
      } finally {
        save.disabled = book.disabled = version.disabled = false;
      }
    });
    row.append(book, version, save);
    host.prepend(
      node(
        "p",
        "Save Scripture text in this browser. Bookmark this page to read downloads offline. Commentary and word studies require a connection.",
      ),
      row,
    );
    status.after(reader);
    await refresh();
  }
  try {
    books = await bm.books();
    aliases = bm.bookAliases(books);
    await { search: results, compare, topics, offline }[host.dataset.page]();
  } catch (e) {
    status.textContent = e.message.startsWith("Offline reading")
      ? e.message
      : "Unable to load study data. Check your connection and try again.";
  }
});
