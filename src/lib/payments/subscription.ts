import { createAdminClient } from "@/lib/supabase/admin";
import { raiseAlert } from "@/lib/alerts";
import { queueRevokeAll } from "@/lib/drive-shares";
import { buildPlans } from "./plans";
import { getPricingAdmin } from "./pricing";
import { freezeKeva, kevaFreezeLine } from "./keva-freeze";
import { formatDateHe } from "./course-lock-text";
import type { SubscriptionPlan } from "@/types/database";

export interface ActivateInput {
  profileId: string;
  plan: SubscriptionPlan;
  providerPaymentId?: string | null;
  providerSubId?: string | null;
  amountAgorot?: number;
  raw?: unknown;
  /**
   * A standing-order SETUP callback ("הקמת הו\"ק"), not a charge (13/10,
   * תמר גרוסמן: her new keva was recorded as a 39 ₪ payment and opened a
   * month while all three real charges were refused). Opens a short grace
   * only; the charge callback that follows opens the month.
   */
  setupOnly?: boolean;
}

/** Days of access a keva setup opens on its own, until the charge callback. */
export const KEVA_SETUP_GRACE_DAYS = 3;

/**
 * Records a successful payment and (re)activates the member's subscription.
 * Service-role only - called from the payment webhook and the dev simulator.
 * This is the single source of truth for "member becomes active".
 */
