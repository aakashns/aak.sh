import { inspect, openVault, storageKey, writeVault } from "./vault.js?v=0.4.1";
import { offerReminder } from "./reminders.js?v=0.4.1";
import { actionFrom, active, dateFor, localDay, remove, streaks, toggle } from "./checklist.js?v=0.4.1";

const $ = selector => document.querySelector(selector);
const pageSize = 14;
const format = options => new Intl.DateTimeFormat("en-US", {
  weekday: "long", day: "numeric", timeZone: "UTC", ...options,
});
const todayFormat = format({ month: "long" });
const pastFormat = format({ month: "short", year: "numeric" });
let today = localDay();
let daysShown = pageSize;
let items = [];

let vault;
let generation = 0;
let setup;
const intro = $("#intro");
const gate = $("#gate");
let started = false;

// A phone keyboard can shrink the visual viewport without changing CSS media queries.
function fitPasscode() {
  gate.classList.toggle("compact", (window.visualViewport?.height ?? innerHeight) < 520);
}
(window.visualViewport ?? window).addEventListener("resize", fitPasscode);
fitPasscode();

function focusPasscode() {
  if (!document.hidden && !gate.hidden && !$("#enter").disabled) $("#code").focus();
}

$("#start").onclick = () => {
  started = true;
  intro.hidden = true;
  gate.hidden = false;
  focusPasscode();
};

function lock() {
  generation++;
  vault = null;
  items = [];
  editing = null;
  daysShown = pageSize;
  $("main").hidden = $("#lock").hidden = $("#reminder").hidden = true;
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  $("#editor form").reset();
  $("#item-title").textContent = "";
  $("#rows").replaceChildren();
  $("#days").replaceChildren();
  updateCount($(".progress strong"), today, []);
  gate.reset();
  intro.hidden = true;
  gate.hidden = false;
  $("#gate .error").textContent = "";
  try {
    const state = inspect();
    setup = state.setup;
    if (setup && !state.migrating && !started) {
      intro.hidden = false;
      gate.hidden = true;
    }
    $("#gate-title").textContent = setup ? "Create a passcode" : "Unlock Do Not";
    $("#gate-note").textContent = setup
      ? (state.migrating ? "Use at least 6 digits to encrypt your existing list and history on this device."
        : "Use at least 6 digits.")
      : "Enter your passcode to open your list.";
    $("#repeat").hidden = !setup;
    $("#enter").textContent = setup ? "Set passcode" : "Unlock";
    $("#enter").disabled = false;
    focusPasscode();
  } catch {
    $("#gate-title").textContent = "List unavailable";
    $("#gate-note").textContent = "Check your browser’s storage permissions and reload.";
    $("#enter").disabled = true;
  }
}

gate.onsubmit = async event => {
  event.preventDefault();
  const code = $("#code").value;
  const error = $("#gate .error");
  if (!/^[0-9]{6,64}$/.test(code)) {
    error.textContent = "Use at least 6 digits.";
    return;
  }
  if (setup && code !== $("#repeat").value) {
    error.textContent = "The passcodes don’t match. Try again.";
    return;
  }
  const attempt = generation;
  $("#enter").disabled = true;
  error.textContent = "";
  try {
    const opened = await openVault(code, setup);
    if (generation !== attempt) {
      // Setup may have completed while the page was in the background.
      if (setup && !vault) lock();
      return;
    }
    vault = opened.vault;
    items = opened.items;
  } catch {
    if (generation !== attempt) return;
    error.textContent = setup ? "Couldn’t encrypt your list. Check site storage and try again."
      : "Couldn’t unlock your list. Check your passcode and try again.";
    gate.reset();
    $("#enter").disabled = false;
    focusPasscode();
    return;
  }
  gate.reset();
  gate.hidden = true;
  $("main").hidden = $("#lock").hidden = $("#reminder").hidden = false;
  $("main .error").textContent = "";
  render();
  offerReminder();
};

