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
  await popup.getByText("Hiding 4 of 9 features").waitFor();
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
  assert.deepEqual(await popup.locator("h2").allTextContents(), ["Watching", "Browsing"]);
  assert.ok((await popup.locator("body").boundingBox()).height <= 600);

  const watch = await context.newPage();
  const url = home + "watch?v=test&list=example#t=9";
  await watch.goto(url);
  await watch.locator("#comments").waitFor();
  await comments.check();
  await watch.locator("#comments").waitFor({ state: "hidden" });
  await block.check();
  await watch.getByText("YouTube is blocked", { exact: true }).waitFor();
  assert.equal(await watch.locator("body").innerText(), "YouTube is blocked");
  assert.equal(await watch.locator("body").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(0, 0, 0)");
  assert.equal(await watch.locator("#comments").count(), 0);
  await popup.reload();
  await popup.getByText("YouTube is blocked").waitFor();
  assert.equal(await block.evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 51, 68)");
  assert.equal(await popup.locator("input:disabled").count(), 9);
  assert.ok(await reset.isDisabled());

  const shorts = await context.newPage();
  await shorts.goto(home + "shorts/test", { waitUntil: "commit" });
  await shorts.getByText("YouTube is blocked", { exact: true }).waitFor();
  assert.ok(shorts.url().endsWith("#" + home + "shorts/test"));

  await block.uncheck();
  await watch.waitForURL(url);
  await shorts.waitForURL(home);
  await popup.getByText("Hiding 5 of 9 features").waitFor();
  assert.ok(await comments.isChecked());
  await watch.locator("#comments").waitFor({ state: "hidden" });
  await reset.click();
  await watch.locator("#comments").waitFor();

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
  await first.goto(hn);
  const second = await context.newPage();
  await second.goto(lobsters);
  await popup.bringToFront();
  const select = name => popup.getByRole("button", { name }).click();
  const toggle = name => popup.getByRole("switch", { name });
  const corner = popup.getByRole("combobox", { name: "Timer Location" });
  assert.equal(await corner.count(), 0);
  const comments = toggle("Hide Comments");
  const reset = popup.getByRole("button", { name: "Restore Defaults" });

  await select("Hacker News");
  await popup.getByText("0 of 3 switches on").waitFor();
  assert.equal(await corner.inputValue(), "top-right");
  await corner.selectOption("bottom-left");
  await comments.check();
  await first.locator(".comment").waitFor({ state: "hidden" });
  assert.equal(await first.locator(".subline").innerText(), "42 points by author today");
  assert.equal(await first.locator(".comment-tree:visible, form:visible").count(), 0);
  await toggle("Hide Points").check();
  await first.locator(".score").waitFor({ state: "hidden" });
  assert.ok(await first.locator("#story").isVisible());
  assert.ok(await second.locator(".comment").isVisible());

  await select("Lobsters");
  await popup.getByText("0 of 3 switches on").waitFor();
  assert.equal(await corner.inputValue(), "top-right");
  await toggle("Hide Upvote Counts").check();
  await second.waitForFunction(() => getComputedStyle(document.querySelector(".upvoter")).fontSize === "0px");
  const vote = second.locator(".upvoter");
  assert.ok(await vote.isVisible());
  assert.equal(await vote.getAttribute("title"), null);
  assert.ok(await second.locator(".comment").isVisible());
  await comments.check();
  await second.locator(".comment").waitFor({ state: "hidden" });
  assert.equal(await second.locator(".comments_label:visible, .mobile_comments:visible, form:visible").count(), 0);
  assert.ok(await second.locator("#story").isVisible());

  for (const [name, page, url, other] of [
    ["Lobsters", second, lobsters, first],
    ["Hacker News", first, hn, second]
  ]) {
    await select(name);
    await popup.getByText("2 of 3 switches on").waitFor();
    const block = toggle("Block " + name);
    await block.check();
    await page.getByText(name + " is blocked").waitFor();
    assert.ok(await other.locator("#story").isVisible());
    assert.ok(await comments.isDisabled());
    assert.ok(await corner.isDisabled());
    assert.equal(await corner.inputValue(), name === "Lobsters" ? "top-right" : "bottom-left");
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
  await reset.click();
  await first.locator(".comment").waitFor();
  assert.ok(await first.locator(".score").isVisible());
  assert.equal(await corner.inputValue(), "top-right");
  assert.ok(await second.locator(".comment").isHidden());
  await select("Lobsters");
  await reset.click();
  await second.locator(".comment").waitFor();
  assert.equal(await vote.getAttribute("title"), "12");
});

test("The timer counts focused time, persists across pages and pauses when off", async t => {
  const { context, popup, worker } = await launch(t);
  const home = "https://news.ycombinator.com/";
  await context.route(home + "**", route => route.fulfill({ contentType: "text/html", body: "<p>Story</p>" }));
  const page = await context.newPage();
  // Headless Chromium otherwise forces every tab to report focus.
  const session = await context.newCDPSession(page);
  await page.goto(home);
  await popup.getByRole("button", { name: "Hacker News" }).click();
  const timer = popup.getByRole("switch", { name: "Show Timer" });
  await timer.check();
  await page.bringToFront();
  await session.send("Emulation.setFocusEmulationEnabled", { enabled: false });

  // Only extension code can read this closed shadow tree.
  const read = async expectedCorner => {
    const handle = await popup.waitForFunction(async expected => {
      const [tab] = await chrome.tabs.query({ url: "https://news.ycombinator.com/*" });
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const host = document.querySelector("#deaddict-timer");
          if (!host) return null;
          const display = chrome.dom.openOrClosedShadowRoot(host).firstChild;
          const { color, position, backgroundColor, opacity, pointerEvents, webkitTextStrokeWidth } = getComputedStyle(display);
          const box = display.getBoundingClientRect();
          const y = box.top === 8 ? "top" : innerHeight - box.bottom === 8 ? "bottom" : null;
          const x = box.left === 8 ? "left" : innerWidth - box.right === 8 ? "right" : null;
          return { text: display.textContent, corner: y + "-" + x, color, position,
            backgroundColor, opacity, pointerEvents, webkitTextStrokeWidth };
        }
      });
      return result.result?.corner === expected && result.result;
    }, expectedCorner, { polling: 50 });
    return handle.jsonValue();
  };
  const host = page.locator("#deaddict-timer");
  await host.waitFor({ state: "attached" });
  await page.waitForFunction(() => document.hasFocus());
  await page.waitForTimeout(1200);
  const { text, ...style } = await read("top-right");
  assert.equal(style.color, "rgb(255, 0, 0)");
  assert.equal(style.position, "fixed");
  assert.equal(style.backgroundColor, "rgba(0, 0, 0, 0)");
  assert.equal(style.pointerEvents, "none");
  assert.ok(Number(style.opacity) > 0 && Number(style.opacity) < 1);
  assert.ok(parseFloat(style.webkitTextStrokeWidth) > 0);
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).paddingTop), "0px");
  assert.match(text, /^00:\d\d$/);
  assert.notEqual(text, "00:00");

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
  const paused = await read("top-right");
  for (const choice of ["top-left", "bottom-right", "bottom-left"]) {
    await corner.selectOption(choice);
    assert.deepEqual(await read(choice), { ...paused, corner: choice });
  }
  await page.waitForTimeout(1100);
  assert.equal((await read("bottom-left")).text, paused.text);

  await page.bringToFront();
  await page.goto(home + "newest");
  await host.waitFor({ state: "attached" });
  await page.waitForTimeout(1100);
  assert.ok((await read("bottom-left")).text > paused.text);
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
});
