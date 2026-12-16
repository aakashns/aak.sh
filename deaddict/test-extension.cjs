const assert = require("node:assert/strict");
const path = require("node:path");
const { test } = require("node:test");
const { chromium } = require("playwright");

test("Block YouTube takes priority across tabs and preserves feature settings", async t => {
  const extension = path.join(__dirname, "extension");
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`]
  });
  t.after(() => context.close());
  context.setDefaultTimeout(10000);

  // Exercise the real content script and popup without depending on YouTube's network or layout.
  const home = "https://www.youtube.com/";
  await context.route(home + "**", route => route.fulfill({
    contentType: "text/html",
    body: "<ytd-watch-flexy><div id='comments'>Comments</div></ytd-watch-flexy>"
  }));
  const [worker = await context.waitForEvent("serviceworker")] = context.serviceWorkers();
  const popup = await context.newPage();
  await popup.goto(new URL("popup.html", worker.url()).href);
  await popup.getByText("Hiding 4 of 9 features").waitFor();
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