$("#lock").onclick = lock;

// Serialize edits so rapid taps can't overwrite each other during encryption.
let pending = Promise.resolve();
$("#update").onclick = async () => {
  await pending;
  location.reload();
};

function save(change, scope = $("main")) {
  const current = vault;
  pending = pending.then(async () => {
    if (!current || current !== vault) return false;
    const error = scope.querySelector(".error");
    const next = structuredClone(items);
    const message = change(next);
    if (message) {
      error.textContent = message;
      return false;
    }
    try {
      await writeVault(current, next);
    } catch {
      error.textContent = "Couldn’t save. Check storage permissions and try again.";
      return false;
    }
    if (current !== vault) return false;
    items = next;
    error.textContent = "";
    return true;
  });
  return pending;
}

function updateCount(node, day, list) {
  const count = list.filter(item => item.outcomes[day]).length;
  node.textContent = count + "/" + list.length;
  node.setAttribute("aria-label", count + " of " + list.length + " recorded");
  if (day !== today) return;

  const avoided = list.filter(item => item.outcomes[day] === "avoided").length;
  const didIt = count - avoided;
  const unmarked = list.length - count;
  const percent = n => list.length ? 100 * n / list.length : 0;
  const detail = n => n + " · " + Math.round(percent(n)) + "%";
  $("#avoided-arc").setAttribute("stroke-dasharray", percent(avoided) + " 100");
  $("#did-arc").setAttribute("stroke-dasharray", percent(didIt) + " 100");
  $("#did-arc").setAttribute("stroke-dashoffset", -percent(avoided));
  $("#avoided-count").textContent = detail(avoided);
  $("#did-count").textContent = detail(didIt);
  $("#unmarked-count").textContent = detail(unmarked);
  $(".progress").disabled = !list.length;
  $(".progress").setAttribute("aria-label",
    "Today’s breakdown, " + avoided + " avoided, " + didIt + " did it, " + unmarked + " unmarked");
}

$(".progress").onclick = () => $("#breakdown").showModal();

function setOutcome(row, outcome) {
  row.dataset.outcome = outcome || "";
  for (const button of row.querySelectorAll(".vote")) {
    button.setAttribute("aria-pressed", button.dataset.outcome === outcome);
  }
}

function updateStreaks(item, labels) {
  for (const [day, length] of streaks(item, today - daysShown, today)) {
    const label = labels.get(day);
    const text = length ? length + "-day streak" : "";
    if (label.textContent !== text) label.textContent = text;
  }
}

async function record(id, day, outcome, row, count, labels) {
  let item;
  const saved = await save(next => {
    item = next.find(entry => entry.id === id);
    if (item) toggle(item, day, outcome);
  });
  if (!saved) return;
  if (!item || !active(item, day) || !row.isConnected) return render();
  setOutcome(row, item.outcomes[day]);
  updateStreaks(item, labels);
  updateCount(count, day, items.filter(entry => active(entry, day)));
}

function renderRows(container, day, count, streakLabels) {
  const list = items.filter(item => active(item, day));
  container.replaceChildren();
  updateCount(count, day, list);
  if (day !== today && !list.length) {
    count.hidden = true;
    container.textContent = "No items";
  }
  for (const item of list) {
    const row = $("#row").content.firstElementChild.cloneNode(true);
    const action = row.querySelector(".action");
    action.querySelector("span").textContent = "Do not " + item.action;
    action.onclick = () => edit(item.id, day);
    const labels = streakLabels.get(item.id);
    labels.set(day, action.querySelector(".streak"));
    setOutcome(row, item.outcomes[day]);
    for (const vote of row.querySelectorAll(".vote")) {
      const outcome = vote.dataset.outcome;
      const label = outcome === "avoided" ? "I avoided it" : "I did it";
      vote.setAttribute("aria-label", label + ", " + item.action);
      vote.title = label;
      vote.onclick = () => record(item.id, day, outcome, row, count, labels);
    }
    container.append(row);
  }
  return list.length;
}

