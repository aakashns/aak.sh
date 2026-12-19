globalThis.deaddictTimer = () => {
  document.getElementById("deaddict-timer")?.remove();
  const host = document.createElement("div");
  host.id = "deaddict-timer";
  host.style.display = "contents";
  const display = document.createElement("div");
  display.role = "timer";
  display.setAttribute("aria-label", "Time today");
  display.style.cssText = `
    all: initial; position: fixed; z-index: 2147483647;
    pointer-events: none; user-select: none; color: #f00; opacity: .72;
    font: bold 34px/1.1 Arial, sans-serif; font-variant-numeric: tabular-nums;
    width: max-content; -webkit-text-stroke: 1px white; paint-order: stroke fill;`;
  host.attachShadow({ mode: "closed" }).append(display);

  // A fullscreen player covers everything outside its subtree.
  function attach() {
    (document.fullscreenElement ?? document.documentElement).append(host);
  }
  attach();

  let port;
  let timeout;
  let heartbeat;
  let widthInEm;

  function draw(snapshot) {
    clearTimeout(timeout);
    const { day, total, started } = snapshot;
    const now = Date.now();
    if (new Date(now).setHours(0, 0, 0, 0) !== day) {
      port.postMessage("sync");
      return;
    }
    const elapsed = total + (started ? Math.max(0, now - started) : 0);
    // Align with the next whole second, including after a partial second in another tab.
    if (started) timeout = setTimeout(() => draw(snapshot), 1000 - elapsed % 1000);
    const seconds = Math.floor(elapsed / 1000);
    const hours = Math.floor(seconds / 3600);
    const pad = n => String(n).padStart(2, "0");
    const previousLength = display.textContent.length;
    display.textContent = hours + ":" + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);

    // Tabular digits keep the width constant until the hour gains a digit.
    if (!widthInEm || display.textContent.length !== previousLength) {
      display.style.fontSize = "100px";
      widthInEm = display.getBoundingClientRect().width / 100;
      if (!widthInEm) return;
    }
    // Interpolate from 34px to a font size that makes the entire timer 50vw wide.
    const progress = Math.min(elapsed / (3 * 60 * 60 * 1000), 1);
    const limit = `${50 / widthInEm}vw`;
    display.style.fontSize = `min(${limit}, 34px + (${limit} - 34px) * ${progress})`;
  }

  function connect() {
    const connection = chrome.runtime.connect({ name: "timer" });
    port = connection;
    connection.onMessage.addListener(snapshot => {
      if (connection === port) draw(snapshot);
    });
    connection.onDisconnect.addListener(() => {
      if (connection !== port) return;
      pause();
      if (chrome.runtime.id) timeout = setTimeout(update, 1000);
    });
    // Checkpoint periodically even when no tab or window event fires.
    heartbeat = setInterval(() => connection.postMessage("sync"), 15000);
  }

  function pause() {
    clearTimeout(timeout);
    clearInterval(heartbeat);
    port?.disconnect();
    port = null;
  }

  function update() {
    if (document.hidden) pause();
    else if (!port) connect();
  }

  const events = new AbortController();
  document.addEventListener("fullscreenchange", attach, { signal: events.signal });
  document.addEventListener("visibilitychange", update, { signal: events.signal });
  window.addEventListener("pageshow", update, { signal: events.signal });
  window.addEventListener("pagehide", pause, { signal: events.signal });
  update();

  return {
    setCorner(corner) {
      const bottom = corner.startsWith("bottom");
      const left = corner.endsWith("left");
      display.style.top = bottom ? "auto" : "8px";
      display.style.bottom = bottom ? "8px" : "auto";
      display.style.left = left ? "8px" : "auto";
      display.style.right = left ? "auto" : "8px";
    },
    stop() {
      events.abort();
      pause();
      host.remove();
    }
  };
};
