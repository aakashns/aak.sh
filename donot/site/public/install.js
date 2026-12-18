const install = document.getElementById("install");
const standalone = matchMedia("(display-mode: standalone)");
let invitation;

let installed = false;
function updateInstall() {
  install.hidden = installed || standalone.matches || navigator.standalone === true;
}
updateInstall();
navigator.getInstalledRelatedApps?.().then(apps => {
  if (apps.some(app => app.platform === "webapp")) {
    installed = true;
    updateInstall();
  }
}).catch(() => {}); // Some browsers only expose standalone mode.
standalone.addEventListener("change", updateInstall);
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  invitation = event;
  installed = false;
  updateInstall();
});
window.addEventListener("appinstalled", () => {
  invitation = null;
  installed = true;
  updateInstall();
});

function guide(installing) {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  document.getElementById("apple").hidden = !apple;
  document.getElementById("other").hidden = apple;
  document.getElementById("instructions").hidden = installing;
  document.getElementById("install-help").hidden = !installing;
  document.getElementById("guide-title").textContent = installing
    ? "Install Do Not" : "How to use Do Not";
  document.getElementById("guide").showModal();
}

document.getElementById("help").onclick = () => guide(false);
install.onclick = async () => {
  if (invitation) {
    const prompt = invitation;
    invitation = null;
    try {
      await prompt.prompt();
      return;
    } catch {
      // Fall through to manual steps when the browser declines the prompt.
    }
  }
  guide(true);
};

const version = document.querySelector('meta[name="donot-version"]').content;
document.getElementById("version").textContent = "Do Not " + version;

if ("serviceWorker" in navigator) {
  const workers = navigator.serviceWorker;
  const update = document.getElementById("update");
  let registration;

  // The active worker has a complete offline copy. Reload only on an idle
  // welcome or lock screen, so an update can't erase an edit or a half-entered code.
  function applyIfIdle() {
    if (!update.hidden && !document.hidden && document.querySelector("main").hidden &&
        !document.querySelector("dialog[open]") && !document.getElementById("code").value &&
        !document.getElementById("repeat").value) location.reload();
  }
  workers.addEventListener("message", event => {
    if (event.source !== workers.controller || !event.data?.version) return;
    update.hidden = event.data.version === version;
    applyIfIdle();
  });
  function getVersion() {
    workers.controller?.postMessage("version");
  }
  workers.addEventListener("controllerchange", getVersion);

  function check() {
    if (document.hidden) return;
    getVersion();
    if (registration?.active && !registration.installing) {
      registration.update().catch(() => {}); // Keep the working copy offline.
    }
  }

  workers.register("/sw.js", { updateViaCache: "none" }).then(worker => {
    registration = worker;
    check();
  }).catch(() => {
    console.warn("Do Not is unavailable offline.");
  });
  document.addEventListener("visibilitychange", check);
  window.addEventListener("online", check);
  setInterval(check, 15 * 60 * 1000);
}
