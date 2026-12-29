(() => {
  const bm = window.Marrow,
    root = window.BIBLEMARROW_ROOT;
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function button(text, fn, cls = "reader-nav-btn") {
    const node = el("button", text, cls);
    node.type = "button";
    node.onclick = fn;
    return node;
  }
  function modal(title) {
    const dialog = el("dialog", null, "journal flow");
    dialog.setAttribute("aria-label", title);
    const head = el("header");
    const closeBtn = button("×", () => dialog.close(), "icon-btn close-btn");
    closeBtn.setAttribute("aria-label", "Close " + title.toLowerCase());
    head.append(el("h2", title), closeBtn);
    dialog.append(head);
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.onclick = (e) => {
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) dialog.close();
      }
    };
    return dialog;
  }
  function field(parent, label, input) {
    const wrap = el("label", label);
    wrap.append(input);
    parent.append(wrap);
    return input;
  }
  function select(options, initial) {
    const box = el("select");
    for (const [id, label] of Object.entries(options)) box.add(new Option(label, id));
    box.value = initial;
    return box;
  }
  function download(filename, text) {
    const a = el("a");
    a.download = filename;
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const colors = { none: "No highlight", gold: "Gold", sage: "Sage", blue: "Blue", rose: "Rose" };
  const settings = bm.get("type", {});
  const style = document.documentElement.style;
  function apply() {
    style.setProperty(
      "--reader-font",
      settings.font === "sans"
        ? "var(--font-sans)"
        : settings.font === "classic"
          ? "Georgia,serif"
          : "var(--font-serif)",
    );
    if (settings.size) style.setProperty("--reader-size", settings.size + "px");
    else style.removeProperty("--reader-size");
    if (settings.spacing) style.setProperty("--reader-spacing", settings.spacing);
    else style.removeProperty("--reader-spacing");
    if (settings.width) style.setProperty("--reader-width", settings.width + "ch");
    else style.removeProperty("--reader-width");
    if (settings.pane) style.setProperty("--study-width", settings.pane + "%");
    else style.removeProperty("--study-width");
    document.body.classList.toggle("no-headings", !!settings.plain);
    document.body.classList.toggle("verse-lines", !!settings.lines);
  }
  apply();
  function preferences(help = false) {
    const d = modal(help ? "Keyboard shortcuts" : "Reading preferences");
    d.classList.add("prefs-modal");
    const change = (key, value) => {
      settings[key] = value;
      apply();
      bm.put("type", settings);
    };

    const appearance = el("section", null, "prefs-group");
    const theme = field(
      appearance,
      "Page",
      select({ light: "Light", paper: "Paper", dark: "Dark" }, document.documentElement.dataset.theme),
    );
    theme.onchange = () => {
      document.documentElement.dataset.theme = theme.value;
      if (theme.value !== "dark") bm.put("lightTheme", theme.value);
      try {
        localStorage.setItem("biblemarrow-theme", theme.value);
      } catch {}
    };
    const font = field(
      appearance,
      "Typeface",
      select({ serif: "Newsreader", classic: "Georgia", sans: "Inter" }, settings.font || "serif"),
    );
    font.onchange = () => change("font", font.value);

    const sizing = el("section", null, "prefs-group");
    const sizingHead = el("div", null, "prefs-group-head");
    sizingHead.append(el("h3", "Typography & spacing", "prefs-heading"));
    const reset = button(
      "Reset defaults",
      () => {
        for (const k of ["font", "size", "spacing", "width", "pane", "lines", "plain"]) delete settings[k];
        apply();
        bm.put("type", settings);
        d.close();
        preferences();
      },
      "sd-collapse-btn",
    );
    sizingHead.append(reset);
    sizing.append(sizingHead);
    for (const [key, label, min, max, step, value, unit] of [
      ["size", "Type size", 16, 34, 1, 21, "px"],
      ["spacing", "Line spacing", 1.35, 2.35, 0.05, 1.85, ""],
      ["width", "Line width", 30, 75, 1, 60, "ch"],
      ["pane", "Study panel", 34, 56, 1, 42, "%"],
    ]) {
      const cur = settings[key] ?? value;
      const wrap = el("label");
      const meta = el("span", null, "prefs-range-label");
      const readout = el("span", cur + unit, "prefs-range-val");
      meta.append(label, readout);
      const input = el("input");
      Object.assign(input, { type: "range", min, max, step, value: cur });
      input.oninput = () => {
        readout.textContent = input.value + unit;
        change(key, Number(input.value));
      };
      wrap.append(meta, input);
      sizing.append(wrap);
    }

    const layout = el("section", null, "prefs-group");
    layout.append(el("h3", "Layout", "prefs-heading"));
    const lines = field(layout, "Verse-by-verse layout", el("input"));
    lines.type = "checkbox";
    lines.checked = !!settings.lines;
    lines.onchange = () => change("lines", lines.checked);
    const plain = field(layout, "Hide editorial headings", el("input"));
    plain.type = "checkbox";
    plain.checked = !!settings.plain;
    plain.onchange = () => change("plain", plain.checked);

    const shortcuts = el("section", null, "prefs-group");
    shortcuts.append(el("h3", "Keyboard shortcuts", "prefs-heading"));
    const grid = el("div", null, "kbd-grid");
    for (const [keys, desc] of [
      [["/"], "Search"],
      [["J", "K"], "Next / prev verse"],
      [["[", "]"], "Prev / next chapter"],
      [["1–3"], "Study tabs"],
      [["F"], "Focus mode"],
      [["?"], "Keyboard shortcuts"],
      [["Esc"], "Close panel"],
    ]) {
      const row = el("div", null, "kbd-row");
      const cap = el("span", null, "kbd-keys");
      keys.forEach((k, i) => {
        if (i) cap.append(" ");
        cap.append(el("kbd", k));
      });
      row.append(cap, el("span", desc, "kbd-desc"));
      grid.append(row);
    }
    shortcuts.append(grid);

    if (help) d.append(shortcuts);
    else d.append(appearance, sizing, layout, shortcuts);
    d.showModal();
  }

  document.addEventListener("keydown", (e) => {
    if (
      e.key === "?" &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !e.target.matches("input,textarea,select") &&
      !document.querySelector("dialog[open]")
    )
      preferences(true);
  });
  const plans = {
    "Romans in sixteen days": Array.from({ length: 16 }, (_, i) => "romans/" + (i + 1) + "/"),
    "A month in the Gospels": [
      "matthew/1/",
      "luke/2/",
      "mark/1/",
      "john/2/",
      "john/3/",
      "john/4/",
      "matthew/5/",
      "matthew/6/",
      "matthew/7/",
      "mark/4/",
      "mark/5/",
      "john/6/",
      "luke/9/",
      "luke/10/",
      "luke/11/",
      "luke/12/",
      "luke/15/",
      "john/10/",
      "john/11/",
      "mark/10/",
      "mark/11/",
      "mark/12/",
      "john/13/",
      "john/14/",
      "john/15/",
      "john/17/",
      "mark/14/",
      "mark/15/",
      "john/20/",
      "john/21/",
    ],
    "Seven days in John": ["john/1/", "john/3/", "john/6/", "john/10/", "john/15/", "john/19/", "john/20/"],
    "A week in the Psalms": [1, 8, 23, 46, 51, 103, 139].map((n) => "psalms/" + n + "/"),
  };
  const toolbar = $("reader-actions");
  const cards = [...document.querySelectorAll(".verse-card")];
  const path = toolbar?.dataset.path;
  const version = () => document.querySelector('[data-version][aria-pressed="true"]')?.dataset.version || "BSB";
  function link(href, text) {
    const a = el("a", text);
    a.href = root + href;
    return a;
  }
  function notebook() {
    const d = modal("My study");
    const notes = bm.get("notes", {});
    const entries = Object.values(notes).sort((a, b) => b.time - a.time);
    d.append(el("p", "Saved in this browser. Export a backup before clearing site data."));
    const summary = el("div", null, "journal-list flow");
    const filter = field(
      d,
      "Collection",
      select(
        Object.fromEntries(
          ["", ...new Set(entries.map((n) => n.collection).filter(Boolean))].map((k) => [k, k || "All saved passages"]),
        ),
        "",
      ),
    );
    filter.onchange = () => {
      summary.replaceChildren();
      for (const note of entries) {
        if (filter.value && filter.value !== note.collection) continue;
        const item = el("article");
        item.dataset.tint = note.tint;
        item.append(
          link(note.url, note.label),
          el("small", [note.collection, note.version].filter(Boolean).join(" · ")),
          el("p", note.text),
        );
        summary.append(item);
      }
      if (!entries.length) summary.append(el("p", "Select a verse and choose Save or note to start a collection."));
    };
    filter.onchange();
    const actions = el("div", null, "reader-row");
    actions.append(
      button("Export Markdown", () =>
        download(
          "bible-marrow.md",
          entries
            .map(
              (n) => "## " + n.label + " (" + n.version + ")\n\n> " + n.quote + "\n\n" + n.text + "\n\n" + n.collection,
            )
            .join("\n\n"),
        ),
      ),
    );
    actions.append(
      button("Back up", () => download("bible-marrow.json", JSON.stringify({ notes, plan: bm.get("plan", {}) }))),
    );
    const restore = el("input");
    restore.type = "file";
    restore.accept = ".json";
    restore.hidden = true;
    actions.append(
      button("Import backup", () => restore.click()),
      restore,
    );
    restore.onchange = async () => {
      try {
        const backup = JSON.parse(await restore.files[0].text());
        const merged = bm.get("notes", {});
        for (const [id, n] of Object.entries(backup.notes)) {
          if (
            !/^[a-z0-9-]+\/(?:\d+\/)?#v\d+(?:-\d+)?$/.test(id) ||
            !["BSB", "WEB", "KJV"].includes(n.version) ||
            !Object.hasOwn(colors, n.tint) ||
            !["text", "quote", "label", "collection"].every((k) => typeof n[k] === "string") ||
            !Number.isFinite(n.time)
          )
            throw Error();
          n.url = id.replace("#", "?version=" + n.version + "#");
          if (!merged[id] || merged[id].time < n.time) merged[id] = n;
        }
        if (!bm.put("notes", merged) || !bm.put("plan", { ...backup.plan, ...bm.get("plan", {}) })) throw Error();
        paint();
        d.close();
        notebook();
      } catch {
        d.append(el("p", "Could not import this backup. Check the file and available storage."));
      }
    };
    d.append(summary, actions, el("h3", "Reading plans"));
    const saved = bm.get("plan", {});
    for (const name of ["Seven days in John", "A week in the Psalms"]) {
      const chapters = plans[name];
      for (const c of chapters) if (saved[c] && !(name + "|" + c in saved)) saved[name + "|" + c] = true;
    }
    bm.put("plan", saved);
    for (const [name, chapters] of Object.entries(plans)) {
      const details = el("details"),
        progress = el("summary");
      const next = el("p");
      const update = () => {
        const done = bm.get("plan", {}),
          index = chapters.findIndex((c) => !done[name + "|" + c]);
        progress.textContent =
          name + " · " + chapters.filter((c) => done[name + "|" + c]).length + " / " + chapters.length;
        next.replaceChildren(index < 0 ? "Plan complete" : link(chapters[index], "Read day " + (index + 1) + " →"));
      };
      update();
      details.append(progress, next);
      chapters.forEach((c, i) => {
        const row = el("div", null, "reader-row"),
          check = el("input");
        check.type = "checkbox";
        check.checked = !!bm.get("plan", {})[name + "|" + c];
        check.setAttribute("aria-label", "Complete day " + (i + 1));
        check.onchange = () => {
          bm.put("plan", { ...bm.get("plan", {}), [name + "|" + c]: check.checked });
          update();
        };
        row.append(
          check,
          link(
            c,
            "Day " +
              (i + 1) +
              " · " +
              c
                .replaceAll("/", " ")
                .trim()
                .replace(/^./, (x) => x.toUpperCase()),
          ),
        );
        details.append(row);
      });
      d.append(details);
    }
    d.append(link("offline/", "Manage offline reading"), el("h3", "Recently read"));
    for (const h of bm.get("history", [])) d.append(link(h.url, h.label));
    d.append(
      button("Clear history and searches", () => {
        bm.put("history", []);
        bm.put("recent", []);
        d.close();
      }),
    );
    d.showModal();
  }
  const library = button("My study", notebook, "my-study");
  document.querySelector(".header-actions")?.prepend(library);
  const previous = bm.get("history", [])[0];
  if ($("global-finder") && previous) {
    const resume = link(previous.url, "Continue reading · " + previous.label + " →");
    resume.className = "resume";
    document.querySelector(".examples")?.after(resume);
  }

  function paint() {
    const notes = bm.get("notes", {});
    for (const c of cards) {
      delete c.dataset.tint;
      c.classList.remove("bookmarked");
    }
    for (const [key, n] of Object.entries(notes)) {
      if (!key.startsWith(path + "#")) continue;
      const [start, end = start] = key.split("#v")[1].split("-").map(Number);
      for (const c of cards)
        if (+c.dataset.verse >= start && +c.dataset.verse <= end) {
          c.dataset.tint = n.tint;
          c.classList.add("bookmarked");
        }
    }
  }
  if (!toolbar) return;
  paint();
  let selected = [],
    anchor;
  function range(first, last) {
    selected = cards.slice(Math.min(first, last), Math.max(first, last) + 1);
    for (const c of cards) {
      c.classList.toggle("in-range", selected.length > 1 && selected.includes(c));
    }
    save.textContent = selected.length > 1 ? "Save " + selected.length + " verses" : "Save or note";
    const copyLabel = selected.length > 1 ? "Copy " + selected.length + " verses" : "Copy verse text";
    $("sd-copy").title = copyLabel;
    $("sd-copy").setAttribute("aria-label", copyLabel);
  }
  const label = () => selected[0].dataset.ref + (selected.length > 1 ? "–" + selected.at(-1).dataset.verse : "");
  const quote = () => selected.map((c) => c.querySelector(".scripture-text").textContent).join(" ");
  const key = () => path + "#" + selected[0].id + (selected.length > 1 ? "-" + selected.at(-1).dataset.verse : "");
  bm.selection = () => ({ label: label(), quote: quote(), hash: key().split("#")[1] });
  bm.select = (card, extend) => {
    if (!extend || anchor == null) anchor = cards.indexOf(card);
    range(anchor, cards.indexOf(card));
  };
  function renderUserNote(card) {
    const box = $("sd-user-note");
    if (!box || !card) return;
    const v = Number(card.dataset.verse);
    const notes = bm.get("notes", {});
    let match = null;
    for (const [k, n] of Object.entries(notes)) {
      if (!k.startsWith(path + "#v")) continue;
      const [start, end = start] = k.split("#v")[1].split("-").map(Number);
      if (v >= start && v <= end) {
        match = n;
        break;
      }
    }
    if (!match) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;
    box.dataset.tint = match.tint || "none";
    const head = el("div", null, "sd-user-note-head");
    const title = el("strong", "Your note" + (match.collection ? " · " + match.collection : ""));
    const editBtn = button("Edit", edit, "verse-act-btn");
    head.append(title, editBtn);
    box.replaceChildren(head);
    if (match.text) box.append(el("p", match.text, "sd-user-note-text"));
    else box.append(el("p", "Saved passage (" + (colors[match.tint] || "No highlight") + ")", "sd-user-note-meta"));
  }
  bm.renderUserNote = renderUserNote;
  function edit() {
    const d = modal("Save passage");
    const start = field(
      d,
      "From verse",
      select(Object.fromEntries(cards.map((c) => [c.dataset.verse, c.dataset.verse])), selected[0].dataset.verse),
    );
    const end = field(
      d,
      "Through verse",
      select(Object.fromEntries(cards.map((c) => [c.dataset.verse, c.dataset.verse])), selected.at(-1).dataset.verse),
    );
    const preview = el("blockquote");
    d.append(preview);
    const tint = field(d, "Highlight", select(colors, "none"));
    const collection = field(d, "Collection", el("input"));
    collection.placeholder = "e.g. Prayer";
    const note = field(d, "Private note", el("textarea"));
    note.rows = 4;
    const status = el("p");
    status.setAttribute("role", "status");
    function commit(remove) {
      const notes = bm.get("notes", {});
      if (remove) delete notes[key()];
      else
        notes[key()] = {
          label: label(),
          quote: quote(),
          version: version(),
          url: key().replace("#", "?version=" + version() + "#"),
          text: note.value,
          collection: collection.value.trim(),
          tint: tint.value,
          time: Date.now(),
        };
      if (!bm.put("notes", notes)) {
        status.textContent = "Could not save. Check browser storage.";
        return;
      }
      paint();
      renderUserNote(selected[0]);
      d.close();
    }
    const remove = button("Remove saved passage", () => commit(true));
    function load() {
      range(start.selectedIndex, end.selectedIndex);
      const n = bm.get("notes", {})[key()];
      preview.textContent = label() + " · " + quote();
      remove.hidden = !n;
      tint.value = n?.tint || "none";
      collection.value = n?.collection || "";
      note.value = n?.text || "";
    }
    start.onchange = end.onchange = load;
    load();
    d.append(
      status,
      button("Save passage", () => commit(false)),
      remove,
    );
    d.showModal();
  }
  const save = button("Save or note", edit, "verse-act-btn");
  $("sd-copy").before(save);
  const intro = button("Introduction", async () => {
    const d = modal("Book introduction");
    d.showModal();
    try {
      const response = await fetch(root + "introductions.json");
      const [author, overview, refs] = (await response.json())[toolbar.dataset.book];
      d.querySelector("h2").textContent = cards[0].dataset.ref.replace(/ \d+:\d+$/, "");
      d.append(el("small", author), el("p", overview), el("h3", "Outline & key passages"));
      const book = (await bm.books()).find((b) => bm.slug(b) === toolbar.dataset.book);
      for (const item of refs) {
        const [address, ...title] = item.split(" ");
        const a = link(
          bm.href(book, address).replace("#", "?version=" + version() + "#"),
          address + " · " + title.join(" "),
        );
        a.className = "inline-ref-local";
        d.append(a);
      }
    } catch {
      d.append(el("p", "Introduction unavailable. Check your connection."));
    }
  });
  document
    .querySelector(".book-kicker")
    .append(el("span", " · " + Math.max(1, Math.round(quoteChapter() / 220)) + " min read", "chapter-time"));
  function quoteChapter() {
    return cards.reduce(
      (total, c) => total + c.querySelector(".scripture-text").textContent.trim().split(/\s+/).length,
      0,
    );
  }
  const focus = button("Focus", () => {
    if (document.body.classList.contains("study-sheet-open")) $("sd-close").click();
    const top = cards.find((c) => c.getBoundingClientRect().bottom > 90);
    const y = top?.getBoundingClientRect().top;
    const active = document.body.classList.toggle("reading-only");
    if (top && scrollY) scrollBy(0, top.getBoundingClientRect().top - y);
    focus.textContent = active ? "Exit focus" : "Focus";
    focus.setAttribute("aria-pressed", String(active));
  });
  const appearance = button("Aa", () => preferences());
  appearance.title = "Appearance";
  appearance.setAttribute("aria-label", "Appearance");
  toolbar.append(intro);
  const further = $("further-reading-trigger");
  if (further) {
    further.parentElement.hidden = true;
    toolbar.append(further);
  }
  toolbar.append(
    appearance,
    focus,
    button("Print", () => window.print()),
  );
  document.addEventListener("keydown", (e) => {
    if (
      document.querySelector("dialog[open]") ||
      e.target.matches("input,textarea,select") ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;

    if (e.key === "f" || (e.key === "Escape" && document.body.classList.contains("reading-only"))) focus.click();
    if (e.key === "[") document.querySelector('.chapter-pager a[rel="prev"]')?.click();
    if (e.key === "]") document.querySelector('.chapter-pager a[rel="next"]')?.click();
  });
  const handle = button("", null, "pane-grip");
  handle.setAttribute("aria-label", "Resize study panel");
  handle.title = "Drag to resize or use left and right arrows";
  $("study-drawer").prepend(handle);
  const resize = (value) => {
    settings.pane = Math.max(34, Math.min(56, value));
    apply();
    bm.put("type", settings);
  };
  handle.onpointerdown = (e) => handle.setPointerCapture(e.pointerId);
  handle.onpointermove = (e) => {
    if (!handle.hasPointerCapture(e.pointerId)) return;
    const rect = document.querySelector(".study-layout").getBoundingClientRect();
    resize(Math.round((100 * (rect.right - e.clientX)) / rect.width));
  };
  handle.onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    resize((settings.pane || 42) + (e.key === "ArrowLeft" ? 2 : -2));
  };
  let timer;
  function remember() {
    const c = cards.findLast((c) => c.getBoundingClientRect().top < 145) || cards[0];
    const study = bm.studyState?.();
    const entry = { url: path + "?version=" + version() + "&resume=1#" + c.id, label: c.dataset.ref, study };
    bm.put("history", [entry, ...bm.get("history", []).filter((h) => h.url.split("?")[0] !== path)].slice(0, 24));
    bm.put("position:" + path, { id: c.id, offset: c.getBoundingClientRect().top });
  }
  if (!location.hash && !location.search) {
    const pos = bm.get("position:" + path);
    if (pos && $(pos.id))
      window.addEventListener("load", () => scrollBy(0, $(pos.id).getBoundingClientRect().top - pos.offset), {
        once: true,
      });
  }
  window.addEventListener(
    "scroll",
    () => {
      clearTimeout(timer);
      timer = setTimeout(remember, 350);
    },
    { passive: true },
  );
  window.addEventListener("pagehide", remember);
  window.addEventListener("load", () => setTimeout(remember, 400));
})();

