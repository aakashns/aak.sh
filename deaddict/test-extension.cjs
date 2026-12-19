const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { chromium } = require("playwright");

async function launch(t) {
  const extension = path.join(__dirname, "extension");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
  });
  t.after(() => context.close());
  context.setDefaultTimeout(10000);

  const [worker = await context.waitForEvent("serviceworker")] = context.serviceWorkers();
  const popup = await context.newPage();
  await popup.goto(new URL("popup.html", worker.url()).href);
  await popup.getByText("YouTube is blocked").waitFor();
  return { context, worker, popup };
}

test("Block YouTube takes priority across tabs and preserves feature settings", async t => {
  const { context, worker, popup } = await launch(t);
  const home = "https://www.youtube.com/";
  await context.route(home + "**", route => route.fulfill({
    contentType: "text/html",
    body: "<ytd-watch-flexy><div id='comments'>Comments</div></ytd-watch-flexy>"
  }));
  const block = popup.getByRole("switch", { name: "Block YouTube" });
  const comments = popup.getByRole("switch", { name: "Hide Comments" });
  const reset = popup.getByRole("button", { name: "Restore Defaults" });
  assert.equal(await popup.locator("label").first().textContent(), "Block YouTube");
  assert.deepEqual(await popup.locator("h2").allTextContents(), ["Watching", "Browsing", "Time today"]);
  assert.ok((await popup.locator("body").boundingBox()).height <= 600);

  const watch = await context.newPage();
  const url = home + "watch?v=test&list=example#t=9";
  assert.equal(await popup.locator("input:checked").count(), 11);
  await watch.goto(url, { waitUntil: "commit" });
  await watch.getByText("YouTube is blocked").waitFor();
  await block.uncheck();
  await watch.waitForURL(url);
  await watch.locator("#deaddict-timer").waitFor({ state: "attached" });
  await watch.locator("#comments").waitFor({ state: "hidden" });
  await comments.uncheck();
  await watch.locator("#comments").waitFor();
  await block.check();
  await watch.getByText("YouTube is blocked", { exact: true }).waitFor();
  assert.equal(await watch.locator("body").innerText(), "YouTube is blocked");
  assert.equal(await watch.locator("body").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(0, 0, 0)");
  assert.equal(await watch.locator("#comments").count(), 0);
  await popup.reload();
  await popup.getByText("YouTube is blocked").waitFor();
  assert.equal(await block.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 51, 68)");
  assert.equal(await popup.locator("input:disabled").count(), 10);
  assert.ok(await reset.isDisabled());

  const shorts = await context.newPage();
  await shorts.goto(home + "shorts/test", { waitUntil: "commit" });
  await shorts.getByText("YouTube is blocked", { exact: true }).waitFor();
  assert.ok(shorts.url().endsWith("#" + home + "shorts/test"));

  await block.uncheck();
  await watch.waitForURL(url);
  await shorts.waitForURL(home);
  await popup.getByText("9 of 10 switches on").waitFor();
  assert.ok(!await comments.isChecked());
  await watch.locator("#comments").waitFor();
  await reset.click();
  await watch.getByText("YouTube is blocked").waitFor();
  assert.equal(await popup.locator("input:checked").count(), 11);
  await block.uncheck();
  await watch.waitForURL(url);
  await watch.locator("#comments").waitFor({ state: "hidden" });

  // A forged fragment must never send the tab to a different origin.
  await shorts.goto(new URL("blocked.html#https://www.youtube.com.example.org/", worker.url()).href,
    { waitUntil: "commit" });
  await shorts.waitForURL(home);
});

test("News controls are independent and restore open and newly blocked tabs", async t => {
  const { context, popup } = await launch(t);
  const hn = "https://news.ycombinator.com/item?id=17#reply";
  const lobsters = "https://lobste.rs/s/example/story#c_test";
  await context.route("https://news.ycombinator.com/**", route => route.fulfill({
    contentType: "text/html",
    body: `<a id="story">Ask HN</a>
      <span class="subline"><span class="score">42 points</span> by author <span class="age">today</span> | <a href="item?id=17">discuss</a></span>
      <form action="comment"><textarea></textarea></form>
      <div class="comment-tree">Replies</div><div class="athing"><div class="comment">Comment</div></div>`
  }));
  await context.route("https://lobste.rs/**", route => route.fulfill({
    contentType: "text/html",
    body: `<style>.upvoter::before { content: "△"; font-size: 18px }</style>
      <a id="story">Article</a><button class="upvoter" title="12">12</button>
      <a class="mobile_comments">3</a><span class="comments_label">3 comments</span>
      <ol class="comments"><li class="comment">Reply</li></ol><form action="/comments"><textarea></textarea></form>`
  }));
  const first = await context.newPage();
  await first.goto(hn, { waitUntil: "commit" });
  await first.getByText("Hacker News is blocked").waitFor();
  const second = await context.newPage();
  await second.goto(lobsters, { waitUntil: "commit" });
  await second.getByText("Lobsters is blocked").waitFor();
  await popup.bringToFront();
  const select = name => popup.getByRole("button", { name }).click();
  const toggle = name => popup.getByRole("switch", { name });
  const corner = popup.getByRole("combobox", { name: "Timer Location" });
  const comments = toggle("Hide Comments");
  const reset = popup.getByRole("button", { name: "Restore Defaults" });

  await select("Hacker News");
  await popup.getByText("Hacker News is blocked").waitFor();
  assert.equal(await popup.locator("input:checked").count(), 4);
  await toggle("Block Hacker News").uncheck();
  await first.waitForURL(hn);
  await first.locator("#deaddict-timer").waitFor({ state: "attached" });
  assert.equal(await corner.inputValue(), "bottom-left");
  await corner.selectOption("top-right");
  await toggle("Hide Points").uncheck();
  await first.locator(".score").waitFor();
  await first.locator(".comment").waitFor({ state: "hidden" });
  assert.equal(await first.locator(".subline").innerText(), "42 points by author today");
  assert.equal(await first.locator(".comment-tree:visible, form:visible").count(), 0);
  await toggle("Hide Points").check();
  await first.locator(".score").waitFor({ state: "hidden" });
  assert.ok(await first.locator("#story").isVisible());
  assert.ok(await second.getByText("Lobsters is blocked").isVisible());

  await select("Lobsters");
  await popup.getByText("Lobsters is blocked").waitFor();
  assert.equal(await popup.locator("input:checked").count(), 4);
  await toggle("Block Lobsters").uncheck();
  await second.waitForURL(lobsters);
  await second.locator("#deaddict-timer").waitFor({ state: "attached" });
  assert.equal(await corner.inputValue(), "bottom-left");
  await second.waitForFunction(() => getComputedStyle(document.querySelector(".upvoter")).fontSize === "0px");
  const vote = second.locator(".upvoter");
  assert.ok(await vote.isVisible());
  assert.equal(await vote.getAttribute("title"), null);
  await comments.uncheck();
  await second.locator(".comment").waitFor();
  assert.ok(await first.locator(".comment").isHidden());
  await comments.check();
  await second.locator(".comment").waitFor({ state: "hidden" });
  assert.equal(await second.locator(".comments_label:visible, .mobile_comments:visible, form:visible").count(), 0);
  assert.ok(await second.locator("#story").isVisible());

  for (const [name, page, url, other] of [
    ["Lobsters", second, lobsters, first],
    ["Hacker News", first, hn, second]
  ]) {
    await select(name);
    await popup.getByText("3 of 3 switches on").waitFor();
    const block = toggle("Block " + name);
    await block.check();
    await page.getByText(name + " is blocked").waitFor();
    assert.ok(await other.locator("#story").isVisible());
    assert.ok(await comments.isDisabled());
    assert.ok(await corner.isDisabled());
    assert.equal(await corner.inputValue(), name === "Lobsters" ? "bottom-left" : "top-right");
    assert.ok(await reset.isDisabled());
    const fresh = await context.newPage();
    await fresh.goto(url, { waitUntil: "commit" });
    await fresh.getByText(name + " is blocked").waitFor();
    await popup.bringToFront();
    await block.uncheck();
    for (const restored of [fresh, page]) {
      await restored.waitForURL(url);
      await restored.locator("#story").waitFor();
      await restored.locator(".comment").waitFor({ state: "hidden" });
    }
    await fresh.close();
  }
  await comments.uncheck();
  await toggle("Hide Points").uncheck();
  await first.locator(".comment").waitFor();
  assert.ok(await first.locator(".score").isVisible());
  await reset.click();
  await first.getByText("Hacker News is blocked").waitFor();
  assert.equal(await corner.inputValue(), "bottom-left");
  assert.ok(await second.locator(".comment").isHidden());
  await select("Lobsters");
  await comments.uncheck();
  await toggle("Hide Upvote Counts").uncheck();
  await second.locator(".comment").waitFor();
  assert.equal(await vote.getAttribute("title"), "12");
  await reset.click();
  await second.getByText("Lobsters is blocked").waitFor();
});

// Only extension code can read this closed shadow tree.
async function readTimer(popup, url, expectedCorner) {
  const handle = await popup.waitForFunction(async ([url, expected]) => {
    const [tab] = await chrome.tabs.query({ url });
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const host = document.querySelector("#deaddict-timer");
        if (!host) return null;
        const display = chrome.dom.openOrClosedShadowRoot(host).firstChild;
        const { fontSize, color, position, backgroundColor, opacity, pointerEvents, textShadow, webkitTextStrokeWidth } = getComputedStyle(display);
        const box = display.getBoundingClientRect();
        const y = box.top === 8 ? "top" : innerHeight - box.bottom === 8 ? "bottom" : null;
        const x = box.left === 8 ? "left" : innerWidth - box.right === 8 ? "right" : null;
        return { text: display.textContent, width: box.width, fontSize: parseFloat(fontSize), corner: y + "-" + x,
          color, position, backgroundColor, opacity, pointerEvents, textShadow, webkitTextStrokeWidth };
      }
    });
    return result.result?.text && result.result.corner === expected && result.result;
  }, [url, expectedCorner], { polling: 50 });
  return handle.jsonValue();
}

