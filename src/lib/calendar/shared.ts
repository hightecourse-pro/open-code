// יומן (the owner, 2/12): the pure half of the calendar - types and date arithmetic shared by the server
// page, the server actions and the client component. No Supabase, no hebcal, no fetch: safe in the browser.
import { ISRAEL_TZ } from "@/lib/utils";

export type CalView = "day" | "week" | "month" | "list";
export const VIEWS: { key: CalView; label: string }[] = [
  { key: "day", label: "יום" },
  { key: "week", label: "שבוע" },
  { key: "month", label: "חודש" },
  { key: "list", label: "רשימה" },
];
/** The list view: meetings that already took place (newest first) or the ones ahead. */
export type ListWhen = "past" | "upcoming";

/** An action item of a meeting - a row of the team's task list (admin_tasks) linked to the meeting. */
export interface TaskRow {
  id: string;
  title: string;
  assignee_id: string | null;
  status: string;
  done_at: string | null;
  meeting_id: string | null;
  created_at: string;
}
export interface TeamMember {
  id: string;
  full_name: string;
}

export interface MeetingRow {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  address: string | null;
  with_whom: string | null;
  notes: string | null;
  link: string | null;
  /** What was said and decided - written after the meeting. */
  summary: string | null;
  /** Lets the client keep its own fresher copy of a row over a stale server render. */
  updated_at: string;
}

/** A community session (Zoom) - shown on the calendar read-only, so the team sees its own evenings. */
export interface SessionItem {
  id: string;
  title: string;
  scheduled_at: string;
  duration_minutes: number | null;
  canceled_at: string | null;
}

export type HolidayKind = "chag" | "erev" | "chol" | "fast" | "minor" | "modern" | "rosh" | "special" | "parsha";
export interface HolidayTag {
  name: string;
  kind: HolidayKind;
}

export interface DayInfo {
  ymd: string;
  /** ״כ״ב כסלו״ */
  heb: string;
  hebMonth: string;
  hebYear: string;
  hebDay: number;
  holidays: HolidayTag[];
  /** Shabbat or a יום טוב (Israel schedule) - the day is shaded. */
  rest: boolean;
}

export type LegVerdict = "ok" | "tight" | "impossible" | "unknown";
export interface TravelLeg {
  ymd: string;
  fromId: string;
  toId: string;
  fromAddress: string;
  toAddress: string;
  /** Seconds between the first meeting's end and the second one's start (negative = they overlap). */
  gapSeconds: number;
  seconds: number | null;
  meters: number | null;
  /** True when the estimate accounts for traffic at that hour (Google); the free map has no traffic. */
  traffic: boolean;
  provider: "google" | "osm" | null;
  verdict: LegVerdict;
  error?: string;
  /** A caveat on a computed leg, e.g. a house number the map did not know. */
  note?: string;
}

