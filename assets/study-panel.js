(() => {
  const ROOT = window.BIBLEMARROW_ROOT || "";
  const html = document.documentElement;
  const params = new URLSearchParams(location.search);
  const bm = window.Marrow;
  const escapeHtml = bm.escapeHtml;
  const copyText = bm.copyText;

  const quickJump = document.getElementById("verse-quick-jump");
  let verseCards = Array.from(document.querySelectorAll(".verse-card"));
  const progressBar = document.getElementById("reading-progress-bar");
  const studyPanel = document.getElementById("study-drawer");
  if (!verseCards.length && !studyPanel) return;

  const tools = document.getElementById("tools");
  const toolsPanel = document.getElementById("study-tools");
  const status = document.getElementById("verse-status");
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

  const verseRange = /^(?:[a-z]+\s+)?(?:(?:v\.?\s*)|(?:1:))?(\d+)(?:\s*-\s*(\d+))?$/i;
  let searchText;
  let searchRequest = 0;
  async function filterInput() {
    const id = ++searchRequest;
    const q = quickJump.value.trim();
    if (q && !searchText && !verseRange.test(q)) {
      try {
        const data = await loadChapter();
        if (id !== searchRequest) return;
        const scratch = document.createElement("template");
        searchText = new Map();
        for (const [key, [dates, work, html]] of Object.entries(data)) {
          scratch.innerHTML = html;
          searchText.set(key, [dates, work, scratch.content.textContent].join(" "));
        }
      } catch {
        if (id !== searchRequest) return;
        filterBook();
        status.textContent += " Commentary unavailable.";
        return;
      }
    }
    filterBook();
  }

  function cardSearchText(card) {
    const scripture = (card.querySelector(".scripture-text")?.textContent || "").toLowerCase();
    const notesChunks = [];
    for (const el of card.querySelectorAll(".original-line, .il-token, .lex-pill, .commentary-item")) {
      notesChunks.push(el.textContent, el.dataset.authorName, searchText?.get(el.id));
    }
    const notesText = notesChunks.join(" ").toLowerCase();
    return `${card.dataset.ref || ""} ${scripture} ${notesText}`.toLowerCase();
  }

  function filterBook() {
    const q = (quickJump?.value || "").trim().toLowerCase();
    const numMatch = q.match(verseRange);
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    visible = verseCards.filter((card) => {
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
        const combined = cardSearchText(card);
        match = tokens.every((t) => combined.includes(t));
      }
      card.hidden = !match;
      return match;
    });
    if (studyCard?.hidden) hideStudyPanel();
    const sections = new Set(visible.map((card) => card.dataset.section));
    for (const group of document.querySelectorAll(".pericope-group")) {
      group.hidden = !sections.has(group.dataset.section);
    }
    if (status) {
      status.hidden = !q;
      status.textContent = visible.length
        ? `${visible.length} matching ${visible.length === 1 ? "verse" : "verses"}`
        : "No matching verses. Try another word or verse number.";
    }
    updatePosition();
  }

  // Inline Study and the expanded workspace share a single selection.
  const studyMain = document.querySelector(".study-main, #plan-text");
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
  const sdVersion = document.getElementById("sd-version");
  const more = document.getElementById("sd-more");
  const tabPositions = new Map();

  const tabButtons = Array.from(document.querySelectorAll(".study-tab"));
  const tabPanels = {
    compare: document.getElementById("sd-compare"),
    commentaries: document.getElementById("panel-commentaries"),
    language: document.getElementById("panel-language"),
    xrefs: document.getElementById("panel-xrefs"),
  };
  const countCommentaries = document.getElementById("count-commentaries");
  const countLanguage = document.getElementById("count-language");
  const countXrefs = document.getElementById("count-xrefs");
  const sdCommToolbar = document.getElementById("sd-comm-toolbar");
  const sdAuthorPills = document.getElementById("sd-author-pills");
  const sdCommList = document.getElementById("sd-comm-list");
  const sdModernWrap = document.getElementById("sd-modern-wrap");

  const favorites = new Set(bm.get("favorites", []));
  const readerActions = document.getElementById("reader-actions");
  const chapterPath = readerActions?.dataset.path || "";
  const cardBook = (card) => card?.dataset.book || readerActions?.dataset.book || "";
  const cardChapter = (card) => card?.dataset.chapter || readerActions?.dataset.chapter || "";
  const cardPath = (card) => card?.dataset.path || chapterPath;
  const cardUrlBase = (card) => {
    const p = cardPath(card);
    return p ? new URL(ROOT + p, location.href) : new URL(location.href);
  };
  const resume =
    chapterPath &&
    params.has("resume") &&
    bm.get("history", []).find((h) => h.url === chapterPath + location.search + location.hash)?.study;
  let word = null;
  let pendingWords;
  let studyCard = null;
  let openRequest = 0;
  let activeTab = bm.get("tab", "commentaries");
  let preferredAuthor = bm.get("author", "all");
  const workspace = document.getElementById("study-workspace");
  const expand = document.getElementById("sd-expand");
  const isPanelVisible = () => !studyPanel.hidden;
  function placeStudy() {
    if (workspace.open || !studyCard) return;
    const focused = studyPanel.contains(document.activeElement) ? document.activeElement : null;
    studyCard.after(studyPanel);
    focused?.focus({ preventScroll: true });
  }

  function returnInline() {
    workspace.close();
    expand.textContent = "Expand";
    placeStudy();
    expand.focus({ preventScroll: true });
    studyCard?.scrollIntoView({ block: "start" });
  }

  expand.onclick = () => {
    if (workspace.open) return returnInline();
    workspace.append(studyPanel);
    expand.textContent = "Inline";
    workspace.showModal();
    expand.focus({ preventScroll: true });
  };
  workspace.oncancel = (event) => {
    event.preventDefault();
    returnInline();
  };

  function hideStudyPanel({ restoreFocus = true } = {}) {
    if (workspace.open) {
      workspace.close();
      expand.textContent = "Expand";
    }
    more.open = false;
    studyPanel.hidden = true;
    workspace.after(studyPanel);
    bm.clearWordHighlight?.();
    studyCard?.classList.remove("chapter-active");
    const trigger = studyCard?.querySelector(".chapter-vnum");
    trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger?.focus({ preventScroll: true });
    studyCard = null;
    selectedNote = null;
    word = null;
    if (readerActions && location.hash) history.replaceState(null, "", location.pathname + location.search);
    updatePosition();
  }

  function setActiveTab(name, reset = false) {
    if (!tabPanels[name]) return;
    if (reset) tabPositions.clear();
    else {
      if (activeTab === name) return;
      tabPositions.set(activeTab, sdBody.scrollTop);
    }
    const position = reset ? 0 : (tabPositions.get(name) ?? 0);
    activeTab = name;
    bm.put("tab", name);
    if (name === "commentaries") pendingCommentary = showCommentary();
    if (name === "compare") refreshComparison();
    if (name === "language" && !tabPanels.language.hasChildNodes()) {
      renderLanguageTab(studyCard.querySelector(".notes"));
      pendingWords = bm.interlinear(studyCard);
    }
    if (name === "xrefs" && !tabPanels.xrefs.hasChildNodes()) renderXrefsTab(studyCard.querySelector(".notes"));
    for (const btn of tabButtons) {
      const selected = btn.dataset.tab === name;
      btn.tabIndex = selected ? 0 : -1;
      btn.setAttribute("aria-selected", String(selected));
    }
    for (const [key, panel] of Object.entries(tabPanels)) {
      if (panel) panel.hidden = key !== name;
    }
    sdBody.scrollTop = position;
  }

  for (const btn of tabButtons) {
    btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
    btn.addEventListener("keydown", (e) => {
      const i = tabButtons.indexOf(btn);
      const n = tabButtons.length;
      const next = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      tabButtons[next].click();
      tabButtons[next].focus();
    });
  }

  function refreshComparison() {
    if (activeTab === "compare" && studyCard) sdCompareList.innerHTML = buildCompareList(studyCard);
  }

  function buildCompareList(card) {
    const p = card.querySelector(".scripture-text");
    if (!p) return "";
    const version = bm.version();
    const bit = { BSB: 1, KJV: 2, WEB: 4 }[version];
    const masks = p.dataset.masks || "";
    let index = 0;
    const compare = (text) =>
      text
        .split(/([\p{L}’]+)/gu)
        .map((part, i) => {
          if (!(i % 2)) return escapeHtml(part);
          const mask = masks ? Number(masks[index++]) : bit;
          return !(mask & bit) ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part);
        })
        .join("");
    const rows = [
      ["BSB", p.dataset.bsb || ""],
      ["KJV", p.dataset.kjv || ""],
      ["WEB", p.dataset.web || ""],
    ];
    return rows
      .map(
        ([code, text]) => `
        <div class="sd-compare-row${code === version ? " is-active" : ""}">
          <dt>${code}</dt>
          <dd>${compare(text.trim())}</dd>
        </div>
      `,
      )
      .join("");
  }

  // Blood emits source element IDs and inclusive end verses for passage notes.
  function passageNotes(card) {
    const notes = new Map();
    const doc = bm.chapterDoc?.(card);
    for (const source of card.dataset.passages?.split(" ") ?? []) {
      const [id, end] = source.split(":");
      const item = document.getElementById(id) || doc?.getElementById(id);
      if (item) notes.set(item, `${item.closest(".verse-card").dataset.ref}–${end}`);
    }
    return notes;
  }

  const loadChapter = (book = cardBook(studyCard), chapter = cardChapter(studyCard)) =>
    bm.data(`${book}-${chapter}-study.gz`);
  let pendingCommentary;
  let selectedNote;
  let requestId = 0;

  // Use only the selected author's body. The remaining entries stay as strings.
  async function showCommentary() {
    const note = selectedNote;
    if (!note || activeTab !== "commentaries" || studyPanel.hidden) return;
    if (sdCommList.dataset.loaded === note.item.id) return;
    const id = ++requestId;
    const { item, ref, passage } = note;
    const { author: authorId, authorName } = item.dataset;
    const book = cardBook(studyCard);
    const chapter = cardChapter(studyCard);
    const base = cardUrlBase(studyCard);
    sdCommList.textContent = "Loading commentary…";
    let entry;
    try {
      const entries = await loadChapter(book, chapter);
      if (id !== requestId || selectedNote !== note) return;
      entry = entries[item.id];
      if (!entry) throw new Error("Missing commentary");
    } catch {
      if (id !== requestId || selectedNote !== note) return;
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "verse-act-btn";
      retry.textContent = "Retry";
      retry.onclick = showCommentary;
      sdCommList.replaceChildren("Commentary unavailable. ", retry);
      return;
    }
    const [dates, work, html] = entry;
    const details = document.createElement("article");
    details.className = "sd-comm-card";
    details.dataset.author = authorId;
    details.dataset.commentaryId = item.id;
    const meta = document.createElement("small");
    meta.textContent = [passage && `Passage commentary · ${ref}`, work, dates].filter(Boolean).join(" · ");
    const bodyWrap = document.createElement("div");
    bodyWrap.className = "sd-comm-body flow";
    bodyWrap.innerHTML = html;
    if (!readerActions) {
      for (const a of bodyWrap.querySelectorAll("a[href]")) {
        const href = a.getAttribute("href");
        if (href && !href.startsWith("#") && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
          a.href = new URL(href, base).href;
        }
      }
    }
    const footer = document.createElement("div");
    footer.className = "sd-comm-footer";
    const cite = document.createElement("button");
    cite.type = "button";
    cite.className = "verse-act-btn";
    cite.textContent = "Copy with citation";
    cite.onclick = () =>
      copyText(
        // biome-ignore lint/performance/useDomNodeTextContent: preserve paragraph line breaks when copying commentary
        `${bodyWrap.innerText}\n\n— ${[authorName, work, ref].filter(Boolean).join(", ")}\n${base.origin}${base.pathname}#${item.id}`,
        cite,
      );
    const pin = document.createElement("button");
    pin.type = "button";
    pin.className = "verse-act-btn";
    const syncPin = () => {
      pin.textContent = favorites.has(authorId) ? "★ Favorite" : "☆ Favorite";
      pin.setAttribute("aria-pressed", String(favorites.has(authorId)));
      pin.setAttribute("aria-label", `Favorite ${authorName}`);
    };
    syncPin();
    pin.onclick = () => {
      if (favorites.has(authorId)) favorites.delete(authorId);
      else favorites.add(authorId);
      bm.put("favorites", [...favorites]);
      syncPin();
      const option = sdAuthorPills.querySelector("select").selectedOptions[0];
      option.textContent = (favorites.has(authorId) ? "★ " : "") + authorName;
    };
    footer.append(pin, cite, report(ref, authorName, item.id));
    details.append(meta, bodyWrap, footer);
    sdCommList.replaceChildren(details);
    sdCommList.dataset.loaded = item.id;
  }

  function prepareCommentary(notesEl, focusId, author) {
    const items = [...notesEl.querySelectorAll(".commentary-item")];
    const passages = items.length ? new Map() : passageNotes(studyCard);
    items.push(...passages.keys());
    items.sort((a, b) => Number(favorites.has(b.dataset.author)) - Number(favorites.has(a.dataset.author)));
    selectedNote = null;
    sdCommList.replaceChildren();
    delete sdCommList.dataset.loaded;
    sdAuthorPills.replaceChildren();
    sdCommToolbar.hidden = !items.length;
    const modern = notesEl.querySelector(".verse-modern-links");
    sdModernWrap.replaceChildren();
    if (modern) sdModernWrap.append(modern.cloneNode(true));
    sdModernWrap.hidden = !modern;
    if (!items.length) {
      const nearbyId = studyCard.dataset.nearby;
      const nearby =
        (nearbyId && document.getElementById(nearbyId)) ||
        (nearbyId && visible.find((c) => cardPath(c) === cardPath(studyCard) && `v${c.dataset.verse}` === nearbyId));
      const remoteNearby = !nearby && nearbyId ? bm.chapterDoc?.(studyCard)?.getElementById(nearbyId) : null;
      sdCommList.textContent = "No commentary starts at this verse. ";
      if (nearby) {
        const link = document.createElement("a");
        link.href = `#${nearby.id}`;
        link.textContent = `Read nearby commentary at ${nearby.dataset.ref}`;
        sdCommList.append(link);
      } else if (remoteNearby) {
        const link = document.createElement("a");
        link.href = `${ROOT}${cardPath(studyCard)}#${nearbyId}`;
        link.textContent = `Read nearby commentary at ${remoteNearby.dataset.ref}`;
        sdCommList.append(link);
      }
      return 0;
    }
    const select = document.createElement("select");
    select.className = "sd-author-select";
    select.id = "sd-author-select";
    const label = document.createElement("label");
    label.htmlFor = select.id;
    label.textContent = "Commentator";
    const position = document.createElement("span");
    position.setAttribute("role", "status");
    const navigation = document.createElement("div");
    navigation.className = "sd-author-nav";
    function stepButton(delta) {
      const button = document.createElement("button");
      button.type = "button";
      button.title = delta < 0 ? "Previous commentator" : "Next commentator";
      button.setAttribute("aria-label", button.title);
      button.onclick = () => {
        select.selectedIndex = (select.selectedIndex + delta + items.length) % items.length;
        changeAuthor();
      };
      return button;
    }
    navigation.append(stepButton(-1), position, stepButton(1));
    for (const item of items) {
      const { author, authorName } = item.dataset;
      select.add(new Option((favorites.has(author) ? "★ " : "") + authorName, item.id));
    }
    function choose(item) {
      select.value = item.id;
      const authorName = document.createElement("span");
      authorName.className = "sr-only";
      authorName.textContent = `${item.dataset.authorName}, `;
      position.replaceChildren(authorName, `${select.selectedIndex + 1} of ${items.length}`);
      selectedNote = { item, ref: passages.get(item) || studyCard.dataset.ref, passage: passages.has(item) };
      delete sdCommList.dataset.loaded;
    }
    choose(
      items.find((item) => item.id === focusId) || items.find((item) => item.dataset.author === author) || items[0],
    );
    function changeAuthor() {
      choose(items[select.selectedIndex]);
      preferredAuthor = selectedNote.item.dataset.author;
      bm.put("author", preferredAuthor);
      sdBody.scrollTop = 0;
      pendingCommentary = showCommentary();
    }
    select.onchange = changeAuthor;
    sdAuthorPills.append(label, select);
    if (items.length > 1) sdAuthorPills.append(navigation);
    return items.length;
  }

  function renderLanguageTab(notesEl) {
    const panel = tabPanels.language;

    const originalEl = notesEl?.querySelector(".original-line:not(.lxx-line)");
    const lxxEl = notesEl?.querySelector(".lxx-line");
    const interlinearEl = notesEl?.querySelector(".interlinear-strip");
    const lexEl = notesEl?.querySelector(".lex-strip");

    const unavailable = notesEl?.querySelector(".original-unavailable");
    if (unavailable) panel.appendChild(unavailable.cloneNode(true));
    if (originalEl?.textContent.trim()) {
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

    if (lxxEl?.textContent.trim()) {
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
  }

  function renderXrefsTab(notesEl) {
    const panel = tabPanels.xrefs;

    const xrefEl = notesEl?.querySelector(".xref-strip");

    const xrefSec = document.createElement("div");
    xrefSec.className = "sd-section flow";
    xrefSec.innerHTML = `<div class="sd-section-head"><h3 class="sd-section-title">Cross-References</h3><span class="sd-section-hint">Highlighted links open in Bible Marrow</span></div>`;
    if (xrefEl?.querySelector(".xref-chip")) {
      xrefSec.appendChild(xrefEl.cloneNode(true));
    } else {
      const empty = document.createElement("p");
      empty.className = "sd-empty-note";
      empty.textContent = "No cross-references are listed for this verse.";
      xrefSec.appendChild(empty);
    }
    panel.appendChild(xrefSec);
  }

  async function openStudy(card, { focusId = null, updateHash = true, author = preferredAuthor, extend = false } = {}) {
    if (!studyPanel || !card) return;
    const token = ++openRequest;
    bm.clearWordHighlight?.();
    bm.select(card, extend);
    if (studyCard !== card) {
      word = null;
      studyCard?.querySelector(".chapter-vnum")?.setAttribute("aria-expanded", "false");
      studyCard?.classList.remove("chapter-active");
      card.querySelector(".chapter-vnum")?.setAttribute("aria-expanded", "true");
      card.classList.add("chapter-active");
    }
    studyCard = card;
    studyPanel.hidden = false;
    placeStudy();
    activeCard = card;
    setActiveVerse(card.dataset.verse || "", card.dataset.section || "");
    if (updateHash && readerActions && card.id) {
      history.replaceState(null, "", `#${card.id}`);
    }

    if (sdRef) sdRef.textContent = card.dataset.ref || "";
    if (sdTabsRef) {
      sdVersion.textContent = bm.version();
      sdTabsRef.setAttribute("aria-label", `${card.dataset.ref || ""} Back to top of study panel`);
    }
    if (sdSection) sdSection.textContent = card.dataset.section || "";
    const idx = visible.indexOf(card);
    const prevCard = idx > 0 ? visible[idx - 1] : null;
    const nextCard = idx >= 0 && idx < visible.length - 1 ? visible[idx + 1] : null;
    // Enable the destination first when moving between the only two verses.
    if (prevCard && sdPrev) sdPrev.disabled = false;
    if (nextCard && sdNext) sdNext.disabled = false;
    if (sdPrev && !prevCard && document.activeElement === sdPrev) {
      (nextCard && sdNext ? sdNext : sdTabsRef)?.focus();
    }
    if (sdNext && !nextCard && document.activeElement === sdNext) {
      (prevCard && sdPrev ? sdPrev : sdTabsRef)?.focus();
    }
    if (sdPrev) {
      if (!prevCard) sdPrev.disabled = true;
      const prevRef = prevCard?.dataset.ref;
      sdPrev.title = prevRef ? `Previous verse · ${prevRef} (k)` : "Previous verse (k)";
      sdPrev.setAttribute("aria-label", prevRef ? `Previous verse, ${prevRef}` : "Previous verse");
    }
    if (sdNext) {
      if (!nextCard) sdNext.disabled = true;
      const nextRef = nextCard?.dataset.ref;
      sdNext.title = nextRef ? `Next verse · ${nextRef} (j)` : "Next verse (j)";
      sdNext.setAttribute("aria-label", nextRef ? `Next verse, ${nextRef}` : "Next verse");
    }

    if (sdScripture) {
      sdScripture.textContent = (card.querySelector(".scripture-text")?.textContent || "").trim();
    }
    bm.renderUserNote?.(card);
    more.open = false;

    if (!card.querySelector(".notes") && bm.prepareCard) {
      sdCommToolbar.hidden = true;
      sdModernWrap.hidden = true;
      sdCommList.textContent = "Loading verse study…";
      tabPanels.language.replaceChildren();
      tabPanels.xrefs.replaceChildren();
      sdCompareList.replaceChildren();
      if (countCommentaries) countCommentaries.textContent = "";
      if (countLanguage) countLanguage.textContent = "";
      if (countXrefs) countXrefs.textContent = "";
      for (const tab of tabButtons) tab.disabled = true;
      try {
        await bm.prepareCard(card);
      } catch {
        if (token !== openRequest || studyCard !== card) return;
        for (const tab of tabButtons) tab.disabled = false;
        setActiveTab("commentaries", true);
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "verse-act-btn";
        retry.textContent = "Retry";
        retry.onclick = () => openStudy(card, { focusId, updateHash, author, extend });
        sdCommList.replaceChildren("Verse study unavailable. ", retry);
        return;
      }
      if (token !== openRequest || studyCard !== card || !card.isConnected) return;
      for (const tab of tabButtons) tab.disabled = false;
      if (sdRef) sdRef.textContent = card.dataset.ref || "";
      if (sdSection) sdSection.textContent = card.dataset.section || "";
    }

    const langTab = document.getElementById("tab-language");
    if (langTab?.firstChild?.nodeType === Node.TEXT_NODE && card.dataset.langTab) {
      langTab.firstChild.textContent = `${card.dataset.langTab} `;
    }

    const notesEl = card.querySelector(".notes");
    const commCount = notesEl ? prepareCommentary(notesEl, focusId, author) : 0;
    tabPanels.language.replaceChildren();
    tabPanels.xrefs.replaceChildren();
    const langCount = notesEl ? notesEl.querySelectorAll(".lex-pill").length : 0;
    const xrefCount = notesEl ? notesEl.querySelectorAll(".xref-chip").length : 0;

    if (countCommentaries) countCommentaries.textContent = commCount ? String(commCount) : "";
    if (countLanguage) countLanguage.textContent = langCount ? String(langCount) : "";
    if (countXrefs) countXrefs.textContent = xrefCount ? String(xrefCount) : "";

    setActiveTab(focusId ? "commentaries" : activeTab, true);

    sdBody.scrollTop = 0;
    studyPanel.classList.remove("is-scrolled");
    if (!workspace.open) {
      const rect = card.getBoundingClientRect();
      if (rect.top < 85 || rect.bottom > innerHeight * 0.55 || focusId) card.scrollIntoView({ block: "start" });
    }
  }

  bm.onVersionChange(() => {
    bm.clearWordHighlight?.();
    if (studyCard) {
      sdVersion.textContent = bm.version();
      if (sdScripture) {
        sdScripture.textContent = (studyCard.querySelector(".scripture-text")?.textContent || "").trim();
      }
      refreshComparison();
    }
  });

  function report(ref, source, id) {
    const a = document.createElement("a");
    a.textContent = "Report a text error";
    a.className = "verse-act-btn";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const refresh = () => {
      const version = bm.version();
      const passage = ref || bm.selection().label;
      const base = cardUrlBase(studyCard);
      const url = `${base.origin}${base.pathname}?version=${version}#${id || bm.selection().hash}`;
      a.href =
        "https://github.com/spidercam/biblemarrow/issues/new?" +
        new URLSearchParams({
          title: `Text correction · ${passage} · ${source || version}`,
          body: `${url}\n\nCurrent wording\n\nSuggested correction and source\n`,
        });
    };
    a.addEventListener("click", refresh);
    a.addEventListener("focus", refresh);
    a.addEventListener("pointerenter", refresh);
    a.href = "https://github.com/spidercam/biblemarrow/issues/new";
    return a;
  }

  function stepStudy(delta) {
    const current = studyCard || activeCard || visible[0];
    if (!current) return;
    const next = visible[visible.indexOf(current) + delta];
    if (!next) return;
    openStudy(next);
  }

  if (studyPanel) {
    const actions = document.createElement("div");
    actions.className = "reader-row study-extras";
    const markdown = document.createElement("button");
    markdown.type = "button";
    markdown.className = "verse-act-btn";
    markdown.textContent = "Copy Markdown";
    markdown.onclick = () => {
      const version = bm.version();
      const { label, quote, hash } = bm.selection();
      const base = cardUrlBase(studyCard);
      const url = `${base.origin}${base.pathname}?version=${version}#${hash}`;
      copyText(`> ${quote}\n>\n> — [${label} (${version})](${url})`, markdown);
    };
    const parallel = document.createElement("a");
    parallel.textContent = "Compare passages";
    parallel.className = "verse-act-btn";
    parallel.href = `${ROOT}compare/`;
    parallel.onclick = () => {
      const version = bm.version();
      parallel.href =
        `${ROOT}compare/?` +
        new URLSearchParams({
          left: bm.selection().label,
          leftVersion: version,
          right: bm.selection().label,
          rightVersion: version === "BSB" ? "KJV" : "BSB",
        });
    };
    const correction = report();
    correction.textContent = "Report error";
    actions.append(markdown, parallel, correction);
    more.append(actions);
    const dismissMore = (event) => {
      if (more.open && !more.contains(event.target)) more.open = false;
    };
    document.addEventListener("click", dismissMore);
    document.addEventListener("focusin", dismissMore);
    sdPrev?.addEventListener("click", () => stepStudy(-1));
    sdNext?.addEventListener("click", () => stepStudy(1));
    sdClose?.addEventListener("click", hideStudyPanel);
    sdTabsRef?.addEventListener("click", () =>
      sdBody?.scrollTo({
        top: 0,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      }),
    );
    const updateScrollCues = () => {
      studyPanel.classList.toggle("is-scrolled", sdBody.scrollTop > 16);
      sdBody.classList.toggle("has-more-below", sdBody.scrollHeight - sdBody.clientHeight - sdBody.scrollTop > 1);
    };
    sdBody.addEventListener("scroll", updateScrollCues, { passive: true });
    const scrollObserver = new ResizeObserver(updateScrollCues);
    scrollObserver.observe(sdBody);
    for (const child of sdBody.children) scrollObserver.observe(child);
    sdCopy?.addEventListener("click", async () => {
      if (!studyCard) return;
      const { label: ref, quote: text } = bm.selection();
      await copyText(`${ref} — "${text}" (${bm.version()})`, sdCopy);
    });
    sdLink?.addEventListener("click", async () => {
      if (!studyCard) return;
      const base = cardUrlBase(studyCard);
      const url = new URL(`${base.origin}${base.pathname}`);
      url.searchParams.set("version", bm.version());
      url.hash = bm.selection().hash;
      await copyText(url.href, sdLink);
    });
    studyPanel.addEventListener("click", (e) => {
      const link = e.target.closest("a");
      if (!link) return;
      const href = link.getAttribute("href") || "";
      if (href.startsWith("#v") || href.startsWith("#plan-")) {
        const target = document.getElementById(href.slice(1));
        if (target?.classList.contains("verse-card")) {
          e.preventDefault();
          if (target.hidden && quickJump) {
            quickJump.value = "";
            filterBook();
          }
          target.scrollIntoView({ block: "center" });
          openStudy(target);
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
      if (card === studyCard && !e.shiftKey) hideStudyPanel();
      else openStudy(card, { extend: e.shiftKey });
    });
  }

  quickJump?.addEventListener("input", filterInput);
  quickJump?.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter") return;
    await filterInput();
    if (visible.length) {
      closeTools();
      visible[0].scrollIntoView({ block: "center" });
      openStudy(visible[0]);
    }
  });
  document.addEventListener("click", (e) => {
    const anchor = e.target.closest('a[href^="#v"]');
    if (!anchor || studyPanel?.contains(anchor)) return;
    const target = document.getElementById(anchor.getAttribute("href").slice(1));
    closeTools();
    if (quickJump?.value) {
      quickJump.value = "";
      filterBook();
    }
    if (target?.classList.contains("verse-card")) {
      e.preventDefault();
      target.scrollIntoView({ block: "center" });
      openStudy(target);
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
      openStudy(target, { updateHash: false });
    } else if (target?.classList.contains("commentary-item")) {
      const card = target.closest(".verse-card");
      if (card) openStudy(card, { focusId: target.id, updateHash: false });
    }
  });

  function setActiveVerse(vNum, sectionTitle) {
    for (const el of document.querySelectorAll("[data-grid-verse].active-verse")) {
      el.classList.remove("active-verse");
    }
    const gridBtn = document.querySelector(`.verse-num-btn[data-grid-verse="${vNum}"]`);
    if (gridBtn) gridBtn.classList.add("active-verse");

    for (const el of document.querySelectorAll("#sidebar-outline a.active-section")) {
      el.classList.remove("active-section");
    }
    const outlineLink = document.querySelector(`#sidebar-outline a[data-outline-title="${CSS.escape(sectionTitle)}"]`);
    if (outlineLink) outlineLink.classList.add("active-section");
  }

  function updatePosition() {
    const max = Math.max(1, html.scrollHeight - html.clientHeight);
    if (progressBar) {
      progressBar.style.width = `${Math.min(100, Math.max(0, (scrollY / max) * 100))}%`;
    }
    if (!studyCard) {
      const target = document.querySelector(".verse-card:target");
      const atEnd = scrollY >= max - 1;
      const card =
        atEnd && target && !target.hidden && target.getBoundingClientRect().top >= 0
          ? target
          : visible.findLast((item) => item.getBoundingClientRect().top <= 135) || visible[0];
      if (activeCard !== card) {
        activeCard = card;
        setActiveVerse(card?.dataset.verse || "", card?.dataset.section || "");
      }
    }
  }
  let positionPending = false;
  window.addEventListener(
    "scroll",
    () => {
      if (positionPending) return;
      positionPending = true;
      requestAnimationFrame(() => {
        positionPending = false;
        updatePosition();
      });
    },
    { passive: true },
  );
  new ResizeObserver(updatePosition).observe(document.body);
  filterBook();

  studyPanel.addEventListener("click", (e) => {
    const token = e.target.closest("[data-align-idx],.il-token,.lex-pill");
    if (token) word = { index: token.dataset.alignIdx, code: token.dataset.strongs };
  });
  bm.openStudy = openStudy;
  bm.closeStudy = () => {
    if (studyCard || isPanelVisible() || workspace.open) hideStudyPanel({ restoreFocus: false });
  };
  bm.refreshStudy = () => {
    verseCards = Array.from(document.querySelectorAll(".verse-card"));
    visible = verseCards.filter((c) => !c.hidden);
    bm.paintNotes?.();
    updatePosition();
  };
  bm.studyState = () => ({
    verse: studyCard?.id,
    tab: activeTab,
    author: selectedNote?.item.dataset.author,
    top: sdBody.scrollTop,
    visible: isPanelVisible(),
    word,
    lex: !!document.getElementById("lex-drawer")?.open,
    expanded: workspace.open,
  });

  // Keep ordinary chapter visits in reading mode until a verse is selected.
  // Deferred scripts can run before the browser applies :target.
  const [initialId, lastVerse] = location.hash.slice(1).split(/-(?=\d+$)/);
  const initialTarget = document.getElementById(initialId);
  const note = initialTarget?.matches(".commentary-item") ? initialTarget : null;
  const targetedVerse = initialTarget?.matches(".verse-card") ? initialTarget : null;
  if (resume?.visible && verseCards.includes(document.getElementById(resume.verse))) {
    activeTab = resume.tab;
    openStudy(document.getElementById(resume.verse), { updateHash: false, author: resume.author });
    if (resume.expanded) expand.click();
    const restored = studyCard;
    window.addEventListener(
      "load",
      async () => {
        await Promise.all([pendingWords, pendingCommentary]);
        if (restored !== studyCard || activeTab !== resume.tab) return;
        sdBody.scrollTop = resume.top;
        word = resume.word;
        if (!word) return;
        const token = [...studyPanel.querySelectorAll("[data-align-idx],.il-token,.lex-pill")].find((t) =>
          word.index ? t.dataset.alignIdx === word.index : t.dataset.strongs === word.code,
        );
        token?.classList.add("resumed-word");
        if (resume.lex && resume.visible) token?.click();
      },
      { once: true },
    );
  } else if (note) {
    const card = note.closest(".verse-card");
    if (card) {
      card.scrollIntoView({ block: "center" });
      openStudy(card, { focusId: note.id, updateHash: false });
    }
  } else if (targetedVerse && !resume) {
    openStudy(targetedVerse, { updateHash: false });
    if (lastVerse && document.getElementById(`v${lastVerse}`)) {
      bm.select(document.getElementById(`v${lastVerse}`), true);
      targetedVerse.scrollIntoView({ block: "center" });
    }
  }

  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const lexOpen = document.getElementById("lex-drawer")?.open;
    const searchOpen = document.getElementById("search-modal")?.open;
    if (
      document.body.classList.contains("reading-only") ||
      lexOpen ||
      searchOpen ||
      document.querySelector("dialog[open]:not(#study-workspace)")
    ) {
      return;
    }

    if (e.key === "Escape") {
      if (more.open) {
        e.preventDefault();
        more.open = false;
        more.querySelector("summary").focus();
        return;
      }
      if (toolsPanel && !toolsPanel.hidden) {
        closeTools();
        tools?.focus();
        return;
      }
      if (!workspace.open && isPanelVisible()) {
        hideStudyPanel();
        return;
      }
    }

    if (e.target.matches("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey) return;

    if (isPanelVisible() && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      setActiveTab(tabButtons[Number(e.key) - 1].dataset.tab);
      return;
    }

    if (e.key === "j" || e.key === "k") {
      e.preventDefault();
      closeTools();
      stepStudy(e.key === "j" ? 1 : -1);
    } else if (e.key === "Enter" && activeCard && !e.target.closest("a,button,summary")) {
      e.preventDefault();
      openStudy(activeCard);
    }
  });
})();
