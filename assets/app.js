(function () {
  const ROOT = window.BIBLEMARROW_ROOT || "";

  const translations = new Map([
    ["WEB", "World English Bible"],
    ["BSB", "Berean Standard Bible"],
    ["KJV", "King James Version"],
  ]);
  const picker = document.querySelector(".translation");
  const requested = new URLSearchParams(location.search).get("version")?.toUpperCase();
  let saved;
  try { saved = localStorage.getItem("biblemarrow-version"); } catch { /* Storage disabled */ }
  let version = translations.has(requested) ? requested : translations.has(saved) ? saved : "WEB";

  if (picker) {
    const passages = Array.from(document.querySelectorAll(".scripture-text"));
    for (const passage of passages) passage.dataset.web = passage.textContent;

    function showVersion() {
      document.getElementById("version-name").textContent = translations.get(version);
      for (const button of picker.querySelectorAll("button")) {
        const code = button.dataset.version;
        button.title = translations.get(code);
        button.setAttribute("aria-label", translations.get(code) + " (" + code + ")");
        button.setAttribute("aria-pressed", String(code === version));
      }
      for (const passage of passages) passage.textContent = passage.dataset[version.toLowerCase()];
    }

    showVersion();
    picker.hidden = false;
    picker.addEventListener("click", event => {
      const selected = event.target.closest("button[data-version]");
      if (!selected) return;
      const bottom = picker.getBoundingClientRect().bottom;
      const anchor = passages.find(p => p.getBoundingClientRect().bottom > bottom);
      const top = anchor?.getBoundingClientRect().top;
      version = selected.dataset.version;
      try { localStorage.setItem("biblemarrow-version", version); } catch { /* Storage disabled */ }
      const url = new URL(location.href);
      url.searchParams.set("version", version);
      history.replaceState(null, "", url);
      showVersion();
      if (anchor && scrollY > 0 && !document.getElementById("verse-quick-jump")?.value) scrollBy(0, anchor.getBoundingClientRect().top - top);
      for (const input of document.querySelectorAll("#global-finder, #verse-quick-jump")) {
        if (input.value) input.dispatchEvent(new Event("input"));
      }
    });
  }

  // Theme toggle
  const html = document.documentElement;
  document.querySelector(".nav-link.active")?.setAttribute("aria-current", "page");
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      try { localStorage.setItem("biblemarrow-theme", next); } catch { /* Storage disabled */ }
    });
  }

  // Global Verse & Lexicon Finder (Home page — uses /api/search if running on Blood server, else static JSON)
  const finderInput = document.getElementById("global-finder");
  const finderResults = document.getElementById("finder-results");
  if (finderInput && finderResults) {
    function resultHref(item) {
      const url = new URL(ROOT + item.url, location.href);
      if (item.kind === "verse" || item.kind === "commentary") url.searchParams.set("version", version);
      return escapeHtml(url.href);
    }

    let indexData = null;
    async function loadStaticIndex() {
      if (indexData) return indexData;
      try {
        const res = await fetch(ROOT + "data/search-index.json");
        indexData = await res.json();
      } catch {
        indexData = [];
      }
      return indexData;
    }

    let isLocalHost =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

    async function searchAll(rawQuery) {
      // Use Blood HTTP + SQLite FTS endpoint locally when served via `mise run server`
      const q = rawQuery.toLowerCase();
      const ref = q.match(/^(jude|philemon|phlm)\s*(?:1:)?(\d+)$/);
      const passage = ref && `${ref[1] === "phlm" ? "philemon" : ref[1]} 1:${ref[2]}`;
      if (isLocalHost && !ref) {
        try {
          const apiRes = await fetch(`/api/search?q=${encodeURIComponent(rawQuery)}&version=${version}`);
          if (apiRes.ok) {
            const ct = apiRes.headers.get("content-type") || "";
            if (ct.includes("application/json")) {
              return await apiRes.json();
            }
          }
        } catch {
          // A static preview has no search API.
        }
        isLocalHost = false;
      }
      const items = await loadStaticIndex();
      return items.filter((it) => {
        if (it.kind === "verse" && it.lang !== version) return false;
        if (passage) return it.title.toLowerCase() === passage;
        return `${it.title} ${it.subtitle} ${it.snippet} ${it.id}`.toLowerCase().includes(q);
      }).slice(0, 10);
    }

    let generation = 0;
    function dismiss() {
      generation++;
      finderResults.hidden = true;
    }
    finderInput.addEventListener("keydown", (event) => {
      if (finderResults.hidden) return;
      const first = finderResults.querySelector("a");
      if (event.key === "Enter") first?.click();
      if (event.key === "ArrowDown") {
        event.preventDefault();
        first?.focus();
      }
    });
    finderResults.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const next = event.key === "ArrowDown" ? event.target.nextElementSibling : event.target.previousElementSibling;
        (next || finderInput).focus();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== finderInput && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        finderInput.focus();
      } else if (e.key === "Escape" && !finderResults.hidden) {
        e.preventDefault();
        finderInput.focus();
        dismiss();
      }
    });

    finderInput.addEventListener("input", async () => {
      const q = finderInput.value.trim();
      if (!q) {
        dismiss();
        finderResults.innerHTML = "";
        return;
      }
      dismiss();
      const request = generation;
      const matches = await searchAll(q);
      if (request !== generation) return;
      if (matches.length === 0) {
        finderResults.innerHTML = `<div class="finder-item"><div class="finder-item-sub">No matching verse, commentary, or word study found.</div></div>`;
      } else {
        finderResults.innerHTML = matches.map((m) => `
          <a class="finder-item" href="${resultHref(m)}">
            <div class="finder-item-top">
              <span class="finder-item-title">${escapeHtml(m.title)}</span>
              <span class="finder-item-sub">${m.kind === "verse" ? version + " · " : ""}${escapeHtml(m.subtitle)}</span>
            </div>
            <div class="finder-item-snip">${escapeHtml(m.snippet)}</div>
          </a>
        `).join("");
      }
      finderResults.hidden = false;
    });

    finderInput.addEventListener("focus", () => {
      if (finderInput.value) finderInput.dispatchEvent(new Event("input"));
    });
    document.addEventListener("click", (e) => {
      if (!finderResults.contains(e.target) && e.target !== finderInput && !picker?.contains(e.target)) {
        dismiss();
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
    const expand = document.getElementById("expand-notes");
    const notes = Array.from(document.querySelectorAll(".notes"));
    function updateExpandLabel() {
      expand.textContent = notes.every(n => n.open) ? "Collapse all verse notes" : "Expand all verse notes";
    }
    notes.forEach(n => n.addEventListener("toggle", updateExpandLabel));
    expand.addEventListener("click", () => {
      const open = !notes.every(n => n.open);
      const top = activeCard?.getBoundingClientRect().top;
      notes.forEach(n => { n.open = open; });
      if (activeCard && scrollY > 0) scrollBy(0, activeCard.getBoundingClientRect().top - top);
    });
    let activeCard;
    let visible = verseCards;
    const closeTools = () => tools.setAttribute("aria-expanded", "false");
    tools.addEventListener("click", () => {
      tools.setAttribute("aria-expanded", String(tools.getAttribute("aria-expanded") !== "true"));
    });

    function filterBook() {
      const q = quickJump.value.trim().toLowerCase();
      const number = q.match(/^(?:[a-z]+\s*)?(?:1:)?(\d+)$/);
      visible = verseCards.filter(card => {
        const match = number ? card.dataset.verse === number[1] : card.textContent.toLowerCase().includes(q);
        card.hidden = !match;
        return match;
      });
      const sections = new Set(visible.map(card => card.dataset.section));
      document.querySelectorAll(".pericope-heading").forEach(heading => {
        heading.hidden = !sections.has(heading.textContent);
      });
      status.hidden = !q;
      status.textContent = visible.length ? `${visible.length} matching ${visible.length === 1 ? "verse" : "verses"}` : "No matching verses. Try another word or verse number.";
      updatePosition();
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
      note.closest("details").open = true;
      note.scrollIntoView();
    }

    document.addEventListener("keydown", e => {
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
          next.scrollIntoView();
          activeCard = next;
          setActiveVerse(next.dataset.verse, next.dataset.section);
        }
      }
    });

    // Copy Verse & Copy Permalink buttons
    document.addEventListener("click", async (e) => {
      const copyVerseBtn = e.target.closest("[data-copy-verse]");
      if (copyVerseBtn) {
        const card = copyVerseBtn.closest(".verse-card");
        if (!card) return;
        const ref = card.dataset.ref || "";
        const text = (card.querySelector(".scripture-text")?.textContent || "").trim();
        await copyText(`${ref} — "${text}" (${version})`, copyVerseBtn);
        return;
      }
      const copyLinkBtn = e.target.closest("[data-copy-link]");
      if (copyLinkBtn) {
        const anchor = copyLinkBtn.dataset.copyLink;
        const url = `${window.location.origin}${window.location.pathname}?version=${version}#${anchor}`;
        await copyText(url, copyLinkBtn);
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
        ? `${ROOT}lexicon/index.html#${encodeURIComponent(entry.strongs)}`
        : `${ROOT}lexicon/index.html`;

      const refsBox = document.getElementById("ld-refs");
      refsBox.innerHTML = (entry.refs || []).map((r) => {
        const jm = r.match(/^Jude 1:(\d+)$/);
        if (jm) return `<a class="xref-chip xref-local" href="${ROOT}jude/index.html#v${jm[1]}">${escapeHtml(r)}</a>`;
        const pm = r.match(/^(?:Phlm|Philemon) 1:(\d+)$/);
        if (pm) return `<a class="xref-chip xref-local" href="${ROOT}philemon/index.html#v${pm[1]}">${escapeHtml(r)}</a>`;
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

  // Lexicon Workbench filtering
  const langFilters = document.getElementById("lang-filters");
  const lexSearch = document.getElementById("lex-search");
  if (langFilters && lexSearch) {
    let activeLang = "all";
    function applyLexFilter() {
      const q = lexSearch.value.trim().toLowerCase();
      document.querySelectorAll(".lex-card").forEach((card) => {
        const langOk = activeLang === "all" || card.dataset.lang === activeLang;
        const textOk = !q || (card.dataset.search || "").toLowerCase().includes(q) || card.textContent.toLowerCase().includes(q);
        card.hidden = !(langOk && textOk);
      });
      document.getElementById("lex-status").hidden = !!document.querySelector(".lex-card:not([hidden])");
    }
    langFilters.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-pill");
      if (!btn) return;
      langFilters.querySelectorAll(".filter-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeLang = btn.dataset.lang;
      applyLexFilter();
    });
    lexSearch.addEventListener("input", applyLexFilter);
    applyLexFilter();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
