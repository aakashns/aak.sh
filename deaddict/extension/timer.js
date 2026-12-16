globalThis.deaddictTimer = () => {
  document.getElementById("deaddict-timer")?.remove();
  const host = document.createElement("div");
  host.id = "deaddict-timer";
  const display = document.createElement("div");
  display.role = "timer";
  display.setAttribute("aria-label", "Time today");
  display.style.cssText = `
    all: initial; position: fixed; top: 8px; left: 8px; z-index: 2147483647;
    pointer-events: none; user-select: none; color: #ff3344; background: #080808;
    padding: 6px 12px; border-radius: 9px; font: bold 34px/1.1 monospace;`;
  host.attachShadow({ mode: "closed" }).append(display);
  document.documentElement.append(host);

  let total = 0;
  let day;
  let started;
  let interval;

  function draw() {
    const seconds = Math.floor((total + (started ? Date.now() - started : 0)) / 1000);
    const hours = Math.floor(seconds / 3600);
    const pad = n => String(n).padStart(2, "0");
    display.textContent = (hours ? hours + ":" : "") + pad(Math.floor(seconds / 60) % 60) + ":" + pad(seconds % 60);
  }

  function sync(active) {
    const now = Date.now();
    const midnight = new Date(now).setHours(0, 0, 0, 0);
    if (midnight !== day) {
      day = midnight;
      total = 0;
    }
    const elapsed = started ? Math.max(0, now - Math.max(started, day)) : 0;
    started = active ? now : null;
    total += elapsed;
    chrome.runtime.sendMessage({ day, elapsed }).then(saved => {
      if (saved != null && day === midnight) {
        total = saved;
        draw();
      }
    });
  }

  function tick() {
    // Save periodically as well as on blur, navigation and disabling the timer.
    if (Date.now() - started >= 15000 || new Date().setHours(0, 0, 0, 0) !== day) sync(true);
    draw();
  }

  function pause() {
    if (!started) return;
    clearInterval(interval);
    sync(false);
  }

  function update() {
    if (document.hidden || !document.hasFocus()) pause();
    else if (!started) {
      sync(true);
      interval = setInterval(tick, 1000);
    }
  }

  const events = new AbortController();
  for (const event of ["focus", "blur", "pageshow", "visibilitychange"]) {
    window.addEventListener(event, update, { signal: events.signal });
  }
  window.addEventListener("pagehide", pause, { signal: events.signal });
  update();
  if (!started) sync(false);

  return {
    stop() {
      events.abort();
      pause();
      host.remove();
    }
  };
};
