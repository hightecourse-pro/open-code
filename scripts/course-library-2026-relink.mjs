// Point course-library-2026.json at the copies in the owner's Open Code folder (2.12): every video/materials URL whose
// Drive id appears in the copy map (source id -> copy id, written by hc-oc-copy.mjs) is rewritten; anything not in
// the map is reported and left as is. Usage: node scripts/course-library-2026-relink.mjs <hc-oc-copy-map.json>
import { readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
const HERE = dirname(fileURLToPath(import.meta.url));
const mapPath = process.argv[2];
if (!mapPath) { console.error("usage: node scripts/course-library-2026-relink.mjs <hc-oc-copy-map.json>"); process.exit(1); }
const map = JSON.parse(readFileSync(mapPath, "utf8"));
const file = join(HERE, "course-library-2026.json");
const units = JSON.parse(readFileSync(file, "utf8"));
const idOf = (url) => url.match(/\/(?:file\/d|folders)\/([^/?#]+)/)?.[1] ?? null;
let changed = 0, missing = [];
for (const u of units) {
  u.videos = u.videos.map((url) => { const id = idOf(url); const hit = id && map[id]; if (!hit) { missing.push(`${u.name}: ${url}`); return url; } changed++; return `https://drive.google.com/file/d/${hit.id}/view?usp=drive_link`; });
  u.materials = u.materials.map((url) => { const id = idOf(url); const hit = id && map[id]; if (!hit) { missing.push(`${u.name} (materials): ${url}`); return url; } changed++; return `https://drive.google.com/drive/folders/${hit.id}`; });
}
writeFileSync(file, JSON.stringify(units, null, 2) + "\n");
console.log(`relinked ${changed} urls; ${missing.length} left as they were`);
for (const m of missing) console.log("  not in map:", m);
