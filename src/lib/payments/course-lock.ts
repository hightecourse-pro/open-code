import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { raiseAlert } from "@/lib/alerts";
import { kevaIdsFor } from "./subscription";
import { nedarimKevaAction } from "./nedarim";
import { courseLockEnd, formatDateHe } from "./course-lock-text";

/**
 * Until when a paid annual course keeps her from cancelling (the owner, 30/11: ״הן לא
 * אמורות להיות יכולות לבטל שנה… מתאריך התשלום״) - null when she never paid for a course
 * or the year is over. The newest paid registration counts.
 */
export async function courseLockUntil(profileId: string): Promise<Date | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("course_registrations")
    .select("paid_at")
    .eq("profile_id", profileId)
    .not("paid_at", "is", null)
    .order("paid_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data?.paid_at) return null;
  const until = courseLockEnd(data.paid_at);
  return until.getTime() > Date.now() ? until : null;
}

/** Her live subscription is marked to end (cancelRenewal) - the end date, formatted; null otherwise. */
export async function pendingCancelDate(profileId: string): Promise<string | null> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("subscriptions")
    .select("current_period_end, canceled_at")
    .eq("profile_id", profileId)
    .eq("status", "active")
    .not("canceled_at", "is", null)
    .order("current_period_end", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return data.current_period_end ? formatDateHe(data.current_period_end) : "סוף התקופה ששולמה";
}

/**
 * She paid for the annual course while her membership was marked to end: the course
 * commits her to the year, so the cancel is withdrawn - the row goes back to renewing,
 * the frozen standing order is reactivated when the keva API is configured, and the
 * admin hears either way (two of the twelve ״charged after cancel״ women of 30/11 bought
 * the course after cancelling, and nothing connected the two).
 */
export async function resumeAfterCoursePurchase(profileId: string): Promise<{ resumed: boolean }> {
  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("id, current_period_end, canceled_at")
    .eq("profile_id", profileId)
    .eq("status", "active")
    .not("canceled_at", "is", null)
    .order("current_period_end", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (!sub) return { resumed: false };
  await admin.from("subscriptions").update({ canceled_at: null }).eq("id", sub.id);

  let kevaLine = "לא מצאנו מזהה הוראת קבע - לוודא ידנית בנדרים שהיא פעילה.";
  let kevaOk = false;
  const kevaIds = await kevaIdsFor(profileId);
  if (kevaIds[0]) {
    const r = await nedarimKevaAction("EnableKevaNew", kevaIds[0]);
    kevaOk = r.ok;
    kevaLine = r.ok
      ? `הוראת הקבע ${kevaIds[0]} הופעלה מחדש בנדרים ✓`
      : `הפעלת הוראת הקבע ${kevaIds[0]} מחדש נכשלה (${r.detail.slice(0, 160)}) - לוודא ידנית בנדרים שהיא פעילה.`;
  }
  const { data: who } = await admin.from("profiles").select("full_name").eq("id", profileId).maybeSingle();
  await raiseAlert({
    kind: "course_resumed_membership",
    severity: kevaOk ? "warning" : "critical",
    title: `${who?.full_name ?? "חברה"} רכשה את הקורס השנתי אחרי שביטלה את המנוי - הביטול בוטל`,
    body: `המנוי היה מסומן לסיום ב-${sub.current_period_end ? formatDateHe(sub.current_period_end) : "-"} (ביטלה ב-${formatDateHe(sub.canceled_at as string)}). הקורס מחייב שנת מנוי מיום התשלום, ולכן המנוי חזר להתחדש. ${kevaLine}`,
    context: { profileId, subscriptionId: sub.id, kevaIds },
    dedupeKey: `course-resume:${sub.id}`,
  });
  return { resumed: true };
}
