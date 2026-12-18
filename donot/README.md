# Do Not

[Do Not](https://donot.aak.sh/) is a daily checklist for things you want to avoid. It works offline after the first successful load.

## Install

Open [donot.aak.sh](https://donot.aak.sh/) and select **Install app**.

- On iPhone or iPad, use Safari’s **Share → Add to Home Screen**. Enable **Open as Web App** if shown, then tap **Add**.
- In Chrome or Edge, use the installation prompt or the install option in the browser menu. In Safari on Mac, use **File → Add to Dock**.

Open the installed app before creating your list. Your browser and the installed app may use separate storage.

## Check in

Choose **Add item** under Today. Enter an action like “hit snooze” and optionally record how it makes you feel and why you want to stop.

Tap the red thumb if you did it or the green thumb if you avoided it. Both count toward the ring. Tap again to clear. Each local midnight starts a fresh day. Scroll down to correct earlier dates, including days you missed.

Tap an item on any date to edit the reflections shared across its history. Choose **Remove item** from Today to stop tracking it from today onward. Earlier dates stay in History.

Your list, reflections and history live in this browser’s local storage. The app sends none of them to a server. Anyone with access to this browser profile can read them. There’s no account, lock, sync or recovery. Clearing site data can erase the list.

## Development

From the repository root, run the static server and open <http://127.0.0.1:4184/>.

```sh
python3 -m http.server 4184 --bind 127.0.0.1 --directory donot/site/public
```

With the server running and Playwright and Chromium installed, run `node --test donot/test-site.cjs`. For local edits, bypass the service worker in browser developer tools to see uncached files.

## Release

Bump the cache version in [sw.js](site/public/sw.js) for every release and keep the offline file list in sync. The new worker takes over after all existing app windows close. The shared [deployment instructions](../www/deploy/README.md) serve [site/public](site/public) at `donot.aak.sh` without a build step.
