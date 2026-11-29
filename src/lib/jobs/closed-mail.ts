/**
 * Who hears that a job closed WITHOUT a hire (the owner, 29/11: ״זה צריך להיות שקוף -
 * צריך להיות כמו משרה שגויסה״): every woman who applied, except drafts (she never
 * applied), ״בפעם הבאה״ (the employer already answered her) and hired (never on such a job).
 * Shared by the server action and the admin page's counts.
 */
export function closedMailApplies(status: string): boolean {
  return status !== "draft" && status !== "declined" && status !== "hired";
}

/** Her CV was at the employer - the mail adds the line that the decision was his. */
export function closedMailForwarded(status: string, sentToClientAt: string | null): boolean {
  return status === "sent" || status === "interview" || status === "exam" || !!sentToClientAt;
}
