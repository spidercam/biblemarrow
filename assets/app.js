(function () {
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
  try { saved = localStorage.getItem("biblemarrow-version"); } catch { /* Storage disabled */ }
  let version = translations.has(requested) ? requested : translations.has(saved) ? saved : "BSB";

  let onVersionChange = null;
  if (picker) {
    const passages = Array.from(document.querySelectorAll(".scripture-text"));
    for (const passage of passages) passage.dataset.bsb = passage.textContent;

    function showVersion() {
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
      if (onVersionChange) onVersionChange();
    }

    showVersion();
    picker.hidden = false;
    picker.addEventListener("click", event => {
      const selected = event.target.closest("button[data-version]");
      if (!selected) return;
      const bar = picker.closest(".reader-bar") || picker;
      const bottom = bar.getBoundingClientRect().bottom;
      const anchor = passages.find(p => p.getBoundingClientRect().bottom > bottom);
      const top = anchor?.getBoundingClientRect().top;
      version = selected.dataset.version;
      try { localStorage.setItem("biblemarrow-version", version); } catch { /* Storage disabled */ }
      const url = new URL(location.href);
      url.searchParams.set("version", version);
      history.replaceState(null, "", url);
      showVersion();
      if (anchor && scrollY > 0 && !document.getElementById("verse-quick-jump")?.value) scrollBy(0, anchor.getBoundingClientRect().top - top);
      for (const input of document.querySelectorAll("#global-finder, #modal-finder, #verse-quick-jump")) {
        if (input.value) input.dispatchEvent(new Event("input"));
      }
    });
  }

  // Theme toggle (preserves user's preferred light/paper theme when returning from dark)
  document.querySelector(".nav-link.active")?.setAttribute("aria-current", "page");
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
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
      try { localStorage.setItem("biblemarrow-theme", next); } catch { /* Storage disabled */ }
    });
  }

  const bm = window.Marrow;
  bm.version = () => version;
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
      resultsEl.innerHTML = '<div class="finder-item" role="status">Searching…</div>';
      setExpanded(true);
      let matches;
      try {
        matches = await bm.search(q, version, controls, () => request === generation);
      } catch {
        if (request === generation) resultsEl.innerHTML = '<div class="finder-item" role="status">Search data unavailable. Check your connection and try again.</div>';
        return;
      }
      if (request !== generation) return;

      activeIndex = -1;
      input.removeAttribute("aria-activedescendant");
      if (matches.length === 0) {
        resultsEl.innerHTML = `<div class="finder-item finder-empty"><div class="finder-item-sub">No matching verse, commentary, or word study found.</div></div>`;
      } else {
        resultsEl.innerHTML = matches.map((m, idx) => {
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
        }).join("");
      }
      const all = document.createElement("a");
      all.href = ROOT+"search/?"+new URLSearchParams({q,version,scope:controls.scope.value,
        book:controls.book.value,author:controls.author.value});
      all.className = "finder-item all-results";
      all.textContent = "View all results and filters →";
      all.id = prefix+"-opt-"+matches.length;
      all.setAttribute("role","option");
      all.setAttribute("aria-selected","false");
      resultsEl.append(all);
      const needles = (q.replace(/[“”]/g, '"').match(/"[^"]+"|[^\s"]+/g) || [])
        .map(t => t.replaceAll('"', "").trim())
        .filter(t => t.length >= 2);
      for (const titleEl of resultsEl.querySelectorAll(".finder-item-title")) {
        titleEl.replaceChildren(bm.scriptNodes(titleEl.textContent));
      }
      const loose = controls.scope.value === "original";
      const re = needles.length
        ? new RegExp(
            "(" +
              needles
                .map(t => (loose ? bm.matcher(t, false, true).source : t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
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
            el.replaceChildren(...parts.map((part, i) => {
              const out = loose ? part.normalize("NFC") : part;
              if (i % 2 === 0) return bm.scriptNodes(out);
              const mark = document.createElement("mark");
              mark.append(bm.scriptNodes(out));
              return mark;
            }));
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
        const target = options[activeIndex >= 0 ? activeIndex : 0];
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
      if (!finderResults.contains(e.target) && e.target !== finderInput && !picker?.contains(e.target) && !e.target.closest(".search-scope")) {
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
  if (searchModal && modalInput && modalResults) {
    const modalFinder = attachFinder(modalInput, modalResults, {
      prefix: "modal-finder",
      onSelect: () => searchModal.close(),
    });

    function openSearchModal() {
      if (!searchModal.open) searchModal.showModal();
      modalInput.focus();
      modalInput.select();
      if (modalInput.value.trim()) modalFinder.runSearch();
    }

    searchTrigger?.addEventListener("click", openSearchModal);
    modalClose?.addEventListener("click", () => searchModal.close());
    searchModal.addEventListener("click", (e) => {
      if (e.target === searchModal) searchModal.close();
    });
    searchModal.addEventListener("close", () => {
      modalFinder.dismiss();
    });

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
              if (!sibling.hidden) { anyVisible = true; break; }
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
          if (first) { e.preventDefault(); first.click(); }
        }
      });
      for (const button of booksModal.querySelectorAll("[data-jump]")) {
        button.addEventListener("click", () => {
          if (booksFilter && booksFilter.value) {
            booksFilter.value = "";
            filterBooksModal();
          }
          const heading = booksModal.querySelector("#books-" + button.dataset.jump);
          heading?.focus({ preventScroll: true });
          heading?.scrollIntoView({ block: "start" });
        });
      }
      booksClose?.addEventListener("click", () => booksModal.close());
      booksModal.addEventListener("click", (e) => {
        if (e.target === booksModal) booksModal.close();
      });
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
      frModal.addEventListener("click", (e) => {
        if (e.target === frModal) frModal.close();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (document.querySelector("dialog.journal[open]")) return;
      const inEditable = e.target.matches("input,textarea,select");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearchModal();
      } else if (e.key === "/" && !inEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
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
  }

  document.querySelectorAll(".filter-pills").forEach(group => {
    for (const button of group.querySelectorAll("button")) {
      button.setAttribute("aria-pressed", String(button.classList.contains("active")));
    }
    group.addEventListener("click", event => {
      const selected = event.target.closest("button");
      if (!selected) return;
      for (const button of group.querySelectorAll("button")) {
        button.setAttribute("aria-pressed", String(button === selected));
      }
    });
  });

  const quickJump = document.getElementById("verse-quick-jump");
  const verseCards = Array.from(document.querySelectorAll(".verse-card"));
  const progressBar = document.getElementById("reading-progress-bar");
  if (verseCards.length) {
    const studyLayout = document.querySelector(".study-layout");
    const tools = document.getElementById("tools");
    const toolsPanel = document.getElementById("study-tools");
    const status = document.getElementById("verse-status");
    const desktopMQ = window.matchMedia("(min-width: 1040px)");
    let activeCard = null;
    let visible = verseCards;

    function setToolsOpen(open) {
      if (!tools || !toolsPanel) return;
      tools.setAttribute("aria-expanded", String(open));
      toolsPanel.hidden = !open;
    }
    const closeTools = () => setToolsOpen(false);
    tools?.addEventListener("click", () => {
      const next = tools.getAttribute("aria-expanded") !== "true";
      setToolsOpen(next);
      if (next) quickJump?.focus();
    });
    document.addEventListener("click", (e) => {
      if (!toolsPanel || toolsPanel.hidden) return;
      if (!toolsPanel.contains(e.target) && !tools.contains(e.target)) {
        closeTools();
      }
    });

    function getCardSearchParts(card) {
      const scripture = (card.querySelector(".scripture-text")?.textContent || "").toLowerCase();
      const notesChunks = [];
      for (const el of card.querySelectorAll(".original-line, .il-token, .lex-pill, .commentary-item")) {
        notesChunks.push(el.textContent || "");
      }
      const notesText = notesChunks.join(" ").toLowerCase();
      return { scripture, notesText, combined: `${card.dataset.ref || ""} ${scripture} ${notesText}`.toLowerCase() };
    }

    function filterBook() {
      const q = (quickJump?.value || "").trim().toLowerCase();
      const numMatch = q.match(/^(?:[a-z]+\s+)?(?:(?:v\.?\s*)|(?:1:))?(\d+)(?:\s*-\s*(\d+))?$/);
      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      visible = verseCards.filter(card => {
        if (!q) {
          card.hidden = false;
          return true;
        }
        let match = false;
        if (numMatch) {
          const v = Number(card.dataset.verse);
          const start = Number(numMatch[1]);
          const end = numMatch[2] ? Math.max(start, Number(numMatch[2])) : start;
          match = v >= start && v <= end;
        } else {
          const { combined } = getCardSearchParts(card);
          match = tokens.every((t) => combined.includes(t));
        }
        card.hidden = !match;
        return match;
      });
      const sections = new Set(visible.map(card => card.dataset.section));
      document.querySelectorAll(".pericope-group").forEach(group => {
        group.hidden = !sections.has(group.dataset.section);
      });
      if (status) {
        status.hidden = !q;
        status.textContent = visible.length
          ? `${visible.length} matching ${visible.length === 1 ? "verse" : "verses"}`
          : "No matching verses. Try another word or verse number.";
      }
      updatePosition();
    }

    // Verse Study Workbench Panel (Docked split-pane on desktop, slide-over sheet on mobile/tablet)
    const studyMain = document.querySelector(".study-main");
    const studyPanel = document.getElementById("study-drawer");
    const studyBackdrop = document.getElementById("study-backdrop");
    const sdRef = document.getElementById("sd-ref");
    const sdSection = document.getElementById("sd-section");
    const sdScripture = document.getElementById("sd-scripture");
    const sdCompareList = document.getElementById("sd-compare-list");
    const sdBody = document.getElementById("sd-body");
    const sdPrev = document.getElementById("sd-prev");
    const sdNext = document.getElementById("sd-next");
    const sdCopy = document.getElementById("sd-copy");
    const sdLink = document.getElementById("sd-link");
    const sdClose = document.getElementById("sd-close");
    const sdTabsRef = document.getElementById("sd-tabs-ref");
    const panelToggle = document.getElementById("study-panel-toggle");

    const tabButtons = Array.from(document.querySelectorAll(".study-tab"));
    const tabPanels = {
      commentaries: document.getElementById("panel-commentaries"),
      language: document.getElementById("panel-language"),
      xrefs: document.getElementById("panel-xrefs"),
    };
    const countCommentaries = document.getElementById("count-commentaries");
    const countLanguage = document.getElementById("count-language");
    const countXrefs = document.getElementById("count-xrefs");
    const sdCommToolbar = document.getElementById("sd-comm-toolbar");
    const sdAuthorPills = document.getElementById("sd-author-pills");
    const sdCollapseAll = document.getElementById("sd-collapse-all");
    const sdCommList = document.getElementById("sd-comm-list");
    const sdModernWrap = document.getElementById("sd-modern-wrap");

    const favorites = new Set(bm.get("favorites",[]));
    const chapterPath = document.getElementById("reader-actions").dataset.path;
    const resume = params.has("resume") && bm.get("history",[]).find(h =>
      h.url === chapterPath + location.search + location.hash)?.study;
    let word = null;
    let pendingWords;
    let drawerCard = null;
    let activeTab = bm.get("tab","commentaries");
    let preferredAuthor = bm.get("author","all");
    let currentAuthorFilter = "all";
    let commDefaultOpen = bm.get("commDefaultOpen", true);
    let commAuthorOpen = bm.get("commAuthorOpen", {});
    if (!commAuthorOpen || typeof commAuthorOpen !== "object") commAuthorOpen = {};

    function isPanelVisible() {
      if (!studyPanel) return false;
      if (desktopMQ.matches) {
        return !studyLayout?.classList.contains("panel-collapsed");
      }
      return studyPanel.classList.contains("is-open");
    }

    function syncPanelToggle() {
      if (!panelToggle) return;
      const open = isPanelVisible();
      panelToggle.setAttribute("aria-pressed", String(open));
      panelToggle.textContent = open ? "Hide study" : "Study panel";
    }

    function showStudyPanel({ focusPanel = false } = {}) {
      if (!studyPanel) return;
      if (desktopMQ.matches) {
        studyLayout?.classList.remove("panel-collapsed");
        if (studyBackdrop) studyBackdrop.hidden = true;
        document.body.classList.remove("study-sheet-open");
      } else {
        studyPanel.classList.add("is-open");
        if (studyBackdrop) studyBackdrop.hidden = false;
        document.body.classList.add("study-sheet-open");
        bm.modalStudy(true);
        if (focusPanel) studyPanel.focus({preventScroll:true});
      }
      syncPanelToggle();
    }

    function hideStudyPanel() {
      if (!studyPanel) return;
      if (desktopMQ.matches) {
        studyLayout?.classList.add("panel-collapsed");
      } else {
        bm.modalStudy(false);
        studyPanel.classList.remove("is-open");
        drawerCard?.querySelector(".chapter-vnum")?.focus({preventScroll:true});
        if (studyBackdrop) studyBackdrop.hidden = true;
        document.body.classList.remove("study-sheet-open");
      }
      syncPanelToggle();
    }

    panelToggle?.addEventListener("click", () => {
      if (isPanelVisible()) hideStudyPanel();
      else if (drawerCard) showStudyPanel({ focusPanel: !desktopMQ.matches });
      else if (visible.length) openStudyDrawer(visible[0]);
    });

    desktopMQ.addEventListener("change", () => {
      if (desktopMQ.matches) {
        bm.modalStudy(false);
        studyPanel?.classList.remove("is-open");
        if (studyBackdrop) studyBackdrop.hidden = true;
        document.body.classList.remove("study-sheet-open");
        if (!drawerCard && visible.length) {
          openStudyDrawer(visible[0], { updateHash: false, reveal: false });
        }
      }
      syncPanelToggle();
    });

    function setActiveTab(name) {
      if (!tabPanels[name]) return;
      activeTab = name;
      bm.put("tab",name);
      if (name === "language" && drawerCard) pendingWords = bm.interlinear(drawerCard);
      for (const btn of tabButtons) {
        const selected = btn.dataset.tab === name;
        btn.tabIndex = selected ? 0 : -1;
        btn.setAttribute("aria-selected", String(selected));
      }
      for (const [key, panel] of Object.entries(tabPanels)) {
        if (panel) panel.hidden = key !== name;
      }
      if (sdBody) sdBody.scrollTop = 0;
      studyPanel?.classList.remove("is-scrolled");
    }

    for (const btn of tabButtons) {
      btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
      btn.addEventListener("keydown", e => {
        const i = tabButtons.indexOf(btn);
        const next = {ArrowLeft:(i+2)%3, ArrowRight:(i+1)%3, Home:0, End:2}[e.key];
        if (next === undefined) return;
        e.preventDefault();
        tabButtons[next].click();
        tabButtons[next].focus();
      });
    }

    function setChapterActive(card) {
      verseCards.forEach(c => c.classList.toggle("chapter-active", c === card));
    }

    function buildCompareList(card) {
      const p = card.querySelector(".scripture-text");
      if (!p) return "";
      const words = new Set(p.textContent.toLowerCase().match(/[\p{L}’]+/gu));
      const compare = text => text.split(/([\p{L}’]+)/gu).map((part,i) =>
        i%2 && !words.has(part.toLowerCase()) ? '<mark>'+escapeHtml(part)+'</mark>' : escapeHtml(part)
      ).join("");
      const rows = [
        ["BSB", p.dataset.bsb || ""],
        ["KJV", p.dataset.kjv || ""],
        ["WEB", p.dataset.web || ""],
      ];
      return rows.map(([code, text]) => `
        <div class="sd-compare-row${code === version ? " is-active" : ""}">
          <dt>${code}</dt>
          <dd>${compare(text.trim())}</dd>
        </div>
      `).join("");
    }

    function isAuthorOpenByDefault(authorId) {
      if (authorId && Object.hasOwn(commAuthorOpen, authorId)) {
        return Boolean(commAuthorOpen[authorId]);
      }
      return Boolean(commDefaultOpen);
    }

    function updateCollapseButton() {
      if (!sdCollapseAll || !sdCommList) return;
      const cards = Array.from(sdCommList.querySelectorAll(".sd-comm-card:not([hidden])"));
      sdCollapseAll.hidden = cards.length < 2;
      if (cards.length < 2) return;
      const anyOpen = cards.some(d => d.open);
      sdCollapseAll.textContent = anyOpen ? "Collapse all" : "Expand all";
    }

    function applyAuthorFilter(authorId) {
      currentAuthorFilter = authorId;
      const authorSelect = sdAuthorPills?.querySelector("select");
      if (authorSelect) authorSelect.value = authorId;
      if (sdCommList) {
        for (const card of sdCommList.querySelectorAll(".sd-comm-card")) {
          const show = authorId === "all" || card.dataset.author === authorId;
          card.hidden = !show;
          if (show) {
            card.open = authorId !== "all" ? true : isAuthorOpenByDefault(card.dataset.author);
          }
        }
      }
      updateCollapseButton();
    }

    sdCollapseAll?.addEventListener("click", () => {
      if (!sdCommList) return;
      const cards = Array.from(sdCommList.querySelectorAll(".sd-comm-card:not([hidden])"));
      const nextOpen = !cards.some(d => d.open);
      commDefaultOpen = nextOpen;
      commAuthorOpen = {};
      bm.put("commDefaultOpen", commDefaultOpen);
      bm.put("commAuthorOpen", commAuthorOpen);
      for (const d of cards) d.open = nextOpen;
      updateCollapseButton();
    });

    // Henry's entries are passage expositions. Other authors often skip verses,
    // so only reuse their notes for passages they explicitly discuss.
    function passageNotes(card) {
      const verse = Number(card.dataset.verse);
      const notes = new Map();
      function include(author, start, end) {
        if (verse < start || verse > end) return;
        const source = verseCards.find(v => Number(v.dataset.verse) === start);
        const item = source?.querySelector(`.commentary-item[data-author="${author}"]`);
        if (item) notes.set(item, source.dataset.ref + "–" + end);
      }

      if (chapterPath === "luke/3/") {
        // Henry's last entry here covers the baptism, not the genealogy.
        include("poole", 24, 38);
        include("gill", 28, 31);
        include("gill", 32, 34);
        return notes;
      }

      const sections = verseCards.filter(v => v.querySelector('.commentary-item[data-author="henry"]'));
      const next = sections.findIndex(v => Number(v.dataset.verse) > verse);
      const previous = sections[(next < 0 ? sections.length : next) - 1];
      if (previous) {
        const end = next < 0 ? Number(verseCards.at(-1).dataset.verse) : Number(sections[next].dataset.verse) - 1;
        include("henry", Number(previous.dataset.verse), end);
      }
      if (chapterPath === "numbers/31/") include("gill", 32, 47);
      if (chapterPath === "numbers/34/") {
        include("gill", 19, 28);
        include("poole", 19, 28);
      }
      if (chapterPath === "1-chronicles/16/") {
        include("gill", 7, 34);
        include("poole", 7, 36);
      }
      return notes;
    }

    function renderCommentariesTab(notesEl, focusId) {
      if (!sdCommList || !sdAuthorPills) return 0;
      const items = notesEl ? Array.from(notesEl.querySelectorAll(".commentary-item")) : [];
      const passages = items.length ? new Map() : passageNotes(drawerCard);
      items.push(...passages.keys());
      items.sort((a,b)=>Number(favorites.has(b.dataset.author))-Number(favorites.has(a.dataset.author)));
      sdCommList.innerHTML = "";
      sdAuthorPills.innerHTML = "";
      if (sdCommToolbar) sdCommToolbar.hidden = items.length === 0;

      if (items.length === 0) {
        const index = verseCards.indexOf(notesEl?.closest(".verse-card"));
        const nearby = verseCards.slice(0, index).reverse().find(card => card.querySelector(".commentary-item"))
          || verseCards.slice(index + 1).find(card => card.querySelector(".commentary-item"));
        sdCommList.innerHTML = `<p class="sd-empty-note">No commentary starts at this verse.</p>`;
        if (nearby) {
          const link = document.createElement("a");
          link.href = "#" + nearby.id;
          link.textContent = "Read nearby commentary at " + nearby.dataset.ref;
          sdCommList.appendChild(link);
        }
        if (sdCollapseAll) sdCollapseAll.hidden = true;
      } else {
        const authorsInVerse = [];
        for (const item of items) {
          const authorId = item.dataset.author || "";
          const authorName = item.dataset.authorName || item.querySelector(".commentary-author")?.textContent?.trim() || authorId;
          const dates = item.querySelector(".commentary-dates")?.textContent?.trim() || "";
          const work = item.querySelector(".commentary-work")?.textContent?.trim() || "";
          const contentEl = item.querySelector(".commentary-content");

          authorsInVerse.push({ id: authorId, name: authorName });

          const bodyWrap = document.createElement("div");
          bodyWrap.className = "sd-comm-body flow";
          if (contentEl) {
            bodyWrap.innerHTML = contentEl.innerHTML;
          } else {
            for (const child of item.children) {
              if (!child.classList.contains("commentary-meta")) {
                bodyWrap.appendChild(child.cloneNode(true));
              }
            }
          }

          const plain = (bodyWrap.textContent || "").replace(/\s+/g, " ").trim();
          const words = plain ? plain.split(" ").length : 0;
          const readLabel = words < 180 ? "< 1 min" : `${Math.max(1, Math.round(words / 220))} min`;
          const previewText = plain.length > 180 ? plain.slice(0, 180).trimEnd() + "…" : plain;

          const details = document.createElement("details");
          details.className = "sd-comm-card";
          details.open = Boolean(focusId && item.id === focusId) || isAuthorOpenByDefault(authorId);
          details.dataset.author = authorId;
          if (item.id) details.dataset.commentaryId = item.id;

          const summary = document.createElement("summary");
          summary.className = "sd-comm-summary";
          summary.innerHTML = `
            <span class="sd-comm-head">
              <span class="sd-comm-head-top">
                <strong class="sd-comm-author">${escapeHtml(authorName)}</strong>
                ${dates ? `<span class="sd-comm-dates">${escapeHtml(dates)}</span>` : ""}
                <span class="sd-comm-len">${escapeHtml(readLabel)}</span>
              </span>
              ${passages.has(item) ? `<strong>Passage commentary · ${escapeHtml(passages.get(item))}</strong>` : ""}
              ${work ? `<span class="sd-comm-work">${escapeHtml(work)}</span>` : ""}
              ${previewText ? `<span class="sd-comm-preview">${escapeHtml(previewText)}</span>` : ""}
            </span>
            <svg class="sd-comm-chevron" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
          `;
          summary.addEventListener("click", () => {
            if (currentAuthorFilter === "all" && authorId) {
              commAuthorOpen[authorId] = !details.open;
              bm.put("commAuthorOpen", commAuthorOpen);
            }
          });
          details.appendChild(summary);

          const footer = document.createElement("div");
          footer.className = "sd-comm-footer";
          const cite = document.createElement("button");
          cite.type = "button";
          cite.className = "verse-act-btn";
          cite.textContent = "Copy with citation";
          const ref = passages.get(item) || drawerCard.dataset.ref;
          cite.onclick = () => copyText(bodyWrap.innerText + "\n\n— " + [authorName, work, ref].filter(Boolean).join(", ") + "\n" + location.origin + location.pathname + "#" + item.id, cite);
          const pin = document.createElement("button");
          pin.className = "verse-act-btn";
          const syncPin = () => {
            pin.textContent = favorites.has(authorId) ? "★ Favorite" : "☆ Favorite";
            pin.setAttribute("aria-pressed", String(favorites.has(authorId)));
            pin.setAttribute("aria-label", "Favorite " + authorName);
          };
          syncPin();
          pin.onclick = () => {
            if (favorites.has(authorId)) favorites.delete(authorId);
            else favorites.add(authorId);
            bm.put("favorites",[...favorites]);
            syncPin();
            const ordered = [...sdCommList.children].sort((a,b)=>
              Number(favorites.has(b.dataset.author))-Number(favorites.has(a.dataset.author)));
            sdCommList.append(...ordered);
            pin.focus({preventScroll:true});
          };
          footer.append(pin,cite,report(ref,authorName,item.id));

          details.append(bodyWrap, footer);
          details.addEventListener("toggle", updateCollapseButton);
          sdCommList.appendChild(details);
        }

        // Compact commentator selector dropdown (scales cleanly to 6–10+ commentators)
        const select = document.createElement("select");
        select.className = "sd-author-select";
        select.setAttribute("aria-label", "Filter commentaries by author");
        select.add(new Option(`All commentators (${items.length})`, "all"));

        const seen = new Set();
        for (const a of authorsInVerse) {
          if (seen.has(a.id)) continue;
          seen.add(a.id);
          select.add(new Option((favorites.has(a.id)?"★ ":"")+a.name, a.id));
        }
        select.addEventListener("change", () => {
          preferredAuthor = select.value || "all";
          bm.put("author", preferredAuthor);
          applyAuthorFilter(preferredAuthor);
        });
        sdAuthorPills.appendChild(select);

        // Respect preferredAuthor if present in this verse, unless a specific focusId was requested
        const hasPreferred = preferredAuthor !== "all" && seen.has(preferredAuthor);
        applyAuthorFilter(focusId ? "all" : hasPreferred ? preferredAuthor : "all");
      }

      // External modern links
      const modernEl = notesEl?.querySelector(".verse-modern-links");
      if (sdModernWrap) {
        if (modernEl) {
          sdModernWrap.innerHTML = "";
          sdModernWrap.appendChild(modernEl.cloneNode(true));
          sdModernWrap.hidden = false;
        } else {
          sdModernWrap.innerHTML = "";
          sdModernWrap.hidden = true;
        }
      }

      return items.length;
    }

    function renderLanguageTab(notesEl) {
      const panel = tabPanels.language;
      if (!panel) return 0;
      panel.innerHTML = "";

      const originalEl = notesEl?.querySelector(".original-line:not(.lxx-line)");
      const lxxEl = notesEl?.querySelector(".lxx-line");
      const interlinearEl = notesEl?.querySelector(".interlinear-strip");
      const lexEl = notesEl?.querySelector(".lex-strip");
      const wordCount = lexEl ? lexEl.querySelectorAll(".lex-pill").length : 0;

      const unavailable = notesEl?.querySelector(".original-unavailable");
      if (unavailable) panel.appendChild(unavailable.cloneNode(true));
      if (originalEl && originalEl.textContent.trim()) {
        const languages = { he: "Biblical Hebrew", arc: "Biblical Aramaic", grc: "Koine Greek" };
        const sec = document.createElement("div");
        sec.className = "sd-section flow";
        const hint = originalEl.lang === "grc" ? "" : `<span class="sd-section-hint">Westminster Leningrad Codex</span>`;
        sec.innerHTML = `<div class="sd-section-head"><h3 class="sd-section-title">${languages[originalEl.lang] || "Original Text"}</h3>${hint}</div>`;
        const box = document.createElement("div");
        box.className = "sd-greek-box";
        box.appendChild(originalEl.cloneNode(true));
        sec.appendChild(box);
        panel.appendChild(sec);
      }

      if (lxxEl && lxxEl.textContent.trim()) {
        const sec = document.createElement("div");
        sec.className = "sd-section flow";
        sec.innerHTML = `<div class="sd-section-head"><h3 class="sd-section-title">Septuagint (LXX)</h3><span class="sd-section-hint">Brenton’s Greek Old Testament</span></div>`;
        const box = document.createElement("div");
        box.className = "sd-greek-box";
        box.appendChild(lxxEl.cloneNode(true));
        sec.appendChild(box);
        panel.appendChild(sec);
      }

      if (interlinearEl) {
        const sec = document.createElement("div");
        sec.className = "sd-section flow";
        sec.innerHTML = `<div class="sd-section-head"><h3 class="sd-section-title">Word-by-Word Interlinear</h3><span class="sd-section-hint">Click any word to inspect</span></div>`;
        sec.appendChild(interlinearEl.cloneNode(true));
        panel.appendChild(sec);
      }

      if (lexEl) {
        const sec = document.createElement("div");
        sec.className = "sd-section flow";
        sec.innerHTML = `<div class="sd-section-head"><h3 class="sd-section-title">Key Word Studies</h3><span class="sd-section-hint">Open full lexicon entry</span></div>`;
        sec.appendChild(lexEl.cloneNode(true));
        panel.appendChild(sec);
      }

      if (!panel.children.length) {
        panel.innerHTML = `<p class="sd-empty-note">No original-language notes are attached to this verse.</p>`;
      }
      return wordCount;
    }

    function renderXrefsTab(card, notesEl) {
      const panel = tabPanels.xrefs;
      if (!panel) return 0;
      panel.innerHTML = "";

      const xrefEl = notesEl?.querySelector(".xref-strip");
      const xrefCount = xrefEl ? xrefEl.querySelectorAll(".xref-chip").length : 0;

      const xrefSec = document.createElement("div");
      xrefSec.className = "sd-section flow";
      xrefSec.innerHTML = `<div class="sd-section-head"><h3 class="sd-section-title">Cross-References</h3><span class="sd-section-hint">Highlighted links open in Bible Marrow</span></div>`;
      if (xrefEl && xrefCount > 0) {
        xrefSec.appendChild(xrefEl.cloneNode(true));
      } else {
        const empty = document.createElement("p");
        empty.className = "sd-empty-note";
        empty.textContent = "No cross-references are listed for this verse.";
        xrefSec.appendChild(empty);
      }
      panel.appendChild(xrefSec);

      return xrefCount;
    }

    function openStudyDrawer(card, { focusId = null, updateHash = true, reveal = true, extend = false } = {}) {
      if (!studyPanel || !card) return;
      bm.clearWordHighlight?.();
      bm.select(card,extend);
      if (drawerCard!==card) word=null;
      drawerCard = card;
      activeCard = card;
      setChapterActive(card);
      setActiveVerse(card.dataset.verse || "", card.dataset.section || "");
      if (updateHash && card.id) {
        history.replaceState(null, "", "#" + card.id);
      }

      if (sdRef) sdRef.textContent = card.dataset.ref || "";
      if (sdTabsRef) {
        sdTabsRef.textContent = card.dataset.ref || "";
        sdTabsRef.setAttribute("aria-label", (card.dataset.ref || "") + " Back to top of study panel");
      }
      if (sdSection) sdSection.textContent = card.dataset.section || "";
      const idx = visible.indexOf(card);
      const prevCard = idx > 0 ? visible[idx - 1] : null;
      const nextCard = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
      if (sdPrev) {
        sdPrev.disabled = !prevCard;
        const prevRef = prevCard?.dataset.ref;
        sdPrev.title = prevRef ? `Previous verse · ${prevRef} (k)` : "Previous verse (k)";
        sdPrev.setAttribute("aria-label", prevRef ? `Previous verse, ${prevRef}` : "Previous verse");
      }
      if (sdNext) {
        sdNext.disabled = !nextCard;
        const nextRef = nextCard?.dataset.ref;
        sdNext.title = nextRef ? `Next verse · ${nextRef} (j)` : "Next verse (j)";
        sdNext.setAttribute("aria-label", nextRef ? `Next verse, ${nextRef}` : "Next verse");
      }

      if (sdScripture) {
        sdScripture.textContent = (card.querySelector(".scripture-text")?.textContent || "").trim();
      }
      if (sdCompareList) {
        sdCompareList.innerHTML = buildCompareList(card);
      }
      bm.renderUserNote?.(card);

      const notesEl = card.querySelector(".notes");
      const commCount = renderCommentariesTab(notesEl, focusId);
      const langCount = renderLanguageTab(notesEl);
      const xrefCount = renderXrefsTab(card, notesEl);

      if (countCommentaries) countCommentaries.textContent = commCount ? String(commCount) : "";
      if (countLanguage) countLanguage.textContent = langCount ? String(langCount) : "";
      if (countXrefs) countXrefs.textContent = xrefCount ? String(xrefCount) : "";

      if (focusId) {
        setActiveTab("commentaries");
      } else {
        setActiveTab(activeTab);
      }

      if (reveal) {
        showStudyPanel({ focusPanel: !desktopMQ.matches });
      }

      if (focusId && sdCommList) {
        const targetNote = sdCommList.querySelector(`[data-commentary-id="${CSS.escape(focusId)}"]`);
        if (targetNote) {
          targetNote.open = true;
          targetNote.classList.add("is-highlighted");
          targetNote.scrollIntoView({ block: "nearest" });
        }
      } else if (sdBody) {
        sdBody.scrollTop = 0;
        studyPanel.classList.remove("is-scrolled");
      }
    }

    onVersionChange = () => {
      bm.clearWordHighlight?.();
      if (drawerCard) {
        if (sdScripture) {
          sdScripture.textContent = (drawerCard.querySelector(".scripture-text")?.textContent || "").trim();
        }
        if (sdCompareList) {
          sdCompareList.innerHTML = buildCompareList(drawerCard);
        }
        const xrefsDl = tabPanels.xrefs?.querySelector(".sd-compare-list");
        if (xrefsDl) {
          xrefsDl.innerHTML = buildCompareList(drawerCard);
        }
      }
    };

    function report(ref,source,id) {
      const a=document.createElement("a");
      a.textContent="Report a text error";
      a.className="verse-act-btn";
      a.target="_blank";
      a.rel="noopener noreferrer";
      const refresh=()=>{
        const passage=ref || bm.selection().label;
        const url=location.origin+location.pathname+"?version="+version+"#"+(id||bm.selection().hash);
        a.href="https://github.com/spidercam/biblemarrow/issues/new?"+new URLSearchParams({
          title:"Text correction · "+passage+" · "+(source||version),
          body:url+"\n\nCurrent wording\n\nSuggested correction and source\n"
        });
      };
      a.addEventListener("click",refresh);
      a.addEventListener("focus",refresh);
      a.addEventListener("pointerenter",refresh);
      a.href="https://github.com/spidercam/biblemarrow/issues/new";
      return a;
    }
    function stepStudyDrawer(delta) {
      const current = drawerCard || activeCard || visible[0];
      if (!current) return;
      const next = visible[visible.indexOf(current) + delta];
      if (!next) return;
      next.scrollIntoView({ block: "nearest" });
      openStudyDrawer(next);
    }

    if (studyPanel) {
      const actions=document.createElement("div");
      actions.className="reader-row study-extras";
      const markdown=document.createElement("button");
      markdown.className="verse-act-btn";
      markdown.textContent="Copy Markdown";
      markdown.onclick=()=>{
        const {label,quote,hash}=bm.selection();
        const url=location.origin+location.pathname+"?version="+version+"#"+hash;
        copyText("> "+quote+"\n>\n> — ["+label+" ("+version+")]("+url+")",markdown);
      };
      const parallel=document.createElement("a");
      parallel.textContent="Parallel passages";
      parallel.className="verse-act-btn";
      parallel.href=ROOT+"compare/";
      parallel.onclick=()=>parallel.href=ROOT+"compare/?"+new URLSearchParams({
        left:bm.selection().label,leftVersion:version,right:bm.selection().label,rightVersion:version==="BSB"?"KJV":"BSB"
      });
      actions.append(markdown,parallel,report());
      sdBody.prepend(actions);
      sdPrev?.addEventListener("click", () => stepStudyDrawer(-1));
      sdNext?.addEventListener("click", () => stepStudyDrawer(1));
      sdClose?.addEventListener("click", hideStudyPanel);
      sdTabsRef?.addEventListener("click", () => sdBody?.scrollTo({ top: 0, behavior: "smooth" }));
      sdBody?.addEventListener("scroll", () => {
        studyPanel.classList.toggle("is-scrolled", sdBody.scrollTop > 16);
      }, { passive: true });
      studyBackdrop?.addEventListener("click", hideStudyPanel);
      sdCopy?.addEventListener("click", async () => {
        if (!drawerCard) return;
        const {label:ref,quote:text} = bm.selection();
        await copyText(`${ref} — "${text}" (${version})`, sdCopy);
      });
      sdLink?.addEventListener("click", async () => {
        if (!drawerCard) return;
        const url = new URL(`${window.location.origin}${window.location.pathname}`);
        url.searchParams.set("version", version);
        url.hash = bm.selection().hash;
        await copyText(url.href, sdLink);
      });
      studyPanel.addEventListener("click", (e) => {
        const link = e.target.closest("a");
        if (!link) return;
        const href = link.getAttribute("href") || "";
        if (href.startsWith("#v")) {
          const target = document.getElementById(href.slice(1));
          if (target?.classList.contains("verse-card")) {
            e.preventDefault();
            if (target.hidden && quickJump) {
              quickJump.value = "";
              filterBook();
            }
            target.scrollIntoView({ block: "center" });
            openStudyDrawer(target);
            return;
          }
        }
      });
    }

    if (studyMain) {
      studyMain.addEventListener("click", (e) => {
        if (document.body.classList.contains("reading-only")) return;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) return;
        const card = e.target.closest(".verse-card");
        if (!card) return;
        openStudyDrawer(card, { extend: e.shiftKey });
      });
    }

    quickJump?.addEventListener("input", filterBook);
    quickJump?.addEventListener("keydown", e => {
      if (e.key === "Enter" && visible.length) {
        closeTools();
        visible[0].scrollIntoView({ block: "center" });
        openStudyDrawer(visible[0]);
      }
    });
    document.addEventListener("click", e => {
      const anchor = e.target.closest('a[href^="#v"]');
      if (!anchor || studyPanel?.contains(anchor)) return;
      const target = document.getElementById(anchor.getAttribute("href").slice(1));
      closeTools();
      if (quickJump && quickJump.value) {
        quickJump.value = "";
        filterBook();
      }
      if (target?.classList.contains("verse-card")) {
        e.preventDefault();
        target.scrollIntoView({ block: "center" });
        openStudyDrawer(target);
      }
    });
    window.addEventListener("hashchange", () => {
      const target = document.getElementById(location.hash.slice(1));
      updatePosition();
      if (target?.closest(".verse-card")?.hidden && quickJump) {
        quickJump.value = "";
        filterBook();
        target.scrollIntoView({ block: "center" });
      }
      if (target?.classList.contains("verse-card")) {
        openStudyDrawer(target, { updateHash: false });
      } else if (target?.classList.contains("commentary-item")) {
        const card = target.closest(".verse-card");
        if (card) openStudyDrawer(card, { focusId: target.id, updateHash: false });
      }
    });

    function setActiveVerse(vNum, sectionTitle) {
      document.querySelectorAll("[data-grid-verse].active-verse").forEach((el) => el.classList.remove("active-verse"));
      const gridBtn = document.querySelector(`.verse-num-btn[data-grid-verse="${vNum}"]`);
      if (gridBtn) gridBtn.classList.add("active-verse");

      document.querySelectorAll("#sidebar-outline a.active-section").forEach((el) => el.classList.remove("active-section"));
      const outlineLink = document.querySelector(`#sidebar-outline a[data-outline-title="${CSS.escape(sectionTitle)}"]`);
      if (outlineLink) outlineLink.classList.add("active-section");
    }

    function updatePosition() {
      const max = Math.max(1, html.scrollHeight - html.clientHeight);
      if (progressBar) {
        progressBar.style.width = `${Math.min(100, Math.max(0, scrollY / max * 100))}%`;
      }
      if (!drawerCard) {
        const target = document.querySelector(".verse-card:target");
        const atEnd = scrollY >= max - 1;
        const card = atEnd && target && !target.hidden && target.getBoundingClientRect().top >= 0
          ? target
          : visible.findLast(item => item.getBoundingClientRect().top <= 135) || visible[0];
        if (activeCard !== card) {
          activeCard = card;
          setActiveVerse(card?.dataset.verse || "", card?.dataset.section || "");
        }
      }
    }
    window.addEventListener("scroll", updatePosition, { passive: true });
    new ResizeObserver(updatePosition).observe(document.body);
    filterBook();

    studyPanel.addEventListener("click",e=>{
      const token=e.target.closest("[data-align-idx],.il-token,.lex-pill");
      if (token) word={index:token.dataset.alignIdx,code:token.dataset.strongs};
    });
    bm.studyState=()=>({
      verse:drawerCard?.id,tab:activeTab,author:currentAuthorFilter,top:sdBody.scrollTop,
      visible:isPanelVisible(),word,lex:!!document.getElementById("lex-drawer")?.open,
      open:[...sdCommList.querySelectorAll("details[open]")].map(d=>d.dataset.commentaryId)
    });

    // Initial verse selection: handle commentary hash, verse hash, or default to verse 1 on desktop
    // Deferred scripts can run before the browser applies :target.
    const [initialId, lastVerse] = location.hash.slice(1).split(/-(?=\d+$)/);
    const initialTarget = document.getElementById(initialId);
    const note = initialTarget?.matches(".commentary-item") ? initialTarget : null;
    const targetedVerse = initialTarget?.matches(".verse-card") ? initialTarget : null;
    if (resume && verseCards.includes(document.getElementById(resume.verse))) {
      activeTab=resume.tab;
      openStudyDrawer(document.getElementById(resume.verse),{updateHash:false,reveal:resume.visible});
      if (!resume.visible) hideStudyPanel();
      applyAuthorFilter(resume.author);
      for (const d of sdCommList.querySelectorAll(".sd-comm-card")) d.open=resume.open.includes(d.dataset.commentaryId);
      const restored=drawerCard;
      window.addEventListener("load",async()=>{
        await pendingWords;
        if (restored!==drawerCard || activeTab!==resume.tab) return;
        sdBody.scrollTop=resume.top;
        word=resume.word;
        if (!word) return;
        const token=[...studyPanel.querySelectorAll("[data-align-idx],.il-token,.lex-pill")].find(t=>
          word.index ? t.dataset.alignIdx===word.index : t.dataset.strongs===word.code);
        token?.classList.add("resumed-word");
        if (resume.lex && resume.visible) token?.click();
      },{once:true});
    } else if (note) {
      const card = note.closest(".verse-card");
      if (card) {
        card.scrollIntoView({ block: "center" });
        openStudyDrawer(card, { focusId: note.id, updateHash: false });
      }
    } else if (targetedVerse) {
      openStudyDrawer(targetedVerse, { updateHash: false, reveal: desktopMQ.matches });
      if (lastVerse && document.getElementById("v"+lastVerse)) {
        bm.select(document.getElementById("v"+lastVerse),true);
        targetedVerse.scrollIntoView({block:"center"});
      }
    } else if (visible.length) {
      openStudyDrawer(visible[0], { updateHash: false, reveal: desktopMQ.matches });
    }
    syncPanelToggle();

    document.addEventListener("keydown", e => {
      const lexOpen = document.getElementById("lex-drawer")?.open;
      const searchOpen = document.getElementById("search-modal")?.open;
      if (document.body.classList.contains("reading-only") || lexOpen || searchOpen || document.querySelector("dialog[open]")) return;

      if (e.key === "Escape") {
        if (toolsPanel && !toolsPanel.hidden) {
          closeTools();
          tools?.focus();
          return;
        }
        if (!desktopMQ.matches && isPanelVisible()) {
          hideStudyPanel();
          return;
        }
      }

      if (e.target.matches("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey) return;

      if (isPanelVisible() && (e.key === "1" || e.key === "2" || e.key === "3")) {
        e.preventDefault();
        const order = ["commentaries", "language", "xrefs"];
        setActiveTab(order[Number(e.key) - 1]);
        return;
      }

      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        closeTools();
        stepStudyDrawer(e.key === "j" ? 1 : -1);
      } else if (e.key === "Enter" && activeCard && !e.target.closest("a,button,summary")) {
        e.preventDefault();
        openStudyDrawer(activeCard);
      }
    });
  }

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

  // Interactive Original-Language Lexicon Drawer (works for both Strong's pills AND Interlinear tokens!)
  const drawer = document.getElementById("lex-drawer");
  if (drawer) {
    let lexMap = null;
    async function getLexMap() {
      if (lexMap) return lexMap;
      try {
        const res = await fetch(ROOT + "data/lexicon.json");
        const arr = await res.json();
        lexMap = new Map(arr.map((entry) => [entry.strongs, entry]));
      } catch {
        lexMap = new Map();
      }
      return lexMap;
    }

    function openDrawer(entry) {
      document.getElementById("ld-lang").textContent = entry.language;
      document.getElementById("ld-code").textContent = entry.strongs || "Interlinear";
      const lemmaEl = document.getElementById("ld-lemma");
      const isGreek = entry.language === "Greek";
      const langAttr = isGreek ? "grc" : entry.language === "Aramaic" ? "arc" : "he";
      lemmaEl.textContent = entry.lemma;
      lemmaEl.lang = langAttr;
      lemmaEl.dir = isGreek ? "ltr" : "rtl";
      document.getElementById("ld-translit").textContent = entry.translit || "";
      document.getElementById("ld-gloss").textContent = entry.gloss;
      const pos = document.getElementById("ld-pos");
      pos.previousElementSibling.textContent = entry.surface ? "Word form" : "Part of speech";
      pos.textContent = entry.surface || entry.pos || "—";
      pos.classList.remove("script-he", "script-grc");
      if (entry.surface) {
        pos.lang = langAttr;
        pos.dir = isGreek ? "ltr" : "rtl";
        pos.classList.add(isGreek ? "script-grc" : "script-he");
      } else {
        pos.removeAttribute("lang");
        pos.dir = "auto";
      }
      document.getElementById("ld-morph").textContent = entry.morphology || "—";
      document.getElementById("ld-def").replaceChildren(bm.scriptNodes(entry.definition || ""));
      document.getElementById("ld-notes").replaceChildren(bm.scriptNodes(entry.notes || ""));
      const fullLink = document.getElementById("ld-full-link");
      fullLink.href = entry.strongs
        ? `${ROOT}lexicon/#${encodeURIComponent(entry.strongs)}`
        : `${ROOT}lexicon/`;

      const refsBox = document.getElementById("ld-refs");
      refsBox.innerHTML = (entry.refs || []).map((r) => {
        const ref = r.toLowerCase().match(/^(.+) (\d+):(\d+)$/);
        if (ref) {
          const name = bm.EXTRA_BOOK_ALIASES[ref[1]] || bm.EXTRA_BOOK_ALIASES[ref[1].replace(/\s+/g, "")] || ref[1];
          const bookLink = Array.from(document.querySelectorAll(".books-modal-item")).find(
            link => link.querySelector("span").textContent.toLowerCase() === name
          );
          if (bookLink) {
            const path = bookLink.getAttribute("href").replace(/\/1\/$/, "/" + ref[2] + "/");
            return `<a class="xref-chip xref-local" href="${escapeHtml(path)}#v${ref[3]}">${escapeHtml(r)}</a>`;
          }
        }
        const q = encodeURIComponent(r);
        return `<a class="xref-chip" href="https://www.biblegateway.com/passage/?search=${q}&version=WEB" target="_blank" rel="noopener">${escapeHtml(r)}</a>`;
      }).join("");

      if (entry.strongs) bm.concordance(entry.strongs,refsBox);
      drawer.showModal();
      drawer.querySelector(".lex-drawer-body").scrollTop = 0;
    }

    document.getElementById("ld-close").addEventListener("click", () => drawer.close());
    drawer.addEventListener("click", e => {
      if (e.clientX < drawer.getBoundingClientRect().left && e.target === drawer) drawer.close();
      if (e.target.closest("a")) drawer.close();
    });

    document.addEventListener("click", async (e) => {
      const trigger = e.target.closest(".lex-pill, .il-token, .orig-word[data-aligned]");
      if (!trigger) return;
      const code = trigger.dataset.strongs;
      const map = await getLexMap();
      if (trigger.dataset.aligned) {
        const [item] = code ? await bm.dictionary(code) : [];
        openDrawer({
          language: trigger.dataset.lang, strongs:code, lemma:item?.lemma || trigger.dataset.surface,
          translit:trigger.dataset.translit, gloss:trigger.dataset.gloss,
          surface:trigger.dataset.surface, morphology:trigger.dataset.morph,
          definition:item?.def || "No matching Strong’s entry.",
          notes:[item?.derivation, map.get(code)?.notes].filter(Boolean).join(" ")
        });
        return;
      }
      if (code && map.has(code)) {
        openDrawer(map.get(code));
        return;
      }
      // Graceful inline card for interlinear words without a full lexicon entry yet
      if (trigger.classList.contains("il-token")) {
        openDrawer({
          language: "Greek",
          strongs: code || "",
          lemma: trigger.dataset.lemma || trigger.dataset.surface || "",
          translit: trigger.dataset.surface || "",
          gloss: trigger.dataset.gloss || "",
          surface: trigger.dataset.surface,
          morphology: trigger.dataset.morph || "—",
          definition: `Contextual rendering in this verse: "${trigger.dataset.gloss || ""}".`,
          notes: "Part of the word-by-word Koine Greek interlinear ribbon. Full lexical entries are linked wherever a Strong's number is assigned.",
          refs: [],
        });
      }
    });
  }

  // Lexicon search-only lookup
  const langFilters = document.getElementById("lang-filters");
  const lexSearch = document.getElementById("lex-search");
  const lexHint = document.getElementById("lex-hint");
  const lexQuickPicks = document.getElementById("lex-quick-picks");
  const lexStatus = document.getElementById("lex-status");
  if (langFilters && lexSearch) {
    const lexCards = Array.from(document.querySelectorAll(".lex-card"));
    let activeLang = "all";

    function applyLexSearch() {
      const q = lexSearch.value.trim().toLowerCase();
      const hashId = location.hash.slice(1).trim();
      let shown = 0;
      bm.lexicon(q || hashId, activeLang, lexCards);

      if (!q) {
        const targetId = hashId.toLowerCase();
        lexCards.forEach((card) => {
          const match = Boolean(targetId) && card.id.toLowerCase() === targetId;
          card.hidden = !match;
          if (match) shown++;
        });
        if (lexHint) lexHint.hidden = shown > 0;
        if (lexQuickPicks) lexQuickPicks.hidden = shown > 0;
        if (lexStatus) lexStatus.hidden = true;
        document.getElementById("lex-grid")?.classList.toggle("is-single", shown === 1);
        return;
      }

      const tokens = q.split(/\s+/).filter(Boolean);
      lexCards.forEach((card) => {
        const langOk = activeLang === "all" || card.dataset.lang === activeLang;
        const hay = `${card.dataset.search || ""} ${card.textContent || ""}`.toLowerCase();
        const textOk = tokens.every((t) => hay.includes(t));
        const match = langOk && textOk;
        card.hidden = !match;
        if (match) shown++;
      });
      if (lexHint) lexHint.hidden = true;
      if (lexQuickPicks) lexQuickPicks.hidden = true;
      if (lexStatus) lexStatus.hidden = shown > 0;
      document.getElementById("lex-grid")?.classList.toggle("is-single", shown === 1);
    }

    if (lexQuickPicks) {
      lexQuickPicks.addEventListener("click", (e) => {
        const btn = e.target.closest("button[data-query]");
        if (!btn) return;
        lexSearch.value = btn.dataset.query;
        applyLexSearch();
        lexSearch.focus();
      });
    }
    langFilters.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-pill");
      if (!btn) return;
      langFilters.querySelectorAll(".filter-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeLang = btn.dataset.lang;
      applyLexSearch();
      if (!lexSearch.value.trim()) lexSearch.focus();
    });
    lexSearch.addEventListener("input", applyLexSearch);
    window.addEventListener("hashchange", () => {
      if (location.hash) {
        lexSearch.value = "";
        applyLexSearch();
      }
    });
    applyLexSearch();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
