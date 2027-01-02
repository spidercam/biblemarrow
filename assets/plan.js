const single = new Set(["obadiah", "philemon", "2-john", "3-john", "jude"]);
const day = (iso) => new Date(`${iso}T12:00:00`);
const month = (iso) => day(iso).getMonth();
const shortDate = (iso) => day(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function localDate() {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())).toISOString().slice(0, 10);
}

function dateLabel({ start, end, weekend }) {
  if (!weekend) return day(start).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  return `${shortDate(start)}–${month(start) === month(end) ? day(end).getDate() : shortDate(end)}`;
}

function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function button(text, action, cls = "reader-nav-btn", label) {
  const node = el("button", text, cls);
  node.type = "button";
  node.onclick = action;
  if (label) node.setAttribute("aria-label", label);
  return node;
}

function step(delta, unit, action) {
  const previous = delta < 0;
  return button(
    previous ? "‹" : "›",
    () => action(delta),
    "icon-btn plan-step",
    (previous ? "Previous " : "Next ") + unit,
  );
}

const SYNC_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function normalizeCode(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

function formatCode(value) {
  return normalizeCode(value)
    .replace(/(.{4})/g, "$1-")
    .replace(/-$/, "");
}

function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return formatCode([...bytes].map((b) => SYNC_ALPHABET[b % SYNC_ALPHABET.length]).join(""));
}

function snapshot(saved, times) {
  const plan = {};
  const stamp = {};
  for (const [name, value] of Object.entries(saved || {})) {
    if (typeof value !== "boolean") continue;
    plan[name] = value;
    stamp[name] = Number(times?.[name]) > 0 ? Number(times[name]) : 1;
  }
  return { plan, times: stamp };
}

function mergeSnapshot(left, right) {
  const a = snapshot(left.plan, left.times);
  const b = snapshot(right.plan, right.times);
  const merged = { plan: {}, times: {} };
  for (const name of new Set([...Object.keys(a.plan), ...Object.keys(b.plan)])) {
    const leftTime = a.times[name] || 0;
    const rightTime = b.times[name] || 0;
    if (rightTime > leftTime) {
      merged.plan[name] = b.plan[name];
      merged.times[name] = rightTime;
    } else if (leftTime > 0) {
      merged.plan[name] = a.plan[name];
      merged.times[name] = leftTime;
    }
  }
  return merged;
}

// Keep the schedule and just the two current readings available before the
// first fetch completes on reload. Progress always comes from live storage.
function recall(slot, key) {
  try {
    const entry = JSON.parse(sessionStorage.getItem(slot));
    if (entry?.key === key && Date.now() < entry.expires) return entry.value;
  } catch {
    // Storage can be disabled.
  }
}

function remember(slot, key, value) {
  try {
    sessionStorage.setItem(slot, JSON.stringify({ key, value, expires: Date.now() + 300_000 }));
  } catch {
    // A full or unavailable cache must not prevent reading.
  }
}

const MAX_CHAPTER_CACHE = 12;
const chapterCache = new Map();
const chapterDocs = new Map();

function loadChapterDoc(path) {
  if (chapterCache.has(path)) {
    const existing = chapterCache.get(path);
    chapterCache.delete(path);
    chapterCache.set(path, existing);
    return existing;
  }
  const request = fetch(`../${path}`)
    .then((res) => {
      if (!res.ok) throw Error(`HTTP ${res.status}`);
      return res.text();
    })
    .then((html) => {
      const doc = new DOMParser().parseFromString(html, "text/html");
      chapterDocs.set(path, doc);
      while (chapterDocs.size > MAX_CHAPTER_CACHE) {
        const oldest = chapterDocs.keys().next().value;
        chapterDocs.delete(oldest);
        chapterCache.delete(oldest);
      }
      return doc;
    })
    .catch((err) => {
      chapterCache.delete(path);
      throw err;
    });
  chapterCache.set(path, request);
  return request;
}

function rebaseLinks(root, base) {
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href");
    if (href && !href.startsWith("#") && !/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      a.href = new URL(href, base).href;
    }
  }
}

