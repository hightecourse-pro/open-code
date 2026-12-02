"use client";

import { Fragment, useEffect, useMemo, useState, useSyncExternalStore, useTransition, type FormEvent, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Car, Check, ChevronLeft, ChevronRight, ExternalLink, ListChecks, MapPin, Pencil, Plus, Search, Trash2, Video, X } from "lucide-react";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { cn, fmtIsraelTime } from "@/lib/utils";
import {
  VIEWS,
  hhmm,
  legKey,
  legPairs,
  minutesOfDay,
  pendingLeg,
  shiftDate,
  toMinutes,
  utcNoon,
  verdictShort,
  verdictText,
  weekdayOf,
  ymdOf,
  type CalView,
  type DayInfo,
  type HolidayKind,
  type LegPair,
  type LegVerdict,
  type ListWhen,
  type MeetingRow,
  type SessionItem,
  type TaskRow,
  type TeamMember,
  type TravelLeg,
} from "@/lib/calendar/shared";
import { addMeetingTask, deleteMeeting, deleteMeetingTask, saveMeeting, saveMeetingSummary, setMeetingTaskDone, travelLegs } from "./actions";

const WEEKDAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
/** One pixel a minute - an hour is 60px tall. */
const PX_PER_MIN = 1;

const HOLIDAY_STYLE: Record<HolidayKind, string> = {
  chag: "bg-brand-purple text-white",
  erev: "bg-tint-purple text-brand-purple",
  chol: "bg-tint-purple text-brand-purple",
  fast: "bg-ink-100 text-ink-700",
  minor: "bg-tint-pink text-brand-pink-deep",
  modern: "bg-tint-indigo text-brand-indigo",
  rosh: "bg-ink-50 text-ink-500 border border-ink-200",
  special: "bg-ink-50 text-ink-500",
  parsha: "bg-transparent text-ink-500",
};
const LEG_STYLE: Record<LegVerdict, string> = {
  ok: "bg-success-bg text-success border-success/30",
  tight: "bg-warning-bg text-warning border-warning/30",
  impossible: "bg-danger-bg text-danger border-danger/30",
  unknown: "bg-ink-50 text-ink-500 border-ink-200",
};
const LEG_LABEL: Record<LegVerdict, string> = {
  ok: "הנסיעות מסתדרות",
  tight: "נסיעה צפופה",
  impossible: "נסיעה לא מסתדרת",
  unknown: "בודקת נסיעה…",
};

