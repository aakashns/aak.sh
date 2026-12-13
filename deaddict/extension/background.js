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
