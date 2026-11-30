import { NextResponse } from "next/server";
import { isProductionEnv } from "@/lib/env";
import { raiseAlert } from "@/lib/alerts";
import { getNedarimConfig, parseNedarimCallback } from "@/lib/payments/nedarim";
import { activateSubscription } from "@/lib/payments/subscription";
import { handleExternalPayment, isKevaSetupCallback, recordChargeFailure, recordRefund } from "@/lib/payments/external";
import { buildPlans } from "@/lib/payments/plans";
import { getPricingAdmin } from "@/lib/payments/pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendResendEmail } from "@/lib/email/resend";
import { isConferenceCallback, recordConferencePayment } from "@/lib/conference";
import type { Json } from "@/types/database";

/**
 * Nedarim Plus server-to-server CallBack - the only path that turns a member
 * into a paying one, so it is treated as hostile input.
 *
 * NOTHING in the iframe payload can authenticate this call: Mosad, ApiValid and
 * the CallBack URL we hand the iframe all travel through the member's own
 * browser. So the caller is authenticated one of two ways, either is enough:
 *
 *   1. WHERE it comes from - Nedarim's own servers (NEDARIM_CALLBACK_IPS, or
 *      the addresses observed in production below). A member's browser cannot
 *      forge a source address on a TCP request that has to reach us.
 *   2. A shared secret she never sees - set NEDARIM_CALLBACK_SECRET and put it
 *      in the CallBack URL configured in the Nedarim ACCOUNT:
 *      https://<site>/api/webhooks/payments?key=<secret>
 *
 * A call that satisfies neither is refused: a free-subscription hole is worse
 * than a payment we have to chase. Refusals are recorded AND emailed to the
 * team, because the failure mode we care about is not noticing.
 */

/**
 * Nedarim's callback addresses, observed in production. Extend via
 * NEDARIM_CALLBACK_IPS rather than editing this - and if a real payment is
 * ever refused as ip_not_allowed, the rejection email carries the address to
 * add.
 */
// Every address a real Nedarim webhook has been SEEN from. They rotate AWS
// servers - an unknown one no longer loses the payment (it lands flagged in
// external_payments); add it here once confirmed to restore auto-activation.
const KNOWN_NEDARIM_IPS = ["18.194.219.73", "18.196.146.117"];

/** Best-effort diagnostic. Keeps the last call AND the last rejection. */
async function logEvent(value: Record<string, unknown>) {
  try {
    const admin = createAdminClient();
    const rows = [{ key: "last_webhook", value: value as unknown as Json }];
    // Rejections are the interesting ones - a successful call would otherwise
    // immediately overwrite the evidence of an attempt.
    if (!String(value.outcome ?? "").startsWith("activated")) {
      rows.push({ key: "last_webhook_rejected", value: value as unknown as Json });
    }
    await admin.from("app_settings").upsert(rows, { onConflict: "key" });
  } catch (e) {
    console.log("[webhook/payments] diagnostic write failed", String(e));
  }
}

/**
 * Tell the team a payment callback was refused. A refusal means someone may
 * have paid without getting access - the one failure that must never sit
 * quietly in a log. Throttled to once an hour so a hostile caller can't turn
 * this into a mail flood.
 */
