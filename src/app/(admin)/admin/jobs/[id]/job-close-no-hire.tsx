"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { closeJobWithoutHire, sendJobClosedEmails } from "@/app/(admin)/admin/actions";

type Outcome = { ok: boolean; sent: number; skipped: number; failed: number; error?: string };

/**
 * ״סגירה ללא גיוס״ with the applicants told (the owner, 29/11: ״זה צריך להיות שקוף -
 * צריך להיות כמו משרה שגויסה״). mode="close": the confirm says how many women will
 * hear, the close mails them and the result line says what happened. mode="complete":
 * after the close - the stamp count, and a button that reaches whoever is still missing.
 */
export function JobCloseNoHire({ jobId, mode, pending, total }: { jobId: string; mode: "close" | "complete"; pending: number; total: number }) {
  const [result, setResult] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();

  const describe = (r: Outcome, closed: boolean): string => {
    if (!r.ok) return r.error ?? "משהו השתבש - נסי שוב.";
    const parts = [`המייל נשלח ל-${r.sent} מועמדות`];
    if (r.skipped) parts.push(`${r.skipped} כבר קיבלו`);
    if (r.failed) parts.push(`${r.failed} לא נשלחו (״להשלים שליחה״ ישלים)`);
    return (closed ? "המשרה נסגרה. " : "") + parts.join(" · ");
  };

  if (mode === "close") {
    const who = pending === 0 ? "אין מועמדות שיקבלו מייל." : `המייל ״המשרה נסגרה ללא גיוס״ יישלח ל-${pending} מועמדות (מי שכבר קיבלה ״בפעם הבאה״ - לא).`;
    return (
      <span className="inline-flex items-center gap-2 flex-wrap">
        <button
          type="button"
          disabled={busy}
          data-testid="job-close-no-hire"
          onClick={() => {
            if (!window.confirm(`לסגור את המשרה ללא גיוס? היא תרד מהלוח. ${who}`)) return;
            start(async () => {
              const r = await closeJobWithoutHire(jobId);
              setResult(describe(r, true));
              router.refresh();
            });
          }}
          className="inline-flex items-center rounded-full border border-ink-300 text-ink-700 text-[12.5px] font-semibold px-3.5 py-1.5 hover:border-danger hover:text-danger transition-colors disabled:opacity-50 cursor-pointer"
        >
          {busy ? "סוגרת ושולחת…" : "סגירה ללא גיוס"}
        </button>
        {result && <span data-testid="job-close-no-hire-result" className="text-[12px] font-semibold text-ink-700">{result}</span>}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2 flex-wrap">
      <span data-testid="job-closed-mail-summary" className="text-[12px] text-ink-600">
        ✉️ מייל ״המשרה נסגרה ללא גיוס״ נשלח ל-{total - pending} מתוך {total} מועמדות
      </span>
      {pending > 0 && (
        <button
          type="button"
          disabled={busy}
          data-testid="job-closed-mail-complete"
          onClick={() => {
            if (!window.confirm(`לשלוח עכשיו את מייל הסגירה ל-${pending} המועמדות שעוד לא קיבלו אותו?`)) return;
            start(async () => {
              const r = await sendJobClosedEmails(jobId);
              setResult(describe(r, false));
              router.refresh();
            });
          }}
          className="rounded-full border border-[#DDC9EC] bg-tint-purple text-brand-purple text-[12px] font-bold px-3 py-1 hover:brightness-95 disabled:opacity-50 cursor-pointer"
        >
          {busy ? "שולחת…" : "להשלים שליחה"}
        </button>
      )}
      {result && <span data-testid="job-closed-mail-result" className="text-[12px] font-semibold text-ink-700">{result}</span>}
    </span>
  );
}
