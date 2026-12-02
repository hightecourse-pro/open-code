"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { israelLocalToIso } from "@/lib/utils";
import { legsFor, travelProvider, type TravelProvider } from "@/lib/calendar/travel";
import { addDays, isValidYmd, ymdOf, type MeetingRow, type TravelLeg } from "@/lib/calendar/shared";

/** The saved row comes back so the calendar can show it at once - the router's refresh may replay a stale tree. */
export type MeetingFormState = { error?: string; ok?: boolean; meeting?: MeetingRow };

const MEETING_COLS = "id, title, starts_at, ends_at, all_day, address, with_whom, notes, link, updated_at";
const str = (fd: FormData, key: string, max: number) => String(fd.get(key) ?? "").trim().slice(0, max);

/** Create or update one meeting. Times arrive as Israel wall clock (date + HH:mm) and are stored as instants. */
export async function saveMeeting(_prev: MeetingFormState, formData: FormData): Promise<MeetingFormState> {
  const me = await requireRole("admin");
  const id = str(formData, "id", 60) || null;
  const title = str(formData, "title", 200);
  if (!title) return { error: "כתבי מה הפגישה." };
  const date = str(formData, "date", 10);
  if (!isValidYmd(date)) return { error: "בחרי תאריך." };
  const allDay = formData.get("all_day") === "on";

  let startsAt: string;
  let endsAt: string;
  if (allDay) {
    startsAt = israelLocalToIso(`${date}T00:00`);
    endsAt = israelLocalToIso(`${addDays(date, 1)}T00:00`);
  } else {
    const start = str(formData, "start", 5);
    const end = str(formData, "end", 5);
    if (!/^\d{2}:\d{2}$/.test(start)) return { error: "בחרי שעת התחלה." };
    startsAt = israelLocalToIso(`${date}T${start}`);
    endsAt = /^\d{2}:\d{2}$/.test(end) ? israelLocalToIso(`${date}T${end}`) : new Date(Date.parse(startsAt) + 3600_000).toISOString();
    if (Date.parse(endsAt) <= Date.parse(startsAt)) return { error: "שעת הסיום צריכה להיות אחרי שעת ההתחלה." };
  }

  const row = {
    title,
    starts_at: startsAt,
    ends_at: endsAt,
    all_day: allDay,
    address: str(formData, "address", 300) || null,
    with_whom: str(formData, "with_whom", 200) || null,
    notes: str(formData, "notes", 2000) || null,
    link: str(formData, "link", 500) || null,
  };

  const supabase = await createClient();
  const saved = id
    ? await supabase.from("admin_meetings").update(row).eq("id", id).select(MEETING_COLS).single()
    : await supabase.from("admin_meetings").insert({ ...row, created_by: me.id }).select(MEETING_COLS).single();
  if (saved.error || !saved.data) return { error: "לא הצלחנו לשמור. נסי שוב." };
  revalidatePath("/admin/calendar");
  return { ok: true, meeting: saved.data as MeetingRow };
}

export async function deleteMeeting(id: string): Promise<{ error?: string }> {
  await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("admin_meetings").delete().eq("id", id);
  if (error) return { error: "המחיקה לא הצליחה. נסי שוב." };
  revalidatePath("/admin/calendar");
  return {};
}

/**
 * The travel check for the given days: every consecutive pair of meetings at two different addresses,
 * with the estimated driving time from the first one's end. The client calls again while `more` is true.
 */
export async function travelLegs(ymds: string[]): Promise<{ legs: TravelLeg[]; more: boolean; provider: TravelProvider }> {
  await requireRole("admin");
  const provider = travelProvider();
  const days = [...new Set(ymds.filter(isValidYmd))].sort().slice(0, 42);
  if (!days.length) return { legs: [], more: false, provider };

  const admin = createAdminClient();
  const fromIso = israelLocalToIso(`${days[0]}T00:00`);
  const toIso = israelLocalToIso(`${addDays(days[days.length - 1], 1)}T00:00`);
  const { data } = await admin
    .from("admin_meetings")
    .select(MEETING_COLS)
    .gte("starts_at", fromIso)
    .lt("starts_at", toIso)
    .eq("all_day", false)
    .not("address", "is", null)
    .order("starts_at");
  const rows = ((data ?? []) as MeetingRow[]).filter((m) => days.includes(ymdOf(m.starts_at)));
  const r = await legsFor(rows);
  return { ...r, provider };
}
