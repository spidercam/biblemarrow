(() => {
  const ROOT = window.BIBLEMARROW_ROOT || "";
  const bm = window.Marrow;
  const escapeHtml = bm.escapeHtml;

  // Interactive Original-Language Lexicon Drawer (works for both Strong's pills AND Interlinear tokens!)
  const drawer = document.getElementById("lex-drawer");
  if (drawer) {
    let lexMap = null;
    async function getLexMap() {
      if (lexMap) return lexMap;
      try {
        const res = await fetch(`${ROOT}data/lexicon.json`);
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
        ? lexMap?.has(entry.strongs)
          ? `${ROOT}lexicon/${encodeURIComponent(entry.strongs)}/`
          : `${ROOT}lexicon/#${encodeURIComponent(entry.strongs)}`
        : `${ROOT}lexicon/`;

      const refsBox = document.getElementById("ld-refs");
      refsBox.innerHTML = (entry.refs || [])
        .map((r) => {
          const ref = r.toLowerCase().match(/^(.+) (\d+):(\d+)$/);
          if (ref) {
            const name = bm.EXTRA_BOOK_ALIASES[ref[1]] || bm.EXTRA_BOOK_ALIASES[ref[1].replace(/\s+/g, "")] || ref[1];
            const bookLink = Array.from(document.querySelectorAll(".books-modal-item")).find(
              (link) => link.querySelector("span").textContent.toLowerCase() === name,
            );
            if (bookLink) {
              const path = bookLink.getAttribute("href").replace(/\/1\/$/, `/${ref[2]}/`);
              return `<a class="xref-chip xref-local" href="${escapeHtml(path)}#v${ref[3]}">${escapeHtml(r)}</a>`;
            }
          }
          const q = encodeURIComponent(r);
          return `<a class="xref-chip" href="https://www.biblegateway.com/passage/?search=${q}&version=WEB" target="_blank" rel="noopener noreferrer">${escapeHtml(r)}</a>`;
        })
        .join("");

      if (entry.strongs) bm.concordance(entry.strongs, refsBox);
      drawer.showModal();
      drawer.querySelector(".lex-drawer-body").scrollTop = 0;
    }

    document.getElementById("ld-close").addEventListener("click", () => drawer.close());
    drawer.addEventListener("click", (e) => {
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
          language: trigger.dataset.lang,
          strongs: code,
          lemma: item?.lemma || trigger.dataset.surface,
          translit: trigger.dataset.translit,
          gloss: trigger.dataset.gloss,
          surface: trigger.dataset.surface,
          morphology: trigger.dataset.morph,
          definition: item?.def || "No matching Strong’s entry.",
          notes: [item?.derivation, map.get(code)?.notes].filter(Boolean).join(" "),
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
          notes:
            "Part of the word-by-word Koine Greek interlinear ribbon. Full lexical entries are linked wherever a Strong's number is assigned.",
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
        for (const card of lexCards) {
          const match = Boolean(targetId) && card.id.toLowerCase() === targetId;
          card.hidden = !match;
          if (match) shown++;
        }
        if (lexHint) lexHint.hidden = shown > 0;
        if (lexQuickPicks) lexQuickPicks.hidden = shown > 0;
        if (lexStatus) lexStatus.hidden = true;
        document.getElementById("lex-grid")?.classList.toggle("is-single", shown === 1);
        return;
      }

      const tokens = q.split(/\s+/).filter(Boolean);
      for (const card of lexCards) {
        const langOk = activeLang === "all" || card.dataset.lang === activeLang;
        const hay = `${card.dataset.search || ""} ${card.textContent || ""}`.toLowerCase();
        const textOk = tokens.every((t) => hay.includes(t));
        const match = langOk && textOk;
        card.hidden = !match;
        if (match) shown++;
      }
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
      for (const b of langFilters.querySelectorAll(".filter-pill")) {
        b.classList.remove("active");
      }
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
})();
