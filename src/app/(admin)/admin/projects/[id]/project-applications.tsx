import Link from "next/link";
import { ExternalLink, Inbox } from "lucide-react";
import { Avatar, Badge } from "@/components/ui";
import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import { APPLICATION_STATUS_ADMIN, parseFreelanceAnswers, showFreelanceAnswer } from "@/lib/freelance";
import { displaySystemUrl } from "@/lib/member-systems";
import type { FreelanceApplication, FreelanceProjectStatus } from "@/types/database";
import { chooseFreelanceApplicant, saveFreelanceApplicationNote, setFreelanceApplicationStatus } from "../actions";

export interface ApplicantRow {
  app: FreelanceApplication;
  name: string;
  initials: string;
  meta: string;
}

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

const btn = "inline-flex items-center justify-center rounded-sm px-3 py-1.5 text-[12.5px] font-display font-semibold border transition-colors cursor-pointer disabled:opacity-50";
const btnPrimary = `${btn} bg-brand-gradient text-white border-transparent hover:brightness-105`;
const btnSecondary = `${btn} bg-white text-brand-purple border-brand-purple hover:bg-tint-purple`;
const btnQuiet = `${btn} bg-white text-ink-700 border-ink-200 hover:border-ink-400`;

/**
 * The applications of one project, for the team: who applied, her answers,
 * and the three moves - invite to the Zoom interview, choose, or not this
 * time. Every move mails her (best-effort) and the member page updates.
 */