const civil = (ymd: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("he-IL", { timeZone: "UTC", ...opts }).format(utcNoon(ymd));
const dm = (ymd: string) => `${Number(ymd.slice(8, 10))}.${Number(ymd.slice(5, 7))}`;

interface DayEntry {
  meetings: MeetingRow[];
  allDay: MeetingRow[];
  sessions: SessionItem[];
}
interface DayLeg {
  pair: LegPair;
  leg: TravelLeg;
}
type Dialog = { id?: string; ymd: string; start: string } | null;
type TasksOf = (meetingId: string) => TaskRow[];
type OnTask = (id: string, row: TaskRow | null) => void;

interface Block {
  key: string;
  start: number;
  end: number;
  meeting?: MeetingRow;
  session?: SessionItem;
}
type Placed = Block & { col: number; cols: number };

function blocksOf(ymd: string, meetings: MeetingRow[], sessions: SessionItem[]): Block[] {
  const out: Block[] = [];
  for (const m of meetings) {
    const start = minutesOfDay(m.starts_at);
    const end = ymdOf(m.ends_at) === ymd ? minutesOfDay(m.ends_at) : 24 * 60;
    out.push({ key: "m" + m.id, start, end: Math.max(end, start + 20), meeting: m });
  }
  for (const s of sessions) {
    const start = minutesOfDay(s.scheduled_at);
    out.push({ key: "s" + s.id, start, end: Math.min(24 * 60, start + (s.duration_minutes ?? 90)), session: s });
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

/** Overlapping blocks share the column width - clusters of overlaps, greedy column assignment inside each. */
function layout(blocks: Block[]): Placed[] {
  const out: Placed[] = [];
  let cluster: Block[] = [];
  let clusterEnd = -1;
  const flush = () => {
    if (!cluster.length) return;
    const colEnd: number[] = [];
    const placed = cluster.map((b) => {
      let c = 0;
      while (c < colEnd.length && colEnd[c] > b.start) c++;
      colEnd[c] = b.end;
      return { ...b, col: c, cols: 0 };
    });
    for (const p of placed) out.push({ ...p, cols: colEnd.length });
    cluster = [];
  };
  for (const b of blocks) {
    if (cluster.length && b.start >= clusterEnd) flush();
    clusterEnd = cluster.length ? Math.max(clusterEnd, b.end) : b.end;
    cluster.push(b);
  }
  flush();
  return out;
}

function worstVerdict(legs: TravelLeg[]): LegVerdict | null {
  if (!legs.length) return null;
  const rank: Record<LegVerdict, number> = { impossible: 3, tight: 2, unknown: 1, ok: 0 };
  return legs.reduce<LegVerdict>((w, l) => (rank[l.verdict] > rank[w] ? l.verdict : w), "ok");
}

// The "now" line: a store, so the server renders nothing and the client never mismatches.
const subscribeMinute = (cb: () => void) => {
  const t = setInterval(cb, 30_000);
  return () => clearInterval(t);
};
function useNowMinute(): number | null {
  return useSyncExternalStore(
    subscribeMinute,
    () => minutesOfDay(new Date()),
    () => null
  );
}

export function CalendarView({
  view,
  when,
  d,
  today,
  days,
  hebLabel,
  hebByDay,
  meetings,
  sessions,
  tasks,
  team,
  provider,
}: {
  view: CalView;
  when: ListWhen;
  d: string;
  today: string;
  days: DayInfo[];
  hebLabel: string;
  hebByDay: Record<string, string>;
  meetings: MeetingRow[];
  sessions: SessionItem[];
  tasks: TaskRow[];
  team: TeamMember[];
  provider: "google" | "osm";
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [legs, setLegs] = useState<Record<string, TravelLeg>>({});
  const nowMin = useNowMinute();
  const go = (v: CalView, day: string, w: ListWhen = when) =>
    router.push(v === "list" ? `/admin/calendar?view=list&when=${w}` : `/admin/calendar?view=${v}&d=${day}`);

  // What she just saved or deleted, applied over the server's list: the router's refresh after a save has been
  // seen replaying a stale tree for a while (staleTimes), and her own edit must never flip back. A newer
  // updated_at wins; a deletion holds until the server stops sending the row.
  const [overrides, setOverrides] = useState<Record<string, MeetingRow | null>>({});
  const all = useMemo(() => {
    const map = new Map(meetings.map((m) => [m.id, m] as const));
    for (const [id, row] of Object.entries(overrides)) {
      if (row === null) {
        map.delete(id);
        continue;
      }
      const cur = map.get(id);
      if (!cur || Date.parse(cur.updated_at) < Date.parse(row.updated_at)) map.set(id, row);
    }
    return [...map.values()].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  }, [meetings, overrides]);
  const onMeetingSaved = (m: MeetingRow) => setOverrides((o) => ({ ...o, [m.id]: m }));

  // The action items, the same way (her own change wins while the page is open).
  const [taskOverrides, setTaskOverrides] = useState<Record<string, TaskRow | null>>({});
  const allTasks = useMemo(() => {
    const map = new Map(tasks.map((t) => [t.id, t] as const));
    for (const [id, row] of Object.entries(taskOverrides)) {
      if (row === null) map.delete(id);
      else map.set(id, row);
    }
    return [...map.values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  }, [tasks, taskOverrides]);
  const onTask: OnTask = (id, row) => setTaskOverrides((o) => ({ ...o, [id]: row }));
  const tasksOf: TasksOf = (meetingId) => allTasks.filter((t) => t.meeting_id === meetingId);

  // --- the travel check: which pairs, then ask the server (it caches; it says `more` when it ran out of time)
  const pairs = useMemo(() => legPairs(all), [all]);
  const legDays = useMemo(() => [...new Set(pairs.map((p) => p.ymd))].join(","), [pairs]);
  const legSig = pairs.map((p) => `${p.from.id}@${p.from.ends_at}@${p.from.address}>${p.to.id}@${p.to.starts_at}@${p.to.address}`).join("|");
  useEffect(() => {
    if (!legDays || view === "list") return;
    let cancelled = false;
    (async () => {
      for (let round = 0; round < 6; round++) {
        const r = await travelLegs(legDays.split(","));
        if (cancelled) return;
        const got: Record<string, TravelLeg> = {};
        for (const l of r.legs) got[legKey(l.fromId, l.toId)] = l;
        setLegs((prev) => ({ ...prev, ...got }));
        if (!r.more) break;
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [legDays, legSig, view]);

  const byDay = useMemo(() => {
    const map = new Map<string, DayEntry>();
    const get = (ymd: string) => {
      let e = map.get(ymd);
      if (!e) {
        e = { meetings: [], allDay: [], sessions: [] };
        map.set(ymd, e);
      }
      return e;
    };
    for (const m of all) (m.all_day ? get(ymdOf(m.starts_at)).allDay : get(ymdOf(m.starts_at)).meetings).push(m);
    for (const s of sessions) get(ymdOf(s.scheduled_at)).sessions.push(s);
    return map;
  }, [all, sessions]);
  const dayLegs = (ymd: string): DayLeg[] =>
    pairs.filter((p) => p.ymd === ymd).map((p) => ({ pair: p, leg: legs[legKey(p.from.id, p.to.id)] ?? pendingLeg(p) }));

  // The hour range of the grid: 07:00-21:00, stretched when something sits outside it.
  const [h0, h1] = useMemo(() => {
    let a = 7;
    let b = 21;
    for (const m of all) {
      if (m.all_day) continue;
      a = Math.min(a, Math.floor(minutesOfDay(m.starts_at) / 60));
      const endMin = ymdOf(m.ends_at) === ymdOf(m.starts_at) ? minutesOfDay(m.ends_at) : 24 * 60;
      b = Math.max(b, Math.ceil(endMin / 60));
    }
    for (const s of sessions) {
      const start = minutesOfDay(s.scheduled_at);
      a = Math.min(a, Math.floor(start / 60));
      b = Math.max(b, Math.ceil((start + (s.duration_minutes ?? 90)) / 60));
    }
    return [Math.max(0, a), Math.min(24, b)];
  }, [all, sessions]);

  const openMeeting = (m: MeetingRow) => setDialog({ id: m.id, ymd: ymdOf(m.starts_at), start: hhmm(minutesOfDay(m.starts_at)) });
  const newAt = (ymd: string, start: string) => setDialog({ ymd, start });
  const editing = dialog?.id ? (all.find((m) => m.id === dialog.id) ?? null) : null;

  const rangeLabel =
    view === "list"
      ? "רשימת הפגישות"
      : view === "month"
        ? civil(d, { month: "long", year: "numeric" })
        : view === "week" && days.length === 7
          ? `${dm(days[0].ymd)} - ${dm(days[6].ymd)}.${days[6].ymd.slice(0, 4)}`
          : civil(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const subLabel = view === "list" ? `${when === "past" ? "שהתקיימו" : "הקרובות"} · ${all.length}${all.length === 400 ? "+" : ""}` : hebLabel;

  return (
    <div className="flex flex-col gap-4">
      {/* toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          {view === "list" ? (
            <div className="inline-flex rounded-full border border-ink-200 bg-white p-0.5">
              {(
                [
                  ["past", "התקיימו"],
                  ["upcoming", "קרובות"],
                ] as [ListWhen, string][]
              ).map(([w, label]) => (
                <button
                  key={w}
                  type="button"
                  data-testid={`cal-when-${w}`}
                  aria-pressed={when === w}
                  onClick={() => go("list", d, w)}
                  className={cn(
                    "rounded-full px-3 py-1 text-[13px] font-semibold transition-colors",
                    when === w ? "bg-ink-900 text-white" : "text-ink-700 hover:bg-ink-100"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <>
              <Button variant="secondary" size="sm" data-testid="cal-prev" aria-label="הקודם" onClick={() => go(view, shiftDate(view, d, -1))}>
                <ChevronRight size={16} />
              </Button>
              <Button variant="secondary" size="sm" data-testid="cal-today" onClick={() => go(view, today)}>
                היום
              </Button>
              <Button variant="secondary" size="sm" data-testid="cal-next" aria-label="הבא" onClick={() => go(view, shiftDate(view, d, 1))}>
                <ChevronLeft size={16} />
              </Button>
            </>
          )}
          <div className="ms-2">
            <div data-testid="cal-range" className="font-display text-[18px] font-black leading-tight text-ink-1000">
              {rangeLabel}
            </div>
            <div data-testid="cal-heb-range" className="text-[12.5px] text-ink-500">
              {subLabel}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-full border border-ink-200 bg-white p-0.5">
            {VIEWS.map((v) => (
              <button
                key={v.key}
                type="button"
                data-testid={`cal-view-${v.key}`}
                aria-pressed={view === v.key}
                onClick={() => go(v.key, d)}
                className={cn(
                  "rounded-full px-3 py-1 text-[13px] font-semibold transition-colors",
                  view === v.key ? "bg-ink-900 text-white" : "text-ink-700 hover:bg-ink-100"
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
          <Button size="sm" data-testid="cal-new" onClick={() => newAt(view === "list" ? today : d, "10:00")}>
            <Plus size={14} /> פגישה חדשה
          </Button>
        </div>
      </div>

      {view === "month" && (
        <MonthGrid days={days} d={d} today={today} byDay={byDay} dayLegs={dayLegs} onNew={newAt} onOpen={openMeeting} goDay={(ymd) => go("day", ymd)} />
      )}
      {view === "week" && (
        <TimeGrid days={days} today={today} byDay={byDay} dayLegs={dayLegs} h0={h0} h1={h1} nowMin={nowMin} onNew={newAt} onOpen={openMeeting} />
      )}
      {view === "day" && days[0] && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <TimeGrid days={days} today={today} byDay={byDay} dayLegs={dayLegs} h0={h0} h1={h1} nowMin={nowMin} onNew={newAt} onOpen={openMeeting} />
          <DayAgenda
            day={days[0]}
            entry={byDay.get(days[0].ymd) ?? { meetings: [], allDay: [], sessions: [] }}
            legs={dayLegs(days[0].ymd)}
            tasksOf={tasksOf}
            onNew={newAt}
            onOpen={openMeeting}
          />
        </div>
      )}
      {view === "list" && (
        <ListView
          when={when}
          meetings={all}
          hebByDay={hebByDay}
          tasksOf={tasksOf}
          team={team}
          onOpen={openMeeting}
          onMeetingSaved={onMeetingSaved}
          onTask={onTask}
        />
      )}

      <p data-testid="cal-provider" className="text-[12px] text-ink-500">
        {provider === "google"
          ? "זמני הנסיעה: Google Maps, לפי העומסים בשעת הנסיעה."
          : "זמני הנסיעה: המפה החופשית (OpenStreetMap), בלי עומסי תנועה. עם מפתח Google Maps (GOOGLE_MAPS_API_KEY) ההערכה תתחשב בעומסים בשעה הזו."}{" "}
        לחיצה על שעה פנויה פותחת פגישה חדשה; לחיצה על פגישה פותחת אותה לעריכה.
      </p>

      {dialog && (
        <MeetingDialog
          key={dialog.id ?? `${dialog.ymd}T${dialog.start}`}
          dialog={dialog}
          meeting={editing}
          tasks={editing ? tasksOf(editing.id) : []}
          team={team}
          onTask={onTask}
          onClose={() => setDialog(null)}
          onSaved={(m) => {
            onMeetingSaved(m);
            setDialog(null);
            router.refresh();
          }}
          onDeleted={(id) => {
            setOverrides((o) => ({ ...o, [id]: null }));
            setDialog(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function HolidayChips({ holidays, max, className }: { holidays: DayInfo["holidays"]; max: number; className?: string }) {
  if (!holidays.length) return null;
  const shown = holidays.slice(0, max);
  return (
    <div className={cn("flex flex-wrap gap-1 pointer-events-none", className)}>
      {shown.map((h) => (
        <span
          key={h.name}
          data-testid="cal-holiday"
          data-kind={h.kind}
          className={cn("rounded-full px-1.5 py-px text-[10.5px] font-semibold leading-tight", HOLIDAY_STYLE[h.kind])}
        >
          {h.name}
        </span>
      ))}
      {holidays.length > max && <span className="text-[10.5px] text-ink-500">+{holidays.length - max}</span>}
    </div>
  );
}

function MonthGrid({
  days,
  d,
  today,
  byDay,
  dayLegs,
  onNew,
  onOpen,
  goDay,
}: {
  days: DayInfo[];
  d: string;
  today: string;
  byDay: Map<string, DayEntry>;
  dayLegs: (ymd: string) => DayLeg[];
  onNew: (ymd: string, start: string) => void;
  onOpen: (m: MeetingRow) => void;
  goDay: (ymd: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-[16px] border border-ink-200 bg-white">
      <div className="grid grid-cols-7 border-b border-ink-200 bg-ink-50">
        {WEEKDAYS.map((w) => (
          <div key={w} className="px-2 py-1.5 text-center text-[12px] font-bold text-ink-700">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const inMonth = day.ymd.slice(0, 7) === d.slice(0, 7);
          const e = byDay.get(day.ymd);
          const items = [...(e?.allDay ?? []), ...(e?.meetings ?? [])];
          const shownSessions = (e?.sessions ?? []).slice(0, 1);
          const hidden = items.length - Math.min(items.length, 3) + (e?.sessions.length ?? 0) - shownSessions.length;
          const legsHere = dayLegs(day.ymd);
          const worst = worstVerdict(legsHere.map((x) => x.leg));
          const civilDay = Number(day.ymd.slice(8, 10));
          return (
            <div
              key={day.ymd}
              data-testid={`cal-day-${day.ymd}`}
              data-rest={day.rest ? "1" : undefined}
              onClick={(ev) => {
                if (ev.target === ev.currentTarget) onNew(day.ymd, "10:00");
              }}
              className={cn(
                "flex min-h-[116px] cursor-pointer flex-col gap-1 border-b border-e border-ink-100 p-1.5 hover:bg-tint-purple/30",
                day.rest && "bg-ink-50",
                !inMonth && "opacity-45"
              )}
            >
              <div className="pointer-events-none flex items-baseline justify-between gap-1">
                <span
                  className={cn(
                    "inline-flex h-6 w-6 items-center justify-center rounded-full text-[13px] font-bold",
                    day.ymd === today && "bg-brand-gradient text-white"
                  )}
                >
                  {civilDay}
                </span>
                <span data-testid="cal-heb" className="text-[11px] text-ink-500">
                  {day.hebDay === 1 || civilDay === 1 ? day.heb : day.heb.split(" ")[0]}
                </span>
              </div>
              <HolidayChips holidays={day.holidays.filter((h) => h.kind !== "parsha" && h.kind !== "special")} max={2} />
              {items.slice(0, 3).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`cal-meeting-${m.id}`}
                  onClick={() => onOpen(m)}
                  className="truncate rounded bg-tint-purple px-1 py-0.5 text-start text-[11.5px] leading-tight text-ink-1000 hover:bg-brand-purple/20"
                >
                  {!m.all_day && <span className="me-1 text-ink-700">{fmtIsraelTime(m.starts_at)}</span>}
                  {m.title}
                </button>
              ))}
              {shownSessions.map((s) => (
                <Link
                  key={s.id}
                  href="/admin/sessions"
                  className={cn("truncate rounded bg-tint-mint px-1 py-0.5 text-[11.5px] leading-tight text-ink-1000", s.canceled_at && "line-through opacity-60")}
                >
                  {fmtIsraelTime(s.scheduled_at)} סשן: {s.title}
                </Link>
              ))}
              {hidden > 0 && (
                <button type="button" onClick={() => goDay(day.ymd)} className="text-start text-[11px] font-semibold text-brand-purple">
                  + עוד {hidden}
                </button>
              )}
              {worst && (
                <button
                  type="button"
                  onClick={() => goDay(day.ymd)}
                  title={legsHere.map((x) => verdictText(x.leg)).join("\n")}
                  className={cn("mt-auto inline-flex items-center gap-1 self-start rounded-full border px-1.5 py-0.5 text-[10.5px] font-semibold", LEG_STYLE[worst])}
                >
                  <Car size={11} />
                  {LEG_LABEL[worst]}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TimeGrid({
  days,
  today,
  byDay,
  dayLegs,
  h0,
  h1,
  nowMin,
  onNew,
  onOpen,
}: {
  days: DayInfo[];
  today: string;
  byDay: Map<string, DayEntry>;
  dayLegs: (ymd: string) => DayLeg[];
  h0: number;
  h1: number;
  nowMin: number | null;
  onNew: (ymd: string, start: string) => void;
  onOpen: (m: MeetingRow) => void;
}) {
  const hours: number[] = [];
  for (let h = h0; h <= h1; h++) hours.push(h);
  const height = (h1 - h0) * 60 * PX_PER_MIN + 16;
  const cols = `44px repeat(${days.length}, minmax(0, 1fr))`;
  return (
    <div className="overflow-hidden rounded-[16px] border border-ink-200 bg-white">
      <div className="grid border-b border-ink-200" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map((day) => {
          const e = byDay.get(day.ymd);
          return (
            <div
              key={day.ymd}
              data-testid={`cal-day-${day.ymd}`}
              data-rest={day.rest ? "1" : undefined}
              className={cn("flex min-w-0 flex-col gap-1 border-s border-ink-100 px-2 py-2", day.rest && "bg-ink-50")}
            >
              <div className="flex flex-wrap items-baseline gap-1.5">
                <span className="text-[12px] font-bold text-ink-700">{WEEKDAYS[weekdayOf(day.ymd)]}</span>
                <span className={cn("font-display text-[15px] font-black", day.ymd === today && "text-brand-purple")}>{dm(day.ymd)}</span>
                <span data-testid="cal-heb" className="text-[11.5px] text-ink-500">
                  {day.heb}
                </span>
              </div>
              <HolidayChips holidays={day.holidays} max={3} />
              {(e?.allDay ?? []).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  data-testid={`cal-meeting-${m.id}`}
                  onClick={() => onOpen(m)}
                  className="truncate rounded bg-brand-purple px-1.5 py-0.5 text-start text-[11.5px] text-white"
                >
                  {m.title}
                </button>
              ))}
            </div>
          );
        })}
      </div>
      <div className="max-h-[68vh] overflow-y-auto">
        <div className="grid pt-2" style={{ gridTemplateColumns: cols, height }}>
          <div className="relative">
            {hours.map((h) => (
              <div
                key={h}
                className="absolute w-full -translate-y-1/2 pe-1.5 text-end text-[10.5px] text-ink-400"
                style={{ top: (h - h0) * 60 * PX_PER_MIN + 8 }}
              >
                {hhmm(h * 60)}
              </div>
            ))}
          </div>
          {days.map((day) => (
            <DayColumn
              key={day.ymd}
              day={day}
              blocks={layout(blocksOf(day.ymd, byDay.get(day.ymd)?.meetings ?? [], byDay.get(day.ymd)?.sessions ?? []))}
              legs={dayLegs(day.ymd)}
              h0={h0}
              hours={hours}
              nowMin={day.ymd === today ? nowMin : null}
              onNew={onNew}
              onOpen={onOpen}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function DayColumn({
  day,
  blocks,
  legs,
  h0,
  hours,
  nowMin,
  onNew,
  onOpen,
}: {
  day: DayInfo;
  blocks: Placed[];
  legs: DayLeg[];
  h0: number;
  hours: number[];
  nowMin: number | null;
  onNew: (ymd: string, start: string) => void;
  onOpen: (m: MeetingRow) => void;
}) {
  const top = (min: number) => (min - h0 * 60) * PX_PER_MIN;
  const click = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const min = h0 * 60 + Math.floor((e.clientY - rect.top) / PX_PER_MIN / 30) * 30;
    onNew(day.ymd, hhmm(min));
  };
  return (
    <div data-testid={`cal-col-${day.ymd}`} onClick={click} className={cn("relative cursor-pointer border-s border-ink-100", day.rest && "bg-ink-50")}>
      {hours.map((h) => (
        <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-ink-100" style={{ top: top(h * 60) }} />
      ))}
      {nowMin != null && nowMin >= h0 * 60 && (
        <div className="pointer-events-none absolute inset-x-0 z-30 border-t-2 border-brand-pink-deep" style={{ top: top(nowMin) }} />
      )}
      {blocks.map((b) => {
        const style = {
          top: top(b.start),
          height: Math.max(22, (b.end - b.start) * PX_PER_MIN - 2),
          insetInlineStart: `calc(${(b.col / b.cols) * 100}% + 2px)`,
          width: `calc(${100 / b.cols}% - 4px)`,
        };
        if (b.meeting) {
          const m = b.meeting;
          return (
            <button
              key={b.key}
              type="button"
              data-testid={`cal-meeting-${m.id}`}
              onClick={() => onOpen(m)}
              style={style}
              className="absolute z-10 overflow-hidden rounded-md border border-brand-purple/30 bg-tint-purple px-1.5 py-1 text-start text-ink-1000 hover:bg-brand-purple/20"
            >
              <div className="text-[10.5px] leading-tight text-ink-700">
                {fmtIsraelTime(m.starts_at)}–{fmtIsraelTime(m.ends_at)}
              </div>
              <div className="truncate text-[12px] font-bold leading-tight">{m.title}</div>
              {m.address && (
                <div className="flex items-center gap-0.5 truncate text-[10.5px] text-ink-700">
                  <MapPin size={10} className="shrink-0" />
                  <span className="truncate">{m.address}</span>
                </div>
              )}
            </button>
          );
        }
        const s = b.session!;
        return (
          <Link
            key={b.key}
            href="/admin/sessions"
            style={style}
            className={cn(
              "absolute z-10 overflow-hidden rounded-md border border-success/30 bg-tint-mint px-1.5 py-1 text-ink-1000",
              s.canceled_at && "line-through opacity-60"
            )}
          >
            <div className="flex items-center gap-0.5 text-[10.5px] leading-tight text-ink-700">
              <Video size={10} />
              {fmtIsraelTime(s.scheduled_at)}
            </div>
            <div className="truncate text-[12px] font-bold leading-tight">סשן: {s.title}</div>
          </Link>
        );
      })}
      {legs.map(({ pair, leg }) => {
        const a = minutesOfDay(pair.from.ends_at);
        const b = minutesOfDay(pair.to.starts_at);
        const h = (b - a) * PX_PER_MIN;
        const style = h >= 22 ? { top: top(a) + 1, height: h - 2 } : { top: top(b) - 22, height: 20 };
        return (
          <div
            key={legKey(pair.from.id, pair.to.id)}
            data-testid={`cal-leg-${pair.from.id}-${pair.to.id}`}
            data-verdict={leg.verdict}
            title={verdictText(leg)}
            style={style}
            className={cn(
              "pointer-events-none absolute inset-x-1 z-20 flex items-center gap-1 overflow-hidden rounded-md border px-1.5 text-[10.5px] font-semibold",
              LEG_STYLE[leg.verdict]
            )}
          >
            <Car size={11} className="shrink-0" />
            <span className="truncate">{verdictShort(leg)}</span>
          </div>
        );
      })}
    </div>
  );
}

function DayAgenda({
  day,
  entry,
  legs,
  tasksOf,
  onNew,
  onOpen,
}: {
  day: DayInfo;
  entry: DayEntry;
  legs: DayLeg[];
  tasksOf: TasksOf;
  onNew: (ymd: string, start: string) => void;
  onOpen: (m: MeetingRow) => void;
}) {
  const items: ({ at: number; m: MeetingRow; s?: undefined } | { at: number; s: SessionItem; m?: undefined })[] = [
    ...entry.meetings.map((m) => ({ at: Date.parse(m.starts_at), m })),
    ...entry.sessions.map((s) => ({ at: Date.parse(s.scheduled_at), s })),
  ].sort((a, b) => a.at - b.at);
  return (
    <aside className="flex flex-col gap-3 rounded-[16px] border border-ink-200 bg-white p-4">
      <div>
        <div className="font-display text-[17px] font-black text-ink-1000">{civil(day.ymd, { weekday: "long", day: "numeric", month: "long" })}</div>
        <div className="text-[12.5px] text-ink-500">
          {day.heb} {day.hebYear}
        </div>
        <HolidayChips holidays={day.holidays} max={6} className="mt-1.5" />
      </div>
      {entry.allDay.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onOpen(m)}
          className="w-full rounded-md bg-brand-purple px-3 py-2 text-start text-[13px] font-bold text-white"
        >
          כל היום · {m.title}
        </button>
      ))}
      {items.length === 0 && entry.allDay.length === 0 && <p className="text-[13px] text-ink-500">אין פגישות ביום הזה.</p>}
      {items.map((it) =>
        it.m ? (
          <Fragment key={"m" + it.m.id}>
            <button
              type="button"
              onClick={() => onOpen(it.m)}
              className="w-full rounded-md border border-ink-200 px-3 py-2 text-start hover:border-brand-purple"
            >
              <div className="text-[12px] text-ink-500">
                {fmtIsraelTime(it.m.starts_at)} – {fmtIsraelTime(it.m.ends_at)}
              </div>
              <div className="text-[14px] font-bold text-ink-1000">{it.m.title}</div>
              {it.m.with_whom && <div className="text-[12.5px] text-ink-700">עם {it.m.with_whom}</div>}
              {it.m.address && (
                <div className="flex items-center gap-1 text-[12.5px] text-ink-700">
                  <MapPin size={12} className="shrink-0" />
                  {it.m.address}
                </div>
              )}
              {it.m.notes && <div className="mt-1 whitespace-pre-wrap text-[12px] text-ink-500">{it.m.notes}</div>}
              {it.m.summary && (
                <div className="mt-1 text-[12px] text-ink-700">
                  <span className="font-bold">סיכום: </span>
                  {it.m.summary.length > 160 ? it.m.summary.slice(0, 160) + "…" : it.m.summary}
                </div>
              )}
              <AgendaTaskCount tasks={tasksOf(it.m.id)} />
            </button>
            {it.m.link && (
              <a href={it.m.link} target="_blank" rel="noreferrer" className="-mt-2 inline-flex items-center gap-1 text-[12px] text-brand-purple">
                <ExternalLink size={11} />
                קישור
              </a>
            )}
            {legs
              .filter((x) => x.pair.from.id === it.m!.id)
              .map(({ pair, leg }) => (
                <div
                  key={legKey(pair.from.id, pair.to.id)}
                  data-testid={`cal-leg-card-${pair.from.id}-${pair.to.id}`}
                  data-verdict={leg.verdict}
                  className={cn("flex gap-2 rounded-md border px-3 py-2 text-[12.5px]", LEG_STYLE[leg.verdict])}
                >
                  <Car size={14} className="mt-0.5 shrink-0" />
                  <div>
                    <div className="font-semibold">{verdictText(leg)}</div>
                    <div className="text-[11.5px] opacity-80">
                      מ-{leg.fromAddress} ל-{leg.toAddress}
                    </div>
                  </div>
                </div>
              ))}
          </Fragment>
        ) : (
          <Link
            key={"s" + it.s.id}
            href="/admin/sessions"
            className={cn("rounded-md border border-success/30 bg-tint-mint px-3 py-2 text-[13px] text-ink-1000", it.s.canceled_at && "line-through opacity-60")}
          >
            <div className="flex items-center gap-1 text-[12px] text-ink-700">
              <Video size={12} />
              {fmtIsraelTime(it.s.scheduled_at)} · סשן בזום
            </div>
            <div className="font-bold">{it.s.title}</div>
          </Link>
        )
      )}
      <Button size="sm" variant="secondary" className="self-start" onClick={() => onNew(day.ymd, "10:00")}>
        <Plus size={14} /> פגישה ביום הזה
      </Button>
    </aside>
  );
}

function AgendaTaskCount({ tasks }: { tasks: TaskRow[] }) {
  if (!tasks.length) return null;
  const open = tasks.filter((t) => t.status !== "done").length;
  return (
    <div className="mt-1 inline-flex items-center gap-1 text-[11.5px] text-ink-500">
      <ListChecks size={12} />
      {tasks.length} משימות{open ? ` · ${open} פתוחות` : " · הכול בוצע"}
    </div>
  );
}

/* ---------- the list: every meeting that took place, in order, with its summary and action items ---------- */

function ListView({
  when,
  meetings,
  hebByDay,
  tasksOf,
  team,
  onOpen,
  onMeetingSaved,
  onTask,
}: {
  when: ListWhen;
  meetings: MeetingRow[];
  hebByDay: Record<string, string>;
  tasksOf: TasksOf;
  team: TeamMember[];
  onOpen: (m: MeetingRow) => void;
  onMeetingSaved: (m: MeetingRow) => void;
  onTask: OnTask;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const ordered = when === "past" ? [...meetings].reverse() : meetings;
  const shown = needle
    ? ordered.filter((m) => [m.title, m.with_whom, m.address, m.summary, m.notes].filter(Boolean).join(" ").toLowerCase().includes(needle))
    : ordered;
  const groups: { ymd: string; items: MeetingRow[] }[] = [];
  for (const m of shown) {
    const ymd = ymdOf(m.starts_at);
    const last = groups[groups.length - 1];
    if (last && last.ymd === ymd) last.items.push(m);
    else groups.push({ ymd, items: [m] });
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="relative max-w-md">
        <Search size={15} className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-ink-400" />
        <Input
          data-testid="cal-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="חיפוש בפגישות - כותרת, עם מי, כתובת, סיכום…"
          className="ps-9"
          aria-label="חיפוש בפגישות"
        />
      </div>
      {shown.length === 0 && (
        <p className="text-[13.5px] text-ink-500" data-testid="cal-list-empty">
          {needle ? "אין פגישות שמתאימות לחיפוש." : when === "past" ? "עדיין אין פגישות שהתקיימו." : "אין פגישות קרובות ביומן."}
        </p>
      )}
      {groups.map((g) => (
        <section key={g.ymd} className="flex flex-col gap-2">
          <h2 data-testid={`cal-list-day-${g.ymd}`} className="flex flex-wrap items-baseline gap-2 border-b border-ink-200 pb-1">
            <span className="font-display text-[16px] font-black text-ink-1000">{civil(g.ymd, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
            <span className="text-[12.5px] text-ink-500">{hebByDay[g.ymd] ?? ""}</span>
          </h2>
          {g.items.map((m) => (
            <article key={m.id} data-testid={`cal-list-${m.id}`} className="flex flex-col gap-2.5 rounded-[14px] border border-ink-200 bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12px] text-ink-500">
                    {m.all_day ? "כל היום" : `${fmtIsraelTime(m.starts_at)} – ${fmtIsraelTime(m.ends_at)}`}
                    {m.with_whom && ` · עם ${m.with_whom}`}
                  </div>
                  <h3 className="font-display text-[17px] font-black text-ink-1000">{m.title}</h3>
                  {m.address && (
                    <div className="flex items-center gap-1 text-[12.5px] text-ink-700">
                      <MapPin size={12} className="shrink-0" />
                      {m.address}
                    </div>
                  )}
                  {m.notes && <div className="mt-0.5 whitespace-pre-wrap text-[12px] text-ink-500">{m.notes}</div>}
                </div>
                <div className="flex items-center gap-1.5">
                  {m.link && (
                    <a href={m.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-brand-purple">
                      <ExternalLink size={11} />
                      קישור
                    </a>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => onOpen(m)}>
                    <Pencil size={13} /> עריכה
                  </Button>
                </div>
              </div>
              <SummaryBlock key={m.updated_at} meeting={m} onSaved={onMeetingSaved} />
              <MeetingTasks meeting={m} tasks={tasksOf(m.id)} team={team} onTask={onTask} />
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

function SummaryBlock({ meeting, onSaved }: { meeting: MeetingRow; onSaved: (m: MeetingRow) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(meeting.summary ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = () =>
    start(async () => {
      const r = await saveMeetingSummary(meeting.id, text);
      if (r.error || !r.meeting) setError(r.error ?? "לא הצלחנו לשמור את הסיכום. נסי שוב.");
      else {
        onSaved(r.meeting);
        setEditing(false);
      }
    });
  if (editing) {
    return (
      <div className="flex flex-col gap-2" data-testid={`cal-summary-edit-${meeting.id}`}>
        <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="מה דובר, מה סוכם, מה הוחלט…" autoFocus />
        {error && <Alert variant="danger">{error}</Alert>}
        <div className="flex gap-2">
          <Button size="sm" onClick={save} disabled={pending} data-testid={`cal-summary-save-${meeting.id}`}>
            {pending ? "שומרת…" : "שמירת הסיכום"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setEditing(false);
              setText(meeting.summary ?? "");
            }}
          >
            ביטול
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="rounded-md bg-ink-50 px-3 py-2" data-testid={`cal-summary-${meeting.id}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-bold text-ink-500">סיכום הפגישה</span>
        <button type="button" onClick={() => setEditing(true)} className="text-[12px] font-semibold text-brand-purple hover:underline">
          {meeting.summary ? "עריכת הסיכום" : "כתיבת סיכום"}
        </button>
      </div>
      {meeting.summary ? (
        <p className="mt-1 whitespace-pre-wrap text-[13px] text-ink-900">{meeting.summary}</p>
      ) : (
        <p className="mt-1 text-[12.5px] text-ink-400">אין סיכום עדיין.</p>
      )}
    </div>
  );
}

/** The meeting's action items - rows of the team's task list, linked to the meeting. Lives in the list and in the dialog. */
function MeetingTasks({ meeting, tasks, team, onTask }: { meeting: MeetingRow; tasks: TaskRow[]; team: TeamMember[]; onTask: OnTask }) {
  const [title, setTitle] = useState("");
  const [assignee, setAssignee] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const teamName = (id: string) => team.find((t) => t.id === id)?.full_name ?? "חברת צוות";
  const add = () => {
    const t = title.trim();
    if (!t) return;
    start(async () => {
      const r = await addMeetingTask(meeting.id, t, assignee || null);
      if (r.error || !r.task) setError(r.error ?? "לא הצלחנו להוסיף את המשימה. נסי שוב.");
      else {
        onTask(r.task.id, r.task);
        setTitle("");
        setError(null);
      }
    });
  };
  const toggle = (task: TaskRow) =>
    start(async () => {
      const r = await setMeetingTaskDone(task.id, task.status !== "done");
      if (r.task) onTask(r.task.id, r.task);
      else if (r.error) setError(r.error);
    });
  const remove = (task: TaskRow) => {
    if (!confirm(`למחוק את המשימה ״${task.title}״?`)) return;
    start(async () => {
      const r = await deleteMeetingTask(task.id);
      if (r.error) setError(r.error);
      else onTask(task.id, null);
    });
  };
  const open = tasks.filter((t) => t.status !== "done");
  const done = tasks.filter((t) => t.status === "done");
  return (
    <div data-testid={`cal-tasks-${meeting.id}`} className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-ink-500">
        <ListChecks size={13} /> משימות מהפגישה (Action items){tasks.length ? ` · ${open.length} פתוחות מתוך ${tasks.length}` : ""}
      </div>
      {[...open, ...done].map((t) => (
        <div key={t.id} data-testid={`cal-task-${t.id}`} data-status={t.status} className="flex items-center gap-2 text-[13px]">
          <button
            type="button"
            aria-label={t.status === "done" ? "לפתוח מחדש" : "סימון כבוצעה"}
            onClick={() => toggle(t)}
            disabled={pending}
            className={cn(
              "inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px]",
              t.status === "done" ? "border-brand-pink-deep bg-brand-pink-deep text-white" : "border-ink-400 bg-white"
            )}
          >
            {t.status === "done" && <Check size={12} />}
          </button>
          <span className={cn("min-w-0 flex-1", t.status === "done" && "text-ink-500 line-through")}>{t.title}</span>
          <span className="text-[11px] text-ink-400">{t.assignee_id ? teamName(t.assignee_id) : "ללא שיוך"}</span>
          <button type="button" aria-label="מחיקת המשימה" onClick={() => remove(t)} disabled={pending} className="text-ink-400 hover:text-danger">
            <X size={13} />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="משימה חדשה מהפגישה…"
          className="min-w-[180px] flex-1"
          aria-label="משימה חדשה"
          data-testid={`cal-task-new-${meeting.id}`}
        />
        <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-44" aria-label="אחראית">
          <option value="">ללא שיוך</option>
          {team.map((t) => (
            <option key={t.id} value={t.id}>
              {t.full_name}
            </option>
          ))}
        </Select>
        <Button type="button" size="sm" variant="secondary" onClick={add} disabled={pending || !title.trim()} data-testid={`cal-task-add-${meeting.id}`}>
          הוספה
        </Button>
      </div>
      {error && <Alert variant="danger">{error}</Alert>}
      {tasks.length > 0 && <p className="text-[11px] text-ink-400">המשימות האלה מופיעות גם ב״משימות״ של הצוות, עם האחראית והסימון ״בוצע״.</p>}
    </div>
  );
}

function MeetingDialog({
  dialog,
  meeting,
  tasks,
  team,
  onTask,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: NonNullable<Dialog>;
  meeting: MeetingRow | null;
  tasks: TaskRow[];
  team: TeamMember[];
  onTask: OnTask;
  onClose: () => void;
  onSaved: (m: MeetingRow) => void;
  onDeleted: (id: string) => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [allDay, setAllDay] = useState(meeting?.all_day ?? false);
  // Escape closes, like clicking outside.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const init = meeting
    ? { date: ymdOf(meeting.starts_at), start: hhmm(minutesOfDay(meeting.starts_at)), end: hhmm(minutesOfDay(meeting.ends_at)) }
    : { date: dialog.ymd, start: dialog.start, end: hhmm(toMinutes(dialog.start) + 60) };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const r = await saveMeeting({}, fd);
      if (r.error || !r.meeting) setError(r.error ?? "לא הצלחנו לשמור. נסי שוב.");
      else onSaved(r.meeting);
    });
  };
  const remove = () => {
    if (!meeting || !confirm(`למחוק את ״${meeting.title}״ מהיומן?`)) return;
    start(async () => {
      const r = await deleteMeeting(meeting.id);
      if (r.error) setError(r.error);
      else onDeleted(meeting.id);
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-1000/50 p-4" onClick={onClose}>
      <form
        data-testid="cal-dialog"
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-[20px] bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-[20px] font-black text-ink-1000">{meeting ? "עריכת פגישה" : "פגישה חדשה"}</h3>
          <button type="button" onClick={onClose} aria-label="סגירה" className="rounded-full p-1 text-ink-500 hover:bg-ink-100">
            <X size={18} />
          </button>
        </div>
        {error && <Alert variant="danger">{error}</Alert>}
        <input type="hidden" name="id" value={meeting?.id ?? ""} />
        <Field label="מה הפגישה" htmlFor="m-title">
          <Input id="m-title" name="title" required defaultValue={meeting?.title ?? ""} autoFocus placeholder="פגישה עם…" />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="תאריך" htmlFor="m-date">
            <Input id="m-date" name="date" type="date" dir="ltr" required defaultValue={init.date} />
          </Field>
          <Field label="מ-" htmlFor="m-start">
            <Input id="m-start" name="start" type="time" dir="ltr" defaultValue={init.start} disabled={allDay} />
          </Field>
          <Field label="עד" htmlFor="m-end">
            <Input id="m-end" name="end" type="time" dir="ltr" defaultValue={init.end} disabled={allDay} />
          </Field>
        </div>
        <Checkbox id="m-all-day" name="all_day" label="כל היום" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
        <Field label="כתובת (בשביל בדיקת זמן הנסיעה בין פגישות)" htmlFor="m-address">
          <Input id="m-address" name="address" defaultValue={meeting?.address ?? ""} placeholder="רחוב ומספר, עיר" />
        </Field>
        <Field label="עם מי" htmlFor="m-with">
          <Input id="m-with" name="with_whom" defaultValue={meeting?.with_whom ?? ""} />
        </Field>
        <Field label="קישור (Zoom / מסמך)" htmlFor="m-link">
          <Input id="m-link" name="link" dir="ltr" defaultValue={meeting?.link ?? ""} placeholder="https://…" />
        </Field>
        <Field label="הערות (לפני הפגישה)" htmlFor="m-notes">
          <Textarea id="m-notes" name="notes" rows={2} defaultValue={meeting?.notes ?? ""} />
        </Field>
        <Field label="סיכום הפגישה (אחרי)" htmlFor="m-summary">
          <Textarea id="m-summary" name="summary" rows={4} defaultValue={meeting?.summary ?? ""} placeholder="מה דובר, מה סוכם, מה הוחלט…" />
        </Field>
        {meeting ? (
          <div className="rounded-md border border-ink-200 px-3 py-2">
            <MeetingTasks meeting={meeting} tasks={tasks} team={team} onTask={onTask} />
          </div>
        ) : (
          <p className="text-[11.5px] text-ink-400">משימות (Action items) אפשר להוסיף אחרי שהפגישה נשמרת - בעריכה שלה או ב״רשימה״.</p>
        )}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex gap-2">
            <Button type="submit" disabled={pending} data-testid="cal-save">
              {pending ? "שומרת…" : meeting ? "שמירה" : "הוספה ליומן"}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              ביטול
            </Button>
          </div>
          {meeting && (
            <Button type="button" variant="ghost" className="text-danger" onClick={remove} disabled={pending} data-testid="cal-delete">
              <Trash2 size={14} /> מחיקה
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
