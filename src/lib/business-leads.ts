// פניות מעסקים (the owner, 18/12): the shared vocabulary of the business
// questionnaire - the options of the public form on /business, the labels the
// team reads in /admin/business-leads, and the validation both sides share.
// Isomorphic: no server imports.
import type { BusinessLeadChannel, BusinessLeadStatus } from "@/types/database";

export const BUSINESS_PATH = "/business";

/**
 * שת״פים ולינקים (the owner, 29/12: ״תשתית של פרמטרים כדי שנוכל לפרסם בעוד
 * מקומות… לינק לכל שת״פ״): every place the page is published gets a slug that
 * rides on the link as ?src=<slug>. Lower-case latin letters, digits and
 * dashes, 2-40 characters - what survives a WhatsApp paste and a QR.
 */
export const PARTNER_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const PARTNER_PARAM = "src";

/** The link the team hands a partner: <site>/business?src=<slug>. */
export function partnerLink(site: string, slug: string): string {
  return `${site.replace(/\/+$/, "")}${BUSINESS_PATH}?${PARTNER_PARAM}=${encodeURIComponent(slug)}`;
}

/** The slug as it arrived on the URL, or null when it is not one of ours in shape. */
export function partnerSlugOf(raw: string | null | undefined): string | null {
  const s = String(raw ?? "").trim().toLowerCase();
  return PARTNER_SLUG_RE.test(s) ? s : null;
}

/** 1. ״עצמאית / צוות קטן / צוות גדול״ */
export const TEAM_SIZES = [
  { key: "solo", label: "עצמאית" },
  { key: "small", label: "צוות קטן" },
  { key: "large", label: "צוות גדול" },
] as const;
export type TeamSizeKey = (typeof TEAM_SIZES)[number]["key"];

/** 2. ״באילו מערכות וכלים את משתמשת היום?״ */
export const TOOL_OPTIONS = [
  { key: "crm", label: "CRM / ניהול לקוחות" },
  { key: "sheets", label: "Google Sheets / Excel" },
  { key: "payments", label: "מערכות סליקה והזמנות" },
  { key: "automations", label: "אוטומציות" },
  { key: "whatsapp", label: "WhatsApp" },
  { key: "other", label: "כלים אחרים" },
] as const;
export type ToolKey = (typeof TOOL_OPTIONS)[number]["key"];

/** 3. ״מה האתגר המרכזי שהיית רוצה לפתור בעסק באמצעות טכנולוגיה?״ */
export const CHALLENGE_OPTIONS = [
  { key: "manual", label: "יותר מדי עבודה ידנית וחזרתית" },
  { key: "scattered", label: "המידע מפוזר בין מערכות שונות" },
  { key: "ops", label: "קשה לי לנהל לקוחות, הזמנות ותשלומים" },
  { key: "automation", label: "חסרות לי אוטומציות ותהליכים חכמים" },
  { key: "one_system", label: "אני רוצה מערכת אחת שתנהל את כל העסק" },
  { key: "other", label: "משהו אחר" },
] as const;
export type ChallengeKey = (typeof CHALLENGE_OPTIONS)[number]["key"];

/** 4. ״מה הכיוון שמעניין אותך כרגע?״ */
export const DIRECTIONS = [
  { key: "build", label: "בניית מערכת מותאמת אישית", hint: "בנייה חד-פעמית במחיר משתלם" },
  { key: "partner", label: "שותפה טכנולוגית קבועה", hint: "יושבת בעסק ומטפלת בכל התפעול הטכנולוגי, בתשלום חודשי קבוע" },
  { key: "consult", label: "עדיין לא יודעת, אשמח להתייעץ", hint: "נשב יחד ונבין מה העסק דורש" },
] as const;
export type DirectionKey = (typeof DIRECTIONS)[number]["key"];

