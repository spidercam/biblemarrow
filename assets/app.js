(function () {
  const ROOT = window.BIBLEMARROW_ROOT || "";

  // Theme toggle
  const html = document.documentElement;
  const savedTheme = localStorage.getItem("biblemarrow-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    html.setAttribute("data-theme", savedTheme);
  }
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
      html.setAttribute("data-theme", next);
      localStorage.setItem("biblemarrow-theme", next);
    });
  }

  // Global Verse & Lexicon Finder (Home page)
  const finderInput = document.getElementById("global-finder");
  const finderResults = document.getElementById("finder-results");
  if (finderInput && finderResults) {
    let indexData = null;
    async function loadIndex() {
      if (indexData) return indexData;
      try {
        const res = await fetch(ROOT + "data/search-index.json");
        indexData = await res.json();
      } catch {
        indexData = [];
      }
      return indexData;
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement !== finderInput && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        finderInput.focus();
      } else if (e.key === "Escape") {
        finderResults.hidden = true;
      }
    });

    finderInput.addEventListener("input", async () => {
      const q = finderInput.value.trim().toLowerCase();
      if (!q) {
        finderResults.hidden = true;
        finderResults.innerHTML = "";
        return;
      }
      const items = await loadIndex();
      // Support shorthand like "jude 3" -> "jude 1:3"
      const normalized = q.replace(/^jude\s+(\d+)$/, "jude 1:$1");
      const matches = items.filter((it) => {
        const hay = `${it.title} ${it.subtitle} ${it.snippet} ${it.id}`.toLowerCase();
        return hay.includes(q) || hay.includes(normalized);
      }).slice(0, 8);

      if (matches.length === 0) {
        finderResults.innerHTML = `<div class="finder-item"><div class="finder-item-sub">No matching verse or word study found.</div></div>`;
      } else {
        finderResults.innerHTML = matches.map((m) => `
          <a class="finder-item" href="${ROOT}${m.url}">
            <div class="finder-item-top">
              <span class="finder-item-title">${escapeHtml(m.title)}</span>
              <span class="finder-item-sub">${escapeHtml(m.subtitle)}</span>
            </div>
            <div class="finder-item-snip">${escapeHtml(m.snippet)}</div>
          </a>
        `).join("");
      }
      finderResults.hidden = false;
    });

    document.addEventListener("click", (e) => {
      if (!finderResults.contains(e.target) && e.target !== finderInput) {
        finderResults.hidden = true;
      }
    });
  }

  // Study page controls (Jude)
  const toggleGreek = document.getElementById("toggle-greek");
  const toggleStrongs = document.getElementById("toggle-strongs");
  const toggleXrefs = document.getElementById("toggle-xrefs");
  if (toggleGreek) {
    toggleGreek.addEventListener("change", () => document.body.classList.toggle("hide-greek", !toggleGreek.checked));
  }
  if (toggleStrongs) {
    toggleStrongs.addEventListener("change", () => document.body.classList.toggle("hide-strongs", !toggleStrongs.checked));
  }
  if (toggleXrefs) {
    toggleXrefs.addEventListener("change", () => document.body.classList.toggle("hide-xrefs", !toggleXrefs.checked));
  }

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

  // Verse quick jump & filter on study page
  const quickJump = document.getElementById("verse-quick-jump");
  if (quickJump) {
    quickJump.addEventListener("input", () => {
      const raw = quickJump.value.trim().toLowerCase();
      const numMatch = raw.match(/^(?:jude\s*)?(?:1:)?(\d+)$/);
      const cards = document.querySelectorAll(".verse-card");
      if (!raw) {
        cards.forEach((c) => { c.hidden = false; });
        return;
      }
      if (numMatch) {
        const vNum = numMatch[1];
        cards.forEach((c) => { c.hidden = c.dataset.verse !== vNum; });
        return;
      }
      cards.forEach((c) => {
        c.hidden = !c.textContent.toLowerCase().includes(raw);
      });
    });
  }

  // Interactive Original-Language Lexicon Drawer
  const drawer = document.getElementById("lex-drawer");
  const backdrop = document.getElementById("drawer-backdrop");
  const closeBtn = document.getElementById("ld-close");
  if (drawer && backdrop) {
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

    function closeDrawer() {
      drawer.classList.remove("open");
      drawer.setAttribute("aria-hidden", "true");
      backdrop.hidden = true;
    }

    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    backdrop.addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && drawer.classList.contains("open")) closeDrawer();
    });

    document.addEventListener("click", async (e) => {
      const pill = e.target.closest(".lex-pill");
      if (!pill) return;
      const code = pill.dataset.strongs;
      const map = await getLexMap();
      const entry = map.get(code);
      if (!entry) return;

      document.getElementById("ld-lang").textContent = entry.language;
      document.getElementById("ld-code").textContent = entry.strongs;
      const lemmaEl = document.getElementById("ld-lemma");
      lemmaEl.textContent = entry.lemma;
      lemmaEl.dir = entry.language === "Greek" ? "ltr" : "rtl";
      document.getElementById("ld-translit").textContent = entry.translit;
      document.getElementById("ld-gloss").textContent = entry.gloss;
      document.getElementById("ld-pos").textContent = entry.pos;
      document.getElementById("ld-morph").textContent = entry.morphology;
      document.getElementById("ld-def").textContent = entry.definition;
      document.getElementById("ld-notes").textContent = entry.notes;
      document.getElementById("ld-full-link").href = `${ROOT}lexicon/index.html#${encodeURIComponent(entry.strongs)}`;

      const refsBox = document.getElementById("ld-refs");
      refsBox.innerHTML = (entry.refs || []).map((r) => {
        const m = r.match(/^Jude 1:(\d+)$/);
        if (m) {
          return `<a class="xref-chip xref-local" href="#v${m[1]}">${escapeHtml(r)}</a>`;
        }
        const q = encodeURIComponent(r);
        return `<a class="xref-chip" href="https://www.biblegateway.com/passage/?search=${q}&version=WEB" target="_blank" rel="noopener">${escapeHtml(r)}</a>`;
      }).join("");

      drawer.classList.add("open");
      drawer.setAttribute("aria-hidden", "false");
      backdrop.hidden = false;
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
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
})();
