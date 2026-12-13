import { isProductionEnv } from "@/lib/env";
import type { Plan } from "./plans";
import type { SubscriptionPlan } from "@/types/database";

/**
 * Nedarim Plus (נדרים פלוס) adapter.
 *
 * Integration model: an embedded iframe drives the card form and communicates
 * with the parent window via postMessage; Nedarim also POSTs a server-side
 * "CallBack" with the final result, which is our source of truth.
 *
 * ⚠️ Field names below follow the documented Nedarim iframe protocol. Confirm
 * the exact keys against your Mosad account / Nedarim docs before going live.
 */

export const NEDARIM_IFRAME_URL = "https://www.matara.pro/nedarimplus/iframe/";
/** The only window allowed to exchange postMessages with the checkout. */
export const NEDARIM_ORIGIN = "https://www.matara.pro";

export function getNedarimConfig() {
  const mosadId = process.env.NEDARIM_MOSAD_ID;
  const apiValid = process.env.NEDARIM_API_VALID;
  if (!mosadId || !apiValid) return null;
  return { mosadId, apiValid };
}

export function isNedarimConfigured(): boolean {
  return getNedarimConfig() !== null;
}

/**
 * Every address a real Nedarim webhook has been SEEN from (they rotate AWS
 * servers), plus NEDARIM_CALLBACK_IPS. The membership webhook keeps its own
 * copy; the course webhook (Shufra's account) reads this one.
 */
export const KNOWN_NEDARIM_IPS = ["18.194.219.73", "18.196.146.117"];
export function nedarimCallbackIps(): string[] {
  return [
    ...KNOWN_NEDARIM_IPS,
    ...(process.env.NEDARIM_CALLBACK_IPS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  ];
}

/**
 * The checkout's קטגוריה on every membership transaction. One Nedarim account
 * takes everything the community sells (dues, hackathon tickets, course fees,
 * donations), so a callback without Param1 is recognized as MEMBERSHIP money
 * by this category or by a plan's exact price - nothing else may touch a
 * subscription (classifyExternalPayment).
 */
export const MEMBERSHIP_GROUPE = "דמי מנוי - קהילת קוד פתוח";

export interface TransactionParty {
  profileId: string;
  fullName: string;
  email: string;
  /** Nedarim requires a phone on every transaction ("נא לציין מספר טלפון"). */
  phone: string;
  /** תעודת זהות - reported to Nedarim (מספר זהות on the receipt). */
  idNumber: string;
  /** Street + house number, when she already answered the questionnaire. */
  street: string;
  city: string;
}

/**
 * The `Value` payload for the iframe's `FinishTransaction2` postMessage.
 * PaymentType 'HK' = הוראת קבע (recurring); Currency '1' = ILS.
 * We round-trip our identifiers via Param1 (profileId) and Param2 (plan).
 */
export function buildTransactionFields(
  plan: Plan,
  party: TransactionParty,
  callbackUrl: string
) {
  const cfg = getNedarimConfig();
  if (!cfg) throw new Error("Nedarim is not configured");

  return {
    Mosad: cfg.mosadId,
    ApiValid: cfg.apiValid,
    PaymentType: "HK", // recurring standing order
    Currency: "1", // ILS
    Amount: (plan.amountAgorot / 100).toFixed(2),
    // For a standing order, Tashlumim is the NUMBER OF CHARGES - "1" made
    // every order a single-payment one (the owner saw exactly that in the
    // Nedarim console: "תשלום אחד ולא ללא הגבלה"). Empty = unlimited, which
    // is what a monthly membership is.
    Tashlumim: "",
    FirstName: party.fullName,
    LastName: "",
    Mail: party.email,
    Phone: party.phone,
    Zeout: party.idNumber,
    // Nedarim's docs vary between Street/Adresse - send both, extras are ignored.
    Street: party.street,
    Adresse: party.street,
    City: party.city,
    // The report's קטגוריה - the owner's fixed wording; the plan itself rides
    // in Param2 (and the amount). Comment stays empty, like her reference.
    Groupe: MEMBERSHIP_GROUPE,
    Category: MEMBERSHIP_GROUPE,
    Comment: "",
    CallBack: callbackUrl,
    Param1: party.profileId,
    Param2: plan.id,
  };
}

export interface ParsedCallback {
  ok: boolean;
  profileId: string | null;
  plan: SubscriptionPlan | null;
  transactionId: string | null;
  amountAgorot: number | null;
}

/** Parse the server-to-server CallBack POST from Nedarim. */
export function parseNedarimCallback(params: Record<string, string>): ParsedCallback {
  const statusRaw = params.Status ?? params.status;
  const status = (statusRaw ?? "").toLowerCase();
  const planRaw = params.Param2 ?? null;
  const plan: SubscriptionPlan | null =
    planRaw === "monthly" || planRaw === "annual" ? planRaw : null;
  const amount = params.Amount ? Math.round(parseFloat(params.Amount) * 100) : null;

  const txId = params.TransactionId ?? params.transactionId ?? params.ID ?? null;
  // הקמת הוראת קבע events carry KevaId instead of a transaction id - observed
  // live 2026-08-24. Prefixed so a keva row can never collide with a charge.
  const kevaId = params.KevaId?.trim() || null;

  return {
    // The account-level webhooks (עדכוני עסקאות / הקמת הוראת קבע) fire on
    // SUCCESS only and carry NO Status field at all - its absence on a call
    // that names a transaction or keva IS the success signal (observed live).
    // Refusals arrive on the separate declines webhook WITH status fields,
    // and anything carrying a non-ok status stays not-ok.
    ok:
      status === "ok" ||
      status === "success" ||
      params.Status === "1" ||
      (statusRaw === undefined && !!(txId ?? kevaId)),
    profileId: params.Param1 ?? null,
    plan,
    transactionId: txId ?? (kevaId ? `keva-${kevaId}` : null),
    amountAgorot: Number.isFinite(amount) ? amount : null,
  };
}

// ---------------------------------------------------------------- keva API
// Nedarim's keva management (their support, 3/9): DeleteKeva cancels a
// standing order for good, DisableKeva freezes it, EnableKevaNew reactivates
// a frozen one. All take MosadId + ApiPassword + KevaId.
const NEDARIM_MANAGE_URL = "https://matara.pro/nedarimplus/Reports/Manage3.aspx";

export type KevaAction = "DisableKeva" | "EnableKevaNew" | "DeleteKeva";

export async function nedarimKevaAction(
  action: KevaAction,
  kevaId: string
): Promise<{ ok: boolean; detail: string }> {
  // Staging shares the REAL Nedarim account - a test click must never touch a
  // real standing order. Same guard philosophy as the email allowlist.
  // NEXT_PUBLIC_APP_ENV (isProductionEnv), not VERCEL_ENV: the staging
  // project's own deployments are ״production״ to Vercel too, so the old test
  // let staging through and only the missing key stood in the way (13/12).
  // Fails closed, like every other real-world gate in lib/env.
  if (!isProductionEnv()) {
    return { ok: false, detail: "מגן סטייג'ינג: פעולות על הוראות קבע רצות רק בפרודקשן." };
  }
  const cfg = getNedarimConfig();
  if (!cfg) return { ok: false, detail: "Nedarim אינו מוגדר בסביבה הזו." };
  // Nedarim (support, 22/9): the keva API takes the ApiPassword from the
  // admin panel (עוד > תיעוד API) - NOT the iframe password we use for
  // checkout. Until that key is set, every call fails with "מיועד לאייפרם".
  const apiPassword = process.env.NEDARIM_API_PASSWORD?.trim();
  if (!apiPassword) {
    return {
      ok: false,
      detail: "חסר מפתח ה-API של נדרים (NEDARIM_API_PASSWORD) - נמצא בממשק נדרים תחת עוד > תיעוד API. עד אז הפעולה נעשית ידנית בנדרים.",
    };
  }

  try {
    const res = await fetch(NEDARIM_MANAGE_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        Action: action,
        MosadId: cfg.mosadId,
        ApiPassword: apiPassword,
        KevaId: kevaId,
      }).toString(),
      signal: AbortSignal.timeout(30_000),
    });
    const text = (await res.text()).slice(0, 500);
    // Their responses are terse text/JSON; anything that smells like an error
    // is surfaced verbatim so the admin sees Nedarim's own words.
    const looksBad = !res.ok || /error|שגיא|fail|לא נמצא|invalid/i.test(text);
    return { ok: !looksBad, detail: text || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, detail: `הקריאה לנדרים נכשלה: ${e instanceof Error ? e.message : "שגיאה"}` };
  }
}

