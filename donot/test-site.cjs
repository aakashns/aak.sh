const assert = require("node:assert/strict");
const { test, before, after } = require("node:test");
const { chromium } = require("playwright");

const url = "http://127.0.0.1:4184/";
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => browser?.close());

async function open(t, options = {}) {
  const page = await browser.newPage({
    timezoneId: "America/New_York", viewport: { width: 375, height: 812 },
    isMobile: true, hasTouch: true, ...options,
  });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  return page;
}

test("daily responses, missed days, reflections, and removal across spring DST", async t => {
  const page = await open(t);
  await page.clock.install({ time: new Date("2026-03-08T04:59:00Z") });
  await page.goto(url);
  assert.equal(await page.textContent("time"), "Saturday, March 7");
  await page.click("#add");
  await page.fill("#action", " Do not ");
  assert.ok(await page.isDisabled("#save"));
  await page.fill("#action", "  DO NOT   hit snooze ");
  await page.fill("#reason", "Get outside before work.");
  await page.click("#save");
  assert.equal(await page.textContent("#rows .action"), "Do not hit snooze");
  const up = page.locator("#rows [data-outcome=avoided].vote");
  await up.click();
  assert.equal(await page.textContent(".progress strong"), "1/1");
  await up.click();
  assert.equal(await page.textContent(".progress strong"), "0/1");
  await page.click("#rows .vote.down");
  await page.reload();
  assert.equal(await page.getAttribute("#rows .row", "data-outcome"), "didIt");

  await page.clock.fastForward(61000);
  assert.equal(await page.textContent("time"), "Sunday, March 8");
  assert.equal(await page.textContent(".progress strong"), "0/1");
  await page.click("#days .vote:not(.down)");
  await page.click("#days .action");
  assert.ok(await page.isHidden("#remove"));
  assert.equal(await page.inputValue("#reason"), "Get outside before work.");
  await page.fill("#feeling", "Groggy");
  await page.click("#save");

  await page.clock.fastForward(23 * 3600000);
  assert.equal(await page.textContent("time"), "Monday, March 9");
  assert.deepEqual(await page.locator("#days h3 span").allTextContents(), ["0/1", "1/1"]);
  await page.click("#rows .action");
  assert.equal(await page.inputValue("#feeling"), "Groggy");
  await page.click("#remove");
  await page.click("#delete");
  await page.reload();
  assert.equal(await page.locator("#rows .row").count(), 0);
  assert.deepEqual(await page.locator("#days .row").evaluateAll(rows =>
    rows.map(row => row.dataset.outcome)), ["", "avoided"]);
  await page.clock.fastForward(16 * 86400000);
  assert.equal(await page.locator("#days h3").count(), 14);
  await page.click("#more");
  assert.equal(await page.locator("#days h3").count(), 18);
});

test("installed assets, Home Screen instructions, and offline editing", async t => {
  const page = await open(t, { userAgent: "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile Safari/604.1" });
  await page.goto(url);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.click("#install");
  await page.locator("#apple").waitFor();
  await page.click("#guide .close");
  await page.context().setOffline(true);
  await page.reload();
  await page.click("#add");
  await page.fill("#action", "scroll in bed");
  await page.click("#save");
  await page.reload();
  assert.equal(await page.textContent("#rows .action"), "Do not scroll in bed");
  assert.ok(await page.evaluate(async () => {
    const manifest = await (await fetch("/app.webmanifest")).json();
    return manifest.display === "standalone" && manifest.start_url === "/" &&
      (await Promise.all(manifest.icons.map(icon => caches.match(icon.src)))).every(Boolean);
  }));
});

test("failed local storage writes leave the draft available for retry", async t => {
  const page = await open(t);
  await page.goto(url);
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      Storage.prototype.setItem = set;
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await page.click("#add");
  await page.fill("#action", "order takeout");
  await page.click("#save");
  await page.locator("#editor .error").waitFor();
  assert.equal(await page.inputValue("#action"), "order takeout");
  assert.equal(await page.locator("#rows .row").count(), 0);
  await page.click("#save");
  assert.equal(await page.textContent("#rows .action"), "Do not order takeout");
});
