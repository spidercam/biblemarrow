(() => {
  const ROOT = window.BIBLEMARROW_ROOT || "";

  const html = document.documentElement;
  const translations = new Map([
    ["BSB", "Berean Standard Bible"],
    ["KJV", "King James Version"],
    ["WEB", "World English Bible"],
  ]);
  const picker = document.querySelector(".translation");
  const params = new URLSearchParams(location.search);
  const requested = params.get("version")?.toUpperCase();
  let saved;
  try {
    saved = localStorage.getItem("biblemarrow-version");
  } catch {
    /* Storage disabled */
  }
  let version = translations.has(requested) ? requested : translations.has(saved) ? saved : "BSB";

  const versionListeners = [];
  if (picker) {
    const passages = Array.from(document.querySelectorAll(".scripture-text"));
    for (const passage of passages) passage.dataset.bsb = passage.textContent;

    const compactVersion = document.createElement("select");
    if (picker.closest(".reader-bar")) {
      compactVersion.className = "compact-version";
      compactVersion.setAttribute("aria-label", "English translation");
      for (const [code, name] of translations) {
        const option = new Option(code, code);
        option.setAttribute("aria-label", code + " — " + name);
        compactVersion.add(option);
      }
      compactVersion.addEventListener("change", () => {
        changeVersion(compactVersion.value);
      });
      picker.append(compactVersion);
    }
    const readingTime = document.querySelector(".chapter-time");
    function showVersion() {
      if (readingTime) readingTime.textContent = ` · ${readingTime.dataset[version.toLowerCase()]} min read`;
      compactVersion.value = version;
      document.getElementById("version-name").textContent = translations.get(version);
      for (const button of picker.querySelectorAll("button")) {
        const code = button.dataset.version;
        button.title = translations.get(code);
        button.setAttribute("aria-label", code + " — " + translations.get(code));
        button.setAttribute("aria-pressed", String(code === version));
      }
      for (const passage of passages) {
        passage.textContent = passage.dataset[version.toLowerCase()];
        passage.classList.toggle("omitted", !passage.textContent);
        passage.title = passage.textContent ? "" : "No separate verse in this edition";
      }
      for (const fn of versionListeners) fn();
    }

    showVersion();
    picker.hidden = false;
    picker.addEventListener("click", (event) => {
      const selected = event.target.closest("button[data-version]");
      if (selected) changeVersion(selected.dataset.version);
    });
    function changeVersion(code) {
      const bar = picker.closest(".reader-bar") || picker;
      const bottom = bar.getBoundingClientRect().bottom;
      const anchor = passages.find((p) => p.getBoundingClientRect().bottom > bottom);
      const top = anchor?.getBoundingClientRect().top;
      version = code;
      try {
        localStorage.setItem("biblemarrow-version", version);
      } catch {
        /* Storage disabled */
      }
      const url = new URL(location.href);
      url.searchParams.set("version", version);
      history.replaceState(null, "", url);
      showVersion();
      if (anchor && scrollY > 0 && !document.getElementById("verse-quick-jump")?.value)
        scrollBy(0, anchor.getBoundingClientRect().top - top);
      for (const input of document.querySelectorAll("#global-finder, #modal-finder, #verse-quick-jump")) {
        if (input.value) input.dispatchEvent(new Event("input"));
      }
    }
  }

  // Theme toggle (preserves user's preferred light/paper theme when returning from dark)
  document.querySelector(".nav-link.active")?.setAttribute("aria-current", "page");
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    function updateThemeButton() {
      const dark = html.dataset.theme === "dark";
      themeBtn.setAttribute("aria-pressed", String(dark));
      themeBtn.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    }
    updateThemeButton();
    new MutationObserver(updateThemeButton).observe(html, { attributeFilter: ["data-theme"] });
    themeBtn.addEventListener("click", () => {
      const current = html.getAttribute("data-theme") || "light";
      let next;
      if (current === "dark") {
        const preferredLight = window.Marrow?.get("lightTheme", "light") || "light";
        next = preferredLight === "paper" ? "paper" : "light";
      } else {
        window.Marrow?.put("lightTheme", current);
        next = "dark";
      }
      html.setAttribute("data-theme", next);
      try {
        localStorage.setItem("biblemarrow-theme", next);
      } catch {
        /* Storage disabled */
      }
    });
  }

  const bm = window.Marrow;
  bm.bindDialogBackdrop = (dialog) => {
    dialog.addEventListener("click", (e) => {
      if (e.target !== dialog || (e.clientX === 0 && e.clientY === 0)) return;
      const r = dialog.getBoundingClientRect();
      if (e.clientX < r.left || e.clientY < r.top || e.clientX > r.right || e.clientY > r.bottom) dialog.close();
    });
  };
  bm.version = () => version;
  bm.onVersionChange = (fn) => {
    versionListeners.push(fn);
  };
  bm.escapeHtml = escapeHtml;
  bm.copyText = copyText;

  const compactToggle = document.querySelector(".compact-toggle");
  if (compactToggle) {
    const checkbox = compactToggle.querySelector("input");
    checkbox.checked = bm.get("compactLibrary", false);
    checkbox.addEventListener("change", () => bm.put("compactLibrary", checkbox.checked));
    compactToggle.hidden = false;
  }

  function resultHref(item) {
    const url = new URL(ROOT + item.url, location.href);
    if (item.kind === "verse") url.searchParams.set("version", item.lang || version);
    else if (item.kind === "commentary") url.searchParams.set("version", version);
    return escapeHtml(url.href);
  }

  function attachFinder(input, resultsEl, { prefix, onSelect } = {}) {
    const controls = bm.filters(input, resultsEl, runSearch);
    let generation = 0;
    let debounceTimer = null;
    let activeIndex = -1;

    function setExpanded(open) {
      resultsEl.hidden = !open;
      input.setAttribute("aria-expanded", String(open));
      if (!open) {
        activeIndex = -1;
        input.removeAttribute("aria-activedescendant");
      }
    }

    function dismiss() {
      generation++;
      clearTimeout(debounceTimer);
      setExpanded(false);
    }

    function updateActive(nextIdx) {
      const options = Array.from(resultsEl.querySelectorAll('a[role="option"]'));
      if (!options.length) {
        activeIndex = -1;
        input.removeAttribute("aria-activedescendant");
        return;
      }
      activeIndex = Math.max(-1, Math.min(nextIdx, options.length - 1));
      options.forEach((opt, i) => {
        const selected = i === activeIndex;
        opt.setAttribute("aria-selected", String(selected));
      });
      if (activeIndex >= 0) {
        const active = options[activeIndex];
        input.setAttribute("aria-activedescendant", active.id);
        active.scrollIntoView({ block: "nearest" });
      } else {
        input.removeAttribute("aria-activedescendant");
      }
    }

    async function runSearch() {
      const q = input.value.trim();
      if (!q) {
        dismiss();
        resultsEl.innerHTML = "";
        return;
      }
      const request = ++generation;
      resultsEl.innerHTML =
        '<div class="finder-item finder-status" role="status"><span>Searching…</span><button type="button" class="finder-cancel">Cancel</button></div>';
      const statusText = resultsEl.querySelector(".finder-status span");
      resultsEl.querySelector(".finder-cancel")?.addEventListener("click", () => {
        if (request !== generation) return;
        generation++;
        resultsEl.innerHTML = '<div class="finder-item" role="status">Search cancelled.</div>';
      });
      setExpanded(true);
      let matches;
      try {
        matches = await bm.search(q, version, controls, () => request === generation, {
          progress: (n, total, unit = "books") => {
            if (request === generation && statusText) {
              statusText.textContent = `Searching ${unit} (${n} of ${total})…`;
            }
          },
        });
      } catch {
        if (request === generation)
          resultsEl.innerHTML =
            '<div class="finder-item" role="status">Search data unavailable. Check your connection and try again.</div>';
        return;
      }
      if (request !== generation) return;

      activeIndex = -1;
      input.removeAttribute("aria-activedescendant");
      if (matches.length === 0) {
        resultsEl.innerHTML = `<div class="finder-item finder-empty"><div class="finder-item-sub">No matching verse, commentary, or word study found.</div></div>`;
      } else {
        resultsEl.innerHTML = matches
          .map((m, idx) => {
            const isOtherVer = m.kind === "verse" && m.lang && m.lang !== version;
            const badge = isOtherVer
              ? `<span class="finder-version-badge">${escapeHtml(m.lang)}</span> `
              : m.kind === "verse"
                ? `${escapeHtml(m.lang || version)} · `
                : "";
            return `
            <a id="${prefix}-opt-${idx}" role="option" aria-selected="false" class="finder-item" href="${resultHref(m)}">
              <div class="finder-item-top">
                <span class="finder-item-title">${escapeHtml(m.title)}</span>
                <span class="finder-item-sub">${badge}${escapeHtml(m.subtitle)}</span>
              </div>
              <div class="finder-item-snip">${escapeHtml(m.snippet)}</div>
            </a>
          `;
          })
          .join("");
      }
      const all = document.createElement("a");
      all.href =
        ROOT +
        "search/?" +
        new URLSearchParams({
          q,
          version,
          scope: controls.scope.value,
          book: controls.book.value,
          author: controls.author.value,
        });
      all.className = "finder-item all-results";
      all.textContent = "View all results and filters →";
      all.id = prefix + "-opt-" + matches.length;
      all.setAttribute("role", "option");
      all.setAttribute("aria-selected", "false");
      resultsEl.append(all);
      const needles = (q.replace(/[“”]/g, '"').match(/"[^"]+"|[^\s"]+/g) || [])
        .map((t) => t.replaceAll('"', "").trim())
        .filter((t) => t.length >= 2);
      for (const titleEl of resultsEl.querySelectorAll(".finder-item-title")) {
        titleEl.replaceChildren(bm.scriptNodes(titleEl.textContent));
      }
      const loose = controls.scope.value === "original";
      const re = needles.length
        ? new RegExp(
            "(" +
              needles
                .map((t) => (loose ? bm.matcher(t, false, true).source : t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
                .join("|") +
              ")",
            loose ? "giu" : "gi",
          )
        : null;
      for (const el of resultsEl.querySelectorAll(".finder-item-snip")) {
        const text = el.textContent;
        if (re) {
          const source = loose ? text.normalize("NFD") : text;
          const parts = source.split(re);
          if (parts.length >= 3) {
            el.replaceChildren(
              ...parts.map((part, i) => {
                const out = loose ? part.normalize("NFC") : part;
                if (i % 2 === 0) return bm.scriptNodes(out);
                const mark = document.createElement("mark");
                mark.append(bm.scriptNodes(out));
                return mark;
              }),
            );
            continue;
          }
        }
        el.replaceChildren(bm.scriptNodes(text));
      }
      setExpanded(true);
    }

    input.addEventListener("input", () => {
      generation++;
      const q = input.value.trim();
      clearTimeout(debounceTimer);
      if (!q) {
        dismiss();
        resultsEl.innerHTML = "";
        return;
      }
      debounceTimer = setTimeout(runSearch, 150);
    });

    input.addEventListener("keydown", (event) => {
      if (resultsEl.hidden) return;
      const options = Array.from(resultsEl.querySelectorAll('a[role="option"]'));
      if (event.key === "ArrowDown") {
        event.preventDefault();
        updateActive(activeIndex + 1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        updateActive(activeIndex - 1);
      } else if (event.key === "Enter" && options.length) {
        event.preventDefault();
        const target = options[Math.max(activeIndex, 0)];
        if (onSelect) onSelect();
        target.click();
      } else if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      }
    });

    resultsEl.addEventListener("click", (e) => {
      if (e.target.closest("a") && onSelect) onSelect();
    });

    input.addEventListener("focus", () => {
      if (input.value.trim() && resultsEl.hidden) runSearch();
    });

    return { dismiss, runSearch };
  }

  // Home page inline finder
  const finderInput = document.getElementById("global-finder");
  const finderResults = document.getElementById("finder-results");
  let homeFinder = null;
  if (finderInput && finderResults) {
    homeFinder = attachFinder(finderInput, finderResults, { prefix: "home-finder" });
    document.addEventListener("click", (e) => {
      if (
        !finderResults.contains(e.target) &&
        e.target !== finderInput &&
        !picker?.contains(e.target) &&
        !e.target.closest(".search-scope")
      ) {
        homeFinder.dismiss();
      }
    });
  }

  // Global Search Modal (accessible on all pages via header trigger, `/`, or Cmd/Ctrl+K)
  const searchModal = document.getElementById("search-modal");
  const searchTrigger = document.getElementById("search-trigger");
  const modalInput = document.getElementById("modal-finder");
  const modalResults = document.getElementById("modal-finder-results");
  const modalClose = document.getElementById("search-modal-close");
  let openSearchModal = null;
  if (searchModal && modalInput && modalResults) {
    const modalFinder = attachFinder(modalInput, modalResults, {
      prefix: "modal-finder",
      onSelect: () => searchModal.close(),
    });

    openSearchModal = function openSearchModal() {
      if (!searchModal.open) searchModal.showModal();
      modalInput.focus();
      modalInput.select();
      if (modalInput.value.trim()) modalFinder.runSearch();
    };

    searchTrigger?.addEventListener("click", openSearchModal);
    modalClose?.addEventListener("click", () => searchModal.close());
    bm.bindDialogBackdrop(searchModal);
    searchModal.addEventListener("close", () => {
      modalFinder.dismiss();
    });
  }

  // Books modal
  const booksModal = document.getElementById("books-modal");
  const booksTrigger = document.getElementById("books-trigger");
  const booksClose = document.getElementById("books-modal-close");
  const booksFilter = document.getElementById("books-filter");
  if (booksModal && (booksTrigger || document.querySelector("[data-open-books]"))) {
    function openBooksModal() {
      if (!booksModal.open) booksModal.showModal();
      if (booksFilter) {
        booksFilter.value = "";
        filterBooksModal();
        if (!matchMedia("(hover:none)").matches) booksFilter.focus();
      }
    }
    function filterBooksModal() {
      if (!booksFilter) return;
      const q = booksFilter.value.trim().toLowerCase();
      for (const group of booksModal.querySelectorAll(".books-modal-group")) {
        let shown = 0;
        for (const item of group.querySelectorAll(".books-modal-item")) {
          const title = (item.querySelector("span")?.textContent || "").toLowerCase();
          const match = !q || title.includes(q) || title.replace(/\s+/g, "").includes(q.replace(/\s+/g, ""));
          item.hidden = !match;
          if (match) shown++;
        }
        group.hidden = shown === 0;
      }
      const body = booksModal.querySelector(".books-modal-body");
      if (body) {
        for (const h2 of body.querySelectorAll("h2")) {
          let sibling = h2.nextElementSibling;
          let anyVisible = false;
          while (sibling && sibling.tagName !== "H2") {
            if (!sibling.hidden) {
              anyVisible = true;
              break;
            }
            sibling = sibling.nextElementSibling;
          }
          h2.hidden = !anyVisible;
        }
      }
    }
    booksTrigger?.addEventListener("click", openBooksModal);
    for (const btn of document.querySelectorAll("[data-open-books]")) {
      btn.addEventListener("click", openBooksModal);
    }
    booksFilter?.addEventListener("input", filterBooksModal);
    booksFilter?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        const first = booksModal.querySelector(".books-modal-item:not([hidden])");
        if (first) {
          e.preventDefault();
          first.click();
        }
      }
    });
    for (const button of booksModal.querySelectorAll("[data-jump]")) {
      button.addEventListener("click", () => {
        if (booksFilter?.value) {
          booksFilter.value = "";
          filterBooksModal();
        }
        const heading = booksModal.querySelector("#books-" + button.dataset.jump);
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ block: "start" });
      });
    }
    booksClose?.addEventListener("click", () => booksModal.close());
    bm.bindDialogBackdrop(booksModal);
  }

  // Further Reading Modal (book header)
  const frModal = document.getElementById("further-reading-modal");
  const frTrigger = document.getElementById("further-reading-trigger");
  const frClose = document.getElementById("further-reading-close");
  if (frModal && frTrigger) {
    frTrigger.addEventListener("click", () => {
      if (!frModal.open) frModal.showModal();
    });
    frClose?.addEventListener("click", () => frModal.close());
    bm.bindDialogBackdrop(frModal);
  }

  document.addEventListener("keydown", (e) => {
    if (document.querySelector("dialog.journal[open]")) return;
    const inEditable = e.target.matches("input,textarea,select");
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      if (!openSearchModal) return;
      e.preventDefault();
      openSearchModal();
    } else if (e.key === "/" && !inEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (!finderInput && !openSearchModal) return;
      e.preventDefault();
      if (finderInput) {
        finderInput.focus();
      } else {
        openSearchModal();
      }
    } else if (e.key === "Escape" && homeFinder && !finderResults.hidden) {
      e.preventDefault();
      finderInput.focus();
      homeFinder.dismiss();
    }
  });

  document.querySelectorAll(".filter-pills").forEach((group) => {
    for (const button of group.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.classList.contains("active")));
    }
    group.addEventListener("click", (event) => {
      const selected = event.target.closest("button");
      if (!selected) return;
      for (const button of group.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button === selected));
      }
    });
  });

  async function copyText(str, btn) {
    if (btn.classList.contains("copied")) return;
    try {
      await navigator.clipboard.writeText(str);
      btn.classList.add("copied");
      if (btn.classList.contains("icon-btn")) {
        const origHtml = btn.innerHTML;
        const origTitle = btn.title;
        btn.innerHTML = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
        btn.title = "Copied";
        setTimeout(() => {
          btn.innerHTML = origHtml;
          btn.title = origTitle;
          btn.classList.remove("copied");
        }, 1300);
      } else {
        const orig = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = orig;
          btn.classList.remove("copied");
        }, 1300);
      }
    } catch {
      window.prompt("Copy this text", str);
    }
  }

  function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
})();
