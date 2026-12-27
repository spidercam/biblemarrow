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
        button.setAttribute("aria-label", translations.get(code) + " (" + code + ")");
        button.setAttribute("aria-pressed", String(code === version));
      }
      for (const passage of passages) passage.textContent = passage.dataset[version.toLowerCase()];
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

  // Theme toggle
  document.querySelector(".nav-link.active")?.setAttribute("aria-current", "page");
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      try { localStorage.setItem("biblemarrow-theme", next); } catch { /* Storage disabled */ }
    });
  }

  // Shared Global Search Engine (used by Home #global-finder and global #search-modal)
  const EXTRA_BOOK_ALIASES = { phlm: "philemon" };
  let indexData = null;
  let bookAliasMap = null;
  let isLocalHost =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

  function buildBookAliases(items) {
    const map = new Map();
    for (const it of items) {
      if (it.kind !== "verse") continue;
      const titleMatch = it.title.match(/^(.+?)\s+\d+:\d+$/);
      if (!titleMatch) continue;
      const canonical = titleMatch[1].toLowerCase();
      map.set(canonical, canonical);
      const slug = (it.url || "").split("/")[0].toLowerCase();
      if (slug) map.set(slug, canonical);
    }
    for (const [alias, target] of Object.entries(EXTRA_BOOK_ALIASES)) {
      if (map.has(target)) map.set(alias, target);
    }
    return map;
  }

  async function loadStaticIndex() {
    if (indexData) return indexData;
    try {
      const res = await fetch(ROOT + "data/search-index.json");
      indexData = await res.json();
    } catch {
      indexData = [];
    }
    bookAliasMap = buildBookAliases(indexData);
    return indexData;
  }

  function parsePassageQuery(q, aliases) {
    const m = q.match(/^([a-z0-9]+(?:\s+[a-z]+)?)\s+(?:(?:v\.?\s*)|(?:1:))?(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) return null;
    const book = aliases.get(m[1].trim());
    if (!book) return null;
    const start = Number(m[2]);
    const end = m[3] ? Math.max(start, Number(m[3])) : start;
    if (!start || start < 1) return null;
    return { book, start, end };
  }

  function scoreItem(it, q, tokens) {
    const titleLower = (it.title || "").toLowerCase();
    const subLower = (it.subtitle || "").toLowerCase();
    const idLower = (it.id || "").toLowerCase();
    const hay = (it.search || `${it.title} ${it.subtitle} ${it.snippet} ${it.id}`).toLowerCase();

    for (const tok of tokens) {
      if (!hay.includes(tok)) return -1;
    }

    let score = 10;
    if (idLower === q || titleLower === q) score += 100;
    else if (titleLower.startsWith(q)) score += 70;
    else if (titleLower.includes(q)) score += 50;
    else if (tokens.every((t) => titleLower.includes(t) || subLower.includes(t))) score += 35;

    if (hay.includes(q)) score += 25;
    if (it.kind === "verse") score += 3;
    else if (it.kind === "lexicon") score += 2;
    else score += 1;
    return score;
  }

  function searchStatic(rawQuery, items, aliases) {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return [];

    const passage = parsePassageQuery(q, aliases);
    if (passage) {
      const targets = new Set();
      for (let v = passage.start; v <= Math.min(passage.end, passage.start + 15); v++) {
        targets.add(`${passage.book} 1:${v}`);
      }
      const verses = items.filter(
        (it) => it.kind === "verse" && it.lang === version && targets.has(it.title.toLowerCase())
      );
      const comms = items.filter((it) => {
        if (it.kind !== "commentary") return false;
        const prefix = it.title.toLowerCase().split(" · ")[0];
        return targets.has(prefix);
      });
      return [...verses, ...comms].slice(0, 12);
    }

    const tokens = q.split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];

    const primary = [];
    const fallbackVerses = [];
    for (const it of items) {
      const s = scoreItem(it, q, tokens);
      if (s < 0) continue;
      if (it.kind === "verse" && it.lang !== version) {
        fallbackVerses.push({ it, s });
      } else {
        primary.push({ it, s });
      }
    }

    primary.sort((a, b) => b.s - a.s);
    const results = primary.slice(0, 10).map((x) => x.it);
    const hasPrimaryVerse = results.some((r) => r.kind === "verse");
    if (!hasPrimaryVerse && fallbackVerses.length) {
      fallbackVerses.sort((a, b) => b.s - a.s);
      for (const fb of fallbackVerses) {
        if (results.length >= 10) break;
        results.push(fb.it);
      }
    }
    return results;
  }

  async function searchAll(rawQuery) {
    const trimmed = rawQuery.trim();
    if (!trimmed) return [];
    const q = trimmed.toLowerCase();
    const isRange = /\d+\s*-\s*\d+$/.test(q);
    if (isLocalHost && !isRange) {
      try {
        const apiRes = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}&version=${version}`);
        if (apiRes.ok) {
          const ct = apiRes.headers.get("content-type") || "";
          if (ct.includes("application/json")) {
            return await apiRes.json();
          }
        }
      } catch {
        // Static server has no /api/search endpoint.
      }
      isLocalHost = false;
    }
    const items = await loadStaticIndex();
    return searchStatic(trimmed, items, bookAliasMap || new Map());
  }

  function resultHref(item) {
    const url = new URL(ROOT + item.url, location.href);
    if (item.kind === "verse") url.searchParams.set("version", item.lang || version);
    else if (item.kind === "commentary") url.searchParams.set("version", version);
    return escapeHtml(url.href);
  }

  function attachFinder(input, resultsEl, { prefix, onSelect } = {}) {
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
      const matches = await searchAll(q);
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
      setExpanded(true);
    }

    input.addEventListener("input", () => {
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
      if (!finderResults.contains(e.target) && e.target !== finderInput && !picker?.contains(e.target)) {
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

    document.addEventListener("keydown", (e) => {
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

  // Study page display toggles
  const toggleGreek = document.getElementById("toggle-greek");
  const toggleInterlinear = document.getElementById("toggle-interlinear");
  const toggleStrongs = document.getElementById("toggle-strongs");
  const toggleXrefs = document.getElementById("toggle-xrefs");
  if (toggleGreek) {
    toggleGreek.addEventListener("change", () => document.body.classList.toggle("hide-greek", !toggleGreek.checked));
  }
  if (toggleInterlinear) {
    toggleInterlinear.addEventListener("change", () => document.body.classList.toggle("hide-interlinear", !toggleInterlinear.checked));
  }
  if (toggleStrongs) {
    toggleStrongs.addEventListener("change", () => document.body.classList.toggle("hide-strongs", !toggleStrongs.checked));
  }
  if (toggleXrefs) {
    toggleXrefs.addEventListener("change", () => document.body.classList.toggle("hide-xrefs", !toggleXrefs.checked));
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

  // Commentator filter pills
  const authorFilters = document.getElementById("author-filters");
  if (authorFilters) {
    authorFilters.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-pill");
      if (!btn) return;
      authorFilters.querySelectorAll(".filter-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const chosen = btn.dataset.author;
      document.querySelectorAll(".commentary-item").forEach((el) => {
        el.hidden = chosen !== "all" && el.dataset.author !== chosen;
      });
    });
  }

  const quickJump = document.getElementById("verse-quick-jump");
  const verseCards = Array.from(document.querySelectorAll(".verse-card"));
  const progressBar = document.getElementById("reading-progress-bar");
  if (verseCards.length) {
    const tools = document.getElementById("tools");
    const status = document.getElementById("verse-status");
    let activeCard;
    let visible = verseCards;
    const closeTools = () => tools.setAttribute("aria-expanded", "false");
    tools.addEventListener("click", () => {
      tools.setAttribute("aria-expanded", String(tools.getAttribute("aria-expanded") !== "true"));
    });

    function getCardSearchParts(card) {
      const scripture = (card.querySelector(".scripture-text")?.textContent || "").toLowerCase();
      const notesChunks = [];
      for (const el of card.querySelectorAll(".greek-line, .il-token, .lex-pill, .commentary-item")) {
        notesChunks.push(el.textContent || "");
      }
      const notesText = notesChunks.join(" ").toLowerCase();
      return { scripture, notesText, combined: `${card.dataset.ref || ""} ${scripture} ${notesText}`.toLowerCase() };
    }

    function filterBook() {
      const q = quickJump.value.trim().toLowerCase();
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
      status.hidden = !q;
      status.textContent = visible.length ? `${visible.length} matching ${visible.length === 1 ? "verse" : "verses"}` : "No matching verses. Try another word or verse number.";
      updatePosition();
    }

    // Chapter View & Verse Study Drawer
    const studyMain = document.querySelector(".study-main");
    const studyDrawer = document.getElementById("study-drawer");
    const sdRef = document.getElementById("sd-ref");
    const sdSection = document.getElementById("sd-section");
    const sdBody = document.getElementById("sd-body");
    const sdPrev = document.getElementById("sd-prev");
    const sdNext = document.getElementById("sd-next");
    const sdCopy = document.getElementById("sd-copy");
    const sdLink = document.getElementById("sd-link");
    const sdClose = document.getElementById("sd-close");
    let drawerCard = null;

    function setChapterActive(card) {
      verseCards.forEach(c => c.classList.toggle("chapter-active", c === card));
    }

    function openStudyDrawer(card, { focusId = null, updateHash = true } = {}) {
      if (!studyDrawer || !card) return;
      drawerCard = card;
      activeCard = card;
      setChapterActive(card);
      setActiveVerse(card.dataset.verse || "", card.dataset.section || "");
      if (updateHash && card.id) {
        history.replaceState(null, "", "#" + card.id);
      }

      sdRef.textContent = card.dataset.ref || "";
      sdSection.textContent = card.dataset.section || "";
      const idx = visible.indexOf(card);
      sdPrev.disabled = idx <= 0;
      sdNext.disabled = idx < 0 || idx >= visible.length - 1;

      sdBody.innerHTML = "";
      const scriptureP = document.createElement("p");
      scriptureP.className = "sd-scripture";
      scriptureP.textContent = (card.querySelector(".scripture-text")?.textContent || "").trim();
      sdBody.appendChild(scriptureP);

      const notesEl = card.querySelector(".notes");
      if (notesEl) {
        for (const child of notesEl.children) {
          const clone = child.cloneNode(true);
          clone.querySelectorAll?.("[id]").forEach((el) => {
            el.dataset.commentaryId = el.id;
            el.removeAttribute("id");
          });
          if (clone.id) {
            clone.dataset.commentaryId = clone.id;
            clone.removeAttribute("id");
          }
          sdBody.appendChild(clone);
        }
      }

      if (!studyDrawer.open) studyDrawer.showModal();
      if (focusId) {
        const targetNote = sdBody.querySelector(`[data-commentary-id="${CSS.escape(focusId)}"]`);
        if (targetNote) {
          targetNote.scrollIntoView({ block: "start" });
        } else {
          sdBody.scrollTop = 0;
        }
      } else {
        sdBody.scrollTop = 0;
      }
    }

    onVersionChange = () => {
      if (studyDrawer?.open && drawerCard) {
        const p = sdBody.querySelector(".sd-scripture");
        if (p) p.textContent = (drawerCard.querySelector(".scripture-text")?.textContent || "").trim();
      }
    };

    function stepStudyDrawer(delta) {
      if (!drawerCard) return;
      const next = visible[visible.indexOf(drawerCard) + delta];
      if (!next) return;
      next.scrollIntoView({ block: "nearest" });
      openStudyDrawer(next);
    }

    if (studyDrawer) {
      sdPrev.addEventListener("click", () => stepStudyDrawer(-1));
      sdNext.addEventListener("click", () => stepStudyDrawer(1));
      sdClose.addEventListener("click", () => studyDrawer.close());
      sdCopy.addEventListener("click", async () => {
        if (!drawerCard) return;
        const ref = drawerCard.dataset.ref || "";
        const text = (drawerCard.querySelector(".scripture-text")?.textContent || "").trim();
        await copyText(`${ref} — "${text}" (${version})`, sdCopy);
      });
      sdLink.addEventListener("click", async () => {
        if (!drawerCard) return;
        const url = new URL(`${window.location.origin}${window.location.pathname}`);
        url.searchParams.set("version", version);
        url.hash = drawerCard.id;
        await copyText(url.href, sdLink);
      });
      studyDrawer.addEventListener("click", (e) => {
        if (e.clientX < studyDrawer.getBoundingClientRect().left && e.target === studyDrawer) {
          studyDrawer.close();
          return;
        }
        const link = e.target.closest("a");
        if (!link) return;
        const href = link.getAttribute("href") || "";
        if (href.startsWith("#v")) {
          const target = document.getElementById(href.slice(1));
          if (target?.classList.contains("verse-card")) {
            e.preventDefault();
            if (target.hidden) {
              quickJump.value = "";
              filterBook();
            }
            target.scrollIntoView({ block: "nearest" });
            openStudyDrawer(target);
            return;
          }
        }
        studyDrawer.close();
      });
    }

    if (studyMain) {
      studyMain.addEventListener("click", (e) => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) return;
        const card = e.target.closest(".verse-card");
        if (!card) return;
        openStudyDrawer(card);
      });
    }

    quickJump.addEventListener("input", filterBook);
    quickJump.addEventListener("keydown", e => {
      if (e.key === "Enter" && visible.length) {
        closeTools();
        visible[0].scrollIntoView();
      }
    });
    document.addEventListener("click", e => {
      if (!e.target.closest('a[href^="#v"]')) return;
      closeTools();
      quickJump.value = "";
      filterBook();
    });
    window.addEventListener("hashchange", () => {
      const target = document.getElementById(location.hash.slice(1));
      updatePosition();
      if (target?.closest(".verse-card")?.hidden) {
        quickJump.value = "";
        filterBook();
        target.scrollIntoView();
      }
      if (target?.classList.contains("verse-card")) {
        setChapterActive(target);
      }
    });

    function setActiveVerse(vNum, sectionTitle) {
      document.querySelectorAll(".verse-num-btn.active-verse").forEach((el) => el.classList.remove("active-verse"));
      const gridBtn = document.querySelector(`.verse-num-btn[data-grid-verse="${vNum}"]`);
      if (gridBtn) gridBtn.classList.add("active-verse");

      document.querySelectorAll("#sidebar-outline a.active-section").forEach((el) => el.classList.remove("active-section"));
      const outlineLink = document.querySelector(`#sidebar-outline a[data-outline-title="${CSS.escape(sectionTitle)}"]`);
      if (outlineLink) outlineLink.classList.add("active-section");
    }

    function updatePosition() {
      const max = Math.max(1, html.scrollHeight - html.clientHeight);
      progressBar.style.width = `${Math.min(100, Math.max(0, scrollY / max * 100))}%`;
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
    window.addEventListener("scroll", updatePosition, { passive: true });
    new ResizeObserver(updatePosition).observe(document.body);
    filterBook();
    const note = document.querySelector(".commentary-item:target");
    if (note) {
      const card = note.closest(".verse-card");
      if (card) {
        card.scrollIntoView({ block: "center" });
        openStudyDrawer(card, { focusId: note.id, updateHash: false });
      }
    }

    document.addEventListener("keydown", e => {
      const lexOpen = document.getElementById("lex-drawer")?.open;
      const searchOpen = document.getElementById("search-modal")?.open;
      if (studyDrawer?.open && !lexOpen && !searchOpen) {
        if (e.target.matches("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key === "j" || e.key === "ArrowRight") {
          e.preventDefault();
          stepStudyDrawer(1);
        } else if (e.key === "k" || e.key === "ArrowLeft") {
          e.preventDefault();
          stepStudyDrawer(-1);
        }
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape" && tools.getAttribute("aria-expanded") === "true") {
        closeTools();
        tools.focus();
      }
      if (e.target.matches("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "j" || e.key === "k") {
        updatePosition();
        const next = visible[visible.indexOf(activeCard) + (e.key === "j" ? 1 : -1)];
        if (next) {
          closeTools();
          history.replaceState(null, "", "#" + next.id);
          next.scrollIntoView({ block: "center" });
          activeCard = next;
          setActiveVerse(next.dataset.verse, next.dataset.section);
          setChapterActive(next);
        }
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
      const orig = btn.textContent;
      btn.textContent = "Copied";
      btn.classList.add("copied");
      setTimeout(() => {
        btn.textContent = orig;
        btn.classList.remove("copied");
      }, 1300);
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
      lemmaEl.textContent = entry.lemma;
      lemmaEl.dir = entry.language === "Greek" ? "ltr" : "rtl";
      document.getElementById("ld-translit").textContent = entry.translit || "";
      document.getElementById("ld-gloss").textContent = entry.gloss;
      document.getElementById("ld-pos").textContent = entry.pos || "Koine Greek Token";
      document.getElementById("ld-morph").textContent = entry.morphology || "—";
      document.getElementById("ld-def").textContent = entry.definition;
      document.getElementById("ld-notes").textContent = entry.notes;
      const fullLink = document.getElementById("ld-full-link");
      fullLink.href = entry.strongs
        ? `${ROOT}lexicon/#${encodeURIComponent(entry.strongs)}`
        : `${ROOT}lexicon/`;

      const refsBox = document.getElementById("ld-refs");
      refsBox.innerHTML = (entry.refs || []).map((r) => {
        const jm = r.match(/^Jude 1:(\d+)$/);
        if (jm) return `<a class="xref-chip xref-local" href="${ROOT}jude/#v${jm[1]}">${escapeHtml(r)}</a>`;
        const pm = r.match(/^(?:Phlm|Philemon) 1:(\d+)$/);
        if (pm) return `<a class="xref-chip xref-local" href="${ROOT}philemon/#v${pm[1]}">${escapeHtml(r)}</a>`;
        const q = encodeURIComponent(r);
        return `<a class="xref-chip" href="https://www.biblegateway.com/passage/?search=${q}&version=WEB" target="_blank" rel="noopener">${escapeHtml(r)}</a>`;
      }).join("");

      drawer.showModal();
      drawer.querySelector(".lex-drawer-body").scrollTop = 0;
    }

    document.getElementById("ld-close").addEventListener("click", () => drawer.close());
    drawer.addEventListener("click", e => {
      if (e.clientX < drawer.getBoundingClientRect().left && e.target === drawer) drawer.close();
      if (e.target.closest("a")) drawer.close();
    });

    document.addEventListener("click", async (e) => {
      const trigger = e.target.closest(".lex-pill, .il-token");
      if (!trigger) return;
      const code = trigger.dataset.strongs;
      const map = await getLexMap();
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
          pos: "Interlinear Token",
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
  const lexStatus = document.getElementById("lex-status");
  if (langFilters && lexSearch) {
    const lexCards = Array.from(document.querySelectorAll(".lex-card"));
    let activeLang = "all";

    function applyLexSearch() {
      const q = lexSearch.value.trim().toLowerCase();
      const hashId = decodeURIComponent(location.hash.replace(/^#/, "")).trim();
      let shown = 0;

      if (!q) {
        const targetId = hashId.toLowerCase();
        lexCards.forEach((card) => {
          const match = Boolean(targetId) && card.id.toLowerCase() === targetId;
          card.hidden = !match;
          if (match) shown++;
        });
        if (lexHint) lexHint.hidden = shown > 0;
        if (lexStatus) lexStatus.hidden = true;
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
      if (lexStatus) lexStatus.hidden = shown > 0;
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
