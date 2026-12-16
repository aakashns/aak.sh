// Only return to desktop YouTube, even if a page supplied the fragment.
const original = location.hash.slice(1);
async function restore() {
  const { blocked } = await chrome.storage.local.get({ blocked: false });
  if (!blocked) {
    location.replace(original.startsWith("https://www.youtube.com/") ? original : "https://www.youtube.com/");
  }
}

chrome.storage.local.onChanged.addListener(restore);
restore();