export async function activateSubscription(input: ActivateInput) {
  const pricing = await getPricingAdmin();
  const plan = buildPlans(pricing)[input.plan];
  const admin = createAdminClient();

  // A charge for a member who ASKED to cancel is the standing order's mistake, never a
  // renewal (the owner, 30/11: ״זה מעצבן אנשים״ - שפרה איזנשטיין cancelled 25/11, Nedarim
  // charged 29/11, and the old path opened her a month and erased the cancel; 12 members
  // sat like that). Her cancel and her end date stay, the money is recorded for the
  // refund, the keva is frozen again (when the API key exists) and the owner gets the
  // refund alert. ״Asked״ = a live row marked canceled_at, or a row the nightly expiry
  // closed after her own cancel (the cancel alert is the record of her intent).
  if (!input.setupOnly) {
    const { data: pending } = await admin
      .from("subscriptions")
      .select("id, status, canceled_at, current_period_end, started_at")
      .eq("profile_id", input.profileId)
      .not("canceled_at", "is", null)
      .order("current_period_end", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();
    let askedToCancel = !!pending && pending.status === "active";
    if (pending && !askedToCancel && pending.status === "canceled" && pending.current_period_end && new Date(pending.current_period_end).getTime() > Date.now() - 45 * 86_400_000) {
      const { data: intent } = await admin
        .from("admin_alerts")
        .select("id")
        .eq("kind", "subscription_cancel_requested")
        .eq("context->>profileId", input.profileId)
        .gte("last_seen_at", pending.started_at)
        .limit(1)
        .maybeSingle();
      askedToCancel = !!intent;
    }
    if (pending && askedToCancel) {
      const amount = input.amountAgorot ?? plan.amountAgorot;
      await admin.from("payments").insert({
        subscription_id: pending.id,
        profile_id: input.profileId,
        provider_payment_id: input.providerPaymentId ?? null,
        amount_agorot: amount,
        currency: "ILS",
        status: "succeeded",
        paid_at: new Date().toISOString(),
        raw: (input.raw ?? null) as never,
      });
      const kevaId = ((input.raw as Record<string, unknown> | null)?.KevaId as string | undefined) ?? null;
      // The keva evidently just charged - whatever we recorded, it is live: force the call.
      const frozen = kevaId ? await freezeKeva(String(kevaId), "charged_after_cancel", { force: true }) : null;
      const kevaOk = !!frozen?.ok;
      const kevaLine = kevaId ? kevaFreezeLine(String(kevaId), frozen, { retries: true }) : "לא הגיע מזהה הוראת קבע עם החיוב - לבטל ידנית בנדרים.";
      const { data: who } = await admin.from("profiles").select("full_name").eq("id", input.profileId).maybeSingle();
      const nis = new Intl.NumberFormat("he-IL").format(amount / 100);
      const endText = pending.current_period_end ? formatDateHe(pending.current_period_end) : "-";
      await raiseAlert({
        kind: "charged_after_cancel",
        severity: "critical",
        title: `${who?.full_name ?? "חברה"} חויבה אחרי שביטלה - להחזיר ${nis} ₪${kevaOk ? "" : " ולבטל את הוראת הקבע בנדרים"}`,
        body: `ביטלה את החידוש ב-${formatDateHe(pending.canceled_at as string)} והמנוי שלה ${pending.status === "active" ? "פעיל עד" : "הסתיים ב-"} ${endText}. נדרים חייבו ${nis} ₪ (אסמכתא ${input.providerPaymentId ?? "-"}). המנוי נשאר כפי שהיה - החיוב לא פתח תקופה ולא מחק את הביטול. ${kevaLine}`,
        context: { profileId: input.profileId, subscriptionId: pending.id, transactionId: input.providerPaymentId ?? null, kevaId, amountAgorot: amount },
        dedupeKey: `after-cancel:${input.providerPaymentId ?? `${input.profileId}:${Date.now()}`}`,
      });
      return { subscriptionId: pending.id, chargedAfterCancel: true };
    }
  }

  // One activation at a time per member, in ONE database transaction (the
  // locked RPC): Nedarim sends two callbacks for one keva setup a few ms
  // apart, and when both ran here concurrently each saw no row, inserted its
  // own, and then closed "every other live row" - the other one's. תהילה
  // גולדשמידט (26/10) saw "המנוי לא פעיל כרגע" minutes after paying, with two
  // canceled rows; 27 such pairs in the month before. Inside the function the
  // NEWEST row (by period end) wins and is updated - a setup opens a 3-day
  // grace never shorter than a period already paid for, a charge opens the
  // month - and every other live row is closed, so a member holds one live
  // row (אילה שמואלביץ, 19/10: the daily expiry paused her over leftover
  // grace rows). The second callback waits for the first instead of racing it.
  const { data: rpcId, error: rpcErr } = await admin.rpc("activate_subscription_row", {
    p_profile_id: input.profileId,
    p_plan: input.plan,
    p_provider_sub_id: input.providerSubId ?? null,
    p_min_term_months: pricing.minTermMonths,
    p_setup_only: !!input.setupOnly,
    p_grace_days: KEVA_SETUP_GRACE_DAYS,
    p_period_months: plan.periodMonths,
  });
  if (rpcErr) throw new Error(`activate_subscription_row: ${rpcErr.message}`);
  const subscriptionId: string | null = (rpcId as string | null) ?? null;

  // Card replacement (the owner, 1/9): a NEW standing order for a member who
  // already has one means the OLD keva must stop - otherwise both cards keep
  // being charged (טובה זק, 1/9). Since 13/12 the old one is frozen right
  // here (DisableKeva, through the registry); the alert reports it and is red
  // only when Nedarim refused. Runs once per keva - the registry knows every
  // keva whose callback we processed - not again on every monthly charge.
  // Detected BEFORE recording the new payment, off the previous newest one.
  const newKeva = ((input.raw as Record<string, unknown> | null)?.KevaId as string | undefined) ?? null;
  const { data: knownKeva } = newKeva
    ? await admin.from("nedarim_kevas").select("keva_id").eq("keva_id", String(newKeva)).maybeSingle()
    : { data: null };
  if (newKeva && !knownKeva) {
    // EVERY keva id we ever saw for her - raw.KevaId when the webhook carried
    // it, and the digits of "keva-X"/"nedarim-keva-X" provider ids (the
    // imported Nedarim list stores ONLY those - טובה זק's original keva had
    // no raw.KevaId, so the old single-row comparison missed her replacement
    // and both kevas kept charging, 1/9).
    const { data: prevPays } = await admin
      .from("payments")
      .select("provider_payment_id, raw")
      .eq("profile_id", input.profileId)
      .eq("status", "succeeded")
      .order("paid_at", { ascending: false })
      .limit(30);
    const known = new Set<string>();
    for (const pay of prevPays ?? []) {
      const k = (pay.raw as Record<string, unknown> | null)?.KevaId;
      if (k) known.add(String(k));
      const m = /keva-(\d+)$/.exec(pay.provider_payment_id ?? "");
      if (m) known.add(m[1]);
    }
    known.delete(newKeva);
    const oldKeva = known.size > 0 ? [...known].join(", ") : null;
    if (oldKeva) {
      const lines: string[] = [];
      let allOk = true;
      for (const k of known) {
        const r = await freezeKeva(k, "card_replaced");
        if (!r.ok) allOk = false;
        lines.push(kevaFreezeLine(k, r, { retries: false }));
      }
      const { data: who } = await admin
        .from("profiles")
        .select("full_name")
        .eq("id", input.profileId)
        .maybeSingle();
      await raiseAlert({
        kind: "keva_replaced",
        severity: allOk ? "warning" : "critical",
        title: `${who?.full_name ?? "חברה"} החליפה כרטיס אשראי - הקבע הישן ${oldKeva} ${allOk ? "הוקפא אוטומטית" : "לא הוקפא - לבטל בנדרים"}`,
        body: `הוקמה הוראת קבע חדשה (${newKeva}) במקום הישנה (${oldKeva}). ${lines.join(" ")}${allOk ? "" : " אחרת הכרטיס הישן ימשיך להיות מחויב במקביל."}`,
        context: { profileId: input.profileId, oldKeva, newKeva },
        dedupeKey: `keva-replace:${newKeva}`,
      });
    }
  }

  // Keep the Nedarim registry current from the callbacks themselves (the
  // owner, 14/9: "בפעמים הבאות תקבל מהקולבק, לא תצטרך מאקסל") - a keva's
  // FIRST callback marks its start date; later charges only refresh the
  // contact fields. The one-time Excel load seeded the history; from here
  // the registry maintains itself.
  if (newKeva) {
    try {
      const rawRec = input.raw as Record<string, string> | null;
      if (knownKeva) {
        await admin
          .from("nedarim_kevas")
          .update({
            client_name: rawRec?.ClientName || null,
            email: rawRec?.Mail?.toLowerCase() || null,
            amount_agorot: input.amountAgorot ?? null,
            updated_at: new Date().toISOString(),
          })
          .eq("keva_id", String(newKeva));
      } else {
        await admin.from("nedarim_kevas").insert({
          keva_id: String(newKeva),
          client_name: rawRec?.ClientName || null,
          email: rawRec?.Mail?.toLowerCase() || null,
          start_date: new Date().toISOString().slice(0, 10),
          amount_agorot: input.amountAgorot ?? null,
        });
      }
    } catch (e) {
      console.error("[payments] keva registry update failed:", e);
    }
  }

  // Record the payment - a keva setup is recorded for the registry and the
  // card-replacement check, but it is 0 ₪: no money moved yet.
  await admin.from("payments").insert({
    subscription_id: subscriptionId,
    profile_id: input.profileId,
    provider_payment_id: input.providerPaymentId ?? null,
    amount_agorot: input.setupOnly ? 0 : (input.amountAgorot ?? plan.amountAgorot),
    currency: "ILS",
    status: "succeeded",
    paid_at: new Date().toISOString(),
    raw: (input.raw ?? null) as never,
  });

  // Activate the member - and RE-assert the paid tier: a junior who was
  // downgraded to free mid-lifecycle (failed keva, cancel) and then charged
  // successfully again stayed free forever, locked out while paying
  // (אסתי רוזנשטיין, 14/9 - this update used to touch status only).
  // Mentors and team never pay, so only a junior's tier follows her money.
  await admin.from("profiles").update({ status: "active" }).eq("id", input.profileId);
  await admin
    .from("profiles")
    .update({ member_tier: "paid" })
    .eq("id", input.profileId)
    .eq("role", "junior");

  // No Drive work here, by design. Activation only decides what she MAY open;
  // the access itself is created when she opens it (ensureAccess). That also
  // keeps this webhook free of Google round-trips - a timed-out webhook gets
  // retried by the provider, which would duplicate the payment.
  return { subscriptionId, chargedAfterCancel: false };
}

/**
 * Closes only the rows whose period already ended, for a member who still
 * holds a live subscription that runs on (a leftover keva grace beside the
 * real month). Her access is untouched.
 */
/**
 * THE row that represents her membership right now. A member can hold several
 * rows (the duplicate keva-grace pair beside the paid month, a replaced
 * card, an old canceled run): a live one with the furthest end wins; with
 * nothing live, the most recent row of any status (so an ended member sees
 * her ended card, not "אין לך מנוי"). Every single-row read must go through
 * here - `maybeSingle()` on three rows returns NOTHING, which is exactly what
 * חנה הופמן saw on /subscription on 21/10 while fully paid.
 */
export interface CurrentSubscription {
  id: string;
  status: string;
  plan: string;
  current_period_end: string | null;
  canceled_at: string | null;
  provider_sub_id: string | null;
  created_at: string;
}
const SUB_COLUMNS = "id, status, plan, current_period_end, canceled_at, provider_sub_id, created_at";
export async function currentSubscription(profileId: string): Promise<CurrentSubscription | null> {
  const admin = createAdminClient();
  const { data: live } = await admin
    .from("subscriptions")
    .select(SUB_COLUMNS)
    .eq("profile_id", profileId)
    .in("status", ["active", "trialing", "past_due"])
    .order("current_period_end", { ascending: false, nullsFirst: false })
    .limit(1);
  if (live?.[0]) return live[0];
  const { data: latest } = await admin
    .from("subscriptions")
    .select(SUB_COLUMNS)
    .eq("profile_id", profileId)
    .order("current_period_end", { ascending: false, nullsFirst: false })
    .limit(1);
  return latest?.[0] ?? null;
}

export async function cancelEndedSubscriptions(profileId: string, before: Date): Promise<number> {
  const admin = createAdminClient();
  // Technical leftovers (the duplicate keva-grace rows) are closed AND marked
  // as "ended mail already handled": she still has a live month, so the
  // "המנוי הסתיים" mail must never go out for them (חנה הופמן, Efrat Azani,
  // 21/10 - both got it while fully paid up).
  const stamp = new Date().toISOString();
  const { data } = await admin
    .from("subscriptions")
    .update({ status: "canceled", canceled_at: stamp, ended_email_sent_at: stamp })
    .eq("profile_id", profileId)
    .in("status", ["active", "trialing", "past_due"])
    .not("current_period_end", "is", null)
    .lt("current_period_end", before.toISOString())
    .select("id");
  return data?.length ?? 0;
}

/** Marks a subscription canceled/expired and pauses the member's access. */
export async function deactivateSubscription(profileId: string) {
  const admin = createAdminClient();
  // Scoped to live subscriptions so a row that's already canceled (or a
  // freshly renewed one) is never touched by a retry.
  const { error: subErr } = await admin
    .from("subscriptions")
    .update({ status: "canceled", canceled_at: new Date().toISOString() })
    .eq("profile_id", profileId)
    .in("status", ["active", "trialing", "past_due"]);
  if (subErr) {
    // Don't strip her access on a half-failed update - let the next run retry.
    console.error("[subscriptions] cancel failed, skipping revoke:", subErr.message);
    return;
  }
  // Only an active member gets paused - never overwrite a deliberate
  // 'rejected' (or a pending) state set by an admin.
  await admin
    .from("profiles")
    .update({ status: "paused" })
    .eq("id", profileId)
    .eq("status", "active");

  // Leaving the community also ends access to the Drive material.
  try {
    await queueRevokeAll(profileId);
  } catch (e) {
    console.error("[drive] deactivation queue failed:", e);
  }
}

/**
 * Every Nedarim keva id we ever recorded for her - raw.KevaId from live
 * webhooks plus the digits of "keva-X"/"nedarim-keva-X" provider ids from the
 * imported list. Newest payment first, so the first id is the live order.
 */
export async function kevaIdsFor(profileId: string): Promise<string[]> {
  const admin = createAdminClient();
  const { data: pays } = await admin
    .from("payments")
    .select("provider_payment_id, raw")
    .eq("profile_id", profileId)
    .order("paid_at", { ascending: false })
    .limit(50);
  const seen: string[] = [];
  for (const pay of pays ?? []) {
    const k = (pay.raw as Record<string, unknown> | null)?.KevaId;
    if (k && !seen.includes(String(k))) seen.push(String(k));
    const m = /keva-(\d+)/.exec(pay.provider_payment_id ?? "");
    if (m && !seen.includes(m[1])) seen.push(m[1]);
  }
  return seen;
}

/**
 * Did this renewal-off state come from a CHARGE-LIMITED Nedarim keva (the
 * 14/9 sync) rather than her own cancel click? Member-facing copy must never
 * say "ביטלת" for these (נחמה וולפא, 15/9).
 */
export async function renewalOffFromLimitedKeva(sub: {
  canceled_at: string | null;
  provider_sub_id: string | null;
}): Promise<boolean> {
  if (!sub.canceled_at || !sub.provider_sub_id?.startsWith("nedarim-keva-")) return false;
  const kevaId = sub.provider_sub_id.replace("nedarim-keva-", "");
  const { data } = await createAdminClient()
    .from("nedarim_kevas")
    .select("end_date")
    .eq("keva_id", kevaId)
    .maybeSingle();
  return !!data?.end_date;
}