async function preparePlanCard(card) {
  if (card.querySelector(".notes")) return;
  const path = card.dataset.path;
  const doc = await loadChapterDoc(path);
  const src = doc.getElementById(`v${card.dataset.verse}`);
  if (!src) throw Error("Missing verse study");
  if (src.dataset.ref) card.dataset.ref = src.dataset.ref;
  card.dataset.section = src.dataset.section || "";
  if (src.dataset.passages) card.dataset.passages = src.dataset.passages;
  if (src.dataset.nearby) card.dataset.nearby = src.dataset.nearby;
  const langTab = doc.getElementById("tab-language")?.firstChild?.textContent?.trim();
  if (langTab) card.dataset.langTab = langTab;
  const srcP = src.querySelector(".scripture-text");
  const dstP = card.querySelector(".scripture-text");
  if (srcP && dstP) {
    dstP.dataset.bsb = srcP.textContent;
    dstP.dataset.kjv = srcP.dataset.kjv || "";
    dstP.dataset.web = srcP.dataset.web || "";
    dstP.dataset.masks = srcP.dataset.masks || "";
  }
  const notes = src.querySelector(".notes")?.cloneNode(true);
  if (notes) {
    rebaseLinks(notes, new URL(`../${path}`, location.href));
    card.append(notes);
  }
}

function chapterText({ slug, book, chapter, fromVerse, toVerse }, verses, version) {
  const title = single.has(slug) ? book : `${slug === "psalms" ? "Psalm" : book} ${chapter}`;
  const header = el("div", "", "plan-row");
  const study = el("a", "Study chapter →");
  study.setAttribute("aria-label", `Study chapter → ${title}`);
  const path = single.has(slug) ? `${slug}/` : `${slug}/${chapter}/`;
  study.href = `../${path}?version=${version}#v${fromVerse}`;
  header.append(el("h3", title), study);
  const body = el("div", "", "pericope-verses");
  for (let n = fromVerse; n <= toVerse; n++) {
    const text = verses[n - fromVerse];
    if (text === undefined) throw Error("Missing verse");
    const ref = single.has(slug) ? `${book} 1:${n}` : `${title}:${n}`;
    const verse = el("article", "", "verse-card");
    verse.id = `plan-${slug}-${chapter}-v${n}`;
    verse.dataset.book = slug;
    verse.dataset.chapter = String(chapter);
    verse.dataset.verse = String(n);
    verse.dataset.path = path;
    verse.dataset.ref = ref;
    const vnum = el("button", String(n), "chapter-vnum");
    vnum.type = "button";
    vnum.setAttribute("aria-controls", "study-drawer");
    vnum.setAttribute("aria-expanded", "false");
    vnum.dataset.studyVerse = String(n);
    vnum.setAttribute("aria-label", `Study ${ref}`);
    const p = el("p", "", "scripture-text");
    if (text) p.textContent = text;
    else p.append(el("span", "", "omitted"));
    verse.append(vnum, p);
    body.append(verse, " ");
  }
  const section = el("section", "", "plan-chapter");
  section.append(header, body);
  return section;
}

async function loadReading(container, reading, version) {
  const slot = `bm.reading.${reading.id}`;
  const key = JSON.stringify([version, reading.passages]);
  const render = (chapters) => {
    container.replaceChildren(...reading.passages.map((p, i) => chapterText(p, chapters[i], version)));
    window.Marrow.refreshStudy?.();
  };
  const cached = recall(slot, key);
  if (cached) {
    render(cached);
    return;
  }
  container.setAttribute("aria-busy", "true");
  container.textContent = `Opening ${reading.label}…`;
  try {
    const slugs = [...new Set(reading.passages.map((p) => p.slug))];
    const books = new Map(
      await Promise.all(
        slugs.map(async (slug) => [slug, new Map(await window.Marrow.data(`${slug}-${version}.json`))]),
      ),
    );
    if (!container.isConnected) return;
    const chapters = reading.passages.map(({ slug, chapter, fromVerse, toVerse }) =>
      Array.from({ length: toVerse - fromVerse + 1 }, (_, i) => books.get(slug).get(`${chapter}:${fromVerse + i}`)),
    );
    render(chapters);
    remember(slot, key, chapters);
  } catch {
    container.replaceChildren(
      el("p", `Couldn’t open ${reading.label}. Check your connection or choose another translation.`),
      button("Try again", () => loadReading(container, reading, version)),
    );
  } finally {
    container.removeAttribute("aria-busy");
  }
}

