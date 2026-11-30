/**
 * The annual course commits her to a year of membership, counted from the day she
 * paid for the course (the owner, 30/11: ״הן לא אמורות להיות יכולות לבטל שנה… מתאריך
 * התשלום״). Pure helpers - the subscription card (client) and the server share them.
 */
export const COURSE_LOCK_MONTHS = 12;

const DATE_HE = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jerusalem" });

/** The first day she may cancel again: the course payment day plus the lock. */
export function courseLockEnd(paidAt: string | Date): Date {
  const d = new Date(paidAt);
  d.setMonth(d.getMonth() + COURSE_LOCK_MONTHS);
  return d;
}

export function courseLockText(until: Date): string {
  return `המנוי כולל התחייבות לשנה בגלל הקורס השנתי - אפשר לבטל החל מ-${DATE_HE.format(until)}.`;
}

export function formatDateHe(d: string | Date): string {
  return DATE_HE.format(new Date(d));
}
