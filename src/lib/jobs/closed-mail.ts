/**
 * Who hears that a job closed WITHOUT a hire (the owner, 29/11: ״זה צריך להיות שקוף -
 * צריך להיות כמו משרה שגויסה״): every woman who applied, except drafts (she never
 * applied), ״בפעם הבאה״ (the employer already answered her) and hired (never on such a job).
 * Shared by the server action and the admin page's counts. The members never read ״ללא גיוס״
 * (the owner, 29/11) - the mail and the chip say ״המשרה נסגרה״; the label stays in the admin.
 */
export function closedMailApplies(status: string): boolean {
  return status !== "draft" && status !== "declined" && status !== "hired";
}