function calendar({ year, assignments }, current, count, go) {
  const dialog = el("dialog", "", "journal plan-calendar flow");
  window.Marrow.bindDialogBackdrop(dialog);
  dialog.setAttribute("aria-label", "Reading calendar");
  const header = el("header");
  header.append(
    el("h2", `${year} calendar`),
    button("×", () => dialog.close(), "icon-btn close-btn", "Close calendar"),
  );
  function pick(index) {
    dialog.close();
    go(index);
  }
  const toolbar = el("div", "", "plan-row");
  const select = el("select");
  select.setAttribute("aria-label", "Month");
  for (let m = 0; m < 12; m++) select.add(new Option(new Date(year, m).toLocaleString("en-US", { month: "long" })));
  const grid = el("div", "", "plan-grid");
  const previous = step(-1, "month", change);
  const next = step(1, "month", change);
  toolbar.append(previous, select, next);
  function change(delta) {
    select.selectedIndex += delta;
    const m = select.selectedIndex;
    previous.disabled = m === 0;
    next.disabled = m === 11;
    grid.replaceChildren();
    for (const name of ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]) grid.append(el("span", name));
    assignments.forEach((item, i) => {
      const starts = month(item.start) === m;
      const ends = month(item.end) === m;
      if (!starts && !ends) return;
      const first = day(starts ? item.start : item.end);
      const range = item.weekend && starts && ends;
      const done = count(item);
      const tile = button(
        first.getDate() + (range ? `–${day(item.end).getDate()}` : ""),
        () => pick(i),
        "reader-nav-btn",
        `${dateLabel(item)}, ${item.readings.map((r) => r.label).join(", ")}, ${done} of 2 read`,
      );
      tile.style.gridColumn = `${((first.getDay() + 6) % 7) + 1} / span ${range ? 2 : 1}`;
      if (current === i) tile.setAttribute("aria-current", "true");
      if (done) tile.dataset.mark = done === 2 ? "✓" : "½";
      grid.append(tile);
    });
  }
  select.onchange = () => change(0);
  const selected = assignments[current];
  select.selectedIndex = month(selected.end === localDate() ? selected.end : selected.start);
  change(0);
  dialog.append(header, toolbar, grid, el("div", "½ One reading done · ✓ Both done", "plan-note"));
  const open = assignments.findIndex((item) => count(item) < 2);
  if (open !== -1)
    dialog.append(button(`First unfinished · ${shortDate(assignments[open].start)} →`, () => pick(open)));
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

