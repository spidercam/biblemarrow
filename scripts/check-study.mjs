import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

// Use a temporary loopback origin so Chromium exercises the real service worker.
const root = resolve("dist");
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const file = resolve(root, `.${path}${path.endsWith("/") ? "index.html" : ""}`);
  try {
    assert(file.startsWith(root + sep));
    const bytes = await readFile(file);
    const type = {
      ".js": "text/javascript",
      ".css": "text/css",
      ".html": "text/html",
      ".json": "application/json",
      ".gz": "application/gzip",
      ".woff2": "font/woff2",
      ".webp": "image/webp",
      ".png": "image/png",
      ".svg": "image/svg+xml",
      ".txt": "text/plain",
    };
    res.writeHead(200, { "Content-Type": type[extname(file)] || "application/octet-stream" });
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
const browser = await chromium.launch();
// Keep storage, offline mode and the simulated clock isolated between journeys.
async function session(origin) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e);
    errors.push(e.message);
  });
  const go = (path) => page.goto(origin + path);
  async function checkAccessibility(label) {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    for (const v of violations) errors.push([label, v.id, v.nodes[0].failureSummary, v.nodes[0].target]);
  }
  const click = (text) => page.getByText(text, { exact: true }).first().click();
  const visible = (selector) => page.locator(selector).first().waitFor();
  return { context, page, errors, go, click, visible, checkAccessibility };
}

