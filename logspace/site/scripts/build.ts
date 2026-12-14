// Builds the website into dist/: public/ as it is, and each page in src/ rendered to HTML.
// Run bun run build before serving dist/ with Caddy.
import { cp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Home } from "../src/home.tsx";
import { NotFound } from "../src/not-found.tsx";

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
const pages = { "index.html": Home, "404.html": NotFound };

export async function build() {
  await rm(dist, { recursive: true, force: true });
  await cp(join(root, "public"), dist, { recursive: true });
  // Safari on iOS 12 and 13 cannot decode WebP. Generate fallbacks from the
  // same captures so a new demo or screenshot never leaves a stale JPEG.
  for await (const path of new Bun.Glob("**/*.webp").scan(dist)) {
    await new Bun.Image(Bun.file(join(dist, path)))
      .jpeg({ quality: 88 })
      .write(join(dist, path.replace(/\.webp$/, ".jpg")));
  }
  for (const [path, Page] of Object.entries(pages)) {
    await writeFile(join(dist, path), `<!doctype html>${Page()}`);
  }
}

if (import.meta.main) {
  await build();
  console.log(`Built ${Object.keys(pages).length} pages into dist/`);
}