test("The timer counts focused time, persists across pages and pauses when off", async t => {
  const { context, popup, worker } = await launch(t);
  const home = "https://news.ycombinator.com/";
  await context.route(home + "**", route => route.fulfill({ contentType: "text/html", body: "<p>Story</p>" }));
  const page = await context.newPage();
  // Headless Chromium otherwise forces every tab to report focus.
  const session = await context.newCDPSession(page);
  await popup.getByRole("button", { name: "Hacker News" }).click();
  await popup.getByText("Hacker News is blocked").waitFor();
  await popup.getByRole("switch", { name: "Block Hacker News" }).uncheck();
  await popup.getByText("3 of 3 switches on").waitFor();
  await page.goto(home);
  const timer = popup.getByRole("switch", { name: "Show Timer" });
  await page.bringToFront();
  await session.send("Emulation.setFocusEmulationEnabled", { enabled: false });

  const read = corner => readTimer(popup, home + "*", corner);
  const host = page.locator("#deaddict-timer");
  await host.waitFor({ state: "attached" });
  await page.waitForFunction(() => document.hasFocus());
  const initial = await read("bottom-left");
  await page.waitForTimeout(1200);
  const { text, ...style } = await read("bottom-left");
  // A single tick can grow the font by less than a rendered pixel.
  assert.ok(style.fontSize > initial.fontSize);
  assert.equal(style.color, "rgb(255, 0, 0)");
  assert.equal(style.position, "fixed");
  assert.equal(style.backgroundColor, "rgba(0, 0, 0, 0)");
  assert.equal(style.pointerEvents, "none");
  assert.ok(Number(style.opacity) > 0 && Number(style.opacity) < 1);
  assert.equal(style.textShadow, "none");
  assert.equal(style.webkitTextStrokeWidth, "1px");
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).paddingTop), "0px");
  assert.match(text, /^0:00:\d\d$/);
  assert.notEqual(text, "0:00:00");

  const saved = () => worker.evaluate(async () => {
    const key = "news.ycombinator.com.today";
    return (await chrome.storage.local.get(key))[key];
  });
  const other = await context.newPage();
  await other.bringToFront();
  await page.waitForFunction(() => !document.hasFocus(), null, { polling: 100 });
  await popup.waitForFunction(async () => {
    const key = "news.ycombinator.com.today";
    return (await chrome.storage.local.get(key))[key];
  }, null, { polling: 100 });
  const before = await saved();
  assert.ok(before.total >= 1000);
  await popup.bringToFront();
  const corner = popup.getByRole("combobox", { name: "Timer Location" });
  const paused = await read("bottom-left");
  for (const choice of ["top-left", "bottom-right", "top-right"]) {
    await corner.selectOption(choice);
    assert.deepEqual(await read(choice), { ...paused, corner: choice });
  }
  await page.waitForTimeout(1100);
  assert.equal((await read("top-right")).text, paused.text);

  await page.bringToFront();
  await page.goto(home + "newest");
  await host.waitFor({ state: "attached" });
  await page.waitForTimeout(1100);
  assert.ok((await read("top-right")).text > paused.text);
  await timer.uncheck();
  await host.waitFor({ state: "detached" });
  assert.ok((await saved()).total > before.total);
  await timer.check();
  await host.waitFor({ state: "attached" });

  // Open the real action popup on a blocked page and check its selected site.
  await popup.getByRole("switch", { name: "Block Hacker News" }).check();
  await page.getByText("Hacker News is blocked").waitFor();
  await page.bringToFront();
  await worker.evaluate(() => chrome.action.openPopup());
  await popup.waitForFunction(() => {
    const [view] = chrome.extension.getViews({ type: "popup" });
    return view?.document.querySelector("footer span").textContent === "Hacker News is blocked";
  });
  await popup.evaluate(() => chrome.extension.getViews({ type: "popup" })[0].document.querySelector("#blocked").click());
  await page.waitForURL(home + "newest");
  // Navigation restores Playwright’s focus emulation. Keep focus on the actual popup.
  await session.send("Emulation.setFocusEmulationEnabled", { enabled: false });
  assert.equal(await page.evaluate(() => document.hasFocus()), false);
  const restored = await read("top-right");
  await page.waitForTimeout(1200);
  const popupOpen = await read("top-right");
  assert.ok(popupOpen.text > restored.text);
  await popup.evaluate(() => chrome.extension.getViews({ type: "popup" })[0].close());
  await page.waitForTimeout(1200);
  assert.ok((await read("top-right")).text > popupOpen.text);
});