function showPlan(plan, host) {
  const bm = window.Marrow;
  bm.prepareCard = preparePlanCard;
  bm.chapterDoc = (card) => chapterDocs.get(card?.dataset.path);
  const { assignments, id, year } = plan;
  const find = (date) => assignments.findIndex((a) => a.start <= date && date <= a.end);
  const key = (item, reading) => [id, item.id, reading.id].join("|");
  let saved = bm.get("plan", {});
  let times = bm.get("planTimes", {});
  let syncCode = normalizeCode(bm.get("planSync", ""));
  let syncTimer = 0;
  let syncing = false;
  let temporary = false;
  const count = (item) => item.readings.filter((r) => saved[key(item, r)]).length;
  const total = assignments.reduce((n, item) => n + item.readings.length, 0);
  let today = find(localDate());
  let index = find(new URL(location.href).searchParams.get("date"));
  if (index === -1) index = today;
  if (index === -1) index = assignments.findIndex((item) => count(item) < 2);
  if (index === -1) index = 0;

  const calendarButton = document.getElementById("plan-calendar");
  calendarButton.hidden = false;
  calendarButton.onclick = () => calendar(plan, index, count, go);
  const text = document.getElementById("plan-text");
  let studyScripts;
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(Error(`Failed to load ${src}`));
      };
      document.head.append(script);
    });
  }
  function loadStudyScripts() {
    if (studyScripts) return studyScripts;
    const urls = [text.dataset.studyJs, text.dataset.lexJs].filter(Boolean);
    studyScripts = Promise.all(urls.map(loadScript)).catch((err) => {
      studyScripts = null;
      throw err;
    });
    return studyScripts;
  }
  let pendingStudy = null;
  text.addEventListener("click", async (event) => {
    if (bm.openStudy) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim()) return;
    const card = event.target.closest(".verse-card");
    if (!card) return;
    const wasPending = Boolean(pendingStudy);
    pendingStudy = { card, extend: event.shiftKey };
    if (wasPending) return;
    try {
      await loadStudyScripts();
    } catch {
      pendingStudy = null;
      return;
    }
    const next = pendingStudy;
    pendingStudy = null;
    if (next?.card.isConnected) bm.openStudy?.(next.card, { extend: next.extend });
  });
  const notice = el("div", "", "plan-note");
  const panel = el("div", "", "plan-panel");
  const bar = el("div", "", "plan-row");
  const date = el("h2");
  date.tabIndex = -1;
  const navigation = el("div", "", "plan-nav");
  const previous = step(-1, "assignment", (d) => go(index + d));
  const next = step(1, "assignment", (d) => go(index + d));
  const back = button("Today", () => go(today), "plan-link");
  navigation.append(previous, back, next);
  bar.append(date, navigation);
  const weekend = el("div", "Saturday and Sunday share these readings. Use the extra day to catch up.", "plan-note");
  const summary = el("div", "", "plan-summary");
  const progress = el("div", "", "plan-row plan-note");
  const amount = el("span");
  const storage = el("span");
  const meter = el("progress");
  meter.max = total;
  meter.setAttribute("aria-label", "Readings completed this year");
  const status = el("div", "", "plan-complete");
  status.setAttribute("role", "status");
  progress.setAttribute("aria-live", "polite");
  progress.append(amount, storage);
  const syncBox = el("dialog", "", "journal plan-sync flow");
  bm.bindDialogBackdrop(syncBox);
  syncBox.setAttribute("aria-labelledby", "plan-sync-title");
  const syncHeader = el("header");
  const syncTitle = el("h2", "Sync across devices");
  syncTitle.id = "plan-sync-title";
  syncHeader.append(
    syncTitle,
    button("×", () => syncBox.close(), "icon-btn close-btn", "Close sync"),
  );
  const syncButton = document.getElementById("plan-sync");
  syncButton.hidden = false;
  syncButton.onclick = () => syncBox.showModal();
  const syncHelp = el(
    "p",
    "Create a private code on one device, then enter it on another. No account is needed. Anyone with the code can update this reading progress.",
    "plan-note",
  );
  const syncStatus = el("p", "", "plan-note");
  syncStatus.setAttribute("role", "status");
  const syncCodeLabel = el("p", "", "plan-sync-code");
  const syncActions = el("div", "", "plan-row plan-sync-actions");
  const createSync = button("Create sync code", () => startSync(makeCode()));
  const copySync = button("Copy code", copyCode);
  const stopSync = button("Stop syncing", stopSyncing);
  const joinForm = el("form", "", "plan-sync-join");
  const joinLabel = el("label", "Enter a sync code");
  const joinInput = el("input");
  joinInput.name = "sync-code";
  joinInput.autocomplete = "off";
  joinInput.spellcheck = false;
  joinInput.placeholder = "XXXX-XXXX-XXXX-XXXX";
  joinLabel.append(joinInput);
  const joinButton = el("button", "Use this code", "reader-nav-btn");
  joinButton.type = "submit";
  joinForm.append(joinLabel, joinButton);
  joinForm.onsubmit = (event) => {
    event.preventDefault();
    startSync(joinInput.value);
  };
  syncActions.append(createSync, copySync, stopSync);
  syncBox.append(syncHeader, syncHelp, syncCodeLabel, syncActions, joinForm, syncStatus);
  panel.append(bar, weekend, summary, progress, meter, status);
  document.body.append(syncBox);
  host.replaceChildren(notice, panel);

  function persist() {
    temporary = !bm.put("plan", saved) || !bm.put("planTimes", times);
  }

  function applySnapshot(next) {
    saved = next.plan;
    times = next.times;
    persist();
    update();
  }

  function refreshSyncUi() {
    const linked = syncCode.length >= 16;
    syncCodeLabel.textContent = linked ? formatCode(syncCode) : "";
    syncCodeLabel.hidden = !linked;
    createSync.hidden = linked;
    copySync.hidden = !linked;
    stopSync.hidden = !linked;
    joinForm.hidden = linked;
    if (!linked && !syncStatus.textContent) syncStatus.textContent = "Progress stays in this browser until you sync.";
  }

  let syncGeneration = 0;
  let syncQueued = false;

  async function pushSync() {
    if (!syncCode || temporary) return;
    if (syncing) {
      syncQueued = true;
      return;
    }
    const activeCode = syncCode;
    const gen = ++syncGeneration;
    syncing = true;
    syncQueued = false;
    syncStatus.textContent = "Syncing…";
    try {
      const response = await fetch("/api/plan-sync", {
        method: "POST",
        headers: {
          authorization: `Bearer ${activeCode}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(snapshot(saved, times)),
      });
      if (!response.ok) throw new Error("sync");
      const remote = await response.json();
      if (syncCode !== activeCode || gen !== syncGeneration) return;
      applySnapshot(mergeSnapshot(snapshot(saved, times), remote));
      syncStatus.textContent = "Synced across your devices.";
    } catch {
      if (syncCode === activeCode && gen === syncGeneration) {
        syncStatus.textContent = "Couldn’t sync just now. Progress is still saved in this browser.";
      }
    } finally {
      syncing = false;
      if (syncQueued && syncCode && !temporary) {
        syncQueued = false;
        pushSync();
      }
    }
  }

  function scheduleSync() {
    if (!syncCode) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(pushSync, 1200);
  }

  function startSync(value) {
    const next = normalizeCode(value);
    if (next.length < 16 || next.length > 32) {
      syncStatus.textContent = "Enter a valid sync code.";
      return;
    }
    syncGeneration++;
    syncCode = next;
    bm.put("planSync", syncCode);
    refreshSyncUi();
    pushSync();
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(formatCode(syncCode));
      syncStatus.textContent = "Sync code copied.";
    } catch {
      syncStatus.textContent = "Copy the code shown above.";
    }
  }

  function stopSyncing() {
    syncGeneration++;
    syncQueued = false;
    syncCode = "";
    bm.put("planSync", "");
    clearTimeout(syncTimer);
    syncStatus.textContent = "Sync stopped. Progress stays in this browser.";
    refreshSyncUi();
  }

  function update() {
    const done = assignments.reduce((n, item) => n + count(item), 0);
    amount.textContent = done === total ? "Year complete!" : `${done} of ${total} readings`;
    meter.value = done;
    storage.textContent = temporary
      ? "Couldn’t save progress. Changes are temporary."
      : syncCode
        ? "Progress syncs with your private code."
        : "Progress stays in this browser.";
    const item = assignments[index];
    for (const box of document.querySelectorAll(".plan-check")) {
      box.checked = !!saved[box.name];
      if (box.nextElementSibling) box.nextElementSibling.textContent = box.checked ? "Read" : "Mark as read";
    }
    status.textContent = count(item) === 2 ? "Both readings complete." : "";
  }

  function checkbox(item, reading) {
    const box = el("input", "", "plan-check");
    box.type = "checkbox";
    box.name = key(item, reading);
    box.setAttribute("aria-label", `Mark ${reading.label} as read`);
    box.onchange = () => {
      if (!temporary) {
        saved = bm.get("plan", {});
        times = bm.get("planTimes", {});
      }
      saved[box.name] = box.checked;
      times[box.name] = Date.now();
      persist();
      update();
      scheduleSync();
    };
    return box;
  }

  function go(i) {
    index = i;
    const url = new URL(location.href);
    if (index === today) url.searchParams.delete("date");
    else url.searchParams.set("date", assignments[index].start);
    history.replaceState(null, "", url);
    render();
    toTop();
  }

  function toTop() {
    date.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function renderText() {
    bm.closeStudy?.();
    const item = assignments[index];
    text.replaceChildren();
    for (const reading of item.readings) {
      const section = el("div", "", "plan-reading");
      section.id = reading.id;
      section.tabIndex = -1;
      section.setAttribute("role", "region");
      section.setAttribute("aria-label", reading.label);
      const passages = el("div");
      loadReading(passages, reading, bm.version());
      const finish = el("div", "", "plan-row plan-finish");
      const label = el("label");
      label.append(checkbox(item, reading), el("span"));
      finish.append(label);
      if (reading.id === "ot") finish.append(button("Next reading ↓", () => jump("nt"), "plan-link"));
      else if (index < assignments.length - 1)
        finish.append(button("Next assignment →", () => go(index + 1), "plan-link"));
      section.append(passages, finish);
      text.append(section);
    }
    const top = button("↑ Back to readings", toTop, "plan-link");
    text.append(top);
    update();
  }

  function jump(id) {
    const target = document.getElementById(id);
    target.focus({ preventScroll: true });
    target.scrollIntoView();
  }

  function refreshDate() {
    today = find(localDate());
    back.hidden = today < 0;
    back.disabled = index === today;
    notice.textContent =
      today < 0 ? `This plan follows the ${year} calendar. Choose any date and read at your own pace.` : "";
  }

  function render() {
    refreshDate();
    const item = assignments[index];
    date.textContent = dateLabel(item);
    weekend.hidden = !item.weekend;
    previous.disabled = index === 0;
    next.disabled = index === assignments.length - 1;
    summary.replaceChildren();
    for (const reading of item.readings) {
      const row = el("div", "", "plan-entry");
      const check = el("label");
      check.append(checkbox(item, reading));
      const link = button("", () => jump(reading.id), "plan-jump");
      link.append(
        el("span", reading.id === "ot" ? "Old Testament" : "New Testament", "book-kicker"),
        el("span", reading.label),
      );
      row.append(check, link);
      summary.append(row);
    }
    renderText();
  }

  bm.onVersionChange(renderText);
  window.addEventListener("storage", (event) => {
    if ((event.key === "bm.plan" || event.key === "bm.planTimes" || event.key === null) && !temporary) {
      saved = bm.get("plan", {});
      times = bm.get("planTimes", {});
      update();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      refreshDate();
      if (syncCode && !syncing) pushSync();
    }
  });
  const syncUrl = new URL(location.href);
  const linked = normalizeCode(syncUrl.searchParams.get("sync"));
  if (linked.length >= 16 && linked.length <= 32) {
    syncUrl.searchParams.delete("sync");
    history.replaceState(null, "", syncUrl);
    startSync(linked);
  } else {
    refreshSyncUi();
    if (syncCode) pushSync();
  }
  render();
}

document.addEventListener("DOMContentLoaded", async function open() {
  const host = document.getElementById("plan");
  const file = "plan-2027.json";
  const cached = recall("bm.schedule", file);
  if (cached) return showPlan(cached, host);
  host.setAttribute("aria-busy", "true");
  host.textContent = "Opening readings…";
  let plan;
  try {
    plan = await window.Marrow.data(file);
    remember("bm.schedule", file, plan);
  } catch {
    host.replaceChildren(el("p", "Couldn’t load the reading plan. Check your connection."), button("Try again", open));
    return;
  } finally {
    host.removeAttribute("aria-busy");
  }
  showPlan(plan, host);
});
