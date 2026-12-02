import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { israelLocalToIso } from "@/lib/utils";
import { dayInfos, hebRangeLabel } from "@/lib/calendar/hebrew";
import { travelProvider } from "@/lib/calendar/travel";
import { addDays, isValidYmd, rangeFor, todayYmd, type CalView, type MeetingRow, type SessionItem } from "@/lib/calendar/shared";
import { CalendarView } from "./calendar-view";

export const metadata: Metadata = { title: "יומן" };
export const dynamic = "force-dynamic";

/**
 * יומן (the owner, 2/12): the team's meetings on a day / week / month board with the Hebrew date and the
 * holidays of Israel on every day, and - between two meetings of one day at two different addresses - the
 * estimated driving time against the gap between them. Community sessions appear read-only.
 */
export default async function AdminCalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; d?: string }> }) {
  await requireRole("admin");
  const sp = await searchParams;
  const view: CalView = sp.view === "day" || sp.view === "month" ? sp.view : "week";
  const today = todayYmd();
  const d = isValidYmd(sp.d) ? sp.d : today;
  const { from, to } = rangeFor(view, d);
  const fromIso = israelLocalToIso(`${from}T00:00`);
  const toIso = israelLocalToIso(`${addDays(to, 1)}T00:00`);

  const supabase = await createClient();
  const [{ data: meetings }, { data: sessions }] = await Promise.all([
    supabase
      .from("admin_meetings")
      .select("id, title, starts_at, ends_at, all_day, address, with_whom, notes, link, updated_at")
      .lt("starts_at", toIso)
      .gt("ends_at", fromIso)
      .order("starts_at"),
    supabase
      .from("sessions")
      .select("id, title, scheduled_at, duration_minutes, canceled_at")
      .gte("scheduled_at", fromIso)
      .lt("scheduled_at", toIso)
      .order("scheduled_at"),
  ]);
  const days = dayInfos(from, to);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <span className="font-mono text-xs text-brand-pink-deep">&lt;יומן/&gt;</span>
        <h1 className="font-display text-[26px] font-black text-ink-1000 mt-1">יומן</h1>
        <p className="t-body-sm text-ink-700">
          פגישות הצוות על לוח יום / שבוע / חודש, עם התאריך העברי וחגי ישראל. בין שתי פגישות באותו יום בכתובות
          שונות - בדיקה אם זמן הנסיעה מסתדר. הסשנים של הקהילה מופיעים גם כן (לקריאה בלבד).
        </p>
      </div>

      <CalendarView
        view={view}
        d={d}
        today={today}
        days={days}
        hebLabel={hebRangeLabel(days)}
        meetings={(meetings ?? []) as MeetingRow[]}
        sessions={(sessions ?? []) as SessionItem[]}
        provider={travelProvider()}
      />
    </div>
  );
}
