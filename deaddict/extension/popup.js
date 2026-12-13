const { groups, features, defaults } = globalThis.deaddictYoutube;
const main = document.querySelector("main");
const pause = document.querySelector("#pause");
const summary = document.querySelector("footer span");
const inputs = {};

for (const [title, items] of Object.entries(groups)) {
  const heading = document.createElement("h2");
  heading.textContent = title;
  main.append(heading);
  for (const [id, name] of items) {
    const label = document.createElement("label");
    label.textContent = `Hide ${name}`;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.role = "switch";
    input.onchange = () => chrome.storage.local.set({ [id]: input.checked });
    inputs[id] = input;
    label.append(input);
    main.append(label);
  }
}

async function render() {
  const saved = await chrome.storage.local.get(defaults);
  for (const [id, input] of Object.entries(inputs)) input.checked = saved[id];
  pause.textContent = saved.active ? "Ⅱ  Pause" : "▶  Resume";
  pause.onclick = () => chrome.storage.local.set({ active: !saved.active });
  main.inert = !saved.active;
  const count = features.filter(([id]) => saved[id]).length;
  summary.textContent = saved.active ? `Hiding ${count} of ${features.length} features` : "Blocking paused";
}

document.querySelector("#reset").onclick = () => chrome.storage.local.set(defaults);
chrome.storage.local.onChanged.addListener(render);
render();
