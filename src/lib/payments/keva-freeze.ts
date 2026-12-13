import { createAdminClient } from "@/lib/supabase/admin";
import { KEVA_STATUS_LABEL, nedarimKevaAction, nedarimKevaInfo } from "./nedarim";

/**
 * The app's own hand on Nedarim's standing orders (the owner, 13/12: ״כל
 * התהליך של ביטול המנוי לא אוטומטי ומייצר לנו הרבה עבודה״; Nedarim's answer
 * the same day: DeleteKeva cancels for good, DisableKeva freezes, EnableKevaNew
 * reactivates - MosadId + ApiPassword + KevaId).
 *
 * Every freeze or delete that Nedarim accepted is remembered on nedarim_kevas
 * (frozen_at + frozen_source), so a second attempt - the nightly retry, a
 * cancel that arrives twice - never knocks on Nedarim again, and the member's
 * admin page can say ״מוקפאת מ-…״. The Nedarim call itself stays in
 * nedarim.ts with its staging guard: a test click never touches a real order.
 */
export type FreezeSource =
  | "member_cancel"
  | "admin_cancel"
  | "card_replaced"
  | "charged_after_cancel"
  | "retry"
  | "admin_button"
  | "sweep"
  | "nedarim_deleted"
  | "nedarim_frozen";

export interface KevaState {
  kevaId: string;
  frozenAt: string | null;
  frozenSource: string | null;
  endDate: string | null;
}

export interface KevaResult {
  ok: boolean;
  detail: string;
  /** Nothing was sent to Nedarim: we already froze it, or Nedarim itself limited it (end_date). */
  skipped?: "frozen" | "ended" | "deleted";
}

const DAY = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Jerusalem" });

/** What we know about these standing orders - frozen by us, charge-limited by Nedarim, or live. */
export async function kevaStates(kevaIds: string[]): Promise<KevaState[]> {
  if (kevaIds.length === 0) return [];
  const { data } = await createAdminClient()
    .from("nedarim_kevas")
    .select("keva_id, frozen_at, frozen_source, end_date")
    .in("keva_id", kevaIds);
  const byId = new Map((data ?? []).map((k) => [k.keva_id, k]));
  return kevaIds.map((id) => {
    const k = byId.get(id);
    return { kevaId: id, frozenAt: k?.frozen_at ?? null, frozenSource: k?.frozen_source ?? null, endDate: k?.end_date ?? null };
  });
}

/**
 * Freeze a standing order at Nedarim (DisableKeva) and remember it. Without
 * `force`, a keva we already froze is left alone, and so is one Nedarim itself
 * limited in charges (end_date - the 14/9 sync: she never cancelled, her
 * charges simply end); both come back as `skipped`, which counts as ok.
 */
export async function freezeKeva(kevaId: string, source: FreezeSource, opts: { force?: boolean } = {}): Promise<KevaResult> {
  const admin = createAdminClient();
  const { data: known } = await admin.from("nedarim_kevas").select("frozen_at, end_date").eq("keva_id", kevaId).maybeSingle();
  if (!opts.force) {
    if (known?.frozen_at) {
      return { ok: true, skipped: "frozen", detail: `הוראת הקבע ${kevaId} כבר מוקפאת (הוקפאה על ידי המערכת ב-${DAY.format(new Date(known.frozen_at))}).` };
    }
    if (known?.end_date) {
      return { ok: true, skipped: "ended", detail: `הוראת הקבע ${kevaId} מוגבלת מראש בנדרים (עד ${DAY.format(new Date(known.end_date))}) - לא נגענו בה.` };
    }
  }
  // Nedarim's own word first (13/12): an order the team already deleted or
  // froze by hand is remembered, not knocked on.
  const live = await nedarimKevaInfo(kevaId);
  if (live.ok && live.status === "3") {
    await remember(kevaId, "nedarim_deleted", !!known);
    return { ok: true, skipped: "deleted", detail: `הוראת הקבע ${kevaId} כבר מחוקה בנדרים.` };
  }
  if (live.ok && live.status === "2" && !opts.force) {
    await remember(kevaId, "nedarim_frozen", !!known);
    return { ok: true, skipped: "frozen", detail: `הוראת הקבע ${kevaId} כבר מוקפאת בנדרים.` };
  }
  const r = await nedarimKevaAction("DisableKeva", kevaId);
  // The reply is a bare ״OK״ - the proof is Nedarim's status afterwards (not 1).
  const after = r.ok ? await nedarimKevaInfo(kevaId) : null;
  const ok = after?.ok ? after.status !== "1" : r.ok;
  if (ok) await remember(kevaId, source, !!known);
  return { ok, detail: after?.ok ? `${r.detail} · מצב בנדרים: ${KEVA_STATUS_LABEL[after.status] ?? after.status}` : r.detail };
}

