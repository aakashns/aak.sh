// Installation can overlap with a normal page load.
if (!globalThis.deaddictAttached) {
  globalThis.deaddictAttached = true;
  const { features, defaults } = globalThis.deaddictYoutube;
  const style = document.getElementById("deaddict-youtube") ?? document.createElement("style");
  style.id = "deaddict-youtube";
  const settings = { ...defaults };

  function guardShorts() {
    if (!settings.blocked && settings.shorts && /^\/shorts(\/|$)/.test(location.pathname)) {
      location.replace("/");
    }
  }

  function apply() {
    if (settings.blocked) {
      // Unload the player so playback and keyboard shortcuts stop too.
      location.replace(chrome.runtime.getURL("blocked.html") + "#" + location.href);
      return;
    }
    style.textContent = features.filter(([id]) => settings[id])
      .map(([, , , selectors]) => `${selectors} { display: none !important; }`)
      .join("\n");
    if (!style.isConnected) document.documentElement.append(style);
    guardShorts();
  }

  chrome.storage.local.get(defaults).then(saved => {
    Object.assign(settings, saved);
    apply();
    chrome.storage.local.onChanged.addListener(changes => {
      for (const [id, change] of Object.entries(changes)) {
        settings[id] = change.newValue ?? defaults[id];
      }
      apply();
    });
    document.addEventListener("yt-navigate-finish", apply);
    window.navigation?.addEventListener("currententrychange", guardShorts);
  });
}
