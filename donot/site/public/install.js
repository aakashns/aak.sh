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

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
    console.warn("Do Not reminders are unavailable.");
  });
}
