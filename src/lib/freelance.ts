// זירת הפרויקטים (the owner, 9/12): the shared vocabulary of the projects arena -
// isomorphic (no server imports), used by the member pages, the admin screens
// and the sidebar pill alike.
import type {
  FreelanceAnswerType,
  FreelanceApplicationStatus,
  FreelanceEngagement,
  FreelanceProjectStatus,
} from "@/types/database";
import { parseSystemSnapshots, type SystemSnapshot } from "@/lib/member-systems";

/** Bump when the arena changes in a way members should notice - the sidebar's ״חדש״ pill returns. */
export const PROJECTS_ARENA_UPDATED = "2026-12-30";

/** ״10% מהתשלום הוא לעמותה על הליווי״ - the default share of every new project; worded since 30/12 as ״על תיאום, ייעוץ וליווי מקצועי מול הלקוח״. */
export const COMMUNITY_SHARE_DEFAULT = 10;

export const FREELANCE_ANSWER_TYPES: FreelanceAnswerType[] = ["paragraph", "number", "select", "multiselect"];

export const ENGAGEMENT_LABEL: Record<FreelanceEngagement, string> = {
  one_time: "פרויקט חד-פעמי",
  partner: "שותפה טכנולוגית קבועה",
};

/** The project status as the team reads it. */
export const PROJECT_STATUS_ADMIN: Record<FreelanceProjectStatus, string> = {
  draft: "טיוטה - לא פורסם",
  open: "פתוח להגשות",
  interviews: "ההגשות נסגרו - בראיונות",
  chosen: "נבחרה שותפה",
  closed: "נסגר בלי בחירה",
};

/** The project status as a member reads it on the card. */
export const PROJECT_STATUS_MEMBER: Record<FreelanceProjectStatus, string> = {
  draft: "",
  open: "פתוח להגשות",
  interviews: "ההגשות נסגרו - בראיונות",
  chosen: "נבחרה שותפה",
  closed: "הפרויקט נסגר",
};

/** What a member sees about her own application, per status. */
export const APPLICATION_STATUS_MEMBER: Record<FreelanceApplicationStatus, { label: string; short: string; cls: string }> = {
  submitted: { label: "ההגשה שלך אצלנו - נעדכן אותך", short: "הגשת", cls: "text-success" },
  interview: { label: "זומנת לראיון זום - נתאם איתך את המועד", short: "ראיון זום", cls: "text-brand-indigo" },
  chosen: { label: "נבחרת לפרויקט! הצוות ייצור איתך קשר להתנעה", short: "נבחרת", cls: "text-success" },
  declined: { label: "הפעם הפרויקט הלך למועמדת אחרת - הפרויקט הבא כבר בדרך", short: "לא הפעם", cls: "text-ink-500" },
};

/** The application status as the team reads it. */
export const APPLICATION_STATUS_ADMIN: Record<FreelanceApplicationStatus, { label: string; variant: "mint" | "indigo" | "grad" | "gray" }> = {
  submitted: { label: "הוגשה", variant: "mint" },
  interview: { label: "זומנה לראיון זום", variant: "indigo" },
  chosen: { label: "נבחרה", variant: "grad" },
  declined: { label: "לא נבחרה", variant: "gray" },
};

const NIS = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });

/** 4500 → ״4,500 ₪״ */
export function formatNis(amount: number): string {
  return `${NIS.format(Math.round(amount))} ₪`;
}

/** The split of one payment: the community's share for the accompaniment, and hers. */
export function splitPay(total: number, sharePercent: number): { total: number; community: number; freelancer: number } {
  const t = Math.max(0, total);
  const community = Math.round((t * Math.min(100, Math.max(0, sharePercent))) / 100);
  return { total: t, community, freelancer: t - community };
}

export interface PayView {
  /** ״5,000 ₪״ / ״8,000 ₪ לחודש״ */
  headline: string;
  /** ״לפרויקט כולו״ / ״50% משרה״ */
  caption: string;
  /** ״לפרויקט״ / ״לחודש״ - the unit the split speaks in. */
  per: string;
  total: number;
  community: number;
  freelancer: number;
  sharePercent: number;
}

/** The money of a project as members read it - null when the team left the amount blank. */
export function payView(p: {
  engagement: FreelanceEngagement;
  fee_amount: number | null;
  partner_percent: number | null;
  monthly_amount: number | null;
  community_share_percent: number;
}): PayView | null {
  if (p.engagement === "partner") {
    if (p.monthly_amount == null) return null;
    const s = splitPay(Number(p.monthly_amount), p.community_share_percent);
    return {
      headline: `${formatNis(s.total)} לחודש`,
      caption: p.partner_percent ? `${p.partner_percent}% משרה · שותפה קבועה` : "שותפה קבועה",
      per: "לחודש",
      ...s,
      sharePercent: p.community_share_percent,
    };
  }
  if (p.fee_amount == null) return null;
  const s = splitPay(Number(p.fee_amount), p.community_share_percent);
  return { headline: formatNis(s.total), caption: "לפרויקט כולו", per: "לפרויקט", ...s, sharePercent: p.community_share_percent };
}

/** A project takes applications only while open (and shown). */
export function acceptsApplications(p: { status: FreelanceProjectStatus; is_visible: boolean }): boolean {
  return p.status === "open" && p.is_visible;
}

/** A project that reached its end - the member board files it under ״נסגרו״. */
export function isClosedProject(status: FreelanceProjectStatus): boolean {
  return status === "chosen" || status === "closed";
}

/** ״חדש״ on the card for a week from the publication. */
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;
export function publishedRecently(iso: string | null): boolean {
  return !!iso && Date.now() - new Date(iso).getTime() < NEW_FOR_MS;
}

/** The answers of one application - the built-ins typed, the questions by id. */
export interface FreelanceAnswers {
  pitch?: string;
  /** until 30/12 - kept so old applications still show their link */
  portfolio_url?: string;
  ack_share?: boolean;
  /** המערכות שבניתי (30/12): her list of systems as it stood when she applied. */
  systems?: SystemSnapshot[];
  [questionId: string]: string | number | string[] | boolean | SystemSnapshot[] | undefined;
}

/** applications.answers is jsonb - read it defensively. */
export function parseFreelanceAnswers(value: unknown): FreelanceAnswers {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: FreelanceAnswers = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === "systems") {
      const systems = parseSystemSnapshots(v);
      if (systems.length) out.systems = systems;
      continue;
    }
    if (typeof v === "string" && v.trim()) out[k] = v;
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
    else if (Array.isArray(v)) {
      const list = v.filter((x): x is string => typeof x === "string" && x.trim() !== "");
      if (list.length) out[k] = list;
    }
  }
  return out;
}

/** One answer as a sentence (the review table, the member's ״מה הגשתי״). */
export function showFreelanceAnswer(v: string | number | string[] | boolean | SystemSnapshot[] | undefined): string {
  if (v === undefined) return "-";
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : x.description)).join(", ");
  if (typeof v === "boolean") return v ? "כן" : "לא";
  return String(v);
}
