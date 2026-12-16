/**
 * How long one chat message may be - shared by the server action (the gate)
 * and the composer (the counter), so the two never disagree.
 *
 * Until 16.12 the gate was 2000 plain characters and silent: a longer message
 * came back as a bare ״ההודעה לא נשלחה - אפשר לנסות שוב״, and trying again
 * failed the same way (a subscriber's first note to her mentor, 14.12, became
 * a support ticket). The limit is now generous and the box says so before she
 * presses send.
 */
export const MESSAGE_MAX_CHARS = 4000;
/** The HTML envelope around those characters (bold, links, lists). */
export const MESSAGE_MAX_HTML = 24000;
/** From how many characters the counter shows. */
export const MESSAGE_COUNTER_FROM = 3400;

export type SendFailReason = "empty" | "too_long" | "not_allowed" | "failed";
export type SendVerdict = { ok: true } | { ok: false; reason: SendFailReason };
