// Add (or refresh) an EXTERNAL course in the library - recordings on another site behind a shared login (the owner,
// 2.12: ״חסר לי את AI לבדיקות ואוטומציה״ - the Hightecourse 2026 testing course lives at atidcollege). The course row is
// keyed by its Excel code; the login rows replace the course's course_external_access rows, the password encrypted
// exactly as src/lib/ai/crypto.ts does (scrypt of AI_KEY_SECRET, AES-256-GCM, iv.tag.data), with the secret of the
// target environment. Credentials come from the command line, never from the repo.
//
//   node scripts/seed-external-course-2026.mjs --code 22 --title "AI מתקדם לבדיקות ואוטומציה" --category AI \
//        --label "הקלטות 2026 (atidcollege)" --url https://... --user NAME --pass SECRET            (staging)
//   ... --prod --i-know-this-is-production                                                          (production)
import { readFileSync, existsSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { createCipheriv, randomBytes, scryptSync } from "crypto";
import { createClient } from "@supabase/supabase-js";

const HERE = dirname(fileURLToPath(import.meta.url));
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const parseEnv = (file) => Object.fromEntries(
  readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);
const code = Number(arg("code")), title = arg("title"), category = arg("category") ?? null;
const label = arg("label"), url = arg("url"), user = arg("user") ?? "", pass = arg("pass") ?? "";
// --title-only (the owner, 2.12: ״התכוונתי לכותרת - לא לתוכן״): the course row alone, a plain Drive course with no
// content yet - the team adds links in /admin/content later; any login rows are removed.
const TITLE_ONLY = process.argv.includes("--title-only");
if (!code || !title || (!TITLE_ONLY && (!label || !url))) { console.error("usage: --code N --title T [--category C] (--title-only | --label L --url U [--user N --pass P]) [--prod --i-know-this-is-production]"); process.exit(1); }

const PROD = process.argv.includes("--prod");
let dbUrl, key, secret;
if (PROD) {
  if (!process.argv.includes("--i-know-this-is-production")) { console.error("[guard] --prod needs --i-know-this-is-production"); process.exit(1); }
  // the deploy credentials live in the main checkout (a worktree has no copy)
  const depFile = [join(HERE, "..", ".env.deploy.local"), join(HERE, "..", "..", "open-code", ".env.deploy.local")].find((f) => existsSync(f));
  if (!depFile) { console.error("[guard] .env.deploy.local not found"); process.exit(1); }
  const dep = parseEnv(depFile);
  const ref = dep.PROD_PROJECT_REF;
  const keys = await (await fetch(`https://api.supabase.com/v1/projects/${ref}/api-keys?reveal=true`, { headers: { Authorization: `Bearer ${dep.SUPABASE_ACCESS_TOKEN}` } })).json();
  key = (Array.isArray(keys) ? keys : []).find((k) => k.name === "service_role")?.api_key;
  secret = dep.PROD_AI_KEY_SECRET;
  if (!key || !secret) { console.error("[guard] production key or AI secret not available"); process.exit(1); }
  dbUrl = `https://${ref}.supabase.co`;
  console.log(`[guard] target: PRODUCTION (${ref})`);
} else {
  const env = parseEnv(join(HERE, "..", ".env.local"));
  dbUrl = env.NEXT_PUBLIC_SUPABASE_URL; key = env.SUPABASE_SERVICE_ROLE_KEY; secret = env.AI_KEY_SECRET;
  const ref = dbUrl.match(/https?:\/\/([a-z0-9]+)\.supabase\./)?.[1];
  if (ref !== "cgxkoutlicmaygzwkxfa") { console.error(`[guard] .env.local points at ${ref}, not staging`); process.exit(1); }
  if (!secret) { console.error("[guard] AI_KEY_SECRET missing in .env.local"); process.exit(1); }
  console.log(`[guard] target: staging (${ref})`);
}
const KEY = scryptSync(secret, "opencode-ai-keys-v1", 32);
const encrypt = (plain) => { const iv = randomBytes(12); const c = createCipheriv("aes-256-gcm", KEY, iv); const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]); return [iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join("."); };

const db = createClient(dbUrl, key);
let { data: course } = await db.from("courses").select("id, title").eq("code", code).maybeSingle();
const fields = { title, code, category, access_kind: TITLE_ONLY ? "drive" : "external", lessons_count: 0, duration_hours: 0, cover_variant: ((code - 1) % 6) + 1, is_published: true };
if (!course) {
  const { data, error } = await db.from("courses").insert(fields).select("id, title").single();
  if (error) throw new Error(`course insert: ${error.message}`);
  course = data; console.log(`course created: [${code}] ${title}`);
} else {
  const { error } = await db.from("courses").update(fields).eq("id", course.id);
  if (error) throw new Error(`course update: ${error.message}`);
  console.log(`course updated: [${code}] ${title}`);
}
const { error: dErr } = await db.from("course_external_access").delete().eq("course_id", course.id);
if (dErr) throw new Error(`clear access rows: ${dErr.message}`);
if (TITLE_ONLY) { console.log("ok: title only - no login rows, no links (content comes later via /admin/content)"); process.exit(0); }
const { error: iErr } = await db.from("course_external_access").insert({ course_id: course.id, label, url, username: user.trim() || null, password_enc: pass.trim() ? encrypt(pass.trim()) : null, sort_order: 0 });
if (iErr) throw new Error(`access row: ${iErr.message}`);
console.log(`ok: external access row ״${label}״ -> ${url} (user ${user ? "set" : "none"}, password ${pass ? "encrypted" : "none"})`);