function render() {
  today = localDay();
  $("time").textContent = todayFormat.format(dateFor(today));
  $("time").dateTime = dateFor(today).toISOString().slice(0, 10);
  const streakLabels = new Map(items.map(item => [item.id, new Map()]));
  const hasItems = renderRows($("#rows"), today, $(".progress strong"), streakLabels) > 0;
  $("#welcome").hidden = hasItems;
  $("#legend").hidden = !hasItems;
  $("#today-list").classList.toggle("empty", !hasItems);

  const start = items.reduce((first, item) => Math.min(first, item.start), today);
  $("#no-history").hidden = start < today;
  $("#days").replaceChildren();
  for (let day = today - 1; day >= Math.max(start, today - daysShown); day--) {
    const heading = document.createElement("h3");
    const count = document.createElement("span");
    heading.append(pastFormat.format(dateFor(day)), count);
    const list = document.createElement("div");
    list.className = "list";
    renderRows(list, day, count, streakLabels);
    $("#days").append(heading, list);
  }
  for (const item of items) updateStreaks(item, streakLabels.get(item.id));
  $("#more").hidden = today - daysShown <= start;
}

$("#more").onclick = () => {
  daysShown += pageSize;
  render();
};

const editor = $("#editor");
const removal = $("#confirm");
const action = $("#action");
let editing;

function edit(id, day) {
  const item = items.find(entry => entry.id === id);
  editing = id;
  $("#editor-title").textContent = item ? "Reflection" : "New item";
  $("#new-item").hidden = !!item;
  $("#item-title").hidden = !item;
  $("#item-title").textContent = item ? "Do not " + item.action : "";
  action.value = "";
  $("#feeling").value = item?.feeling || "";
  $("#reason").value = item?.reason || "";
  $("#save").textContent = item ? "Save" : "Add item";
  $("#save").disabled = !item;
  $("#remove").hidden = !item || day !== today;
  $("#editor .error").textContent = "";
  editor.showModal();
  if (!item) action.focus();
}

$("#add").onclick = () => edit();
action.oninput = () => { $("#save").disabled = !actionFrom(action.value); };
$("#editor form").onsubmit = async event => {
  event.preventDefault();
  const text = actionFrom(action.value);
  if (!editing && !text) return;
  const reflection = { feeling: $("#feeling").value, reason: $("#reason").value };
  $("#save").disabled = true;
  if (await save(next => {
    if (editing) {
      const item = next.find(item => item.id === editing);
      if (!item) return "This item was removed in another tab.";
      Object.assign(item, reflection);
    } else {
      next.push({ id: crypto.randomUUID(), action: text, start: localDay(), outcomes: {}, ...reflection });
    }
  }, editor)) {
    editor.close();
    render();
  }
  $("#save").disabled = false;
};

$("#remove").onclick = () => {
  $("#confirm .error").textContent = "";
  removal.showModal();
};
$("#delete").onclick = async () => {
  if (await save(next => {
    const item = next.find(entry => entry.id === editing);
    if (item) remove(next, item, localDay());
  }, removal)) {
    removal.close();
    editor.close();
    render();
  }
};

for (const button of document.querySelectorAll(".close")) {
  button.onclick = () => button.closest("dialog").close();
}

let rollover;
function checkDate() {
  clearTimeout(rollover);
  if (vault && today !== localDay()) render();
  const midnight = new Date();
  midnight.setHours(24, 0, 0, 0);
  rollover = setTimeout(checkDate, Math.max(1, midnight - Date.now()));
}

window.addEventListener("storage", event => {
  if (event.key === storageKey || event.key === null) lock();
});
window.addEventListener("pagehide", lock);
window.addEventListener("pageshow", event => {
  if (event.persisted) lock();
  checkDate();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) lock();
  else {
    focusPasscode();
    checkDate();
  }
});
window.addEventListener("focus", checkDate);
lock();
checkDate();
