// Replace the previous array in one localStorage write so a failed migration
// leaves the original intact and old clients refuse to edit encrypted lists.
export const storageKey = "donot.items.v1";
const encoder = new TextEncoder();

function encode(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

function decode(value) {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}

function checkItems(data) {
  if (!Array.isArray(data) || !data.every(item =>
    typeof item?.id === "string" && typeof item.action === "string" &&
    Number.isSafeInteger(item.start) && item.outcomes && typeof item.outcomes === "object"
  )) throw new Error("Invalid checklist");
  return data;
}

export function inspect() {
  const raw = localStorage.getItem(storageKey);
  const data = JSON.parse(raw ?? "[]");
  if (Array.isArray(data)) return { setup: true, migrating: checkItems(data).length > 0 };
  if (data?.version !== 2 || typeof data.salt !== "string" ||
      typeof data.iv !== "string" || typeof data.ciphertext !== "string") {
    throw new Error("Invalid vault");
  }
  return { setup: false };
}

export async function openVault(code, setup) {
  const raw = localStorage.getItem(storageKey);
  const data = JSON.parse(raw ?? "[]");
  if (setup !== Array.isArray(data)) throw new Error("List changed");
  const salt = setup ? crypto.getRandomValues(new Uint8Array(16)) : decode(data.salt);
  const material = await crypto.subtle.importKey("raw", encoder.encode(code), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]
  );
  const vault = { key, salt: encode(salt), raw };
  if (setup) {
    const items = checkItems(data);
    await writeVault(vault, items);
    return { vault, items };
  }
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decode(data.iv) }, key, decode(data.ciphertext)
  );
  return { vault, items: checkItems(JSON.parse(new TextDecoder().decode(bytes))) };
}

export async function writeVault(vault, items) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv }, vault.key, encoder.encode(JSON.stringify(items))
  );
  const raw = JSON.stringify({
    version: 2, salt: vault.salt, iv: encode(iv), ciphertext: encode(new Uint8Array(bytes)),
  });
  if (localStorage.getItem(storageKey) !== vault.raw) throw new Error("List changed");
  localStorage.setItem(storageKey, raw);
  vault.raw = raw;
}
