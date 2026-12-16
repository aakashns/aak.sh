const sites = globalThis.deaddictSites;
const original = location.hash.slice(1);
// Only restore an exact supported origin, even for a forged fragment.
const host = Object.keys(sites).find(host => original.startsWith(`https://${host}/`));
const { name, blockKey } = sites[host ?? "www.youtube.com"];
document.title = document.querySelector("main").textContent = `${name} is blocked`;

async function restore() {
  const saved = await chrome.storage.local.get(blockKey);
  if (!saved[blockKey]) location.replace(host ? original : "https://www.youtube.com/");
}

chrome.storage.local.onChanged.addListener(changes => {
  if (blockKey in changes) restore();
});
restore();