async function checkReader(origin) {
  const { context, page, errors, go, click, visible, checkAccessibility } = await session(origin);
  await go("/");
  const compact = page.getByRole("checkbox", { name: "Compact view" });
  const summaries = page.locator(".nt-book-theme:visible");
  assert.equal(await summaries.count(), 66);
  const covers = page.locator(".nt-book-top img");
  assert.equal(await covers.count(), 66);
  const sources = await covers.evaluateAll(async (images) => {
    await Promise.all(
      images.map((image) => {
        image.loading = "eager";
        return image.decode();
      }),
    );
    return images.map((image) => image.src);
  });
  assert.equal(new Set(sources).size, 66);
  await compact.check();
  await page.reload();
  assert(await compact.isChecked());
  assert.equal(await summaries.count(), 0);
  assert.equal(await page.locator(".nt-book-card:visible").count(), 66);
  await compact.uncheck();
  assert.equal(await summaries.count(), 66);
  await page.locator("#global-finder").fill("love");
  await page.locator("#finder-results .all-results").click();
  await page.locator("input[name=whole]").check();
  await page.locator("#resource button[type=submit]").click();
  await page.waitForURL(/whole=on/);
  await visible("#resource mark");
  assert((await page.locator("#resource details").count()) > 24);
  assert.equal(
    await page
      .locator("#resource mark")
      .first()
      .innerText()
      .then((s) => s.toLowerCase()),
    "love",
  );
  await go("/search/?q=John+3");
  await visible("#resource summary");
  assert.equal(await page.locator("#resource summary").innerText(), "John · 36");
  await go("/compare/?left=Jude+3&right=John+3:16-18");
  await visible("#resource article sup");
  assert.equal(await page.locator("#resource article sup").count(), 4);
  await go("/topics/");
  await visible("#wisdom");
  await page.locator("#grace a").first().hover();
  assert.equal(await page.locator(".ref-preview").count(), 0);
  const bundles = [];
  page.on("request", (req) => {
    if (req.url().endsWith("-study.gz")) bundles.push(req.url());
  });
  await go("/1-chronicles/16/");
  assert(await page.locator("#study-drawer").isHidden());
  assert.equal(bundles.length, 0);
  await page.locator("#v29 .chapter-vnum").click();
  await visible("#v29 + #study-drawer");
  assert.equal(await page.locator("#v29 .chapter-vnum").getAttribute("aria-expanded"), "true");
  const henry = page.locator('.sd-comm-card[data-author="henry"]');
  await visible("#sd-comm-list .sd-comm-card");
  assert.equal(bundles.length, 1);
  assert.equal(await page.locator(".sd-comm-card").count(), 1);
  assert.equal(await page.locator(".sd-author-select option").count(), 3);
  const picker = page.locator("#sd-comm-toolbar").getByLabel("Commentator", { exact: true });
  const initialAuthor = await picker.inputValue();
  await page.getByRole("button", { name: "Next commentator" }).click();
  assert.notEqual(await picker.inputValue(), initialAuthor);
  await page.getByRole("button", { name: "Previous commentator" }).click();
  assert.equal(await picker.inputValue(), initialAuthor);
  await picker.selectOption("1-chronicles-16-7-poole");
  await visible('.sd-comm-card[data-author="poole"]');
  await page.locator(".sd-author-select").selectOption("1-chronicles-16-7-henry");
  await visible('.sd-comm-card[data-author="henry"]');
  assert.equal(bundles.length, 1);
  assert.match(await henry.innerText(), /1 Chronicles 16:7–36/);
  assert.match(await henry.innerText(), /worship him in the beauty of holiness/);
  await henry.getByText("Copy with citation").click();
  assert.match(
    await page.evaluate(() => navigator.clipboard.readText()),
    /1 Chronicles 16:7–36\n.*#1-chronicles-16-7-henry$/,
  );
  await go("/1-chronicles/16/#1-chronicles-16-7-poole");
  await visible('.sd-comm-card[data-author="poole"]');
  await go("/1-chronicles/16/#v30");
  await visible('.sd-comm-card[data-author="geneva"]');
  assert.equal(await henry.count(), 0);
  await go("/numbers/31/#v33");
  await visible('.sd-comm-card[data-author="gill"]');
  assert.match(await page.locator(".sd-comm-card").innerText(), /Numbers 31:32–47/);
  await page.setViewportSize({ width: 320, height: 720 });
  await go("/1-chronicles/16/#v29");
  await visible("#v29 + #study-drawer");
  const comparisons = page.locator("#sd-compare-list dd");
  assert.equal(await comparisons.count(), 0);
  await page.locator("#tab-compare").click();
  await visible("#sd-compare-list dd");
  assert.equal(await comparisons.count(), 3);
  assert(await page.locator("#sd-body").evaluate((body) => body.scrollWidth <= body.clientWidth));
  await page.locator("#sd-next").click();
  assert.equal(await page.locator("#sd-ref").textContent(), "1 Chronicles 16:30");
  assert.equal(
    await page.locator(".sd-compare-row.is-active dd").textContent(),
    (await page.locator("#v30 .scripture-text").textContent()).trim(),
  );
  await page.locator("#sd-expand").click();
  await visible("#study-workspace[open] #study-drawer");
  await page.keyboard.press("Escape");
  await visible("#v30 + #study-drawer");
  await page.locator("#tab-commentaries").click();
  await page.locator("#sd-close").click();
  assert(await page.locator("#study-drawer").isHidden());
  assert.equal(await page.locator("#v30 .chapter-vnum").getAttribute("aria-expanded"), "false");
  // The introduction ships with the page. An unvisited commentary can retry
  // after reconnecting, and a subsequent offline visit uses the cached bundle.
  await go("/john/3/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await click("Introduction");
  await visible(".journal .inline-ref-local");
  await page.keyboard.press("Escape");
  await page.locator("#v16 .chapter-vnum").click();
  await visible("#sd-comm-list button:has-text('Retry')");
  await context.setOffline(false);
  await click("Retry");
  await visible(".sd-comm-body");
  await page.locator("#tab-compare").click();
  await page.locator(".compact-version").selectOption("KJV");
  assert.equal(await page.locator(".sd-compare-row.is-active dt").textContent(), "KJV");
  assert.equal(await page.locator(".sd-compare-row.is-active mark").count(), 0);
  assert((await page.locator(".sd-compare-row:not(.is-active) mark").count()) > 0);
  await page.locator("#tab-commentaries").click();
  await checkAccessibility("Mobile commentary");
  await context.setOffline(true);
  await page.reload();
  await visible(".sd-comm-body");
  await context.setOffline(false);
  await page.locator("#v16 .chapter-vnum").click();
  assert(await page.locator("#study-drawer").isHidden());
  await go("/psalms/119/");
  assert.equal(await page.locator(".chapter-label").textContent(), "Chapter 119");
  assert(
    await page.locator(".reader-bar").evaluate((bar) => bar.scrollWidth <= bar.clientWidth && bar.offsetHeight < 75),
  );
  await page.locator(".compact-version").selectOption("KJV");
  assert.equal(new URL(page.url()).searchParams.get("version"), "KJV");
  await page.setViewportSize({ width: 1440, height: 900 });
  await visible('.translation [data-version="KJV"][aria-pressed=true]');
  await page.locator('.translation [data-version="BSB"]').click();
  await go("/john/3/#v16");
  await page.keyboard.press("?");
  await visible(".journal .kbd-grid");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "My study", exact: true }).click();
  await page.locator(".journal summary").filter({ hasText: "Romans in sixteen days" }).click();
  await page.locator(".journal details[open] input").first().check();
  await visible('.journal details[open] a:has-text("Read day 2")');
  await page.keyboard.press("Escape");
  await click("Introduction");
  await visible(".journal .inline-ref-local");
  await page.keyboard.press("Escape");
  await page.keyboard.press("f");
  assert(!(await page.locator("#v16 .chapter-vnum").isVisible()));
  await page.keyboard.press("Escape");
  await visible("#v16 + #study-drawer .sd-comm-body");
  const studyBody = page.locator("#sd-body");
  const scrollPosition = await studyBody.evaluate((body) => {
    body.scrollTop = 850;
    return body.scrollTop;
  });
  assert(scrollPosition > 0);
  await page.keyboard.press("4");
  await visible("#panel-xrefs");
  await page.keyboard.press("1");
  assert.equal(await studyBody.evaluate((body) => body.scrollTop), scrollPosition);
  await page.locator("#sd-tabs-ref").click();
  await page.waitForFunction(() => document.getElementById("sd-body").scrollTop === 0);
  await page.locator("#sd-more summary").click();
  await page.keyboard.press("Escape");
  assert(await page.locator("#sd-more summary").evaluate((el) => el === document.activeElement));
  await page.locator("#sd-more summary").click();
  await click("Copy Markdown");
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /John 3:16.*#v16/);
  await page.locator(".sd-comm-footer button").first().click();
  await visible(".sd-comm-footer [aria-pressed=true]");
  await page.locator("#tab-language").click();
  await visible(".aligned-words .il-token");
  await checkAccessibility("Desktop word study");
  await page.locator(".aligned-words .il-token").first().click();
  await visible("#lex-drawer[open]");
  await go("/");
  await page.locator(".resume").click();
  await visible("#lex-drawer[open]");
  await page.keyboard.press("Escape");
  assert.deepEqual(errors, []);
}