export const TEAM_SIZE_LABEL: Record<string, string> = Object.fromEntries(TEAM_SIZES.map((t) => [t.key, t.label]));
export const TOOL_LABEL: Record<string, string> = Object.fromEntries(TOOL_OPTIONS.map((t) => [t.key, t.label]));
export const CHALLENGE_LABEL: Record<string, string> = Object.fromEntries(CHALLENGE_OPTIONS.map((t) => [t.key, t.label]));
export const DIRECTION_LABEL: Record<string, string> = Object.fromEntries(DIRECTIONS.map((t) => [t.key, t.label]));

/** The handling status as the team reads it, in the order of the pipeline. */
export const LEAD_STATUSES: BusinessLeadStatus[] = ["new", "contacted", "meeting", "proposal", "won", "lost"];
export const LEAD_STATUS_ADMIN: Record<BusinessLeadStatus, { label: string; short: string; variant: "pink" | "indigo" | "purple" | "warm" | "grad" | "gray" }> = {
  new: { label: "פנייה חדשה - עוד לא חזרנו אליה", short: "חדשה", variant: "pink" },
  contacted: { label: "יצרנו קשר", short: "יצרנו קשר", variant: "indigo" },
  meeting: { label: "נקבעה פגישת היכרות", short: "פגישה", variant: "purple" },
  proposal: { label: "נשלחה הצעה", short: "הצעה", variant: "warm" },
  won: { label: "נסגר - הפרויקט נפתח בזירה", short: "נסגר", variant: "grad" },
  lost: { label: "לא התקדם", short: "לא התקדם", variant: "gray" },
};

/**
 * How the lead reached us (the owner, 29/12: ״פניה ידנית… שיהיה ברור שזה נוסף
 * ידני (מטלפון או מייל)״). 'web' is the public form; the rest are typed in by
 * the team and wear ״נוספה ידנית״ wherever the lead shows.
 */
export const LEAD_CHANNELS: Array<{ key: BusinessLeadChannel; label: string }> = [
  { key: "web", label: "הטופס בדף" },
  { key: "phone", label: "טלפון" },
  { key: "email", label: "מייל" },
  { key: "whatsapp", label: "וואטסאפ" },
  { key: "other", label: "אחר" },
];
/** The channels the team may pick for a manual lead - everything but the form itself. */
export const MANUAL_CHANNELS = LEAD_CHANNELS.filter((c) => c.key !== "web");
export const CHANNEL_LABEL: Record<string, string> = Object.fromEntries(LEAD_CHANNELS.map((c) => [c.key, c.label]));
export const isManualLead = (l: { channel: BusinessLeadChannel }) => l.channel !== "web";

/** What the public form sends to the server action. */
export interface BusinessLeadInput {
  fullName: string;
  businessName: string;
  email: string;
  phone: string;
  field: string;
  teamSize: string;
  tools: string[];
  toolsOther: string;
  challenges: string[];
  challengeOther: string;
  direction: string;
  note: string;
  source?: string;
  /** Honeypot - real people leave it empty. */
  website?: string;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_DIGITS_RE = /^0\d{8,9}$/;

/** The client-side checks, in the order the form asks; the server runs the same ones again. */
export function validateBusinessLead(i: BusinessLeadInput): string | null {
  if (i.fullName.trim().replace(/\s+/g, " ").length < 2) return "איך קוראים לך? שם מלא בבקשה.";
  if (!EMAIL_RE.test(i.email.trim())) return "המייל לא נראה תקין - בדקי אותו שוב.";
  if (!PHONE_DIGITS_RE.test(i.phone.replace(/\D/g, ""))) return "מספר הטלפון לא תקין (למשל 052-1234567).";
  if (!i.field.trim() && !i.teamSize) return "ספרי לנו בכמה מילים במה העסק עוסק.";
  if (i.tools.includes("other") && !i.toolsOther.trim() && i.tools.length === 1) return "כתבי אילו כלים אחרים.";
  if (i.challenges.includes("other") && !i.challengeOther.trim()) return "כתבי מה האתגר - ״משהו אחר״ מחכה לכמה מילים.";
  if (!i.direction) return "בחרי את הכיוון שמעניין אותך כרגע - אפשר גם ״עדיין לא יודעת״.";
  return null;
}
