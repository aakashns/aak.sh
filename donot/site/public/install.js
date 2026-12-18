const install = document.getElementById("install");
const standalone = matchMedia("(display-mode: standalone)");
let invitation;

function updateInstall() {
  install.hidden = standalone.matches || navigator.standalone === true;
}
updateInstall();
standalone.addEventListener("change", updateInstall);
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  invitation = event;
});
window.addEventListener("appinstalled", () => {
  invitation = null;
  install.hidden = true;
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
  navigator.serviceWorker.register("/sw.js").catch(() => {
    console.warn("Do Not is unavailable offline.");
  });
}
