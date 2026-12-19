importScripts("sites.js");

// Manifest content scripts only run on future navigations.
chrome.runtime.onInstalled.addListener(async () => {
  const [script] = chrome.runtime.getManifest().content_scripts;
  const tabs = await chrome.tabs.query({ url: script.matches });
  await Promise.allSettled(tabs.filter(tab => !tab.discarded).map(tab =>
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: script.js
    })
  ));
});

// Serialize small increments so navigating or changing tabs can't overwrite another tab's time.
let pending = Promise.resolve();
chrome.runtime.onMessage.addListener(({ day, elapsed }, sender, respond) => {
  const host = new URL(sender.url).hostname;
  if (!Object.hasOwn(globalThis.deaddictSites, host)) return;
  const key = host + ".today";
  pending = pending.then(async () => {
    const saved = (await chrome.storage.local.get(key))[key];
    const total = (saved?.day === day ? saved.total : 0) + elapsed;
    if (elapsed) await chrome.storage.local.set({ [key]: { day, total } });
    respond(total);
  }).catch(() => respond(null));
  return true;
});
