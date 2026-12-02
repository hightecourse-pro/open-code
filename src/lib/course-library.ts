// The library rule, shared by the action and the screen: the next course swap
// unlocks one month after she TOOK the current course - a rolling month from
// the request itself (the owner's "עבר חודש מבקשת הקורס הקודם"), not a
// calendar month.

export function swapEligibleAt(takenAtIso: string): Date {
  const d = new Date(takenAtIso);
  d.setMonth(d.getMonth() + 1);
  return d;
}

/**
 * The ״חדש״ pill in the library (the owner, 2/12: the Hightecourse 2026
 * recordings go in ״עם אינדיקציה של חדש״): a unit (קוביה) counts as new for
 * NEW_UNIT_DAYS after it was added, so the pill appears when a course is
 * created or gets a fresh year cycle, and retires on its own.
 */
export const NEW_UNIT_DAYS = 60;

export function unitIsNew(createdAtIso: string | null | undefined, now: Date = new Date()): boolean {
  if (!createdAtIso) return false;
  const age = now.getTime() - new Date(createdAtIso).getTime();
  return age >= 0 && age < NEW_UNIT_DAYS * 24 * 60 * 60 * 1000;
}

/**
 * The team cancelled her choice from the admin screen (the owner, 18/9:
 * "לבטל בחירה של קורס כדי שתוכל לבחור אחד אחר"). A released take does not
 * start the rolling month - she may pick a new course right away.
 * Marker: a returned row whose last_switch_month was cleared (every take
 * written by startCourse sets it, so null only ever means "released").
 * TODO: promote to a released_at column once migrations can run again.
 */
export function releasedByTeam(e: { status: string; last_switch_month: string | null }): boolean {
  return e.status === "returned" && e.last_switch_month === null;
}

export const COURSE_DATE_HE = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  timeZone: "Asia/Jerusalem",
});