test("YouTube timer grows to half the viewport in three hours and stays visible in fullscreen", async t => {
  const { context, popup, worker } = await launch(t);
  const url = "https://www.youtube.com/watch?v=test";
  await context.route(url, route => route.fulfill({
    contentType: "text/html", body: "<div id='player'>Video</div>"
  }));
  await popup.locator("#blocked").uncheck();
  await popup.getByText("10 of 10 switches on").waitFor();
  const page = await context.newPage();
  const host = page.locator("#deaddict-timer");
  const timer = popup.getByRole("switch", { name: "Show Timer" });
  const read = () => readTimer(popup, url, "bottom-left");
  assert.equal(await popup.getByRole("combobox").inputValue(), "bottom-left");
  await page.goto(url);
  const start = await read();
  assert.match(start.text, /^0:00:/);
  const half = page.viewportSize().width / 2;

  async function at(hours, daysAgo = 0) {
    await timer.uncheck();
    await host.waitFor({ state: "detached" });
    await worker.evaluate(([hours, daysAgo]) => chrome.storage.local.set({
      "www.youtube.com.today": { day: new Date().setHours(-24 * daysAgo, 0, 0, 0), total: hours * 3600000 }
    }), [hours, daysAgo]);
    await timer.check();
    return read();
  }

  const midway = await at(1.5);
  assert.match(midway.text, /^1:30:/);
  assert.ok(Math.abs(midway.width - (start.width + half) / 2) < 1);
  const threeHours = await at(3);
  assert.ok(Math.abs(threeHours.width - half) < 1);
  assert.equal(threeHours.webkitTextStrokeWidth, "1px");
  assert.ok(Math.abs((await at(10)).width - half) < 1);
  await page.setViewportSize({ width: 900, height: 600 });
  assert.ok(Math.abs((await read()).width - 450) < 1);

  await page.bringToFront();
  await page.locator("#player").evaluate(player => player.requestFullscreen());
  await page.locator("#player #deaddict-timer").waitFor({ state: "attached" });
  assert.match((await read()).text, /^10:00:/);
  await page.evaluate(() => document.exitFullscreen());
  await page.locator("html > #deaddict-timer").waitFor({ state: "attached" });
  const newDay = await at(3, 1);
  assert.match(newDay.text, /^0:00:/);
  assert.ok(Math.abs(newDay.width - start.width) < 1);
});

