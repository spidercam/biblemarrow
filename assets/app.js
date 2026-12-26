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

  // Global Verse & Lexicon Finder (Home page — uses /api/search if running on Blood server, else static JSON)
  const finderInput = document.getElementById("global-finder");
  const finderResults = document.getElementById("finder-results");
  if (finderInput && finderResults) {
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

    const isLocalHost =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";

    async function searchAll(rawQuery) {
      // Use Blood HTTP + SQLite FTS endpoint locally when served via `mise run server`
      if (isLocalHost) {
        try {
          const apiRes = await fetch(`/api/search?q=${encodeURIComponent(rawQuery)}`);
          if (apiRes.ok) {
            const ct = apiRes.headers.get("content-type") || "";
            if (ct.includes("application/json")) {
              return await apiRes.json();
            }
          }
        } catch {
          // Local static dev server fallback below
        }
      }
      const items = await loadStaticIndex();
      const q = rawQuery.toLowerCase();
      const normalized = q.replace(/^(jude|philemon|phlm)\s+(\d+)$/, "$1 1:$2").replace(/^phlm /, "philemon ");
      return items.filter((it) => {
        const hay = `${it.title} ${it.subtitle} ${it.snippet} ${it.id}`.toLowerCase();
        return hay.includes(q) || hay.includes(normalized);
      }).slice(0, 10);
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
      const q = finderInput.value.trim();
      if (!q) {
        finderResults.hidden = true;
        finderResults.innerHTML = "";
        return;
      }
      const matches = await searchAll(q);
      if (matches.length === 0) {
        finderResults.innerHTML = `<div class="finder-item"><div class="finder-item-sub">No matching verse, commentary, or word study found.</div></div>`;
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
      const numMatch = raw.match(/^(?:[a-z]+\s*)?(?:1:)?(\d+)$/);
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

  // Reading progress bar + Scrollspy (verse grid & sidebar outline) + j/k keyboard nav
  const verseCards = Array.from(document.querySelectorAll(".verse-card"));
  const progressBar = document.getElementById("reading-progress-bar");
  if (verseCards.length > 0) {
    let activeVerseIdx = 0;

    function setActiveVerse(vNum, sectionTitle) {
      document.querySelectorAll(".verse-num-btn.active-verse").forEach((el) => el.classList.remove("active-verse"));
      const gridBtn = document.querySelector(`.verse-num-btn[data-grid-verse="${vNum}"]`);
      if (gridBtn) gridBtn.classList.add("active-verse");

      document.querySelectorAll("#sidebar-outline a.active-section").forEach((el) => el.classList.remove("active-section"));
      const outlineLink = document.querySelector(`#sidebar-outline a[data-outline-title="${CSS.escape(sectionTitle)}"]`);
      if (outlineLink) outlineLink.classList.add("active-section");
    }

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((e) => e.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          if (visible.length > 0) {
            const card = visible[0].target;
            activeVerseIdx = verseCards.indexOf(card);
            setActiveVerse(card.dataset.verse, card.dataset.section || "");
          }
        },
        { rootMargin: "-90px 0px -65% 0px", threshold: 0.01 }
      );
      verseCards.forEach((c) => observer.observe(c));
    }

    if (progressBar) {
      const updateProgress = () => {
        const doc = document.documentElement;
        const max = Math.max(1, doc.scrollHeight - doc.clientHeight);
        const pct = Math.min(100, Math.max(0, (window.scrollY / max) * 100));
        progressBar.style.width = `${pct.toFixed(1)}%`;
      };
      window.addEventListener("scroll", updateProgress, { passive: true });
      updateProgress();
    }

    // j / k verse stepping
    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "j" || e.key === "k") {
        const delta = e.key === "j" ? 1 : -1;
        const nextIdx = Math.min(verseCards.length - 1, Math.max(0, activeVerseIdx + delta));
        const target = verseCards[nextIdx];
        if (target) {
          activeVerseIdx = nextIdx;
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          setActiveVerse(target.dataset.verse, target.dataset.section || "");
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
        await copyText(`${ref} — "${text}" (WEB)`, copyVerseBtn);
        return;
      }
      const copyLinkBtn = e.target.closest("[data-copy-link]");
      if (copyLinkBtn) {
        const anchor = copyLinkBtn.dataset.copyLink;
        const url = `${window.location.origin}${window.location.pathname}#${anchor}`;
        await copyText(url, copyLinkBtn);
      }
    });
  }

  async function copyText(str, btn) {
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
      // Clipboard API unavailable
    }
  }

  // Interactive Original-Language Lexicon Drawer (works for both Strong's pills AND Interlinear tokens!)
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

      drawer.classList.add("open");
      drawer.setAttribute("aria-hidden", "false");
      backdrop.hidden = false;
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
