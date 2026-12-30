import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Building2, CalendarDays, ExternalLink, Layers, Lock } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { isSubscriber, requireCommunityAccess } from "@/lib/auth";
import { Alert, Badge } from "@/components/ui";
import { UpgradeCard } from "@/components/patterns/upgrade-prompt";
import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import { APPLICATION_STATUS_MEMBER, PROJECT_STATUS_MEMBER, acceptsApplications, parseFreelanceAnswers, payView, showFreelanceAnswer } from "@/lib/freelance";
import type { FreelanceProject, MemberSystem } from "@/types/database";
import { displaySystemUrl } from "@/lib/member-systems";
import { EngagementLabel, PayStub } from "../shared";
import { withdrawProjectApplication } from "../actions";
import { ProjectApplyForm } from "./apply-form";

export const metadata: Metadata = { title: "פרויקט בזירה" };
export const dynamic = "force-dynamic";

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Jerusalem" });

/**
 * One project: the money band, the brief as the team wrote it, and the door -
 * the application form for a subscriber, the upgrade card for a free member,
 * ״ההגשה שלך״ with the status once she applied.
 */
export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ applied?: string; withdrawn?: string }> }) {
  const [{ id }, { applied, withdrawn }] = await Promise.all([params, searchParams]);
  const profile = await requireCommunityAccess();
  const subscriber = isSubscriber(profile);
  const supabase = await createClient();

  // RLS: a draft or hidden project is the team's alone.
  const { data: projectRaw } = await supabase.from("freelance_projects").select("*").eq("id", id).maybeSingle();
  if (!projectRaw) notFound();
  const project = projectRaw as FreelanceProject;

  const [{ data: questions }, { data: mine }, { data: systemsRaw }] = await Promise.all([
    supabase
      .from("freelance_project_questions")
      .select("id, question, required, answer_type, options, sort_order")
      .eq("project_id", id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.from("freelance_applications").select("id, status, answers, created_at").eq("project_id", id).eq("applicant_id", profile.id).maybeSingle(),
    // המערכות שבניתי (30/12): her list, edited right here and copied into the application
    supabase.from("member_systems").select("*").eq("profile_id", profile.id).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
  ]);
  const systems = (systemsRaw ?? []) as MemberSystem[];
  const qs = (questions ?? []).map((q) => ({
    id: q.id,
    question: q.question,
    required: q.required !== false,
    answer_type: q.answer_type,
    options: Array.isArray(q.options) ? q.options.filter((o): o is string => typeof o === "string") : [],
  }));
  const pay = payView(project);
  const open = acceptsApplications(project);
  const myAnswers = mine ? parseFreelanceAnswers(mine.answers) : null;
  const mentorWaiting = profile.role === "mentor" && profile.status !== "active";

  return (
    <div className="flex flex-col gap-5 max-w-[760px]">
      <Link href="/projects" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple hover:underline self-start">
        <ArrowRight size={15} /> זירת הפרויקטים
      </Link>

      <div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <EngagementLabel engagement={project.engagement} percent={project.partner_percent} />
          {project.status !== "open" && (
            <Badge variant="gray" className="px-2.5 py-1 text-[11.5px]">
              {PROJECT_STATUS_MEMBER[project.status]}
            </Badge>
          )}
        </div>
        <h1 className="font-display text-[34px] md:text-[40px] font-black text-ink-1000 mt-2 leading-[1.05] tracking-[-0.01em]">{project.title}</h1>
        <p className="inline-flex items-center gap-1.5 text-[13.5px] text-ink-700 mt-2.5">
          <Building2 size={14} className="text-brand-purple" /> {project.business_name || "בעל עסק מהקהילה"}
          {project.duration_note && (
            <>
              <span className="text-ink-300">·</span>
              <CalendarDays size={14} className="text-ink-500" /> {project.duration_note}
            </>
          )}
        </p>
        {project.summary && <p className="text-[16px] text-ink-900 leading-relaxed mt-3">{project.summary}</p>}
      </div>

      {applied === "1" && (
        <Alert variant="success" title="ההגשה שלך נכנסה">
          השלב הבא - ראיון זום קצר איתנו. נעדכן אותך כאן ובמייל.
        </Alert>
      )}
      {withdrawn === "1" && <Alert variant="info">ההגשה שלך הוסרה. כל עוד הפרויקט פתוח - אפשר להגיש מחדש.</Alert>}

      <PayStub pay={pay} size="full" />

      {(project.description_html || project.description) && (
        <section className="rounded-[22px] border border-ink-200 bg-white p-6 shadow-sm" data-testid="project-brief">
          <h2 className="font-display text-lg font-black text-ink-1000 mb-3">מה נדרש</h2>
          {project.description_html ? (
            <div
              dir="rtl"
              className={[
                "font-body text-[15px] leading-relaxed text-ink-900",
                "[&_ul]:list-disc [&_ul]:ps-5 [&_ul]:my-1.5 [&_ol]:list-decimal [&_ol]:ps-5 [&_ol]:my-1.5",
                "[&_h3]:font-display [&_h3]:font-bold [&_h3]:text-base [&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-brand-purple",
                "[&_a]:text-brand-purple [&_a]:underline",
                "[&_p]:my-1.5 [&_b]:text-ink-1000 [&_strong]:text-ink-1000",
              ].join(" ")}
              dangerouslySetInnerHTML={{ __html: project.description_html }}
            />
          ) : (
            <p className="t-body whitespace-pre-line text-ink-900">{project.description}</p>
          )}
          {project.tech_tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-4">
              {project.tech_tags.map((t) => (
                <Badge key={t} variant="tech" className="px-2.5 py-0.5 text-[11.5px]">
                  {t}
                </Badge>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ── the door ── */}
      {mine && myAnswers ? (
        <section className="rounded-[22px] border border-[#DDC9EC] bg-white p-6 shadow-sm flex flex-col gap-3" data-testid="my-project-application">
          <div className="flex items-baseline gap-3 flex-wrap">
            <h2 className="font-display text-lg font-black text-ink-1000">ההגשה שלך</h2>
            <span className="text-[12.5px] text-ink-500">{WHEN.format(new Date(mine.created_at))}</span>
            <span className={`ms-auto font-bold text-[14px] ${APPLICATION_STATUS_MEMBER[mine.status].cls}`} data-testid="my-project-status">
              {APPLICATION_STATUS_MEMBER[mine.status].label}
            </span>
          </div>
          {mine.status === "interview" && (
            <Alert variant="info" title="ראיון זום">
              הצוות יתאם איתך את המועד בימים הקרובים.
            </Alert>
          )}
          {mine.status === "chosen" && (
            <Alert variant="success" title="נבחרת לפרויקט">
              מזל טוב. הצוות ייצור איתך קשר להתנעה - היכרות עם בעל העסק, הסכם ולוח זמנים.
            </Alert>
          )}
          <dl className="flex flex-col gap-2.5 text-[14px]">
            {qs.map((q) => (
              <div key={q.id}>
                <dt className="font-semibold text-ink-700 text-[12.5px]">{q.question}</dt>
                <dd className="text-ink-900 whitespace-pre-line">{showFreelanceAnswer(myAnswers[q.id])}</dd>
              </div>
            ))}
            <div>
              <dt className="font-semibold text-ink-700 text-[12.5px]">למה דווקא את</dt>
              <dd className="text-ink-900 whitespace-pre-line">{showFreelanceAnswer(myAnswers.pitch)}</dd>
            </div>
            {typeof myAnswers.portfolio_url === "string" && (
              <div>
                <dt className="font-semibold text-ink-700 text-[12.5px]">העבודות שלך</dt>
                <dd>
                  <a href={myAnswers.portfolio_url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 text-brand-purple font-semibold underline break-all">
                    {myAnswers.portfolio_url} <ExternalLink size={12} />
                  </a>
                </dd>
              </div>
            )}
            {myAnswers.systems && myAnswers.systems.length > 0 && (
              <div data-testid="my-project-systems">
                <dt className="font-semibold text-ink-700 text-[12.5px]">המערכות שצירפת ({myAnswers.systems.length})</dt>
                <dd>
                  <ul className="flex flex-col gap-1 mt-0.5">
                    {myAnswers.systems.map((s, i) => (
                      <li key={i} className="flex items-baseline gap-2 flex-wrap text-[13.5px]">
                        <a href={s.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 text-brand-purple font-semibold underline break-all">
                          {displaySystemUrl(s.url)} <ExternalLink size={11} />
                        </a>
                        <span className="text-ink-900">{s.description}</span>
                        {s.client && <span className="text-ink-500">· לקוח: {s.client}</span>}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            )}
          </dl>
          {mine.status === "submitted" && open && (
            <ConfirmActionButton
              action={async () => {
                "use server";
                await withdrawProjectApplication(project.id);
              }}
              message="להסיר את ההגשה לפרויקט הזה? היא תימחק לגמרי - ותמיד אפשר להגיש מחדש כל עוד הפרויקט פתוח."
              className="self-start text-[13px] font-semibold text-ink-500 hover:text-danger underline"
            >
              הסרת ההגשה שלי
            </ConfirmActionButton>
          )}
        </section>
      ) : !subscriber ? (
        <UpgradeCard title="ההגשה לפרויקט פתוחה למנויות הקהילה" body="להגיש, להתראיין בזום ולהיבחר - עם מנוי פעיל." mentorWaiting={mentorWaiting} />
      ) : !open ? (
        <section className="rounded-[22px] border border-ink-300 bg-ink-50 px-5 py-4 flex items-center gap-3 text-[13.5px] text-ink-900" data-testid="project-not-open">
          <Lock size={17} className="text-ink-700 shrink-0" />
          <span>
            <b>{project.status === "interviews" ? "ההגשות לפרויקט הזה נסגרו - הצוות בראיונות." : "הפרויקט הזה נסגר."}</b>{" "}
            <Link href="/projects" className="font-semibold text-brand-purple underline">
              לפרויקטים הפתוחים
            </Link>
          </span>
        </section>
      ) : (
        <section className="rounded-[22px] border border-ink-200 bg-white p-6 shadow-sm flex flex-col gap-5">
          <h2 className="font-display text-lg font-black text-ink-1000">הגשת מועמדות</h2>
          {/* המערכות שבניתי (the owner, 30/12): her systems - link, short description, client - travel with the application */}
          <div className="rounded-[16px] border border-[#DDC9EC] bg-tint-purple/30 p-4 flex flex-col gap-2.5" data-testid="apply-systems">
            <div className="flex items-baseline gap-2 flex-wrap">
              <h3 className="font-display text-[15px] font-bold text-ink-1000 flex items-center gap-1.5">
                <Layers size={15} className="text-brand-purple" /> פיתוח מערכות עצמאיות ({systems.length})
              </h3>
              <span className="text-[12.5px] text-ink-500">
                מצורפות להגשה. ממלאים פעם אחת, בפרופיל -{" "}
                <Link href="/profile#systems" target="_blank" rel="noopener" className="font-semibold text-brand-purple underline">
                  לעדכון הרשימה
                </Link>
              </span>
            </div>
            {systems.length === 0 ? (
              <p className="text-[13px] text-ink-700" data-testid="apply-systems-empty">
                עוד לא מילאת את הרשימה - לינק למערכת החיה, תיאור קצר ומי הלקוח, לכל מערכת שבנית.
              </p>
            ) : (
              <ul className="flex flex-col gap-1" data-testid="apply-systems-list">
                {systems.map((s) => (
                  <li key={s.id} className="flex items-baseline gap-2 flex-wrap text-[13.5px]">
                    <a href={s.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 text-brand-purple font-semibold underline break-all">
                      {displaySystemUrl(s.url)} <ExternalLink size={11} />
                    </a>
                    <span className="text-ink-900">{s.description}</span>
                    {s.client && <span className="text-ink-500">· לקוח: {s.client}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <ProjectApplyForm projectId={project.id} questions={qs} pay={pay} sharePercent={project.community_share_percent} />
        </section>
      )}
    </div>
  );
}
