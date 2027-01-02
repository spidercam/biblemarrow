// One book from each shelf per day. Cycle through its shuffled verses before repeating.
const shelves = [
  ["Psalms", "Proverbs", "Ecclesiastes", "Job"],
  ["John", "Matthew", "Luke", "Mark", "Acts"],
  ["Genesis", "Exodus", "Deuteronomy", "Joshua", "1 Samuel", "2 Samuel", "1 Kings", "Nehemiah", "Daniel"],
  [
    "Romans",
    "1 Corinthians",
    "Ephesians",
    "Philippians",
    "James",
    "Hebrews",
    "Galatians",
    "1 Peter",
    "Colossians",
    "2 Corinthians",
    "1 John",
  ],
  ["Isaiah", "Jeremiah", "Hosea", "Amos", "Micah", "Zechariah", "Ezekiel", "Revelation"],
];

// Keep alternatives in the same grammatical form and close in meaning.
const groups = [
  "faith hope love grace peace mercy patience joy kindness goodness truth",
  "wisdom knowledge understanding counsel instruction discipline",
  "strength power glory honor majesty splendor",
  "sin death evil wickedness rebellion guilt",
  "fear anger wrath sorrow shame trouble grief",
  "justice righteousness holiness faithfulness obedience",
  "salvation deliverance redemption forgiveness healing",
  "heart soul mind spirit body life",
  "eyes ears hands feet lips bones",
  "hand head face tongue mouth arm voice",
  "people nations tribes families generations",
  "children sons brothers servants friends enemies",
  "king priest prophet servant shepherd master father son brother",
  "kingdom land city house temple throne country",
  "mountains hills fields rivers waters trees",
  "earth heaven sea sky world",
  "light darkness fire water wind dust",
  "bread wine oil milk honey",
  "gold silver bronze iron",
  "path way road gate door",
  "rock refuge fortress shield shelter",
  "word law covenant promise command testimony",
  "words commands ways laws decrees statutes",
  "day night morning evening year time",
  "seek find follow serve trust obey praise worship",
  "give bring send take receive keep offer",
  "hear see know understand remember believe",
  "stand walk live remain dwell rest",
  "great mighty strong powerful glorious holy",
  "righteous faithful wise humble upright",
  "wicked foolish proud sinful",
].map((group) => group.split(" "));

