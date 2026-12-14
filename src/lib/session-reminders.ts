import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Forget a session's sent reminders so every stage fires again for its new time.
 *
 * The reminder tick (/api/cron/session-reminders) remembers each (session, stage)
 * it already sent, so no stage ever goes out twice. That memory used to survive a
 * move: session #8 was created on 6.12 for 7.12, ״היום ב-20:30״ reached 342 women
 * at 10:00 on 7.12, and two minutes later the owner moved it to 14.12 - on 14.12
 * the 10:00 tick found the morning stage ״already sent״ and skipped it (the owner:
 * ״חמור״; the mail went out by hand at 16:11). Both admin edit paths call this
 * when the time really changed, and the stages go out again for the new time -
 * a same-day move included (the morning mail repeats with the corrected hour).
 */
export async function rearmSessionReminders(sessionId: string): Promise<{ queued: number; stages: number }> {
  const admin = createAdminClient();
  const [{ data: queued }, { data: stages }] = await Promise.all([
    admin.from("session_reminder_queue").delete().eq("session_id", sessionId).select("profile_id"),
    admin.from("session_reminders").delete().eq("session_id", sessionId).select("stage"),
  ]);
  return { queued: queued?.length ?? 0, stages: stages?.length ?? 0 };
}

/** A move the reminders should follow: the time really changed, and into the future. */
export function reminderMoveMatters(previousIso: string | null | undefined, next: Date): boolean {
  if (!previousIso) return false;
  return new Date(previousIso).getTime() !== next.getTime() && next.getTime() > Date.now();
}