export function ProjectApplications({
  projectId,
  projectStatus,
  rows,
  questions,
}: {
  projectId: string;
  projectStatus: FreelanceProjectStatus;
  rows: ApplicantRow[];
  questions: { id: string; question: string }[];
}) {
  if (rows.length === 0) {
    return (
      <div className="flex items-center gap-3 text-sm text-ink-500 py-2" data-testid="project-applications-empty">
        <Inbox size={18} className="text-ink-400" />
        {projectStatus === "draft" ? "הפרויקט עוד לא פורסם - ההגשות יגיעו אחרי הפרסום." : "עוד אין הגשות לפרויקט הזה."}
      </div>
    );
  }
  const chosen = rows.find((r) => r.app.status === "chosen");
  return (
    <div className="flex flex-col gap-3" data-testid="project-applications">
      {chosen && (
        <p className="text-[13px] text-success font-semibold bg-tint-mint/60 border border-[#BFE4D1] rounded-md px-3 py-2">
          נבחרה: {chosen.name} - שאר ההגשות סומנו ״לא נבחרה״ וקיבלו עדכון.
        </p>
      )}
      <ul className="flex flex-col divide-y divide-ink-100">
        {rows.map(({ app, name, initials, meta }) => {
          const answers = parseFreelanceAnswers(app.answers);
          const st = APPLICATION_STATUS_ADMIN[app.status];
          const live = projectStatus === "open" || projectStatus === "interviews";
          return (
            <li key={app.id} className="py-3.5 flex flex-col gap-2.5" data-testid="project-application" data-status={app.status}>
              <div className="flex items-center gap-3 flex-wrap">
                <Avatar initials={initials} size="sm" />
                <div className="min-w-0">
                  <Link href={`/admin/members/${app.applicant_id}`} className="font-display font-bold text-[14.5px] text-ink-1000 hover:text-brand-purple">
                    {name}
                  </Link>
                  <div className="text-[12px] text-ink-500 truncate">{meta}</div>
                </div>
                <span className="text-[12px] text-ink-500">הוגשה {WHEN.format(new Date(app.created_at))}</span>
                <Badge variant={st.variant} className="px-2.5 py-0.5 text-[11px] ms-auto">
                  {st.label}
                </Badge>
              </div>

              {/* her pitch is the first thing the team reads */}
              <p className="text-[13.5px] text-ink-900 leading-relaxed whitespace-pre-line bg-ink-50 rounded-md px-3.5 py-2.5">
                <span className="text-[11.5px] font-semibold text-ink-500 block mb-0.5">למה דווקא היא</span>
                {showFreelanceAnswer(answers.pitch)}
              </p>
              {typeof answers.portfolio_url === "string" && (
                <a href={answers.portfolio_url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 text-[12.5px] text-brand-purple font-semibold underline break-all self-start">
                  {answers.portfolio_url} <ExternalLink size={11} />
                </a>
              )}
              {/* המערכות שבנתה (the owner, 30/12): link, short description, client - as she had them when she applied */}
              {answers.systems && answers.systems.length > 0 && (
                <div className="text-[13px]" data-testid="app-systems">
                  <div className="text-[11.5px] font-semibold text-ink-500 mb-1">המערכות שבנתה ({answers.systems.length})</div>
                  <ul className="flex flex-col gap-1">
                    {answers.systems.map((s, i) => (
                      <li key={i} className="flex items-baseline gap-2 flex-wrap">
                        <a href={s.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 text-brand-purple font-semibold underline break-all">
                          {displaySystemUrl(s.url)} <ExternalLink size={11} />
                        </a>
                        <span className="text-ink-900">{s.description}</span>
                        {s.client && <span className="text-ink-500">· לקוח: {s.client}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {questions.length > 0 && (
                <details className="text-[13px]">
                  <summary className="cursor-pointer text-brand-purple font-semibold">כל התשובות ({questions.length})</summary>
                  <dl className="mt-2 flex flex-col gap-1.5 ps-3 border-s-2 border-ink-100">
                    {questions.map((q) => (
                      <div key={q.id}>
                        <dt className="text-[11.5px] font-semibold text-ink-500">{q.question}</dt>
                        <dd className="text-ink-900 whitespace-pre-line">{showFreelanceAnswer(answers[q.id])}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}

              {/* the moves */}
              <div className="flex items-center gap-2 flex-wrap">
                {app.status === "submitted" && live && (
                  <form action={setFreelanceApplicationStatus.bind(null, app.id, projectId, "interview")} className="flex items-center gap-2 flex-wrap">
                    <input
                      name="note"
                      placeholder="שורה למייל ההזמנה (רשות) - למשל: נתקשר ביום ג׳"
                      maxLength={500}
                      className="h-8 min-w-[260px] rounded-sm border border-ink-300 bg-white px-2.5 text-[12.5px]"
                      aria-label="שורה למייל ההזמנה לראיון"
                    />
                    <button type="submit" className={btnPrimary} data-testid="app-invite">
                      לזמן לראיון זום
                    </button>
                  </form>
                )}
                {app.status === "interview" && live && (
                  <ConfirmActionButton
                    action={async () => {
                      "use server";
                      await chooseFreelanceApplicant(app.id, projectId);
                    }}
                    message={`לבחור את ${name} לפרויקט? הפרויקט ייסגר כ״נבחרה שותפה״, היא תקבל מייל, ושאר המגישות יסומנו ״לא נבחרה״ ויקבלו עדכון.`}
                    className={btnPrimary}
                  >
                    נבחרה
                  </ConfirmActionButton>
                )}
                {(app.status === "submitted" || app.status === "interview") && live && (
                  <ConfirmActionButton
                    action={async () => {
                      "use server";
                      await setFreelanceApplicationStatus(app.id, projectId, "declined");
                    }}
                    message={`לסמן את ההגשה של ${name} כ״לא נבחרה״? היא תקבל מייל עדכון.`}
                    className={btnQuiet}
                  >
                    לא הפעם
                  </ConfirmActionButton>
                )}
                {app.status === "interview" && live && (
                  <form action={setFreelanceApplicationStatus.bind(null, app.id, projectId, "submitted")}>
                    <button type="submit" className={btnQuiet}>
                      חזרה ל״הוגשה״
                    </button>
                  </form>
                )}
                {app.status === "declined" && live && (
                  <form action={setFreelanceApplicationStatus.bind(null, app.id, projectId, "submitted")}>
                    <button type="submit" className={btnSecondary}>
                      להחזיר ל״הוגשה״
                    </button>
                  </form>
                )}
                {app.status === "chosen" && (
                  <ConfirmActionButton
                    action={async () => {
                      "use server";
                      await setFreelanceApplicationStatus(app.id, projectId, "interview");
                    }}
                    message={`לבטל את הבחירה ב${name}? הפרויקט יחזור למצב ראיונות. שאר המגישות נשארות ״לא נבחרה״ - אפשר להחזיר כל אחת ידנית.`}
                    className={btnQuiet}
                  >
                    ביטול הבחירה
                  </ConfirmActionButton>
                )}
              </div>

              {/* the team's note - never hers */}
              <form action={saveFreelanceApplicationNote.bind(null, app.id, projectId)} className="flex items-start gap-2">
                <textarea
                  name="note"
                  defaultValue={app.admin_note ?? ""}
                  rows={1}
                  maxLength={2000}
                  placeholder="הערה פנימית לצוות (מהראיון, התרשמות…) - לא מוצגת לה"
                  className="flex-1 rounded-sm border border-ink-200 bg-white px-2.5 py-1.5 text-[12.5px] min-h-8"
                />
                <button type="submit" className={btnQuiet}>
                  שמירת הערה
                </button>
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