async function alertAdmins(record: Record<string, unknown>) {
  try {
    const admin = createAdminClient();
    const { data: last } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "last_webhook_alert_at")
      .maybeSingle();
    const lastAt = typeof last?.value === "string" ? Date.parse(last.value) : 0;
    if (Number.isFinite(lastAt) && Date.now() - lastAt < 60 * 60 * 1000) return;
    await admin
      .from("app_settings")
      .upsert(
        { key: "last_webhook_alert_at", value: new Date().toISOString() as unknown as Json },
        { onConflict: "key" }
      );

    const p = (record.params ?? {}) as Record<string, string>;
    const html = `
      <div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.7">
        <h2 style="color:#C81E66">שיחת תשלום נדחתה - ייתכן שמישהי שילמה ולא קיבלה גישה</h2>
        <p><b>סיבה:</b> ${record.outcome}</p>
        <p><b>כתובת השולח:</b> ${record.ip || "לא ידועה"}</p>
        <p><b>שם:</b> ${p.ClientName ?? "-"} · <b>מייל:</b> ${p.Mail ?? "-"} ·
           <b>סכום:</b> ${p.Amount ?? "-"} ₪ · <b>אישור נדרים:</b> ${p.ID ?? "-"}</p>
        <p>אם זו קריאה אמיתית מנדרים - צריך להוסיף את הכתובת שלמעלה ל־NEDARIM_CALLBACK_IPS
           (או להגדיר NEDARIM_CALLBACK_SECRET בכתובת ה־CallBack בחשבון נדרים), ואז להפעיל
           את המנוי ידנית.</p>
      </div>`;
    const { data: admins } = await admin.from("profiles").select("id").eq("role", "admin");
    const { data: emailRows } = (admins ?? []).length
      ? await admin.rpc("member_emails", { p_ids: (admins ?? []).map((a) => a.id) })
      : { data: [] };
    for (const r of (emailRows ?? []) as { id: string; email: string | null }[]) {
      if (!r.email) continue;
      await sendResendEmail({ to: r.email, subject: "⚠️ תשלום נדחה בשער התשלומים", html });
    }
  } catch (e) {
    console.error("[webhook/payments] alert failed", String(e));
  }
}

function constantEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * The caller's address. x-real-ip is preferred because our host sets it from
 * the actual connection; x-forwarded-for is only a fallback for other
 * environments. Both are ultimately headers, which is why the address is one
 * of two accepted proofs and NEDARIM_CALLBACK_SECRET is the stronger one.
 */
function callerIp(req: Request): string {
  const real = req.headers.get("x-real-ip");
  if (real?.trim()) return real.trim();
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
}

