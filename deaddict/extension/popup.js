const { groups, features, defaults } = globalThis.deaddictYoutube;
const blocked = document.querySelector("#blocked");
const controls = document.querySelector("fieldset");
const reset = document.querySelector("#reset");
const summary = document.querySelector("footer span");
const inputs = {};

for (const [title, items] of Object.entries(groups)) {
  const heading = document.createElement("h2");
  heading.textContent = title;
  controls.append(heading);
  for (const [id, name] of items) {
    const label = document.createElement("label");
    label.textContent = `Hide ${name}`;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.role = "switch";
    input.onchange = () => chrome.storage.local.set({ [id]: input.checked });
    inputs[id] = input;
    label.append(input);
    controls.append(label);
  }
}

async function render() {
  const saved = await chrome.storage.local.get(defaults);
  for (const [id, input] of Object.entries(inputs)) input.checked = saved[id];
  blocked.checked = saved.blocked;
  controls.disabled = saved.blocked;
  reset.disabled = saved.blocked;
  const count = features.filter(([id]) => saved[id]).length;
  summary.textContent = saved.blocked ? "YouTube is blocked" : `Hiding ${count} of ${features.length} features`;
}

blocked.onchange = () => chrome.storage.local.set({ blocked: blocked.checked });
reset.onclick = () => chrome.storage.local.set(defaults);
chrome.storage.local.onChanged.addListener(render);
render();
