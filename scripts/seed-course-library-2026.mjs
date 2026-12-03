// Add the Hightecourse 2026 recordings to the course library (the owner, 2.12: ״להוסיף אותם לקהילה של קוד פתוח
// למנויות לספריית הקורסים - עם אינדיקציה של חדש״). ADDITIVE: existing courses and their units are never touched;
// each entry of course-library-2026.json becomes one 2026 unit (קוביה) with its videos + materials folder as
// content_links, under the course with that Excel code - created when the code is new (16+). Idempotent: a 2026
// unit with the same name under the same course is replaced. The ״חדש״ pill in the library comes from the
// unit's created_at (see unitIsNew in src/lib/course-library.ts), so re-running refreshes it.
// CAREFUL after members use a unit: the replace deletes its links, and content_progress + content_shares cascade
// with them (ticks lost, everything re-shared). To add a link to a live unit use course-library-add-link.mjs.
//
// Usage: node scripts/seed-course-library-2026.mjs                  (staging, from .env.local)
//        node scripts/seed-course-library-2026.mjs --prod --i-know-this-is-production   (production, key via the management API)
import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createClient } from "@supabase/supabase-js";

const HERE = dirname(fileURLToPath(import.meta.url));
const parseEnv = (file) => Object.fromEntries(
  readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);
const PROD = process.argv.includes("--prod");
let url, key;
if (PROD) {
  if (!process.argv.includes("--i-know-this-is-production")) { console.error("[guard] --prod needs --i-know-this-is-production"); process.exit(1); }
  // the deploy credentials live in the main checkout (a worktree has no copy)
  const depFile = [join(HERE, "..", ".env.deploy.local"), join(HERE, "..", "..", "open-code", ".env.deploy.local")].find((f) => existsSync(f));
  if (!depFile) { console.error("[guard] .env.deploy.local not found"); process.exit(1); }
  const dep = parseEnv(depFile);
  const ref = dep.PROD_PROJECT_REF;
  const keys = await (await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${dep.SUPABASE_ACCESS_TOKEN}` } })).json();
  key = (Array.isArray(keys) ? keys : []).find((k) => k.name === "service_role")?.api_key;
  if (!key) { console.error("[guard] production service_role key not available"); process.exit(1); }
  url = `https://${ref}.supabase.co`;
  console.log(`[guard] target: PRODUCTION (${ref})`);
} else {
  const env = parseEnv(join(HERE, "..", ".env.local"));
  url = env.NEXT_PUBLIC_SUPABASE_URL; key = env.SUPABASE_SERVICE_ROLE_KEY;
  const ref = url.match(/https?:\/\/([a-z0-9]+)\.supabase\./)?.[1];
  if (ref !== "cgxkoutlicmaygzwkxfa") { console.error(`[guard] .env.local points at ${ref}, not staging`); process.exit(1); }
  console.log(`[guard] target: staging (${ref})`);
}
const db = createClient(url, key);
const units = JSON.parse(readFileSync(join(HERE, "course-library-2026.json"), "utf8"));

for (const u of units) {
  // 1. the course row: by Excel code; a new code gets a new course
  let { data: course } = await db.from("courses").select("id, title, lessons_count, duration_hours").eq("code", u.code).maybeSingle();
  if (!course) {
    if (!u.courseTitle) throw new Error(`code ${u.code} does not exist and the entry has no courseTitle`);
    const { data, error } = await db.from("courses").insert({
      title: u.courseTitle, code: u.code, category: u.category ?? null, lessons_count: 0, duration_hours: 0,
      cover_variant: ((u.code - 1) % 6) + 1, is_published: true,
    }).select("id, title, lessons_count, duration_hours").single();
    if (error) throw new Error(`course ${u.code} insert: ${error.message}`);
    course = data; console.log(`course created: [${u.code}] ${u.courseTitle}`);
  } else if (u.courseTitle && course.title !== u.courseTitle) {
    const { error } = await db.from("courses").update({ title: u.courseTitle }).eq("id", course.id);
    if (error) throw new Error(`course ${u.code} rename: ${error.message}`);
    console.log(`course renamed: [${u.code}] ${course.title} -> ${u.courseTitle}`);
  }

  // 2. replace this 2026 unit if it is already there (its links go with it, FK cascade)
  const { data: old } = await db.from("course_units").select("id").eq("course_id", course.id).eq("name", u.name).eq("year", u.year);
  let prevVideos = 0, prevHours = 0;
  if (old?.length) {
    const { count } = await db.from("content_links").select("id", { count: "exact", head: true }).in("unit_id", old.map((o) => o.id)).eq("kind", "video");
    prevVideos = count ?? 0; prevHours = Math.round((u.minutes ?? []).reduce((a, m) => a + m, 0) / 60);
    const { error } = await db.from("course_units").delete().in("id", old.map((o) => o.id));
    if (error) throw new Error(`unit ${u.name} clear: ${error.message}`);
  }
  const { data: maxSort } = await db.from("course_units").select("sort_order").eq("course_id", course.id).order("sort_order", { ascending: false }).limit(1);
  const { data: unit, error: uErr } = await db.from("course_units")
    .insert({ course_id: course.id, name: u.name, year: u.year, sort_order: (maxSort?.[0]?.sort_order ?? -1) + 1 })
    .select("id").single();
  if (uErr) throw new Error(`unit ${u.name}: ${uErr.message}`);

  const links = [
    ...u.videos.map((url, i) => ({ owner_type: "course", owner_id: course.id, unit_id: unit.id, kind: "video", title: `שיעור ${i + 1}`, url, sort_order: i })),
    ...u.materials.map((url, i) => ({ owner_type: "course", owner_id: course.id, unit_id: unit.id, kind: "materials", title: "חומרי הקורס", url, sort_order: 100 + i })),
  ];
  const { error: lErr } = await db.from("content_links").insert(links);
  if (lErr) throw new Error(`links for ${u.name}: ${lErr.message}`);

  // 3. the card's counts: the new unit's real length on top of what the course already shows
  const hours = Math.round((u.minutes ?? []).reduce((a, m) => a + m, 0) / 60);
  const { error: cErr } = await db.from("courses").update({
    lessons_count: (course.lessons_count ?? 0) - prevVideos + u.videos.length,
    duration_hours: Math.max(0, Number(course.duration_hours ?? 0) - prevHours + hours),
  }).eq("id", course.id);
  if (cErr) throw new Error(`course ${u.code} counts: ${cErr.message}`);
  console.log(`ok: [${u.code}] ${course.title} <- unit ״${u.name}״ ${u.year}: ${u.videos.length} videos, ${u.materials.length} materials, ~${hours} h`);
}
console.log("\n2026 UNITS SEEDED");
