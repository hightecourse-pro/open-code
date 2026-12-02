// יומן: the Hebrew layer - @hebcal/core with the ISRAEL schedule (one-day chagim, no diaspora second
// days). The page computes the visible range on the server; nothing here is stored.
import { HDate, HebrewCalendar, flags } from "@hebcal/core";
import { addDays, parseYmd, weekdayOf, type DayInfo, type HolidayKind, type HolidayTag } from "./shared";

// Of hebcal's "modern" days only the national ones belong on a work calendar.
const MODERN_KEEP = new Set(["Yom HaShoah", "Yom HaZikaron", "Yom HaAtzma'ut", "Yom Yerushalayim"]);
const DROP_MASK =
  flags.SHABBAT_MEVARCHIM |
  flags.YOM_KIPPUR_KATAN |
  flags.MOLAD |
  flags.OMER_COUNT |
  flags.DAF_YOMI |
  flags.MISHNA_YOMI |
  flags.NACH_YOMI |
  flags.YERUSHALMI_YOMI |
  flags.HEBREW_DATE;
const ORDER: HolidayKind[] = ["chag", "erev", "chol", "fast", "minor", "modern", "rosh", "special", "parsha"];

function kindOf(f: number, desc: string): HolidayKind | null {
  if (f & flags.CHAG) return "chag";
  if (f & flags.CHANUKAH_CANDLES) return "minor";
  if (f & flags.EREV) return "erev";
  if (f & flags.CHOL_HAMOED) return "chol";
  if (f & (flags.MAJOR_FAST | flags.MINOR_FAST)) return "fast";
  if (f & flags.ROSH_CHODESH) return "rosh";
  if (f & flags.PARSHA_HASHAVUA) return "parsha";
  if (f & flags.SPECIAL_SHABBAT) return "special";
  if (f & flags.MODERN_HOLIDAY) return MODERN_KEEP.has(desc) ? "modern" : null;
  if (f & flags.MINOR_HOLIDAY) return desc === "Chag HaBanot" ? null : "minor";
  return null;
}

/** HDate of a civil day. Noon UTC keeps the local getters hebcal reads on the same date on any server. */
function hdOf(ymd: string): HDate {
  const { y, m, d } = parseYmd(ymd);
  return new HDate(new Date(Date.UTC(y, m - 1, d, 12)));
}
function ymdOfGreg(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Hebrew date + holidays for every day from `from` to `to` (inclusive, "YYYY-MM-DD"). */
export function dayInfos(from: string, to: string): DayInfo[] {
  const byDay = new Map<string, HolidayTag[]>();
  const events = HebrewCalendar.calendar({
    start: hdOf(from),
    end: hdOf(to),
    il: true,
    sedrot: true,
    omer: false,
    candlelighting: false,
    locale: "he-x-NoNikud",
  });
  for (const ev of events) {
    const f = ev.getFlags();
    if (f & DROP_MASK) continue;
    const kind = kindOf(f, ev.getDesc());
    if (!kind) continue;
    const ymd = ymdOfGreg(ev.getDate().greg());
    const name = ev.render("he-x-NoNikud").replace(": ", " - ");
    const list = byDay.get(ymd) ?? [];
    if (!list.some((h) => h.name === name)) list.push({ name, kind });
    byDay.set(ymd, list);
  }

  const out: DayInfo[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const hd = hdOf(d);
    // ״כ״ב כסלו תשפ״ז״ / ״א׳ אדר א׳ תשפ״ז״ - the first word is the day, the last the year.
    const words = hd.renderGematriya(true).split(" ");
    const hebYear = words.pop() ?? "";
    const dayWord = words.shift() ?? "";
    const hebMonth = words.join(" ");
    const holidays = (byDay.get(d) ?? []).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
    out.push({
      ymd: d,
      heb: `${dayWord} ${hebMonth}`,
      hebMonth,
      hebYear,
      hebDay: hd.getDate(),
      holidays,
      rest: weekdayOf(d) === 6 || holidays.some((h) => h.kind === "chag"),
    });
  }
  return out;
}

/** ״כ״ב כסלו תשפ״ז״ - the full Hebrew date of one civil day (the list view). */
export function hebDateOf(ymd: string): string {
  return hdOf(ymd).renderGematriya(true);
}

/** ״כסלו תשפ״ז״ / ״כסלו - טבת תשפ״ז״ for the range a view shows. */
export function hebRangeLabel(days: DayInfo[]): string {
  const a = days[0];
  const b = days[days.length - 1];
  if (!a || !b) return "";
  if (a.hebMonth === b.hebMonth && a.hebYear === b.hebYear) return `${a.hebMonth} ${a.hebYear}`;
  if (a.hebYear === b.hebYear) return `${a.hebMonth} - ${b.hebMonth} ${a.hebYear}`;
  return `${a.hebMonth} ${a.hebYear} - ${b.hebMonth} ${b.hebYear}`;
}