async function handleCallback(req: Request) {
  const cfg = getNedarimConfig();
  const url = new URL(req.url);
  const params: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    params[key] = value;
  });

  const contentType = req.headers.get("content-type") ?? "";
  try {
    if (contentType.includes("application/json")) {
      Object.assign(params, await req.json());
    } else {
      const form = await req.formData();
      for (const [k, v] of form.entries()) params[k] = String(v);
    }
  } catch {
    // no/unsupported body - the query string may still carry the call
  }

  // The secret never belongs in the diagnostic record.
  const providedKey = params.key ?? req.headers.get("x-callback-key") ?? "";
  delete params.key;

  const record: Record<string, unknown> = {
    at: new Date().toISOString(),
    method: req.method,
    ip: callerIp(req),
    contentType,
    params,
  };
  const reject = async (outcome: string, status: number, error: string) => {
    record.outcome = outcome;
    console.warn("[webhook/payments] rejected:", outcome, record);
    await logEvent(record);
    // "ignored_incomplete" from an UNAUTHENTICATED caller is internet noise.
    // The same payload from Nedarim itself is a different animal: most likely
    // a renewal callback that arrived without Param1/Param2 - a member whose
    // card was charged while nothing was recorded, who will be silently paused
    // 33 days later. That one wakes someone. Duplicates never do.
    const authedIncomplete = outcome === "ignored_incomplete" && !!record.authedBy;
    if ((outcome !== "ignored_incomplete" && outcome !== "duplicate_ignored") || authedIncomplete) {
      // The alerts center is the permanent record (no throttle - dedupe
      // collapses repeats); email stays as a secondary ping, hourly-throttled.
      const p = params as Record<string, string | undefined>;
      // Written for the admin who reads it, not for the developer who debugs
      // it (Shira): plain Hebrew, no IP addresses, no empty placeholder values.
      // The technical record still travels in `context` for whoever digs.
      const OUTCOME_HE: Record<string, string> = {
        not_configured: "המערכת קיבלה דיווח תשלום לפני שהוגדרו פרטי נדרים.",
        unrecognized_mosad: "הדיווח נשא מספר מוסד שאינו שלנו - כנראה ניסיון זדוני או טעות של גורם אחר. לא נקלט כסף.",
        missing_transaction_id: "הדיווח הגיע בלי מספר אסמכתא, אז אי אפשר לרשום אותו. אם מישהי שילמה עכשיו - כדאי להצליב מול קונסולת נדרים.",
        external_payment_failed: "תשלום שנעשה מחוץ לאתר לא הצליח להישמר אצלנו. שווה לבדוק במסך התשלומים אם הוא מופיע, ואם לא - להצליב מול קונסולת נדרים.",
        non_positive_amount: "הדיווח הגיע בלי סכום, אז לא נרשם. אם מישהי שילמה עכשיו - כדאי להצליב מול קונסולת נדרים.",
        unknown_member: "התשלום מפנה לחברה שלא קיימת אצלנו - ייתכן חשבון שנמחק. הכסף נגבה בנדרים אבל לא הופעל מנוי.",
      };
      const details = [
        p.ID ? `אסמכתא: ${p.ID}` : null,
        p.Amount ? `סכום: ${p.Amount} ₪` : null,
      ].filter(Boolean).join(" · ");
      await raiseAlert({
        kind: authedIncomplete ? "payment_renewal_incomplete" : "payment_rejected",
        severity: authedIncomplete || record.authedBy ? "critical" : "warning",
        title: authedIncomplete
          ? "חיוב מנדרים הגיע בלי זיהוי חברה - ייתכן חידוש שלא נרשם"
          : "דיווח תשלום מנדרים לא נקלט",
        body: authedIncomplete
          ? `נדרים שלחו דיווח מאומת בלי לציין איזו חברה שילמה. אם זה חיוב חוזר של הוראת קבע - הכרטיס חויב ואצלנו לא נרשם דבר.${details ? " " + details + "." : ""}`
          : `${OUTCOME_HE[outcome] ?? "הדיווח לא תאם את מה שהמערכת מצפה לו ולכן לא נרשם."}${details ? " " + details + "." : ""}`,
        context: record,
        dedupeKey: `webhook:${outcome}:${p.ID ?? String(record.ip ?? "")}`,
      });
      await alertAdmins(record);
    }
    return NextResponse.json({ error }, { status });
  };

  if (!cfg) return reject("not_configured", 503, "payments not configured");

  // Nedarim POSTs {"Status":"Error","Message":"..."} when a charge fails -
  // sometimes bare (no mosad, 1/9: "כרטיס זה חסום לסליקה"), sometimes the
  // full keva-refusal shape carrying MosadNumber, KevaId, name and email
  // (31/8: איילת טרבלסי, "סירוב - מסגרת מלאה או תוקף שגוי"). Answering 401
  // made Nedarim email the owner a developer-report and left the refusal
  // undocumented. Accept both shapes BEFORE authentication - a failure report
  // activates nobody, it only writes the refusal down; a wrong mosad number
  // still falls through to the normal rejection path.
  if (params.Status === "Error" && params.Message) {
    const mosadHere = params.MosadNumber ?? params.Mosad ?? "";
    if (!mosadHere || mosadHere === cfg.mosadId) {
      try {
        record.outcome = await recordChargeFailure(params);
      } catch (e) {
        record.outcome = "charge_failure_error";
        record.error = String(e);
        // The permanent record must survive a storage hiccup - fall back to
        // the anonymous alert rather than dropping the report.
        await raiseAlert({
          kind: "payment_provider_error",
          severity: "warning",
          title: "נדרים דיווחו על תשלום שנכשל",
          body: `מישהי ניסתה לשלם והסליקה נכשלה אצל נדרים: "${String(params.Message).slice(0, 200)}".`,
          context: record,
          dedupeKey: `provider-error:${String(params.Message).slice(0, 60)}`,
        });
      }
      await logEvent(record);
      return NextResponse.json({ ok: true, noted: "charge_failure" });
    }
  }

  // 1. Authenticate: the right address, or the shared secret. Either suffices.
  const allowlist = [
    ...KNOWN_NEDARIM_IPS,
    ...(process.env.NEDARIM_CALLBACK_IPS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
  ];
  const fromNedarim = allowlist.includes(callerIp(req));

  const secret = process.env.NEDARIM_CALLBACK_SECRET ?? "";
  const secretOk = !!secret && !!providedKey && constantEquals(providedKey, secret);

  if (!fromNedarim && !secretOk) {
    // Nedarim rotates its webhook servers (18.194.219.73 one day,
    // 18.196.146.117 the next) - an unknown IP is more often THEM than an
    // attacker, and a real payment must never be dropped on the floor. So:
    // a payload that carries OUR mosad number and a transaction id is stored
    // as an external payment flagged needs_review - it activates nobody
    // until the admin confirms it against the Nedarim console. Everything
    // else is still rejected outright.
    const mosadHere = params.MosadNumber ?? params.Mosad ?? "";
    const cbHere = parseNedarimCallback(params);
    if (mosadHere && mosadHere === cfg.mosadId && cbHere.ok && cbHere.transactionId) {
      // A conference charge (Hightecourse 2026, 17/11) from an address we do not
      // know: the order only moves to "לאימות" - the admin confirms it by hand.
      if (isConferenceCallback(params)) {
        try {
          record.outcome = await recordConferencePayment(params, { transactionId: cbHere.transactionId, amountAgorot: cbHere.amountAgorot }, { verified: false });
        } catch (e) {
          record.outcome = "conference_error";
          record.error = String(e);
        }
        await logEvent(record);
        return NextResponse.json({ ok: true, conference: true, outcome: record.outcome });
      }
      try {
        record.outcome = await handleExternalPayment(
          params,
          {
            transactionId: cbHere.transactionId,
            plan: cbHere.plan,
            amountAgorot: cbHere.amountAgorot,
          },
          { needsReview: true, callerIp: callerIp(req) }
        );
      } catch (e) {
        record.outcome = "external_unverified_failed";
        record.error = String(e);
      }
      await logEvent(record);
      return NextResponse.json({ ok: true, outcome: record.outcome });
    }
    // Plain internet noise - no auth, no key, not even our mosad number.
    // A public endpoint gets probed constantly; giving every scanner hit 5-7
    // DB writes (logEvent + alert + admin email) turns noise into load on the
    // same database the members use. A quiet 401 is all it earns.
    if (!providedKey && !mosadHere) {
      console.warn("[webhook/payments] scanner noise ignored:", callerIp(req));
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    return reject(
      providedKey ? "bad_secret" : "unauthenticated_caller",
      401,
      "unauthorized"
    );
  }
  record.authedBy = secretOk ? "secret" : "ip";

  // 2. The Mosad number is required - never "checked only when present".
  const mosad = params.MosadNumber ?? params.Mosad ?? "";
  if (!mosad || mosad !== cfg.mosadId) {
    return reject("unrecognized_mosad", 401, "unrecognized mosad");
  }

  const cb = parseNedarimCallback(params);
  record.parsed = cb as unknown as Record<string, unknown>;

  if (!cb.ok) {
    return reject("ignored_incomplete", 200, "ignored");
  }
  if (!cb.transactionId) {
    return reject("missing_transaction_id", 400, "missing transaction id");
  }
  // A conference registration's charge (Hightecourse 2026, 17/11): Param2
  // names the event and Param1 the order - never membership money. It marks
  // the order paid, writes the sheet, mails her and the team.
  if (isConferenceCallback(params)) {
    try {
      record.outcome = await recordConferencePayment(params, { transactionId: cb.transactionId, amountAgorot: cb.amountAgorot }, { verified: true });
    } catch (e) {
      record.outcome = "conference_error";
      record.error = String(e);
    }
    await logEvent(record);
    return NextResponse.json({ ok: record.outcome !== "conference_error", conference: true, outcome: record.outcome });
  }
  // A successful, authenticated payment with no Param1 - money taken OUTSIDE
  // the app (a direct Nedarim link, a manual charge). Match it to a member by
  // email and activate, or remember it so her future signup claims it - the
  // owner's "צריך לזהות ולשמור כדי שאם היא תיכנס נדע שהיא שילמה".
  if (!cb.profileId || !cb.plan) {
    try {
      record.outcome = await handleExternalPayment(params, {
        transactionId: cb.transactionId,
        plan: cb.plan,
        amountAgorot: cb.amountAgorot,
      });
      await logEvent(record);
      return NextResponse.json({ ok: true, external: true });
    } catch (e) {
      record.externalError = String(e);
      return reject("external_payment_failed", 500, "external payment handling failed");
    }
  }

  // 3. The amount is recorded as charged, and flagged when it doesn't match
  // today's price - a standing order keeps charging the price it was created
  // at, so a mismatch usually means the price changed, not fraud. The caller
  // is already authenticated; refusing here would silently stop renewals.
  const plans = buildPlans(await getPricingAdmin());
  const expected = plans[cb.plan].amountAgorot;
  if (cb.amountAgorot !== expected) {
    record.expectedAmountAgorot = expected;
    record.amountMismatch = true;
    console.warn(
      `[webhook/payments] amount ${cb.amountAgorot} != plan ${expected} for ${cb.plan}`
    );
  }
  // A refund that still carries Param1 (12/10): record it on her row and
  // raise the alert - never extend, never reject as "missing amount".
  if (cb.amountAgorot !== null && cb.amountAgorot < 0) {
    record.outcome = await recordRefund(params, { transactionId: cb.transactionId, amountAgorot: cb.amountAgorot }, cb.profileId);
    await logEvent(record);
    return NextResponse.json({ ok: true, refund: true, outcome: record.outcome });
  }
  if (!cb.amountAgorot || cb.amountAgorot <= 0) {
    return reject("non_positive_amount", 400, "amount missing");
  }

  const admin = createAdminClient();

  // 5. Idempotency - a replayed callback must not extend anything.
  const { data: seen } = await admin
    .from("payments")
    .select("id")
    .eq("provider_payment_id", cb.transactionId)
    .maybeSingle();
  if (seen) {
    record.outcome = "duplicate_ignored";
    await logEvent(record);
    return NextResponse.json({ ok: true, handled: false });
  }

  // 6. The member must actually exist.
  const { data: member } = await admin
    .from("profiles")
    .select("id")
    .eq("id", cb.profileId)
    .maybeSingle();
  if (!member) {
    // One Nedarim account serves both environments, and the account-level
    // CallBack can point at only one URL - production. A payment made on
    // STAGING therefore lands here carrying a Param1 production has never
    // heard of. Before crying "unknown member", hand the call to staging
    // once - it will recognize its own member and activate her there.
    const fwdUrl = process.env.STAGING_WEBHOOK_URL;
    const fwdKey = process.env.STAGING_FORWARD_KEY;
    if (isProductionEnv() && fwdUrl && fwdKey) {
      try {
        const res = await fetch(`${fwdUrl}?key=${encodeURIComponent(fwdKey)}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(params),
        });
        const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
        if (res.ok && data?.ok) {
          record.outcome = "forwarded_to_staging";
          await logEvent(record);
          return NextResponse.json({ ok: true, forwarded: true });
        }
        record.stagingForward = { status: res.status, body: data };
      } catch (e) {
        record.stagingForward = { error: String(e) };
      }
    }
    return reject("unknown_member", 400, "unknown member");
  }

  try {
    const setupOnly = isKevaSetupCallback(params);
    const act = await activateSubscription({
      profileId: cb.profileId,
      plan: cb.plan,
      providerPaymentId: cb.transactionId,
      amountAgorot: cb.amountAgorot ?? undefined,
      raw: params,
      setupOnly,
    });
    record.outcome = act.chargedAfterCancel ? "charged_after_cancel" : setupOnly ? "activated_setup_grace" : "activated";
    console.log("[webhook/payments] activated member", cb.profileId);
  } catch (e) {
    record.outcome = `activate_error: ${String(e)}`;
    console.error("[webhook/payments] activation error", String(e));
  }

  await logEvent(record);
  // ״charged_after_cancel״ is handled money too (recorded, alerted) - Nedarim gets an ok, not a retry.
  return NextResponse.json({ ok: record.outcome === "activated" || record.outcome === "activated_setup_grace" || record.outcome === "charged_after_cancel", outcome: record.outcome });
}

// Nedarim's docs don't commit to a method, and their portal-only documentation
// can't be checked from here. A POST-only route answered GET with a bare 405 -
// a callback delivered that way would vanish with no diagnostic row and no
// alert, which is exactly the silent failure this route exists to prevent.
// Both methods run the same authentication; the parser already reads the query
// string, and body parsing quietly no-ops when there is none.
export { handleCallback as GET, handleCallback as POST };