/**
 * Nedarim's own view of a standing order (GetKevaId). KevaStatus: 1 = live,
 * 2 = frozen, 3 = deleted - learned 13/12 from 121 real orders: the team had
 * deleted 119 of them by hand, and a DisableKeva answers a bare ״OK״, so the
 * status after a call is the only real proof.
 */
export const KEVA_STATUS_LABEL: Record<string, string> = { "1": "פעילה", "2": "מוקפאת", "3": "מחוקה" };

export async function nedarimKevaInfo(
  kevaId: string
): Promise<{ ok: true; status: string; nextDate: string | null } | { ok: false; detail: string }> {
  if (!isProductionEnv()) return { ok: false, detail: "מגן סטייג'ינג: קריאות לנדרים רצות רק בפרודקשן." };
  const cfg = getNedarimConfig();
  const apiPassword = process.env.NEDARIM_API_PASSWORD?.trim();
  if (!cfg || !apiPassword) return { ok: false, detail: "חסר מפתח ה-API של נדרים (NEDARIM_API_PASSWORD)." };
  try {
    const res = await fetch(NEDARIM_MANAGE_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ Action: "GetKevaId", MosadId: cfg.mosadId, ApiPassword: apiPassword, KevaId: kevaId }).toString(),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    let json: { KevaStatus?: string | number; KevaNextDate?: string } | null = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    if (!res.ok || !json?.KevaStatus) {
      return { ok: false, detail: `נדרים לא החזירו מצב להוראה ${kevaId} (${text.slice(0, 120) || `HTTP ${res.status}`})` };
    }
    return { ok: true, status: String(json.KevaStatus), nextDate: json.KevaNextDate ?? null };
  } catch (e) {
    return { ok: false, detail: `הקריאה לנדרים נכשלה: ${e instanceof Error ? e.message : "שגיאה"}` };
  }
}