const YMD = new Intl.DateTimeFormat("en-CA", { timeZone: ISRAEL_TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const HM = new Intl.DateTimeFormat("en-US", { timeZone: ISRAEL_TZ, hourCycle: "h23", hour: "2-digit", minute: "2-digit" });

/** The Israel calendar day an instant falls in - "2026-12-02". */
export function ymdOf(at: string | Date): string {
  return YMD.format(typeof at === "string" ? new Date(at) : at);
}
export function todayYmd(): string {
  return ymdOf(new Date());
}

export function isValidYmd(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, 12));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
export function parseYmd(ymd: string): { y: number; m: number; d: number } {
  const [y, m, d] = ymd.split("-").map(Number);
  return { y, m, d };
}
/** Noon UTC of a calendar day - a safe anchor for day arithmetic (no DST, no zone). */
export function utcNoon(ymd: string): Date {
  const { y, m, d } = parseYmd(ymd);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
export function addDays(ymd: string, n: number): string {
  const t = utcNoon(ymd);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(ymd: string): number {
  return utcNoon(ymd).getUTCDay();
}
export function startOfWeek(ymd: string): string {
  return addDays(ymd, -weekdayOf(ymd));
}
export function addMonths(ymd: string, n: number): string {
  const { y, m } = parseYmd(ymd);
  return new Date(Date.UTC(y, m - 1 + n, 1, 12)).toISOString().slice(0, 10);
}

/** The days a view shows around `d` (inclusive) - a 6-week grid for the month, Sunday-Saturday for the week. */
export function rangeFor(view: CalView, d: string): { from: string; to: string } {
  if (view === "month") {
    const from = startOfWeek(d.slice(0, 8) + "01");
    return { from, to: addDays(from, 41) };
  }
  if (view === "week") {
    const from = startOfWeek(d);
    return { from, to: addDays(from, 6) };
  }
  return { from: d, to: d };
}
export function shiftDate(view: CalView, d: string, dir: 1 | -1): string {
  if (view === "month") return addMonths(d, dir);
  if (view === "list") return d;
  return addDays(d, view === "week" ? 7 * dir : dir);
}

/** Minutes since midnight, Israel wall clock. */
export function minutesOfDay(at: string | Date): number {
  const parts = HM.formatToParts(typeof at === "string" ? new Date(at) : at);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}
export function hhmm(min: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
export function toMinutes(hhmmStr: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmmStr.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

/** ״48 דק׳״ / ״1:20 שע׳״ / ״2 שע׳״. */
export function fmtDuration(seconds: number): string {
  const m = Math.max(0, Math.round(seconds / 60));
  if (m < 60) return `${m} דק׳`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}:${String(r).padStart(2, "0")} שע׳` : `${h} שע׳`;
}

export function normalizeAddress(a: string | null | undefined): string {
  return (a ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[,.\s]+$/, "");
}

/** Ten minutes of slack - parking, walking in, being on time. */
export const TRAVEL_BUFFER_SEC = 10 * 60;
export function verdictFor(seconds: number | null, gapSeconds: number): LegVerdict {
  if (seconds == null) return "unknown";
  if (seconds + TRAVEL_BUFFER_SEC <= gapSeconds) return "ok";
  if (seconds <= gapSeconds) return "tight";
  return "impossible";
}
export function legKey(fromId: string, toId: string): string {
  return `${fromId}|${toId}`;
}

/** The one-line reading of a leg for the owner. */
export function verdictText(leg: TravelLeg): string {
  if (leg.verdict === "unknown") {
    return leg.error ? `לא הצלחנו לחשב את הנסיעה - ${leg.error}` : "בודקת את זמן הנסיעה…";
  }
  const travel = fmtDuration(leg.seconds ?? 0);
  const gap = leg.gapSeconds < 0 ? "הפגישות חופפות" : `בין הפגישות ${fmtDuration(leg.gapSeconds)}`;
  const base = `נסיעה כ-${travel}${leg.traffic ? " (לפי העומסים בשעה הזו)" : " (בלי עומסים)"} · ${gap}`;
  const note = leg.note ? ` · ${leg.note}` : "";
  if (leg.verdict === "ok") return `${base} · מסתדר${note}`;
  if (leg.verdict === "tight") return `${base} · צפוף, בלי מרווח${note}`;
  return `${base} · לא מסתדר - חסרות ${fmtDuration((leg.seconds ?? 0) - Math.max(0, leg.gapSeconds))}${note}`;
}
export function verdictShort(leg: TravelLeg): string {
  if (leg.verdict === "unknown") return leg.error ? "נסיעה: לא חושבה" : "בודקת נסיעה…";
  const t = fmtDuration(leg.seconds ?? 0);
  if (leg.verdict === "ok") return `נסיעה ~${t} · מסתדר`;
  if (leg.verdict === "tight") return `נסיעה ~${t} · צפוף`;
  return `נסיעה ~${t} · לא מסתדר`;
}

export interface LegPair {
  ymd: string;
  from: MeetingRow;
  to: MeetingRow;
}
/**
 * Which pairs are worth checking: on each day, the meetings that have an address, in order of start;
 * each one against the next whose address differs. A Zoom call in between does not break the chain.
 */
export function legPairs(meetings: MeetingRow[]): LegPair[] {
  const byDay = new Map<string, MeetingRow[]>();
  for (const m of meetings) {
    if (m.all_day || !normalizeAddress(m.address)) continue;
    const ymd = ymdOf(m.starts_at);
    byDay.set(ymd, [...(byDay.get(ymd) ?? []), m]);
  }
  const out: LegPair[] = [];
  for (const [ymd, list] of byDay) {
    list.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    for (let i = 0; i + 1 < list.length; i++) {
      if (normalizeAddress(list[i].address) === normalizeAddress(list[i + 1].address)) continue;
      out.push({ ymd, from: list[i], to: list[i + 1] });
    }
  }
  return out;
}
export function gapSeconds(from: MeetingRow, to: MeetingRow): number {
  return Math.round((Date.parse(to.starts_at) - Date.parse(from.ends_at)) / 1000);
}
/** The placeholder shown while the server is still computing a pair. */
export function pendingLeg(p: LegPair): TravelLeg {
  return {
    ymd: p.ymd,
    fromId: p.from.id,
    toId: p.to.id,
    fromAddress: p.from.address ?? "",
    toAddress: p.to.address ?? "",
    gapSeconds: gapSeconds(p.from, p.to),
    seconds: null,
    meters: null,
    traffic: false,
    provider: null,
    verdict: "unknown",
  };
}
