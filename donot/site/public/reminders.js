const bell = document.getElementById("reminder");
const dialog = document.getElementById("reminders");
const message = document.getElementById("reminder-message");
const toggle = document.getElementById("toggle-reminder");
const later = document.getElementById("later");
const api = "/api/reminders";
const preference = "donot.reminder";
const installed = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
  && (!appleMobile || installed());
let registration, subscription, publicKey;

async function update(endpoint, method) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const response = await fetch(api, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint, zone }),
  });
  if (!response.ok) throw new Error("Reminder service unavailable");
}

function show(text, button) {
  message.textContent = text;
  toggle.hidden = !button;
  toggle.textContent = button ?? "";
  toggle.disabled = false;
  later.textContent = button === "Enable reminder" ? "Not now" : "Done";
}

function status() {
  const enabled = !!subscription && localStorage.getItem(preference) === "on";
  bell.setAttribute("aria-pressed", String(enabled));
  if (!supported) {
    show("This browser can’t receive push notifications. On iPhone, add Do Not to your Home Screen and open it from there.");
  } else if (Notification.permission === "denied") {
    show("Notifications are blocked. Allow notifications for Do Not in your device or browser settings, then try again.");
  } else if (enabled) {
    show("You’ll get a reminder every day at 10 PM local time.", "Turn off reminder");
  } else {
    show("Get a reminder to check in every day at 10 PM local time, even when Do Not is closed.", "Enable reminder");
  }
}

async function prepare() {
  if (!supported || Notification.permission === "denied") return status();
  show("Checking reminder settings…");
  try {
    const [worker, response] = await Promise.all([
      Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(reject, 10000)),
      ]),
      fetch(api, { cache: "no-store" }),
    ]);
    registration = worker;
    const key = (await response.json()).publicKey;
    publicKey = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    subscription = await registration.pushManager.getSubscription();
    if (localStorage.getItem(preference) === "on") {
      if (subscription) await update(subscription.endpoint, "POST");
      else localStorage.removeItem(preference);
    }
    status();
  } catch {
    show("Couldn’t reach the reminder service. Check your connection and tap the bell to retry.");
  }
}

bell.onclick = () => {
  dialog.showModal();
  prepare();
};
dialog.addEventListener("close", () => {
  if (!localStorage.getItem(preference)) localStorage.setItem(preference, "off");
});

export function offerReminder() {
  const choice = localStorage.getItem(preference);
  if (!choice && installed() && supported) bell.click();
  else if (choice === "on") prepare(); // Refresh the time zone after travel.
}
window.addEventListener("online", () => {
  if (localStorage.getItem(preference) === "on") prepare();
});

toggle.onclick = async () => {
  toggle.disabled = true;
  try {
    if (subscription && localStorage.getItem(preference) === "on") {
      await update(subscription.endpoint, "DELETE");
      localStorage.setItem(preference, "off");
      await subscription.unsubscribe();
      subscription = null;
      bell.setAttribute("aria-pressed", "false");
      show("Your 10 PM reminder is off.");
    } else {
      // Safari needs subscribe() directly in the tap handler. Fetch the key beforehand.
      subscription ??= await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: publicKey,
      });
      await update(subscription.endpoint, "POST");
      localStorage.setItem(preference, "on");
      status();
    }
  } catch {
    if (Notification.permission === "denied") status();
    else show("Couldn’t change your reminder. Check notification permissions and your connection, then tap the bell to retry.");
  }
};
