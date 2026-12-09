"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { HeartHandshake, Sparkles } from "lucide-react";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { FormDraft } from "@/components/patterns/form-draft";
import { formatNis, type PayView } from "@/lib/freelance";
import type { FreelanceAnswerType } from "@/types/database";
import { applyToProject, type ProjectApplyState } from "../actions";

export interface ProjectQuestion {
  id: string;
  question: string;
  required: boolean;
  answer_type: FreelanceAnswerType;
  options: string[];
}

/**
 * The application form of a project: the team's questions (by answer type),
 * ״למה דווקא את״, a link to her work, and the acknowledgement of the
 * community's share - the submit stays off until she ticks it.
 */
export function ProjectApplyForm({ projectId, questions, pay, sharePercent }: { projectId: string; questions: ProjectQuestion[]; pay: PayView | null; sharePercent: number }) {
  const [state, action, pending] = useActionState<ProjectApplyState, FormData>(applyToProject.bind(null, projectId), {});
  const [ack, setAck] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-5" data-testid="project-apply-form">
      {/* Half-filled answers survive a hop to another page; a successful submit redirects and the draft ages out. */}
      <FormDraft storageKey={`draft:project:${projectId}`} remote />

      <div className="flex gap-2.5 items-start bg-tint-indigo border border-[#C9D2F0] rounded-md p-3 px-4 text-[13.5px] text-ink-700">
        <Sparkles size={18} className="text-brand-indigo shrink-0 mt-0.5" />
        <span>
          רגע לפני - כדאי לוודא שהפרופיל שלך מעודכן, כי הוא חלק ממה שנציג לבעל העסק.{" "}
          <Link href="/profile" target="_blank" rel="noopener" className="text-brand-purple font-semibold">
            לעדכון הפרופיל
          </Link>
        </span>
      </div>

      {questions.map((q, i) => (
        <Field key={q.id} label={`${i + 1}. ${q.question}${q.required ? "" : " (רשות)"}`} htmlFor={q.answer_type === "multiselect" ? undefined : `q_${q.id}`}>
          {q.answer_type === "number" ? (
            <Input id={`q_${q.id}`} name={`q_${q.id}`} type="number" step="any" inputMode="decimal" required={q.required} placeholder="התשובה שלך במספר…" className="max-w-52" />
          ) : q.answer_type === "select" ? (
            q.options.length <= 4 ? (
              <div className="flex flex-col gap-2 rounded-sm border border-ink-300 bg-ink-0 px-3.5 py-3">
                {q.options.map((opt) => (
                  <label key={opt} className="inline-flex items-center gap-2.5 cursor-pointer text-sm text-ink-900">
                    <input type="radio" name={`q_${q.id}`} value={opt} required={q.required} className="accent-[#E0418D] w-4 h-4" />
                    {opt}
                  </label>
                ))}
              </div>
            ) : (
              <Select id={`q_${q.id}`} name={`q_${q.id}`} required={q.required} defaultValue="">
                <option value="" disabled>
                  בחרי…
                </option>
                {q.options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </Select>
            )
          ) : q.answer_type === "multiselect" ? (
            <div className="flex flex-col gap-2 rounded-sm border border-ink-300 bg-ink-0 px-3.5 py-3">
              {q.options.map((opt) => (
                <Checkbox key={opt} name={`q_${q.id}`} value={opt} label={opt} />
              ))}
              <span className="text-xs text-ink-500">אפשר לסמן כמה</span>
            </div>
          ) : (
            <Textarea id={`q_${q.id}`} name={`q_${q.id}`} required={q.required} placeholder="התשובה שלך…" />
          )}
        </Field>
      ))}

      <Field label={`${questions.length + 1}. למה דווקא את לפרויקט הזה?`} htmlFor="pitch">
        <Textarea id="pitch" name="pitch" required placeholder="ניסיון רלוונטי, מה כבר בנית, איך היית ניגשת לפרויקט - זו ההזדמנות שלך לבלוט 💜" />
      </Field>

      <Field label={`${questions.length + 2}. קישור לעבודות שלך - GitHub, אתר או תיק עבודות (רשות)`} htmlFor="portfolio_url">
        <Input id="portfolio_url" name="portfolio_url" type="url" dir="ltr" placeholder="https://" inputMode="url" />
      </Field>

      {/* ״צריך להיות ברור ש-10% מהתשלום הוא לעמותה על הליווי״ - said once more, in her numbers, and ticked. */}
      <div className="rounded-[16px] border border-[#F2BBC8] bg-tint-pink/60 px-4 py-3.5 flex flex-col gap-2" data-testid="project-ack">
        <div className="flex items-start gap-2.5 text-[13.5px] text-ink-900 leading-relaxed">
          <HeartHandshake size={18} className="text-brand-pink-deep shrink-0 mt-0.5" />
          <span>
            <b className="font-display">{sharePercent}% מהתשלום על הפרויקט הולכים לעמותת קוד פתוח - על הליווי.</b>
            {pay ? (
              <>
                {" "}
                בפרויקט הזה: מתוך <b dir="ltr">{formatNis(pay.total)}</b> {pay.per} - <b dir="ltr">{formatNis(pay.freelancer)}</b> אלייך,{" "}
                <b dir="ltr">{formatNis(pay.community)}</b> לעמותה.
              </>
            ) : (
              " הסכום המדויק נקבע בשיחה עם בעל העסק, והחלוקה נשארת אותה חלוקה."
            )}
          </span>
        </div>
        {/* The box itself carries no name: FormDraft restores named checkboxes straight into the DOM
            (past React's state) and the two would disagree after a withdraw-and-reapply. The field the
            server reads is the hidden input, rendered only while the box is ticked. */}
        <Checkbox checked={ack} onChange={(e) => setAck(e.target.checked)} label={<span className="font-semibold">קראתי ואני מאשרת</span>} data-testid="project-ack-box" />
        {ack && <input type="hidden" name="ack_share" value="1" />}
      </div>

      {state.error && <Alert variant="danger">{state.error}</Alert>}

      <Button type="submit" disabled={pending || !ack} className="self-start" data-testid="project-apply-submit">
        {pending ? "שולח את ההגשה…" : "שליחת ההגשה 💜"}
      </Button>
    </form>
  );
}