test("Only the foreground window counts when unblocking two tabs of one site", async t => {
  await checkWindowHandoff(t, false);
});

test("Closing a window after its timer disconnected resumes the remaining window", async t => {
  await checkWindowHandoff(t, true);
});

async function checkWindowHandoff(t, disconnectFirst) {
  const { context, worker, popup } = await launch(t);
  const home = "https://lobste.rs/";
  await context.route(home + "**", route => route.fulfill({ contentType: "text/html", body: "Story" }));
  const first = await context.newPage();
  await first.goto(home, { waitUntil: "commit" });
  await first.getByText("Lobsters is blocked").waitFor();
  const next = context.waitForEvent("page");
  const secondId = await worker.evaluate(async url => (await chrome.windows.create({ url })).id, home + "newest");
  const second = await next;
  await second.getByText("Lobsters is blocked").waitFor();

  await worker.evaluate(() => chrome.storage.local.set({ lobstersBlocked: false }));
  await Promise.all([first.waitForURL(home), second.waitForURL(home + "newest")]);
  const read = page => readTimer(popup, page.url(), "bottom-left");
  const paused = await read(first);
  const running = await read(second);
  await second.waitForTimeout(1200);
  assert.equal((await read(first)).text, paused.text);
  const later = await read(second);
  assert.ok(later.text > running.text);

  if (disconnectFirst) {
    // Force the page to disconnect while its window is still in front.
    await second.goto("about:blank");
    await popup.waitForFunction(async () => {
      const key = "lobste.rs.today";
      return (await chrome.storage.local.get(key))[key]?.total >= 1000;
    });
  }
  await worker.evaluate(id => chrome.windows.remove(id), secondId);
  await first.bringToFront();
  await first.waitForTimeout(1200);
  assert.ok((await read(first)).text > later.text);
}
