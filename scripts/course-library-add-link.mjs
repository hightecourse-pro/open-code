// Add ONE link (a materials folder, an extra video) to an existing library unit without touching the unit itself -
// re-running seed-course-library-2026.mjs would delete and re-create the unit, and with it (FK cascade) the members'
// ״סיימתי״ ticks in content_progress and the Drive shares already granted. Idempotent: a link with the same url on
// the same unit is left alone. The share queue picks the new row up like any other content link.
//
//   node scripts/course-library-add-link.mjs --code 21 --unit "<unit name>" --year 2026 --kind materials \
//        --title "חומרי הקורס" --url https://drive.google.com/drive/folders/...            (staging)
//   ... --prod --i-know-this-is-production                                                 (production)
import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createClient } from "@supabase/supabase-js";

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const parseEnv = (file) => Object.fromEntries(
  readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);
const code = Number(arg("code")), unitName = arg("unit"), year = Number(arg("year") ?? 2026);
const kind = arg("kind") ?? "materials", title = arg("title") ?? (kind === "materials" ? "חומרי הקורס" : "שיעור"), url = arg("url");
if (!code || !unitName || !url || !["video", "materials"].includes(kind)) { console.error("usage: --code N --unit NAME [--year 2026] [--kind video|materials] [--title T] --url U [--prod --i-know-this-is-production]"); process.exit(1); }

const PROD = process.argv.includes("--prod");
let dbUrl, key;
if (PROD) {
  if (!process.argv.includes("--i-know-this-is-production")) { console.error("[guard] --prod needs --i-know-this-is-production"); process.exit(1); }
  const depFile = [join(HERE, "..", ".env.deploy.local"), join(HERE, "..", "..", "open-code", ".env.deploy.local")].find((f) => existsSync(f));
  if (!depFile) { console.error("[guard] .env.deploy.local not found"); process.exit(1); }
  const dep = parseEnv(depFile); const ref = dep.PROD_PROJECT_REF;
  const keys = await (await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${dep.SUPABASE_ACCESS_TOKEN}` } })).json();
  key = (Array.isArray(keys) ? keys : []).find((k) => k.name === "service_role")?.api_key;
  if (!key) { console.error("[guard] production key not available"); process.exit(1); }
  dbUrl = `https://${ref}.supabase.co`; console.log(`[guard] target: PRODUCTION (${ref})`);
} else {
  const env = parseEnv(join(HERE, "..", ".env.local"));
  dbUrl = env.NEXT_PUBLIC_SUPABASE_URL; key = env.SUPABASE_SERVICE_ROLE_KEY;
  const ref = dbUrl.match(/https?:\/\/([a-z0-9]+)\.supabase\./)?.[1];
  if (ref !== "cgxkoutlicmaygzwkxfa") { console.error(`[guard] .env.local points at ${ref}, not staging`); process.exit(1); }
  console.log(`[guard] target: staging (${ref})`);
}
const db = createClient(dbUrl, key);
const { data: course } = await db.from("courses").select("id, title").eq("code", code).maybeSingle();
if (!course) { console.error(`course code ${code} not found`); process.exit(1); }
const { data: units } = await db.from("course_units").select("id, name, year").eq("course_id", course.id).eq("name", unitName).eq("year", year);
if (!units?.length) { console.error(`unit ״${unitName}״ ${year} not found under [${code}] ${course.title}`); process.exit(1); }
const unit = units[0];
const { data: links } = await db.from("content_links").select("id, kind, title, url, sort_order").eq("unit_id", unit.id).order("sort_order");
if (links.some((l) => l.url === url)) { console.log(`already there: [${code}] ${course.title} / ״${unit.name}״ -> ${url}`); process.exit(0); }
const sort_order = kind === "materials" ? 100 + links.filter((l) => l.kind === "materials").length : links.filter((l) => l.kind === "video").length;
const { data: row, error } = await db.from("content_links").insert({ owner_type: "course", owner_id: course.id, unit_id: unit.id, kind, title, url, sort_order }).select("id").single();
if (error) throw new Error(`insert: ${error.message}`);
console.log(`ok: [${code}] ${course.title} / ״${unit.name}״ ${year}: + ${kind} ״${title}״ ${url} (link ${row.id}, sort ${sort_order}); unit now has ${links.length + 1} links`);
