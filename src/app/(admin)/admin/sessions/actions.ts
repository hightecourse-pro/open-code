"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { rearmSessionReminders, reminderMoveMatters } from "@/lib/session-reminders";

/**
 * Reschedule a session. The form sends an ISO instant already resolved from the
 * Israel wall clock the admin typed (see `israelLocalToIso`), so nothing here
 * depends on the server's zone - a bare `new Date("2026-08-20T19:00")` on a UTC
 * host is exactly the bug this replaces.
 */
export async function updateSessionSchedule(sessionId: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const iso = String(formData.get("scheduled_at") ?? "").trim();
  const at = new Date(iso);
  // A malformed value silently does nothing rather than writing "Invalid Date".
  if (!iso || Number.isNaN(at.getTime())) return;

  const supabase = await createClient();
  const { data: before } = await supabase.from("sessions").select("scheduled_at").eq("id", sessionId).maybeSingle();
  await supabase.from("sessions").update({ scheduled_at: at.toISOString() }).eq("id", sessionId);
  // A moved session gets its reminders again for the new time (14.12 - see rearmSessionReminders).
  if (reminderMoveMatters(before?.scheduled_at, at)) await rearmSessionReminders(sessionId);
  revalidatePath("/admin/sessions");
  revalidatePath("/admin/content");
  revalidatePath("/events");
  revalidatePath("/recordings");
}

/**
 * Full in-place edit of a session (PM round 2026-08-27): title, topic,
 * schedule, duration, zoom, the two handout links and the feedback switch -
 * one form, one save.
 */
export async function updateSessionDetails(sessionId: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return;
  const iso = String(formData.get("scheduled_at") ?? "").trim();
  const at = new Date(iso);
  const durationRaw = Number(formData.get("duration_minutes"));
  const supabase = await createClient();
  const moving = Boolean(iso) && !Number.isNaN(at.getTime());
  const { data: before } = moving
    ? await supabase.from("sessions").select("scheduled_at").eq("id", sessionId).maybeSingle()
    : { data: null };
  await supabase
    .from("sessions")
    .update({
      title,
      topic: String(formData.get("topic") ?? "").trim() || null,
      ...(iso && !Number.isNaN(at.getTime()) ? { scheduled_at: at.toISOString() } : {}),
      zoom_url: String(formData.get("zoom_url") ?? "").trim() || null,
      syllabus_url: String(formData.get("syllabus_url") ?? "").trim() || null,
      materials_url: String(formData.get("materials_url") ?? "").trim() || null,
      duration_minutes:
        Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : null,
      feedback_enabled: formData.get("feedback_enabled") === "on",
    })
    .eq("id", sessionId);
  // The reminders follow a real move - the full-form save with the same time leaves them be.
  if (moving && reminderMoveMatters(before?.scheduled_at, at)) await rearmSessionReminders(sessionId);
  revalidatePath("/admin/sessions");
  revalidatePath("/admin/content");
  revalidatePath("/events");
  revalidatePath("/recordings");
}
