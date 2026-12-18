import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { generateRequestDetails } from "web-push";
import { reminders } from "./service.js";

const origin = "https://donot.aak.sh";
const apple = "https://web.push.apple.com/example";
const chrome = "https://fcm.googleapis.com/fcm/send/example";

async function start(t, send) {
  const { server, tick } = reminders(":memory:", send);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/reminders";
  async function request(endpoint, zone, method = "POST", source = origin) {
    const result = await fetch(url, {
      method, headers: { origin: source, "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint, zone }),
    });
    return result.status;
  }
  return { url, request, tick: iso => tick(new Date(iso)) };
}

test("10 PM in each zone, spring DST, deduplication, travel and opt-out", async t => {
  const sent = [];
  const { url, request, tick } = await start(t, (...args) => {
    const details = generateRequestDetails(...args);
    assert.equal(details.method, "POST");
    assert.equal(details.body, null);
    assert.ok(details.headers.Authorization);
    sent.push(details.endpoint);
  });
  const result = await (await fetch(url)).json();
  assert.deepEqual(Object.keys(result), ["publicKey"]);
  assert.equal(result.publicKey.length, 87);
  assert.equal(await request(apple, "America/New_York"), 204);
  assert.equal(await request(chrome, "Asia/Kathmandu"), 204);
  await tick("2026-03-08T02:59Z");
  assert.deepEqual(sent, []);
  await tick("2026-03-08T03:00Z");
  assert.deepEqual(sent, [apple]);
  await request(apple, "America/New_York");
  await tick("2026-03-08T03:01Z");
  await tick("2026-03-08T16:15Z");
  await tick("2026-03-09T02:00Z");
  assert.deepEqual(sent, [apple, chrome, apple]);
  await request(chrome, "Asia/Kathmandu", "DELETE");
  await request(apple, "Asia/Kolkata");
  await tick("2026-03-09T16:15Z");
  await tick("2026-03-09T16:30Z");
  assert.deepEqual(sent, [apple, chrome, apple, apple]);
});

test("reject unknown hosts, foreign origins and bad zones, prune expired subscriptions", async t => {
  let attempts = 0;
  const { request, tick } = await start(t, () => { attempts++; throw { statusCode: 410 }; });
  assert.equal(await request(apple, "Europe/Paris", "POST", "https://other.example"), 403);
  assert.equal(await request(apple, "Bad/Zone"), 400);
  assert.equal(await request("http://web.push.apple.com/no", "UTC"), 400);
  assert.equal(await request("https://web.push.apple.com.other.example/no", "UTC"), 400);
  assert.equal(await request("https://127.0.0.1/private", "UTC"), 400);
  assert.equal(await request(apple, "UTC"), 204);
  await tick("2026-03-08T22:00Z");
  await tick("2026-03-09T22:00Z");
  assert.equal(attempts, 1);
});
