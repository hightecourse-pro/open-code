import { NextResponse } from "next/server";
import { raiseAlert } from "@/lib/alerts";
import { appEnv, isProductionEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { cancelEndedSubscriptions, deactivateSubscription, kevaIdsFor } from "@/lib/payments/subscription";
import { freezeKeva, kevaStates } from "@/lib/payments/keva-freeze";
import { sendResendEmail } from "@/lib/email/resend";
import { subscriptionEndedEmail, subscriptionEndingSoonEmail, subscriptionLapsedAfterFailedChargeEmail } from "@/lib/email/templates";
import { backToEligible, hebDateLine, isEmailDay, shiftDay, ymdIL } from "@/lib/il-calendar";
import { processShareQueue } from "@/lib/drive-shares";

/**
 * Daily maintenance (multiple jobs in one endpoint because the Hobby plan
 * allows only once-a-day crons). The subscription lifecycle (the owner, 10/9):
 *
 *   1. Two days BEFORE a non-renewing subscription ends - a reminder email.
 *      A send-day that lands on Shabbat/chag moves EARLIER; the copy carries
 *      the explicit end date, so moved wording stays true.
 *   2. The day AFTER the period ends - access is blocked ("הסתיים ב-14,
 *      ב-15 הכל חסום") - but ONLY for a subscription she ended herself
 *      (canceled_at). A renewing one whose keva charge has not landed yet
 *      stays live (the owner, 2/12, after רחל שולזינגר sat ״מושהה״ for 16
 *      hours while her charge was on its way: ״צריך שלא יהיה תקופה מושהית
 *      אם לא ביטלה דרך המערכת״); from the fourth day without a charge the
 *      team gets an alert instead, and pauses by hand if she really stopped.
 *   2c. A standing order still live after a cancel - the cancel's own freeze
 *      failed - is frozen tonight (the owner, 13/12), a few per run.
 *   3. The "המנוי הסתיים" email - on the first email-eligible day after the
 *      block (never on Shabbat/chag).
 *
 * Plus the Drive share queue and attachment hygiene.
 * Scheduled daily in vercel.json; also callable with ?secret=CRON_SECRET.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A renewing subscription whose period ended this many days ago without a charge is flagged to the team. */
const UNPAID_ALERT_DAYS = 3;
/** Standing orders frozen per night, how many cancelled members are looked at, and how many failed nights end the retries. */
const KEVA_RETRY_PER_RUN = 10;
const KEVA_RETRY_SCAN = 40;
const KEVA_RETRY_MAX_FAILS = 3;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = request.headers.get("authorization");
  if (auth === `Bearer ${secret}`) return true;
  return new URL(request.url).searchParams.get("secret") === secret;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  // The schedule ships in vercel.json, so a staging deployment gets it too.
  // Staging runs ONLY when an EMAIL_ALLOWLIST is set: every recipient is
  // gated by emailGate (real members' addresses stay unreachable), and this
  // run also drains the Drive share queue - skipping it left staging course
  // shares stuck on pending for days.
  if (!isProductionEnv() && !process.env.EMAIL_ALLOWLIST) {
    return NextResponse.json({ skipped: "not_production", env: appEnv() });
  }
  const dryRun = new URL(request.url).searchParams.get("dry") === "1";

  const admin = createAdminClient();
  const now = new Date();
  const todayIL = ymdIL(now);
  const emailDay = isEmailDay(todayIL);

  // ---------------------------------------------------------------- expire
  // Blocked from the day AFTER the period's calendar day (Israel time) - for
  // a subscription SHE ended (canceled_at). A renewing one is never paused by
  // this job (the owner, 2/12); past UNPAID_ALERT_DAYS it becomes an alert.
  const { data: endedRows, error } = await admin
    .from("subscriptions")
    .select("id, profile_id, current_period_end, canceled_at")
    // Every live state, not just 'active' - a stale 'trialing' or 'past_due'
    // row would otherwise keep access forever.
    .in("status", ["active", "trialing", "past_due"])
    .not("current_period_end", "is", null)
    .lt("current_period_end", now.toISOString())
    .order("current_period_end", { ascending: true })
    .limit(50);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const endedBefore = (endedRows ?? []).filter(
    (s) => ymdIL(new Date(s.current_period_end as string)) < todayIL
  );
  const toExpire = endedBefore.filter((s) => !!s.canceled_at);
  const unpaid = endedBefore.filter(
    (s) => !s.canceled_at && shiftDay(ymdIL(new Date(s.current_period_end as string)), UNPAID_ALERT_DAYS) < todayIL
  );
  const endedIds = [...new Set([...toExpire, ...unpaid].map((s) => s.profile_id))];

  // A member whose ended row sits beside a live one that still runs (a
  // leftover 3-day keva grace next to the real month she paid for - אילה
  // שמואלביץ, 19/10) is NOT expiring: the ended row is closed, she is left
  // alone. Only a member with nothing live left is paused.
  const { data: coverRows } = endedIds.length
    ? await admin
        .from("subscriptions")
        .select("profile_id")
        .in("profile_id", endedIds)
        .in("status", ["active", "trialing", "past_due"])
        .not("current_period_end", "is", null)
        .gte("current_period_end", now.toISOString())
    : { data: [] as { profile_id: string }[] };
  const stillCovered = new Set((coverRows ?? []).map((s) => s.profile_id));
  let leftoverRowsClosed = 0;
  if (!dryRun) {
    for (const profileId of stillCovered) {
      try {
        leftoverRowsClosed += await cancelEndedSubscriptions(profileId, now);
      } catch (e) {
        console.error("[subscriptions] leftover close failed:", profileId, e);
      }
    }
  }
  const ids = [...new Set(toExpire.map((s) => s.profile_id))].filter((id) => !stillCovered.has(id));
  const canceledAtOf = new Map(toExpire.map((s) => [s.profile_id, s.canceled_at as string]));
  const unpaidRows = unpaid.filter((s) => !stillCovered.has(s.profile_id));

  // -------------------------------------------- reminders (2 days ahead)
  // Only subscriptions that are actually ENDING get one: renewal turned off
  // (canceled_at set while still active - cancelRenewal's marker), or already
  // failing payment. An auto-renewing member's period just rolls.
  const { data: endingSoon } = await admin
    .from("subscriptions")
    .select("id, profile_id, current_period_end, status, canceled_at, ending_reminder_sent_at")
    .in("status", ["active", "trialing", "past_due"])
    .is("ending_reminder_sent_at", null)
    .not("current_period_end", "is", null)
    .gt("current_period_end", now.toISOString())
    .lt("current_period_end", new Date(now.getTime() + 8 * 24 * 3600 * 1000).toISOString())
    .or("canceled_at.not.is.null,status.eq.past_due");
  const reminderDue = (endingSoon ?? []).filter((s) => {
    const endDay = ymdIL(new Date(s.current_period_end as string));
    // Ideal = two days before the end; Shabbat/chag moves it earlier.
    const sendDay = backToEligible(shiftDay(endDay, -2));
    return todayIL >= sendDay;
  });

  // ---------------------------- ended emails (first eligible day after)
  const { data: endedUnmailedRaw } = await admin
    .from("subscriptions")
    .select("id, profile_id, canceled_at")
    .eq("status", "canceled")
    .is("ended_email_sent_at", null)
    .not("canceled_at", "is", null)
    .gt("canceled_at", new Date(now.getTime() - 30 * 24 * 3600 * 1000).toISOString())
    .limit(50);
  // A canceled row of a member who STILL has a live subscription (a leftover
  // keva-grace row, a replaced row) is not an ended membership - no mail. The
  // row is stamped so it never comes up again (21/10: חנה הופמן and Efrat
  // Azani got "המנוי הסתיים" the morning after their grace rows closed,
  // while their paid month was running).
  const unmailedIds = [...new Set((endedUnmailedRaw ?? []).map((s) => s.profile_id))];
  const { data: unmailedCover } = unmailedIds.length
    ? await admin
        .from("subscriptions")
        .select("profile_id")
        .in("profile_id", unmailedIds)
        .in("status", ["active", "trialing", "past_due"])
        .not("current_period_end", "is", null)
        .gte("current_period_end", now.toISOString())
    : { data: [] as { profile_id: string }[] };
  const coveredNow = new Set((unmailedCover ?? []).map((s) => s.profile_id));
  const suppressedRows = (endedUnmailedRaw ?? []).filter((s) => coveredNow.has(s.profile_id));
  const endedUnmailed = (endedUnmailedRaw ?? []).filter((s) => !coveredNow.has(s.profile_id));
  let endedMailsSuppressed = 0;
  if (!dryRun && suppressedRows.length) {
    const { data: stamped } = await admin
      .from("subscriptions")
      .update({ ended_email_sent_at: now.toISOString() })
      .in("id", suppressedRows.map((s) => s.id))
      .select("id");
    endedMailsSuppressed = stamped?.length ?? 0;
  }

  // Which of the ended ones lapsed because the KEVA CHARGE WAS REFUSED (the
  // owner, 12/10, after זהבה הררי): refused charges in the last two weeks.
  // Those get the honest mail - the standing order is still live in Nedarim
  // and a successful retry revives the subscription - instead of "הסתיים".
  const endedCandidates = [...new Set([...ids, ...(endedUnmailed ?? []).map((s) => s.profile_id)])];
  const failedRecently = new Set<string>();
  if (endedCandidates.length) {
    const { data: failedRows } = await admin
      .from("payments")
      .select("profile_id")
      .in("profile_id", endedCandidates)
      .eq("status", "failed")
      .gt("created_at", new Date(now.getTime() - 14 * 24 * 3600 * 1000).toISOString());
    for (const r of failedRows ?? []) if (r.profile_id) failedRecently.add(r.profile_id);
  }
  const endedMailFor = (profileId: string) => {
    const first = whoOf.get(profileId)?.first_name ?? undefined;
    return failedRecently.has(profileId) ? subscriptionLapsedAfterFailedChargeEmail(first) : subscriptionEndedEmail(first);
  };

  // ------------------------------ standing orders left live after a cancel
  // (the owner, 13/12: ״כל התהליך של ביטול המנוי לא אוטומטי״): a member who
  // cancelled - herself (a live row marked canceled_at) or by the team (a
  // canceled row of the last 60 days) - and holds no renewing row, whose
  // newest keva the app never froze: the cancel's own DisableKeva failed (no
  // API key yet, Nedarim down). Tonight tries again, a few per run. A keva
  // Nedarim itself limited (end_date - the 14/9 sync; she never cancelled) is
  // never touched. Live pending cancels first - they charge soonest.
  const kevaRetry: { profileId: string; kevaId: string }[] = [];
  try {
    const [{ data: pendingRows }, { data: endedRecently }] = await Promise.all([
      admin
        .from("subscriptions")
        .select("profile_id")
        .in("status", ["active", "trialing", "past_due"])
        .not("canceled_at", "is", null)
        .order("canceled_at", { ascending: false })
        .limit(200),
      admin
        .from("subscriptions")
        .select("profile_id")
        .eq("status", "canceled")
        .gt("canceled_at", new Date(now.getTime() - 60 * 86_400_000).toISOString())
        .order("canceled_at", { ascending: false })
        .limit(200),
    ]);
    const cancelledIds = [...new Set([...(pendingRows ?? []), ...(endedRecently ?? [])].map((s) => s.profile_id))];
    const { data: renewingRows } = cancelledIds.length
      ? await admin
          .from("subscriptions")
          .select("profile_id")
          .in("profile_id", cancelledIds)
          .in("status", ["active", "trialing", "past_due"])
          .is("canceled_at", null)
      : { data: [] as { profile_id: string }[] };
    const renewing = new Set((renewingRows ?? []).map((s) => s.profile_id));
    for (const profileId of cancelledIds.filter((id) => !renewing.has(id)).slice(0, KEVA_RETRY_SCAN)) {
      if (kevaRetry.length >= KEVA_RETRY_PER_RUN) break;
      const [kevaId] = await kevaIdsFor(profileId);
      if (!kevaId) continue;
      const [state] = await kevaStates([kevaId]);
      if (state.frozenAt || state.endDate) continue;
      kevaRetry.push({ profileId, kevaId });
    }
  } catch (e) {
    console.error("[subscriptions] keva retry scan failed:", e);
  }
  // Production only (staging shares the real Nedarim account), and only once the API key exists.
  const kevaRetryNote = !isProductionEnv() ? "not_production" : !process.env.NEDARIM_API_PASSWORD ? "no_api_key" : "on";

  if (dryRun) {
    const preview = new URL(request.url).searchParams.get("preview") === "1";
    return NextResponse.json({
      dryRun: true,
      todayIL,
      emailDay,
      expiring: ids.length,
      unpaid: unpaidRows.length,
      kevaRetryCandidates: kevaRetry.length,
      kevaRetry: kevaRetryNote,
      stillCovered: [...stillCovered],
      remindersDue: reminderDue.length,
      endedEmailsDue: (endedUnmailed ?? []).length,
      endedEmailsSuppressed: suppressedRows.length,
      lapsedAfterFailedCharge: [...failedRecently],
      ...(preview ? { lapsedPreview: subscriptionLapsedAfterFailedChargeEmail("דוגמה") } : {}),
    });
  }

  // Names and emails for everyone this run touches, in two set-based calls.
  const everyone = [
    ...new Set([
      ...ids,
      ...unpaidRows.map((s) => s.profile_id),
      ...reminderDue.map((s) => s.profile_id),
      ...(endedUnmailed ?? []).map((s) => s.profile_id),
    ]),
  ];
  const [{ data: whoRows }, { data: emailRows }] = everyone.length
    ? await Promise.all([
        admin.from("profiles").select("id, full_name, first_name").in("id", everyone),
        admin.rpc("member_emails", { p_ids: everyone }),
      ])
    : [{ data: [] }, { data: [] }];
  const whoOf = new Map((whoRows ?? []).map((p) => [p.id, p]));
  const emailOf = new Map(
    ((emailRows ?? []) as { id: string; email: string | null }[]).map((r) => [r.id, r.email])
  );

  // 1. reminders - email-eligible days only
  let remindersSent = 0;
  if (emailDay) {
    for (const s of reminderDue) {
      try {
        const email = emailOf.get(s.profile_id);
        if (!email) continue;
        const endDay = ymdIL(new Date(s.current_period_end as string));
        const mail = subscriptionEndingSoonEmail(
          whoOf.get(s.profile_id)?.first_name ?? undefined,
          hebDateLine(endDay)
        );
        const sent = await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
        if (sent.ok) {
          await admin
            .from("subscriptions")
            .update({ ending_reminder_sent_at: now.toISOString() })
            .eq("id", s.id);
          remindersSent++;
        }
      } catch (e) {
        console.error("[subscriptions] reminder failed:", s.profile_id, e);
      }
    }
  }

  // 2. expire - every day, Shabbat included (an automatic gate, not mail)
  let expiredCount = 0;
  for (const profileId of ids) {
    try {
      await deactivateSubscription(profileId);
      expiredCount++;
      // She ended it herself and the period ran out - the row the team sees.
      const who = whoOf.get(profileId);
      const canceledDay = canceledAtOf.get(profileId);
      await raiseAlert({
        kind: "subscription_expired",
        severity: "info",
        title: `המנוי של ${who?.full_name ?? profileId} הסתיים לפי הביטול שלה - הועברה להשהיה`,
        body: `ביטלה את החידוש ב-${canceledDay ? hebDateLine(ymdIL(new Date(canceledDay))) : "-"}. חזרה - ״חידוש המנוי״ בדף המנוי שלה או תשלום חדש.`,
        context: { profileId },
        dedupeKey: `sub-expired:${profileId}`,
      });
    } catch (e) {
      console.error("[subscriptions] expire failed:", profileId, e);
    }
  }

  // 2b. renewing subscriptions whose charge is late - an alert, never a pause
  // (the owner, 2/12). One row per period; the same key bumps the count daily.
  let unpaidAlerts = 0;
  for (const s of unpaidRows) {
    try {
      const endDay = ymdIL(new Date(s.current_period_end as string));
      const days = Math.floor((now.getTime() - new Date(s.current_period_end as string).getTime()) / 86_400_000);
      const who = whoOf.get(s.profile_id);
      await raiseAlert({
        kind: "subscription_unpaid",
        severity: days >= 14 ? "critical" : "warning",
        title: `לא הגיע חיוב ל${who?.full_name ?? s.profile_id} - התקופה נגמרה ב-${hebDateLine(endDay)} (לפני ${days} ימים), המנוי נשאר פעיל`,
        body: "לפי הכלל (2.12): מי שלא ביטלה דרך המערכת לא מושהית אוטומטית. לבדוק בנדרים אם הוראת הקבע חיה ומתי החיוב הבא; אם היא באמת הפסיקה לשלם - להשהות ידנית בתיק החברה.",
        context: { profileId: s.profile_id, subscriptionId: s.id, periodEnd: s.current_period_end },
        dedupeKey: `sub-unpaid:${s.id}:${endDay}`,
      });
      unpaidAlerts++;
    } catch (e) {
      console.error("[subscriptions] unpaid alert failed:", s.profile_id, e);
    }
  }

  // 2c. freeze the standing orders found above. Three failed nights are
  // enough: the alert stands, the knocking stops; a later success marks the
  // failure alert read.
  let kevaFrozenLate = 0;
  let kevaFreezeFailed = 0;
  if (kevaRetryNote === "on") {
    for (const { profileId, kevaId } of kevaRetry) {
      try {
        const failKey = `keva-freeze-failed:${kevaId}`;
        const { data: prior } = await admin.from("admin_alerts").select("count").eq("dedupe_key", failKey).maybeSingle();
        const fails = prior?.count ?? 0;
        if (fails >= KEVA_RETRY_MAX_FAILS) continue;
        const r = await freezeKeva(kevaId, "retry");
        const { data: who } = await admin.from("profiles").select("full_name").eq("id", profileId).maybeSingle();
        const name = who?.full_name ?? "חברה";
        if (r.ok) {
          kevaFrozenLate++;
          if (fails > 0) await admin.from("admin_alerts").update({ read_at: now.toISOString() }).eq("dedupe_key", failKey);
          await raiseAlert({
            kind: "keva_frozen_late",
            severity: "info",
            title: `הוראת הקבע ${kevaId} של ${name} הוקפאה בנדרים בניסיון חוזר`,
            body: `הביטול שלה נרשם אצלנו, אבל ההקפאה לא הצליחה בזמנו. הלילה זה הסתדר (תשובת נדרים: ${r.detail.slice(0, 160)}).`,
            context: { profileId, kevaId },
            dedupeKey: `keva-late:${kevaId}`,
          });
        } else {
          kevaFreezeFailed++;
          const left = KEVA_RETRY_MAX_FAILS - fails - 1;
          await raiseAlert({
            kind: "keva_freeze_failed",
            severity: "warning",
            title: `הוראת הקבע ${kevaId} של ${name} עדיין לא הוקפאה - לבדוק בנדרים`,
            body: `ביטלה את המנוי, וההקפאה האוטומטית נכשלה שוב (${r.detail.slice(0, 160)}). ${left > 0 ? `הקרון ינסה עוד ${left} לילות.` : "זה היה הניסיון האחרון - מכאן זה ידני."} אם היא כבר מוקפאת בנדרים - סמני את ההתראה כנקראה.`,
            context: { profileId, kevaId },
            dedupeKey: failKey,
          });
        }
      } catch (e) {
        console.error("[subscriptions] keva retry failed:", kevaId, e);
      }
    }
  }

  // 3. ended emails - the first eligible day on/after the block
  let endedEmailsSent = 0;
  let lapsedEmailsSent = 0;
  if (emailDay) {
    for (const s of endedUnmailed ?? []) {
      try {
        const email = emailOf.get(s.profile_id);
        if (!email) continue;
        const mail = endedMailFor(s.profile_id);
        const sent = await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
        if (sent.ok) {
          await admin
            .from("subscriptions")
            .update({ ended_email_sent_at: now.toISOString() })
            .eq("id", s.id);
          endedEmailsSent++;
          if (failedRecently.has(s.profile_id)) lapsedEmailsSent++;
        }
      } catch (e) {
        console.error("[subscriptions] ended email failed:", s.profile_id, e);
      }
    }
    // Freshly expired this run: their notice goes out right now too (today is
    // eligible - otherwise the next eligible run picks them up above).
    for (const profileId of ids) {
      try {
        const email = emailOf.get(profileId);
        if (!email) continue;
        const { data: row } = await admin
          .from("subscriptions")
          .select("id")
          .eq("profile_id", profileId)
          .eq("status", "canceled")
          .is("ended_email_sent_at", null)
          .order("canceled_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!row) continue;
        const mail = endedMailFor(profileId);
        const sent = await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
        if (sent.ok) {
          await admin
            .from("subscriptions")
            .update({ ended_email_sent_at: now.toISOString() })
            .eq("id", row.id);
          endedEmailsSent++;
          if (failedRecently.has(profileId)) lapsedEmailsSent++;
        }
      } catch (e) {
        console.error("[subscriptions] ended email (fresh) failed:", profileId, e);
      }
    }
  }

  // 4. reconcile - the safety net for torn states (אסתי רוזנשטיין, 14/9): a
  // live subscription is proof of payment, so a junior carrying one must be
  // member_tier=paid. Any path that downgraded her (failed keva, cancel)
  // followed by a successful charge left her paying-but-locked. Heals in the
  // member's favor only - the reverse (paid tier, no sub) is legitimate for
  // external-payments members and is never touched. The alert keeps the
  // underlying tearing path visible instead of silently patched.
  let reconciled = 0;
  try {
    const { data: liveSubs } = await admin
      .from("subscriptions")
      .select("profile_id")
      .in("status", ["active", "trialing"])
      .limit(500);
    const liveIds = [...new Set((liveSubs ?? []).map((s) => s.profile_id))];
    if (liveIds.length) {
      const { data: torn } = await admin
        .from("profiles")
        .select("id, full_name, member_tier")
        .in("id", liveIds)
        .eq("role", "junior")
        .neq("member_tier", "paid");
      for (const p of torn ?? []) {
        await admin.from("profiles").update({ member_tier: "paid" }).eq("id", p.id);
        reconciled++;
        await raiseAlert({
          kind: "subscription_reconciled",
          severity: "warning",
          title: `${p.full_name} שילמה אבל הייתה מסומנת ${p.member_tier} - תוקן אוטומטית ל-paid`,
          body: "יש לה מנוי חי אבל הפרופיל לא היה מסומן כמנויה - כנראה שרשרת של כשל חיוב ואז חיוב מוצלח. הגישה הוחזרה לה אוטומטית; אם זה חוזר על עצמו אצל חברות נוספות, יש מסלול שקורע את המצב ושווה לחקור.",
          context: { profileId: p.id, previousTier: p.member_tier },
          dedupeKey: `sub-reconciled:${p.id}:${todayIL}`,
        });
      }
    }
  } catch (e) {
    console.error("[subscriptions] reconcile failed:", e);
  }

  // …then action the Drive share queue (grants + revocations).
  let drive;
  try {
    drive = await processShareQueue(60);
  } catch (e) {
    console.error("[subscriptions] drive sync failed:", e);
  }

  // Attachment hygiene: files uploaded while composing but never sent stay
  // UNLINKED (context_id null). A day is ample grace for a draft; after that
  // the file and its row go. Bounded per run like everything else here.
  let attachmentsSwept = 0;
  try {
    const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data: orphans } = await admin
      .from("attachments")
      .select("id, file_path")
      .is("context_id", null)
      .lt("created_at", dayAgo)
      .limit(100);
    if (orphans?.length) {
      await admin.storage.from("attachments").remove(orphans.map((o) => o.file_path));
      await admin.from("attachments").delete().in("id", orphans.map((o) => o.id));
      attachmentsSwept = orphans.length;
    }
  } catch (e) {
    console.error("[subscriptions] attachment sweep failed:", e);
  }

  // Bounded per run; the rest are picked up by tomorrow's run.
  return NextResponse.json({
    ok: true,
    todayIL,
    emailDay,
    expired: expiredCount,
    unpaidAlerts,
    kevaRetry: kevaRetryNote,
    kevaRetryCandidates: kevaRetry.length,
    kevaFrozenLate,
    kevaFreezeFailed,
    leftoverRowsClosed,
    endedMailsSuppressed,
    remindersSent,
    endedEmailsSent,
    lapsedEmailsSent,
    reconciled,
    drive,
    attachmentsSwept,
  });
}
