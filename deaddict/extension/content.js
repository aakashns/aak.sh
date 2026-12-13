const style = document.createElement("style");
const settings = { ...defaults };

function guardShorts() {
  if (settings.active && settings.shorts && /^\/shorts(\/|$)/.test(location.pathname)) {
    location.replace("/");
  }
}

function apply() {
  style.textContent = settings.active
    ? features.filter(([id]) => settings[id])
        .map(([, , , selectors]) => `${selectors} { display: none !important; }`)
        .join("\n")
    : "";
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
  document.addEventListener("yt-navigate-finish", guardShorts);
  window.navigation?.addEventListener("currententrychange", guardShorts);
});