function shuffle(items, seed) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor((seed / 2 ** 32) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const versePools = new WeakMap();

function playableVerses(verses) {
  const cached = versePools.get(verses);
  if (cached) return cached;
  const pool = [];
  for (const [ref, text] of verses) {
    if (text.length < 42 || text.length > 190 || !/^[A-Z]/.test(text) || !/[.!?]$/.test(text)) continue;
    const words = text.toLowerCase().match(/[a-z]+/g);
    const targets = [...text.matchAll(/\b[a-z]+\b(?![’'-])/g)].filter(
      ([word]) => words.indexOf(word) === words.lastIndexOf(word) && groups.some((group) => group.includes(word)),
    );
    if (targets.length) pool.push({ ref, text, targets });
  }
  versePools.set(verses, pool);
  return pool;
}

function makeRound(book, verses, turn, seed) {
  const pool = playableVerses(verses);
  if (!pool.length) throw Error("No playable verses");
  const { ref, text, targets } = shuffle(pool, 8173)[turn % pool.length];
  const { 0: answer, index } = shuffle(targets, seed)[0];
  const group = groups.find((g) => g.includes(answer));
  const alternatives = shuffle(
    group.filter((w) => w !== answer),
    seed ^ 0xa352791d,
  );
  const choices = shuffle([answer, ...alternatives.slice(0, 2)], seed ^ 0x13d91ba5);
  return { book, ref, text, answer, index, choices, hidden: alternatives[0] };
}

const slug = (book) => book.toLowerCase().replaceAll(" ", "-");
export function puzzle(day, load) {
  return Promise.all(
    shelves.map(async (books, i) => {
      const book = books[day % books.length];
      const seed = Math.imul(day + 1, 2654435761) ^ Math.imul(i + 1, 2246822519);
      return makeRound(book, await load(slug(book)), Math.floor(day / books.length), seed);
    }),
  );
}

function localDay() {
  const d = new Date();
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
}

function element(tag, text, cls) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function button(label, action, cls = "") {
  const el = element("button", label, "reader-nav-btn " + cls);
  el.type = "button";
  el.onclick = action;
  return el;
}

function passage({ book, ref }) {
  const [chapter, verse] = ref.split(":");
  const link = element("a", book + " " + ref);
  link.href = "../" + slug(book) + "/" + chapter + "/?version=BSB#v" + verse;
  return link;
}

const points = (pick) => (pick.correct ? (pick.hint ? 1 : 2) : 0);
const total = (picks) => picks.reduce((sum, pick) => sum + points(pick), 0);
const progressStorageName = "biblemarrow-daily-v1";

async function play(host) {
  const day = localDay();
  const date = new Date(day * 86400000).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  host.textContent = "Opening today’s verses…";
  let rounds;
  try {
    const iso = new Date(day * 86400000).toISOString().slice(0, 10);
    const response = await fetch(`../data/daily/${iso}.json`);
    if (!response.ok) throw Error("Missing puzzle");
    rounds = await response.json();
  } catch {
    host.replaceChildren(
      element("p", "Couldn’t load today’s verses. Check your connection."),
      button("Try again", () => play(host)),
    );
    return;
  }

  let history = {};
  let temporary = false;
  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(progressStorageName) || "{}");
      history = {};
      for (const [date, game] of Object.entries(saved ?? {})) {
        if (!Number.isInteger(game?.index) || game.index < 0 || game.index > rounds.length) continue;
        if (
          !Array.isArray(game.picks) ||
          game.picks.length > rounds.length ||
          ![game.index, game.index + 1].includes(game.picks.length)
        )
          continue;
        if (game.picks.every((p) => typeof p?.correct === "boolean")) history[date] = game;
      }
    } catch {
      temporary = true;
    }
  }
  restore();
  const panel = element("section");
  const stats = element("div", "", "daily-meta");
  const week = element("ol", "", "daily-week");
  week.setAttribute("aria-label", "Scores out of ten for the last seven days");
  const warning = element("div");
  warning.setAttribute("role", "alert");
  const help = element("details");
  help.append(
    element("summary", "How to play"),
    element(
      "p",
      "Complete five verses from the Berean Standard Bible. A correct answer earns two points. A hint removes one choice and makes that round worth one point. Each guess is final.",
    ),
    element(
      "p",
      "Finish all five to keep your streak, whatever your score. Progress stays in this browser. New verses arrive at local midnight.",
    ),
  );
  host.replaceChildren(element("div", date, "daily-date"), panel, stats, week, help);

  function save(game) {
    history[day] = game;
    try {
      localStorage.setItem(progressStorageName, JSON.stringify(history));
    } catch {
      temporary = true;
    }
    render(true);
  }

  function render(moveFocus = false) {
    const game = history[day] ?? { picks: [], hint: false, index: 0 };
    const { picks, hint, index } = game;
    const score = total(picks);
    const completed = Object.values(history).filter((g) => g.picks?.length === rounds.length);
    let streak = 0;
    const last = picks.length === rounds.length ? day : day - 1;
    while (history[last - streak]?.picks?.length === rounds.length) streak++;
    stats.replaceChildren(
      element("span", streak + " day streak"),
      element("span", completed.length + " played"),
      element("span", "Best " + Math.max(0, ...completed.map((g) => total(g.picks))) + "/10"),
    );
    week.replaceChildren();
    for (let d = day - 6; d <= day; d++) {
      const weekday = new Date(d * 86400000).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
      const item = element("li", weekday);
      if (d === day) item.setAttribute("aria-current", "date");
      const answers = history[d]?.picks;
      item.append(element("b", answers?.length === rounds.length ? String(total(answers)) : "–"));
      week.append(item);
    }
    if (temporary) warning.textContent = "Progress can’t be saved in this browser.";
    const heading = element("h2");
    heading.tabIndex = -1;
    panel.replaceChildren(heading, warning);
    if (index === rounds.length) {
      heading.textContent = score === 10 ? "A perfect day!" : "Today’s verses";
      const grid = picks.map((p) => ["⬜", "🟨", "🟩"][points(p)]).join("");
      const result = element("div", score + " / 10", "daily-score");
      const message = element("div");
      message.setAttribute("role", "status");
      const share = button(
        "Copy results",
        async () => {
          const summary =
            "Bible Marrow · Daily Verse · " + date + "\n" + grid + " " + score + "/10\n" + new URL(".", location.href);
          try {
            await navigator.clipboard.writeText(summary);
            message.textContent = "Results copied without answers.";
          } catch {
            message.textContent = summary;
          }
        },
        "daily-primary",
      );
      panel.append(result, share, message, element("p", "Five new verses at local midnight."));
      rounds.forEach((round, i) => {
        const row = element("div", "", "daily-row");
        row.append(passage(round), element("span", round.answer), element("span", "+" + points(picks[i])));
        panel.append(row);
      });
    } else {
      const round = rounds[index];
      const pick = picks[index];
      const { text, answer, index: start } = round;
      heading.textContent = "Find the missing word";
      const progress = element("div", "", "daily-meta");
      const reference = element("span", round.book + " " + round.ref + " · BSB");
      progress.append(
        element("span", "Verse " + (index + 1) + " of " + rounds.length),
        reference,
        element("span", score + " / 10"),
      );
      const quote = element("blockquote");
      const word = element("strong", pick ? answer : "_____");
      if (!pick) word.setAttribute("aria-label", "missing word");
      quote.append(text.slice(0, start), word, text.slice(start + answer.length));
      const choices = element("div", "", "daily-choices");
      for (const choice of round.choices) {
        const option = button(choice, () => {
          const selection = { choice, hint, correct: choice === answer };
          save({ ...game, picks: [...picks, selection] });
        });
        option.disabled = !!pick || (hint && choice === round.hidden);
        if (pick && choice === answer) option.classList.add("daily-right");
        else if (pick?.choice === choice || (hint && choice === round.hidden)) option.classList.add("daily-out");
        choices.append(option);
      }
      panel.append(progress, quote, choices);
      if (pick) {
        const feedback = element("p", pick.correct ? "Correct! +" + points(pick) : "The word is “" + answer + "”.");
        feedback.setAttribute("role", "status");
        const next = button(
          index === rounds.length - 1 ? "See results" : "Next verse →",
          () => save({ ...game, index: index + 1, hint: false }),
          "daily-primary",
        );
        const read = passage(round);
        read.textContent = "Read " + read.textContent + " in context";
        panel.append(feedback, next, read);
        if (moveFocus) next.focus();
        return;
      }
      if (hint) panel.append(element("p", "One choice removed · 1 point available"));
      else panel.append(button("Use a hint (−1 point)", () => save({ ...game, hint: true }), "daily-hint"));
    }
    if (moveFocus) heading.focus();
  }
  render();
  window.addEventListener("storage", (event) => {
    if (event.key === progressStorageName && !temporary) {
      restore();
      render();
    }
  });
  const refresh = () => {
    if (day !== localDay()) location.reload();
  };
  window.addEventListener("pageshow", refresh);
  document.addEventListener("visibilitychange", refresh);
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  setTimeout(refresh, tomorrow.getTime() - Date.now() + 50);
}

if (typeof document !== "undefined") play(document.getElementById("daily"));
