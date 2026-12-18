import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { generateVAPIDKeys, sendNotification } from "web-push";

const origin = "https://donot.aak.sh";

function validEndpoint(endpoint) {
  if (typeof endpoint !== "string" || endpoint.length > 2048 || !URL.canParse(endpoint)) return false;
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
      url.href !== endpoint || url.pathname === "/") return false;
  const host = url.hostname;
  return host === "fcm.googleapis.com" && /^\/(fcm\/send|wp)\//.test(url.pathname) ||
    host === "updates.push.services.mozilla.com" && url.pathname.startsWith("/wpush/") ||
    host.endsWith(".push.apple.com") || host.endsWith(".notify.windows.com");
}

function localClock(zone, now) {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const parts = Object.fromEntries(format.formatToParts(now).map(p => [p.type, p.value]));
  return { date: [parts.year, parts.month, parts.day].join("-"), hour: parts.hour, minute: parts.minute };
}

export function reminders(filename, send = sendNotification) {
  const db = new DatabaseSync(filename);
  db.exec(`
    CREATE TABLE IF NOT EXISTS identity(publicKey TEXT, privateKey TEXT);
    CREATE TABLE IF NOT EXISTS subscriptions(endpoint TEXT PRIMARY KEY, zone TEXT NOT NULL, sent TEXT);
    CREATE INDEX IF NOT EXISTS by_zone ON subscriptions(zone);
  `);
  let keys = db.prepare("SELECT * FROM identity").get();
  if (!keys) {
    keys = generateVAPIDKeys();
    db.prepare("INSERT INTO identity VALUES (?, ?)").run(keys.publicKey, keys.privateKey);
  }
  const remove = db.prepare("DELETE FROM subscriptions WHERE endpoint = ?");
  const add = db.prepare(`INSERT INTO subscriptions(endpoint, zone) VALUES (?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET zone=excluded.zone`);
  let minute;
  let registrations = 0;

  async function handle(req, res) {
    const finish = code => res.writeHead(code).end();
    res.setHeader("Cache-Control", "no-store");
    if (req.url !== "/api/reminders") return finish(404);
    if (req.method === "GET") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ publicKey: keys.publicKey }));
    }
    if (req.headers.origin !== origin || req.headers["content-type"] !== "application/json") return finish(403);
    if (!["POST", "DELETE"].includes(req.method)) return finish(405);
    let body = "";
    for await (const chunk of req) {
      if (body.length + chunk.length > 4096) return finish(413);
      body += chunk;
    }
    let endpoint, zone;
    try {
      ({ endpoint, zone } = JSON.parse(body));
      if (!validEndpoint(endpoint)) return finish(400);
      if (req.method === "POST") {
        if (typeof zone !== "string" || zone.length > 80) return finish(400);
        localClock(zone, Date.now());
      }
    } catch {
      return finish(400);
    }
    if (req.method === "DELETE") {
      remove.run(endpoint);
    } else {
      const now = Math.floor(Date.now() / 60000);
      if (now !== minute) { minute = now; registrations = 0; }
      if (++registrations > 120) return finish(429);
      add.run(endpoint, zone);
    }
    finish(204);
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(() => res.writeHead(500).end());
  });
  server.on("close", () => db.close());

  const due = db.prepare("SELECT endpoint FROM subscriptions WHERE zone = ? AND sent IS NOT ?");
  const mark = db.prepare("UPDATE subscriptions SET sent = ? WHERE endpoint = ?");
  async function tick(now = new Date()) {
    for (const { zone } of db.prepare("SELECT DISTINCT zone FROM subscriptions").all()) {
      const { date, hour, minute } = localClock(zone, now);
      // Allow a short retry window for restarts and transient network failures.
      if (hour !== "22" || Number(minute) >= 5) continue;
      const rows = due.all(zone, date);
      for (let i = 0; i < rows.length; i += 8) {
        await Promise.all(rows.slice(i, i + 8).map(async ({ endpoint }) => {
          try {
            // Empty push. The service worker supplies the same text on every device.
            await send({ endpoint }, null, {
              vapidDetails: { subject: origin, ...keys }, TTL: 1800, timeout: 10000, urgency: "high",
            });
            mark.run(date, endpoint);
          } catch (error) {
            if ([404, 410].includes(error.statusCode)) remove.run(endpoint);
            else console.warn("Reminder delivery failed", error.statusCode ?? "network error");
          }
        }));
      }
    }
  }
  return { server, tick };
}

if (import.meta.main) {
  process.umask(0o077);
  const { server, tick } = reminders(process.env.STATE_DIRECTORY + "/reminders.sqlite");
  server.listen(44201, "127.0.0.1");
  async function schedule() {
    try { await tick(); }
    catch { console.error("Could not run the reminder schedule"); }
    setTimeout(schedule, 60000 - Date.now() % 60000);
  }
  schedule();
}