(() => {
  const bm = window.Marrow,
    root = window.BIBLEMARROW_ROOT;
  const $ = (id) => document.getElementById(id);
  function el(tag, text, cls) {
    const node = document.createElement(tag);
    node.textContent = text || "";
    if (cls) node.className = cls;
    return node;
  }
  const panel = $("study-drawer");
  bm.modalStudy = (open) => {
    for (const target of document.querySelectorAll(".study-main,.site-header,.site-footer")) target.inert = open;
    if (open) {
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
    } else {
      panel.removeAttribute("role");
      panel.removeAttribute("aria-modal");
    }
  };
  let start;
  const header = panel?.querySelector(".study-drawer-header");
  header?.addEventListener(
    "touchstart",
    (e) => {
      start = e.touches[0];
    },
    { passive: true },
  );
  header?.addEventListener("touchend", (e) => {
    const end = e.changedTouches[0];
    if (
      start &&
      panel.classList.contains("is-open") &&
      end.clientX - start.clientX > 80 &&
      Math.abs(end.clientY - start.clientY) < 50
    )
      $("sd-close").click();
  });
  panel?.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !panel.classList.contains("is-open")) return;
    const nodes = [...panel.querySelectorAll('button,summary,a[href],input,[tabindex="0"]')].filter(
      (n) => n.tabIndex >= 0 && !n.disabled && n.getClientRects().length,
    );
    const first = nodes[0],
      last = nodes.at(-1);
    if (e.shiftKey && [first, panel].includes(e.target)) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && e.target === last) {
      e.preventDefault();
      first?.focus();
    }
  });
  if (panel) {
    const toggle = el("input");
    toggle.type = "checkbox";
    toggle.checked = bm.get("diff", false);
    toggle.onchange = () => {
      panel.classList.toggle("diff", toggle.checked);
      bm.put("diff", toggle.checked);
    };
    toggle.onchange();
    const label = el("label", " Highlight words absent from selected translation");
    label.prepend(toggle);
    $("sd-compare").querySelector("summary").after(label);
  }

  let activeHighlightCard = null;
  let activeHighlightRaw = null;
  let activeSdRaw = null;
  const STOP_WORDS = new Set([
    "a",
    "an",
    "the",
    "of",
    "to",
    "in",
    "and",
    "or",
    "for",
    "with",
    "by",
    "on",
    "at",
    "from",
    "as",
    "is",
    "be",
    "are",
    "was",
    "were",
    "that",
    "this",
    "it",
  ]);

  function clearWordHighlight() {
    for (const n of panel?.querySelectorAll(".is-linked-hover") || []) {
      n.classList.remove("is-linked-hover");
    }
    if (activeHighlightCard) {
      const p = activeHighlightCard.querySelector(".scripture-text");
      if (p && activeHighlightRaw != null && p.querySelector(".word-link-hl")) p.textContent = activeHighlightRaw;
      activeHighlightCard = null;
      activeHighlightRaw = null;
    }
    const sd = $("sd-scripture");
    if (sd && activeSdRaw != null && sd.querySelector(".word-link-hl")) sd.textContent = activeSdRaw;
    activeSdRaw = null;
  }
  bm.clearWordHighlight = clearWordHighlight;

  function highlightPhrase(elNode, phrase, ratio) {
    if (!elNode || !phrase) return false;
    const raw = elNode.textContent;
    const cleaned = phrase
      .replace(/\[([^\]]*)\]/g, "$1")
      .replace(/[^\p{L}\p{N}\s'’-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    const alt = phrase
      .replace(/\[[^\]]*\]/g, "")
      .replace(/[^\p{L}\p{N}\s'’-]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
    const candidates = [cleaned, alt].filter((s) => s && s !== "-" && s !== "—");
    for (const cand of candidates) {
      const escaped = cand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "[\\s\\u2019'’,-]+");
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu");
      const matches = [...raw.matchAll(re)];
      if (matches.length) {
        const targetPos = Math.round(raw.length * (ratio ?? 0.5));
        const best = matches.reduce((a, b) => (Math.abs(a.index - targetPos) <= Math.abs(b.index - targetPos) ? a : b));
        const before = raw.slice(0, best.index);
        const hit = raw.slice(best.index, best.index + best[0].length);
        const after = raw.slice(best.index + best[0].length);
        const mark = el("mark", hit, "word-link-hl");
        elNode.replaceChildren(before, mark, after);
        return true;
      }
    }
    // Fallback: match significant individual words from the gloss
    const words = cleaned.split(/\s+/).filter((w) => w.length >= 3 && !STOP_WORDS.has(w.toLowerCase()));
    for (const w of words) {
      const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}[\\p{L}]*(?![\\p{L}\\p{N}])`, "giu");
      const matches = [...raw.matchAll(re)];
      if (matches.length) {
        const targetPos = Math.round(raw.length * (ratio ?? 0.5));
        const best = matches.reduce((a, b) => (Math.abs(a.index - targetPos) <= Math.abs(b.index - targetPos) ? a : b));
        const mark = el("mark", raw.slice(best.index, best.index + best[0].length), "word-link-hl");
        elNode.replaceChildren(raw.slice(0, best.index), mark, raw.slice(best.index + best[0].length));
        return true;
      }
    }
    return false;
  }

  function applyWordHighlight(card, gloss, idx, total, prefix = "he") {
    clearWordHighlight();
    if (!card) return;
    if (idx != null) {
      for (const n of panel?.querySelectorAll(`[data-align-idx="${prefix}-${idx}"]`) || []) {
        n.classList.add("is-linked-hover");
      }
    }
    if (!gloss || gloss === "-" || gloss === "—") return;
    const ratio = total > 1 && idx != null ? idx / (total - 1) : 0.5;
    const p = card.querySelector(".scripture-text");
    const sd = $("sd-scripture");
    const parts = gloss
      .split(/\s*\/\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of [gloss, ...parts]) {
      if (p) {
        const raw = p.textContent;
        if (highlightPhrase(p, part, ratio)) {
          activeHighlightCard = card;
          activeHighlightRaw = raw;
          if (sd) {
            const rawS = sd.textContent;
            if (highlightPhrase(sd, part, ratio)) activeSdRaw = rawS;
          }
          return;
        }
      }
    }
  }

  const foldOrig = (s) =>
    s
      .normalize("NFD")
      .replace(/[\u0591-\u05C7\p{M}\p{P}\p{S}]/gu, "")
      .toLowerCase();

  function wireOrigLine(lineEl, words, card, langName, prefix) {
    if (!lineEl || !words.length) return;
    const rawTokens = lineEl.textContent.trim().split(/\s+/).filter(Boolean);
    const normWords = words.map((w) => foldOrig(w[0]));
    let cursor = 0;
    const frag = document.createDocumentFragment();
    rawTokens.forEach((tok, tIdx) => {
      if (tIdx > 0) frag.append(" ");
      const nt = foldOrig(tok);
      let matchIdx = -1;
      for (let j = cursor; j < Math.min(cursor + 4, words.length); j++) {
        if (normWords[j] && nt && (normWords[j] === nt || normWords[j].includes(nt) || nt.includes(normWords[j]))) {
          matchIdx = j;
          cursor = j + 1;
          break;
        }
      }
      if (matchIdx === -1 && tIdx < words.length && rawTokens.length === words.length) {
        matchIdx = tIdx;
        cursor = tIdx + 1;
      }
      if (matchIdx >= 0) {
        const [surface, translit, gloss, morph, code] = words[matchIdx];
        const btn = el("button", tok, "orig-word");
        btn.type = "button";
        Object.assign(btn.dataset, {
          surface,
          translit: translit || "",
          gloss: gloss || "",
          morph: morph || "",
          strongs: code || "",
          aligned: "true",
          lang: langName,
          alignIdx: `${prefix}-${matchIdx}`,
        });
        btn.title = [gloss, translit, morph, code].filter(Boolean).join(" · ");
        btn.addEventListener("pointerenter", () => applyWordHighlight(card, gloss, matchIdx, words.length, prefix));
        btn.addEventListener("focus", () => applyWordHighlight(card, gloss, matchIdx, words.length, prefix));
        btn.addEventListener("pointerleave", clearWordHighlight);
        btn.addEventListener("blur", clearWordHighlight);
        frag.append(btn);
      } else {
        frag.append(tok);
      }
    });
    lineEl.replaceChildren(frag);
  }

  function buildWordStrip(words, card, lang, langName, prefix) {
    const strip = el("div", null, "aligned-words");
    strip.dir = lang === "grc" ? "ltr" : "rtl";
    words.forEach(([surface, translit, gloss, morph, code], idx) => {
      const token = el("button", null, "il-token il-linked");
      token.type = "button";
      Object.assign(token.dataset, {
        surface,
        translit: translit || "",
        gloss: gloss || "",
        morph: morph || "",
        strongs: code || "",
        aligned: "true",
        lang: langName,
        alignIdx: `${prefix}-${idx}`,
      });
      const word = el("span", surface, "il-surface");
      word.lang = lang;
      token.dir = "ltr";
      token.title = [gloss, translit, morph].filter(Boolean).join(" · ");
      token.append(word, el("span", gloss, "il-gloss"), el("small", code || ""));
      token.addEventListener("pointerenter", () => applyWordHighlight(card, gloss, idx, words.length, prefix));
      token.addEventListener("focus", () => applyWordHighlight(card, gloss, idx, words.length, prefix));
      token.addEventListener("pointerleave", clearWordHighlight);
      token.addEventListener("blur", clearWordHighlight);
      strip.append(token);
    });
    return strip;
  }

  bm.interlinear = async (card) => {
    const target = $("panel-language");
    if (target.querySelector(".alignment")) return;
    const box = el("section", "Loading word studies…", "alignment");
    target.append(box);
    const { book, chapter } = $("reader-actions").dataset;
    const lxxLine = target.querySelector(".lxx-line");
    try {
      const [rows, lxxRows] = await Promise.all([
        bm.data(book + ".gz"),
        lxxLine ? bm.data("lxx-" + book + ".gz").catch(() => null) : Promise.resolve(null),
      ]);
      const verseKey = chapter + ":" + card.dataset.verse;
      const words = rows[verseKey] || [];
      const origLine = target.querySelector(".original-line:not(.lxx-line)");
      const lang =
        origLine?.lang || card.querySelector(".original-line")?.lang || (words[0]?.[4]?.startsWith("H") ? "he" : "grc");
      const langName = { he: "Hebrew", arc: "Aramaic", grc: "Greek" }[lang] || "Original";
      const strip = buildWordStrip(words, card, lang, langName, "orig");

      wireOrigLine(origLine, words, card, langName, "orig");

      box.replaceChildren(
        el("h3", lang === "grc" ? "Berean Greek interlinear" : "Berean Hebrew interlinear"),
        el(
          "p",
          words.length
            ? "Hover any word to highlight the matching English. Select a word for grammar and concordance."
            : "No alignment in this edition.",
        ),
        strip,
      );

      // Septuagint (LXX) full morphological interlinear on Old Testament verses
      const lxxWords = lxxRows?.[verseKey] || [];
      if (lxxLine && lxxWords.length) {
        wireOrigLine(lxxLine, lxxWords, card, "Greek", "lxx");
        const lxxDetails = el("details", null, "alignment lxx-alignment");
        lxxDetails.open = true;
        const lxxSum = el("summary", "Septuagint (LXX) Greek interlinear");
        const lxxNote = el(
          "p",
          "Rahlfs LXX morphology & Strong’s numbers (CC BY-NC-SA 4.0). Hover to highlight English; select for full parsing.",
        );
        const lxxStrip = buildWordStrip(lxxWords, card, "grc", "Greek", "lxx");
        lxxDetails.append(lxxSum, lxxNote, lxxStrip);
        target.append(lxxDetails);
      }

      // Also wire Jude/Philemon static .interlinear-strip tokens if present
      const staticTokens = [...target.querySelectorAll(".interlinear-strip .il-token")];
      staticTokens.forEach((tok) => {
        tok.addEventListener("pointerenter", () =>
          applyWordHighlight(card, tok.dataset.gloss, null, staticTokens.length),
        );
        tok.addEventListener("focus", () => applyWordHighlight(card, tok.dataset.gloss, null, staticTokens.length));
        tok.addEventListener("pointerleave", clearWordHighlight);
        tok.addEventListener("blur", clearWordHighlight);
      });
    } catch {
      box.textContent = "Word data unavailable. Reopen the verse to retry.";
    }
  };

  bm.concordance = (code, host) => {
    const details = el("details", null, "concordance");
    const title = el("summary", "Find all verses · " + code);
    details.append(title);
    host.append(details);
    details.ontoggle = async () => {
      if (!details.open || details.children.length > 1) return;
      title.textContent = "Loading references…";
      try {
        const key = code[0] + Math.floor(Number(code.slice(1)) / 100);
        const [index, books] = await Promise.all([bm.data("refs-" + key + ".gz"), bm.books()]);
        const refs = index[code] || [];
        title.textContent =
          refs.length + (refs.length === 1 ? " verse" : " verses") + " in the Berean tables · " + code;
        const groups = el("dl", null, "concordance-books");
        const linksByBook = new Map();
        const more = el("button", "Show more", "reader-nav-btn");
        more.type = "button";
        details.append(groups, more);
        let offset = 0;
        more.onclick = () => {
          for (const ref of refs.slice(offset, offset + 40)) {
            const split = ref.lastIndexOf(" ");
            const name = ref.slice(0, split);
            const verse = ref.slice(split + 1);
            const book = books.find((b) => b.title === name);
            if (!book) continue;
            let links = linksByBook.get(name);
            if (!links) {
              const row = el("div");
              links = el("dd");
              row.append(el("dt", name), links);
              groups.append(row);
              linksByBook.set(name, links);
            }
            const a = el("a", verse, "xref-chip xref-local");
            a.setAttribute("aria-label", ref);
            a.href = root + bm.href(book, verse);
            links.append(a);
          }
          offset += 40;
          more.hidden = offset >= refs.length;
        };
        more.click();
      } catch {
        title.textContent = "References unavailable · close and retry";
      }
    };
  };
  let request = 0;
  bm.lexicon = async (query, language, cards) => {
    const grid = $("lex-grid"),
      id = ++request;
    for (const n of grid.querySelectorAll(".dictionary")) {
      n.remove();
    }
    if (!query) {
      grid.classList.toggle("is-single", cards.filter((c) => !c.hidden).length === 1);
      return;
    }
    const status = $("lex-status");
    try {
      const results = await bm.dictionary(query, language);
      if (id !== request) return;
      for (const item of results) {
        const existing = cards.find((c) => c.id === item.code && !c.hidden);
        if (existing) {
          if (!existing.querySelector(".concordance")) {
            const host = existing.querySelector(".lex-card-foot") || existing;
            bm.concordance(item.code, host);
          }
          continue;
        }
        const isGreek = item.language === "Greek";
        const langCls = isGreek ? "lang-greek" : item.language === "Hebrew" ? "lang-hebrew" : "lang-aramaic";
        const langAttr = isGreek ? "grc" : item.language === "Hebrew" ? "he" : "arc";
        const box = el("article", null, "lex-card dictionary " + langCls);
        if (!document.getElementById(item.code)) box.id = item.code;

        const head = el("div", null, "lex-card-head");
        const badge = el("a", item.language + " · " + item.code, "lex-badge " + langCls);
        badge.href = "#" + item.code;
        head.append(badge, el("span", "Strong’s Dictionary", "lex-source"));

        const headword = el("div", null, "lex-headword-block");
        const wordRow = el("h2", null, "lex-card-word");
        const lemma = el("span", item.lemma, "lex-lemma");
        lemma.lang = langAttr;
        lemma.dir = isGreek ? "ltr" : "rtl";
        wordRow.append(lemma);
        if (item.translit) wordRow.append(el("span", item.translit, "lex-translit"));
        headword.append(wordRow);
        if (item.def) {
          const def = el("p", null, "lex-primary-def");
          def.append(bm.scriptNodes(item.def, { linkStrongs: true }));
          headword.append(def);
        }

        box.append(head, headword);

        if (item.gloss || item.derivation) {
          const details = el("dl", null, "lex-details");
          if (item.gloss) {
            const row = el("div", null, "lex-detail-row");
            const dd = el("dd");
            dd.append(bm.scriptNodes(item.gloss, { linkStrongs: true }));
            row.append(el("dt", "KJV Usage"), dd);
            details.append(row);
          }
          if (item.derivation) {
            const row = el("div", null, "lex-detail-row");
            const dd = el("dd");
            dd.append(bm.scriptNodes(item.derivation, { linkStrongs: true }));
            row.append(el("dt", "Derivation"), dd);
            details.append(row);
          }
          box.append(details);
        }

        const foot = el("div", null, "lex-card-foot");
        bm.concordance(item.code, foot);
        foot.append(el("small", "Strong’s Dictionary · Open Scriptures", "lex-attribution"));
        box.append(foot);
        grid.append(box);
      }
      const totalVisible = grid.querySelectorAll(".lex-card:not([hidden])").length;
      grid.classList.toggle("is-single", totalVisible === 1);
      status.hidden = results.length > 0 || cards.some((c) => !c.hidden);
      status.textContent = "No matching dictionary entries.";
      $("lex-hint").hidden = true;
    } catch {
      if (id === request) {
        status.hidden = false;
        status.textContent = "Full dictionary unavailable. Showing local study notes only.";
      }
    }
  };
})();

if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker
    .register(window.BIBLEMARROW_ROOT + "sw.js")
    .then(async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await fetch(location.pathname);
    })
    .catch(() => {});
}
