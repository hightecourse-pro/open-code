// Staging check for the ״חדש״ pill in the course library (the owner, 2.12): logs in as the subscriber fixture, opens
// /courses, counts the pills, confirms the three new 2026 courses are on the page and that an opened syllabus shows a
// ״חדש״ unit. Writes a screenshot next to the script for a human look.
//   SANITY_BASE=https://... node scripts/verify-course-new-pill.mjs
import { chromium } from "@playwright/test";
const BASE = process.env.SANITY_BASE ?? "https://open-code-psi.vercel.app";
const MEMBER = { email: "sub.test@opencode.test", password: process.env.SANITY_MEMBER_PASSWORD ?? "Vrfy-2026!kQ83zW" };
const EXPECT_TITLES = ["Vibe Coding - פיתוח מקצה לקצה באמצעות כלי AI", "Cloud Data & AI Agents for BI Developers", "מיומנויות רכות בעולם העבודה החדש", "Advanced GenAI & Agentic AI for Developers"];
let fails = 0; const ok = (c, msg) => { console.log(`${c ? "✅" : "❌"} ${msg}`); if (!c) fails++; };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1400 } });
await page.goto(`${BASE}/login`);
await page.fill('input[name="email"]', MEMBER.email);
await page.fill('input[name="password"]', MEMBER.password);
await page.click('button[type="submit"]');
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
await page.goto(`${BASE}/courses`);
await page.waitForLoadState("networkidle");
// a member with an active course sees the catalogue folded - open it
const fold = page.locator("text=כל הקורסים בספרייה").first();
if (await fold.isVisible().catch(() => false)) { await fold.click(); await page.waitForTimeout(400); }
const pills = await page.locator('[data-testid="course-new-pill"]').count();
ok(pills >= 7, `״חדש״ pills on the library cards: ${pills} (expected 7: codes 5, 8, 10, 15, 16, 17, 18)`);
for (const t of EXPECT_TITLES) ok(await page.locator(`text=${t}`).first().isVisible().catch(() => false), `card: ${t}`);
// open the first new card's syllabus and look for a ״חדש״ unit tag
const firstPill = page.locator('[data-testid="course-new-pill"]').first();
const card = firstPill.locator("xpath=ancestor::div[contains(@class,'rounded-[18px]')]").first();
await card.locator("text=מה לומדים בקורס?").first().click().catch(() => {});
await page.waitForTimeout(300);
const unitTag = await card.locator("li >> text=חדש").count();
ok(unitTag >= 1, `unit-level ״חדש״ tag inside the opened syllabus: ${unitTag}`);
await page.screenshot({ path: new URL("./verify-course-new-pill.png", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), fullPage: true });
await browser.close();
console.log(fails ? `${fails} FAILED` : "ALL OK");
process.exit(fails ? 1 : 0);
