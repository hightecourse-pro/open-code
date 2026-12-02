// Staging check for the ״חדש״ pill in the course library (the owner, 2.12): logs in as the subscriber fixture, opens
// /courses, counts the pills, confirms the three new 2026 courses are on the page and that an opened syllabus shows a
// ״חדש״ unit. Writes a screenshot next to the script for a human look.
//   SANITY_BASE=https://... node scripts/verify-course-new-pill.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.SANITY_BASE ?? "https://open-code-psi.vercel.app";
const MEMBER = { email: "sub.test@opencode.test", password: process.env.SANITY_MEMBER_PASSWORD ?? "Vrfy-2026!kQ83zW" };
const EXPECT_TITLES = ["Vibe Coding - פיתוח מקצה לקצה באמצעות כלי AI", "Cloud Data & AI Agents for BI Developers", "UX מתקדם למעצבים מנוסים בעידן ה-AI", "Advanced GenAI & Agentic AI for Developers"];
let fails = 0; const ok = (c, msg) => { console.log(`${c ? "✅" : "❌"} ${msg}`); if (!c) fails++; };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', MEMBER.email);
await page.fill('input[name="password"]', MEMBER.password);
await page.click('button[type="submit"]');
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
// a fresh browser has not opened the library yet: the sidebar item carries ״חדש״
await page.waitForLoadState("networkidle");
const sidebarPillBefore = await page.locator('a[href="/courses"] >> text=חדש').count();
ok(sidebarPillBefore >= 1, `sidebar ״חדש״ on ספריית קורסים before the visit: ${sidebarPillBefore}`);
await page.goto(`${BASE}/courses`);
await page.waitForLoadState("networkidle");
// a member with an active course sees the catalogue folded - open it
const fold = page.locator("text=כל הקורסים בספרייה").first();
if (await fold.isVisible().catch(() => false)) { await fold.click(); await page.waitForTimeout(400); }
const pills = await page.locator('[data-testid="course-new-pill"]').count();
ok(pills >= 7, `״חדש״ strips on the library cards: ${pills} (expected 7: codes 8, 16, 17, 19, 20, 21, 22)`);
ok(await page.locator("text=AI מתקדם לבדיקות ואוטומציה").first().isVisible().catch(() => false), "card: AI מתקדם לבדיקות ואוטומציה (title only)");
// every cover title is fully visible (no clamping) - the owner, 2/12
const clipped = await page.locator("span.line-clamp-3").evaluateAll((els) => els.filter((el) => el.scrollHeight > el.clientHeight + 2).map((el) => el.textContent));
ok(clipped.length === 0, `cover titles clipped: ${clipped.length}${clipped.length ? " (" + clipped.join(" | ") + ")" : ""}`);
// the new ones lead: the first `pills` cards in the catalogue grid all carry the pill
// the catalogue grid = the nearest grid ancestor of a pill (an outer layout grid would match `has` too)
const cards = page.locator('[data-testid="course-new-pill"]').first().locator('xpath=ancestor::div[contains(@class,"grid")][1]').locator("> div");
const firstWithout = await (async () => { const n = await cards.count(); for (let i = 0; i < Math.min(n, pills); i++) if ((await cards.nth(i).locator('[data-testid="course-new-pill"]').count()) === 0) return i; return -1; })();
ok(firstWithout === -1, `the first ${pills} cards are the new ones (first card without a pill: ${firstWithout === -1 ? "none" : firstWithout})`);
const animated = await page.locator('[data-testid="course-new-pill"]').first().evaluate((el) => getComputedStyle(el).animationName);
ok(animated === "oc-new-strip", `strip animation running: ${animated}`);
for (const t of EXPECT_TITLES) ok(await page.locator(`text=${t}`).first().isVisible().catch(() => false), `card: ${t}`);
// open the first new card's syllabus and look for a ״חדש״ unit tag
// the first new card that has a syllabus (a title-only course has none)
const card = page.locator("div.rounded-\\[18px\\]", { has: page.locator('[data-testid="course-new-pill"]') }).filter({ hasText: "מה לומדים בקורס?" }).first();
await card.locator("text=מה לומדים בקורס?").first().click().catch(() => {});
await page.waitForTimeout(300);
const unitTag = await card.locator("li >> text=חדש").count();
ok(unitTag >= 1, `unit-level ״חדש״ tag inside the opened syllabus: ${unitTag}`);
await page.screenshot({ path: new URL("./verify-course-new-pill.png", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), fullPage: true });
// opening the library marks it seen: elsewhere the sidebar pill is gone
await page.goto(`${BASE}/forum`);
await page.waitForLoadState("networkidle");
const sidebarPillAfter = await page.locator('a[href="/courses"] >> text=חדש').count();
ok(sidebarPillAfter === 0, `sidebar ״חדש״ on ספריית קורסים after the visit: ${sidebarPillAfter} (expected 0)`);
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL OK");
process.exit(fails ? 1 : 0);
