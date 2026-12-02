import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { israelLocalToIso } from "@/lib/utils";
import { dayInfos, hebDateOf, hebRangeLabel } from "@/lib/calendar/hebrew";
import { travelProvider } from "@/lib/calendar/travel";
import {
  addDays,
  isValidYmd,
  rangeFor,
  todayYmd,
  ymdOf,
  type CalView,
  type DayInfo,
  type ListWhen,
  type MeetingRow,
  type SessionItem,
  type TaskRow,
  type TeamMember,
} from "@/lib/calendar/shared";
import { CalendarView } from "./calendar-view";

export const metadata: Metadata = { title: "יומן" };
export const dynamic = "force-dynamic";

const MEETING_COLS = "id, title, starts_at, ends_at, all_day, address, with_whom, notes, link, summary, updated_at";
const TASK_COLS = "id, title, assignee_id, status, done_at, meeting_id, created_at";

/**
 * יומן (the owner, 2/12): the team's meetings on a day / week / month board with the Hebrew date and the
 * holidays of Israel on every day, and - between two meetings of one day at two different addresses - the
 * estimated driving time against the gap between them. Community sessions appear read-only. The list view
 * (round 2) runs through every meeting that took place, with its summary and its action items.
 */
export default async function AdminCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; d?: string; when?: string }>;
}) {
  await requireRole("admin");
  const sp = await searchParams;
  const view: CalView = sp.view === "day" || sp.view === "month" || sp.view === "list" ? sp.view : "week";
  const when: ListWhen = sp.when === "upcoming" ? "upcoming" : "past";
  const today = todayYmd();
  const d = isValidYmd(sp.d) ? sp.d : today;
  const supabase = await createClient();

  let meetings: MeetingRow[] = [];
  let sessions: SessionItem[] = [];
  let days: DayInfo[] = [];
  if (view === "list") {
    const nowIso = new Date().toISOString();
    const q = supabase.from("admin_meetings").select(MEETING_COLS);
    const { data } =
      when === "past"
        ? await q.lt("starts_at", nowIso).order("starts_at", { ascending: false }).limit(400)
        : await q.gte("starts_at", nowIso).order("starts_at").limit(400);
    meetings = (data ?? []) as MeetingRow[];
  } else {
    const { from, to } = rangeFor(view, d);
    const fromIso = israelLocalToIso(`${from}T00:00`);
    const toIso = israelLocalToIso(`${addDays(to, 1)}T00:00`);
    const [{ data: m }, { data: s }] = await Promise.all([
      supabase.from("admin_meetings").select(MEETING_COLS).lt("starts_at", toIso).gt("ends_at", fromIso).order("starts_at"),
      supabase
        .from("sessions")
        .select("id, title, scheduled_at, duration_minutes, canceled_at")
        .gte("scheduled_at", fromIso)
        .lt("scheduled_at", toIso)
        .order("scheduled_at"),
    ]);
    meetings = (m ?? []) as MeetingRow[];
    sessions = (s ?? []) as SessionItem[];
    days = dayInfos(from, to);
  }

  const ids = meetings.map((m) => m.id);
  const [{ data: tasks }, { data: team }] = await Promise.all([
    ids.length ? supabase.from("admin_tasks").select(TASK_COLS).in("meeting_id", ids).order("created_at") : Promise.resolve({ data: [] as TaskRow[] }),
    supabase.from("profiles").select("id, full_name").eq("role", "admin").order("full_name"),
  ]);
  const hebByDay = Object.fromEntries([...new Set(meetings.map((m) => ymdOf(m.starts_at)))].map((y) => [y, hebDateOf(y)]));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <span className="font-mono text-xs text-brand-pink-deep">&lt;יומן/&gt;</span>
        <h1 className="font-display text-[26px] font-black text-ink-1000 mt-1">יומן</h1>
        <p className="t-body-sm text-ink-700">
          פגישות הצוות על לוח יום / שבוע / חודש, עם התאריך העברי וחגי ישראל. בין שתי פגישות באותו יום בכתובות
          שונות - בדיקה אם זמן הנסיעה מסתדר. ב״רשימה״ - כל הפגישות שהתקיימו ברצף, עם הסיכום והמשימות של כל אחת.
          הסשנים של הקהילה מופיעים גם כן (לקריאה בלבד).
        </p>
      </div>

      <CalendarView
        view={view}
        when={when}
        d={d}
        today={today}
        days={days}
        hebLabel={hebRangeLabel(days)}
        hebByDay={hebByDay}
        meetings={meetings}
        sessions={sessions}
        tasks={(tasks ?? []) as TaskRow[]}
        team={(team ?? []) as TeamMember[]}
        provider={travelProvider()}
      />
    </div>
  );
}
