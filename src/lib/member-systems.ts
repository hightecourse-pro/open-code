// המערכות שבניתי (the owner, 30/12): ״שכל אחת תוכל להוסיף לינק למערכות פרטיות
// עם תאור קצר לכל מערכת ומי הלקוח (לא מוגבל כמות הפרויקטים)״ - the shared
// vocabulary: validation of one entry and the snapshot an application carries.
// Isomorphic: no server imports.

/** One system as it is copied into an application (answers.systems). */
export interface SystemSnapshot {
  url: string;
  description: string;
  client: string;
}

export const SYSTEM_URL_MAX = 300;
export const SYSTEM_DESCRIPTION_MAX = 240;
export const SYSTEM_CLIENT_MAX = 120;

/** ״example.co.il״ becomes ״https://example.co.il״; a bad address returns null. */
export function normalizeSystemUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  if (withScheme.length > SYSTEM_URL_MAX || /\s/.test(withScheme)) return null;
  try {
    const u = new URL(withScheme);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes(".")) return null;
    return withScheme;
  } catch {
    return null;
  }
}

/** A code host - the owner (30/12): ״הקישורים למערכות חיות, לא גיט״. */
export function isRepoUrl(url: string): boolean {
  try {
    return /(^|\.)(github\.com|gitlab\.com|bitbucket\.org)$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** The address as shown in a list - no scheme, no trailing slash. */
export function displaySystemUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

/** Validate what she typed for one system; returns the clean entry or the sentence to show her. */
export function cleanSystemInput(input: { url: string; description: string; client: string }): { ok: true; value: SystemSnapshot } | { ok: false; error: string } {
  const description = input.description.trim().replace(/\s+/g, " ");
  const client = input.client.trim().replace(/\s+/g, " ");
  const url = normalizeSystemUrl(input.url);
  if (!url) return { ok: false, error: "צריך לינק למערכת - כתובת מלאה, למשל https://example.co.il" };
  if (isRepoUrl(url)) return { ok: false, error: "הלינק צריך להוביל למערכת החיה עצמה - לא לריפו בגיט (GitHub / GitLab / Bitbucket)." };
  if (description.length < 2) return { ok: false, error: "כתבי תיאור קצר - מה המערכת עושה." };
  if (description.length > SYSTEM_DESCRIPTION_MAX) return { ok: false, error: `התיאור ארוך מדי - עד ${SYSTEM_DESCRIPTION_MAX} תווים.` };
  if (client.length > SYSTEM_CLIENT_MAX) return { ok: false, error: `שם הלקוח ארוך מדי - עד ${SYSTEM_CLIENT_MAX} תווים.` };
  return { ok: true, value: { url, description, client } };
}

/** answers.systems is part of a jsonb blob - read it defensively. */
export function parseSystemSnapshots(value: unknown): SystemSnapshot[] {
  if (!Array.isArray(value)) return [];
  const out: SystemSnapshot[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const url = typeof o.url === "string" ? o.url.trim() : "";
    const description = typeof o.description === "string" ? o.description.trim() : "";
    if (!url || !description) continue;
    out.push({ url, description, client: typeof o.client === "string" ? o.client.trim() : "" });
  }
  return out;
}