/** Reactivate a frozen standing order (EnableKevaNew) and forget the freeze. */
export async function unfreezeKeva(kevaId: string): Promise<KevaResult> {
  const r = await nedarimKevaAction("EnableKevaNew", kevaId);
  // Verified by Nedarim's status afterwards (1 = live); a deleted order cannot come back this way.
  const after = r.ok ? await nedarimKevaInfo(kevaId) : null;
  const ok = after?.ok ? after.status === "1" : r.ok;
  if (ok) {
    try {
      await createAdminClient()
        .from("nedarim_kevas")
        .update({ frozen_at: null, frozen_source: null, updated_at: new Date().toISOString() })
        .eq("keva_id", kevaId);
    } catch (e) {
      console.error("[keva] forget freeze failed:", kevaId, e);
    }
  }
  return { ok, detail: after?.ok ? `${r.detail} · מצב בנדרים: ${KEVA_STATUS_LABEL[after.status] ?? after.status}` : r.detail };
}

/** Cancel a standing order for good (DeleteKeva) - remembered like a freeze, marked ״deleted״. */
export async function deleteKeva(kevaId: string): Promise<KevaResult> {
  const { data: known } = await createAdminClient().from("nedarim_kevas").select("keva_id").eq("keva_id", kevaId).maybeSingle();
  const r = await nedarimKevaAction("DeleteKeva", kevaId);
  const after = r.ok ? await nedarimKevaInfo(kevaId) : null;
  const ok = after?.ok ? after.status === "3" : r.ok;
  if (ok) await remember(kevaId, "deleted", !!known);
  return { ok, detail: after?.ok ? `${r.detail} · מצב בנדרים: ${KEVA_STATUS_LABEL[after.status] ?? after.status}` : r.detail };
}

async function remember(kevaId: string, source: FreezeSource | "deleted", exists: boolean): Promise<void> {
  const admin = createAdminClient();
  const now = new Date().toISOString();
  try {
    if (exists) {
      await admin.from("nedarim_kevas").update({ frozen_at: now, frozen_source: source, updated_at: now }).eq("keva_id", kevaId);
    } else {
      // A keva the registry never met (older than the 14/9 import) - a bare row, so the freeze is still remembered.
      await admin.from("nedarim_kevas").insert({ keva_id: kevaId, frozen_at: now, frozen_source: source });
    }
  } catch (e) {
    console.error("[keva] remember failed:", kevaId, e);
  }
}

/**
 * One sentence for an alert body - what happened to her standing order.
 * `retries` says whether the nightly job will come back to this keva (it does
 * for a member who cancelled; not for an old card she replaced).
 */
export function kevaFreezeLine(kevaId: string | null, r: KevaResult | null, opts: { retries: boolean }): string {
  if (!kevaId || !r) return "לא מצאנו אצלנו מזהה הוראת קבע - לבדוק בנדרים אם יש הוראה פעילה ולבטל ידנית.";
  if (r.skipped) return r.detail;
  if (r.ok) return `הוראת הקבע ${kevaId} הוקפאה אוטומטית בנדרים (תשובתם: ${r.detail.slice(0, 120)}).`;
  return `ההקפאה האוטומטית של הוראת הקבע ${kevaId} נכשלה (${r.detail.slice(0, 160)})${opts.retries ? " - הקרון הלילי ינסה שוב; עד אז" : " -"} לבטל ידנית בנדרים.`;
}