async function checkResources(origin) {
  const { context, page, errors, go, click, visible, checkAccessibility } = await session(origin);
  await go("/plan/?date=2027-01-01&version=BSB");
  await visible("#ot .plan-chapter");
  await visible("#nt .plan-chapter");
  const readings = await page.locator("#plan-text").textContent();
  await page.addInitScript(() => {
    if (location.pathname !== "/plan/") return;
    window.firstPlanFrame = new Promise((resolve) => {
      requestAnimationFrame(function sample() {
        if (!document.querySelector(".plan-heading")) return requestAnimationFrame(sample);
        resolve(document.getElementById("plan-text")?.textContent);
      });
    });
  });
  for (let i = 0; i < 3; i++) {
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.equal(await page.evaluate(() => window.firstPlanFrame), readings);
    assert.equal(await page.locator("#plan-text").textContent(), readings);
  }
  await page.locator('[data-version="KJV"]').click();
  await visible('#ot .plan-chapter a[href*="version=KJV"]');
  await page.locator('[data-version="BSB"]').click();
  await visible('#ot .plan-chapter a[href*="version=BSB"]');
  assert.equal(await page.locator("#plan-genesis-1-v1").evaluate((el) => getComputedStyle(el).borderTopStyle), "none");
  await page.locator("#plan-genesis-1-v1 .chapter-vnum").click();
  await visible("#plan-genesis-1-v1 + #study-drawer .sd-comm-body");
  assert.match(await page.locator("#tab-language").textContent(), /^Original/);
  await page.locator("#tab-compare").click();
  await visible("#sd-compare-list .sd-compare-row");
  await page.locator("#tab-language").click();
  await visible(".aligned-words .il-token");
  await page.locator(".aligned-words .il-token").first().click();
  await visible("#lex-drawer[open]");
  await page.keyboard.press("Escape");
  await page.locator("#plan-matthew-1-v1 .chapter-vnum").click();
  await visible("#plan-matthew-1-v1 + #study-drawer .aligned-words .il-token");
  assert.match(await page.locator("#tab-language").textContent(), /^Greek/);
  await page.locator("#tab-commentaries").click();
  await visible("#plan-matthew-1-v1 + #study-drawer .sd-comm-body");
  await page.locator("#sd-close").click();
  assert(await page.locator("#study-drawer").isHidden());
  await go("/plan/?date=2027-01-02&version=BSB");
  await visible("#ot .plan-chapter");
  assert.notEqual(await page.locator("#plan-text").textContent(), readings);
  await page.setViewportSize({ width: 390, height: 850 });
  for (const path of ["/search/?q=John+3:16", "/topics/", "/compare/", "/about/", "/daily/", "/plan/", "/offline/"]) {
    await go(path);
    await page.waitForLoadState("networkidle");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), path);
    await checkAccessibility(path);
  }
  await page.locator("select[name=Book]").selectOption({ label: "Jude" });
  await click("Download");
  await visible('button:has-text("Read Jude")');
  await context.setOffline(true);
  await page.reload();
  await click("Read Jude · BSB");
  await visible("#resource article sup");
  await click("Remove");
  await visible("text=0 books downloaded");
  await context.setOffline(false);
  await page.clock.setFixedTime(new Date(2026, 11, 28, 12));
  await go("/");
  await page.locator('.daily-invite[href="daily/"]').click();
  await page.locator(".daily-hint").click();
  await page.reload();
  const options = page.locator(".daily-choices button");
  await visible(".daily-choices");
  assert.equal(await options.count(), 3);
  assert.equal(await page.locator(".daily-choices button:disabled").count(), 1);
  for (const answer of ["king", "send", "know", "evil", "people"]) {
    await page.getByRole("button", { name: answer, exact: true }).click();
    assert.equal(await page.locator("#daily blockquote strong").textContent(), answer);
    assert.equal(await page.locator(".daily-choices button:enabled").count(), 0);
    if (answer === "king") {
      await page.reload();
      await visible("#daily .daily-primary");
      assert.match(await page.locator("#daily section a").getAttribute("href"), /job.*version=BSB#v/);
    }
    await page.locator("#daily .daily-primary").click();
  }
  await click("Copy results");
  await visible("text=Results copied without answers.");
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /🟨🟩🟩🟩🟩 9\/10/);
  await page.reload();
  await visible(".daily-score");
  await page.clock.setFixedTime(new Date(2026, 11, 29, 12));
  await page.reload();
  await visible(".daily-hint");
  await visible("text=1 day streak");
  assert.equal(await page.locator(".daily-week b").nth(5).textContent(), "9");
  await visible("text=Verse 1 of 5");
  assert.deepEqual(errors, []);
}

try {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  await Promise.all([checkReader(origin), checkResources(origin)]);
  console.log("Study tools, session restoration and offline reading passed");
} finally {
  await browser.close();
  server.close();
}
