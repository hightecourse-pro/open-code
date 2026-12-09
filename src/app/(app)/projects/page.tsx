import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Gem, Handshake, Lock, Sparkles, Zap } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSubscriber, requireCommunityAccess } from "@/lib/auth";
import { UpgradeCard } from "@/components/patterns/upgrade-prompt";
import { APPLICATION_STATUS_MEMBER, ENGAGEMENT_BLURB, ENGAGEMENT_LABEL, PROJECT_STATUS_MEMBER, isClosedProject } from "@/lib/freelance";
import type { FreelanceApplicationStatus, FreelanceProject } from "@/types/database";
import { ProjectCard } from "./project-card";
import { HowItWorks, ShareNote } from "./shared";

export const metadata: Metadata = { title: "זירת הפרויקטים" };
// A project the team just opened shows at once.
export const dynamic = "force-dynamic";

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", timeZone: "Asia/Jerusalem" });

/**
 * זירת הפרויקטים (the owner, 9/12): real projects from business owners, for
 * the community's subscribers. Everyone signed in may look (״השאר לראות״); a
 * subscriber applies, is invited to a Zoom interview, and may be chosen. The
 * money is said plainly on every card, with the nonprofit's share for the
 * accompaniment next to hers.
 */
export default async function ProjectsArenaPage() {
  const profile = await requireCommunityAccess();
  const subscriber = isSubscriber(profile);
  const supabase = await createClient();

  const [{ data: projectsRaw }, { data: mineRaw }] = await Promise.all([
    supabase
      .from("freelance_projects")
      .select("*")
      .eq("is_visible", true)
      .neq("status", "draft")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(120),
    supabase.from("freelance_applications").select("project_id, status, created_at").eq("applicant_id", profile.id),
  ]);
  const projects = (projectsRaw ?? []) as FreelanceProject[];
  const myStatus = new Map<string, FreelanceApplicationStatus>((mineRaw ?? []).map((a) => [a.project_id, a.status]));

  const active = projects.filter((p) => !isClosedProject(p.status));
  const closed = projects.filter((p) => isClosedProject(p.status));
  const openCount = active.filter((p) => p.status === "open").length;

  // How many applications the open projects gathered - a count, nothing more
  // (members see only their own rows, so the service role counts).
  let applicationsCount = 0;
  const openIds = active.map((p) => p.id);
  if (openIds.length > 0) {
    const { count } = await createAdminClient()
      .from("freelance_applications")
      .select("id", { count: "exact", head: true })
      .in("project_id", openIds);
    applicationsCount = count ?? 0;
  }

  const mine = projects
    .filter((p) => myStatus.has(p.id))
    .map((p) => ({ project: p, status: myStatus.get(p.id)!, at: (mineRaw ?? []).find((a) => a.project_id === p.id)?.created_at ?? null }));

  const mentorWaiting = profile.role === "mentor" && profile.status !== "active";

  return (
    <div className="flex flex-col gap-5 max-w-5xl">
      {/* ── header ── */}
      <div className="flex items-end justify-between gap-5 flex-wrap">
        <div>
          <span className="font-mono text-xs text-brand-pink-deep">&lt;זירת הפרויקטים/&gt;</span>
          <h1 className="font-display text-[28px] font-black text-ink-1000 mt-1">זירת הפרויקטים</h1>
          <p className="t-body-sm text-ink-700 mt-0.5">
            פרויקטים אמיתיים מבעלי עסקים, למנויות הקהילה. בוחרת פרויקט, מגישה, מתראיינת בזום - ומתחילה לעבוד.
          </p>
        </div>
      </div>

      {/* ── the hero ── */}
      <section className="relative overflow-hidden rounded-[22px] bg-brand-gradient text-white px-6 py-6 md:px-8 md:py-7 shadow-glow-pink" data-testid="projects-hero">
        <span className="absolute -top-8 -start-5 text-[150px] opacity-10 select-none leading-none" aria-hidden>
          💎
        </span>
        <div className="relative flex flex-wrap items-center gap-x-8 gap-y-4">
          <div className="flex-1 min-w-[260px]">
            <div className="font-mono text-[11.5px] text-white/80 whitespace-nowrap">&lt;פרויקט אמיתי · תשלום אמיתי/&gt;</div>
            <h2 className="font-display text-[26px] md:text-[32px] font-black leading-tight mt-1.5">
              העבודה הראשונה שלך בהייטק יכולה להתחיל מפרויקט אחד
            </h2>
            <p className="text-[14px] text-white/90 mt-2 leading-relaxed max-w-2xl">
              בעלי עסקים מביאים לזירה פרויקטים לפיתוח ומחפשים שותפה טכנולוגית - לפרויקט אחד או לאורך זמן. את מגישה, אנחנו מראיינות
              בזום, בעל העסק מקבל שותפה - ואת מקבלת ניסיון אמיתי, תשלום אמיתי וליווי של הקהילה מההתנעה ועד המסירה.
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-2.5 text-center min-w-[280px]">
            <Stat value={String(openCount)} label={openCount === 1 ? "פרויקט פתוח" : "פרויקטים פתוחים"} />
            <Stat value={applicationsCount > 0 ? String(applicationsCount) : "💜"} label={applicationsCount > 0 ? "הגשות כבר בזירה" : "המקום הראשון שלך"} />
            <Stat value="100%" label="ליווי של הקהילה" />
          </dl>
        </div>
      </section>

      <HowItWorks />

      <ShareNote />

      {/* ── the two kinds of engagement ── */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" aria-label="סוגי הפרויקטים">
        <div className="bg-white border border-ink-200 rounded-[16px] px-4 py-3 flex items-start gap-3 shadow-sm">
          <span className="w-9 h-9 rounded-full bg-tint-indigo text-brand-indigo flex items-center justify-center shrink-0">
            <Zap size={17} />
          </span>
          <div>
            <div className="font-display font-black text-[14.5px] text-ink-1000">{ENGAGEMENT_LABEL.one_time}</div>
            <p className="text-[12.5px] text-ink-700 leading-relaxed mt-0.5">{ENGAGEMENT_BLURB.one_time}</p>
          </div>
        </div>
        <div className="bg-white border border-ink-200 rounded-[16px] px-4 py-3 flex items-start gap-3 shadow-sm">
          <span className="w-9 h-9 rounded-full bg-tint-pink text-brand-pink-deep flex items-center justify-center shrink-0">
            <Handshake size={17} />
          </span>
          <div>
            <div className="font-display font-black text-[14.5px] text-ink-1000">{ENGAGEMENT_LABEL.partner}</div>
            <p className="text-[12.5px] text-ink-700 leading-relaxed mt-0.5">{ENGAGEMENT_BLURB.partner}</p>
          </div>
        </div>
      </section>

      {!subscriber && (
        <UpgradeCard
          title="הזירה פתוחה לצפייה - ההגשה למנויות הקהילה"
          body="את מוזמנת לקרוא על כל פרויקט בזירה. כדי להגיש מועמדות, להתראיין ולהיבחר לפרויקט - צריך מנוי פעיל בקהילה."
          mentorWaiting={mentorWaiting}
        />
      )}

      {/* ── her applications ── */}
      {mine.length > 0 && (
        <section className="bg-white border border-[#DDC9EC] rounded-[18px] px-5 py-4 shadow-sm flex flex-col gap-2" data-testid="my-project-applications">
          <h2 className="font-display text-[16px] font-black text-ink-1000 inline-flex items-center gap-2">
            <Sparkles size={16} className="text-brand-pink-deep" /> ההגשות שלי
          </h2>
          <ul className="flex flex-col divide-y divide-ink-100">
            {mine.map(({ project, status, at }) => (
              <li key={project.id} className="flex items-center gap-3 flex-wrap py-2 text-[13.5px]">
                <Link href={`/projects/${project.id}`} className="font-semibold text-ink-1000 hover:text-brand-purple">
                  {project.title}
                </Link>
                {at && <span className="text-[12px] text-ink-500">הוגשה {WHEN.format(new Date(at))}</span>}
                <span className={`ms-auto font-bold ${APPLICATION_STATUS_MEMBER[status].cls}`}>{APPLICATION_STATUS_MEMBER[status].label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── the board ── */}
      <section className="flex flex-col gap-3">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h2 className="font-display text-[20px] font-black text-ink-1000 inline-flex items-center gap-2">
            <Gem size={18} className="text-brand-pink-deep" /> הפרויקטים בזירה
          </h2>
          <span className="text-[12.5px] text-ink-500">החדשים למעלה · ״חדש״ בשבוע הראשון</span>
        </div>
        {active.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="projects-board">
            {active.map((p) => (
              <ProjectCard key={p.id} project={p} subscriber={subscriber} myStatus={myStatus.get(p.id) ?? null} />
            ))}
          </div>
        ) : (
          <div className="bg-white border border-dashed border-ink-300 rounded-[18px] p-7 text-center shadow-sm" data-testid="projects-empty">
            <div className="text-[36px] leading-none">💎</div>
            <div className="font-display font-black text-[17px] text-ink-1000 mt-2">הפרויקט הראשון כבר בדרך</div>
            <p className="text-[13.5px] text-ink-700 mt-1">
              ברגע שבעל עסק פותח פרויקט בזירה, הוא מופיע כאן - עם מה שנדרש, התשלום והדרך להגיש.
              {subscriber ? " כדאי לוודא שהפרופיל שלך מעודכן - הוא חלק ממה שנציג." : ""}
            </p>
            {subscriber && (
              <Link href="/profile" className="inline-flex items-center gap-1 mt-3 font-display font-bold text-[13.5px] text-brand-purple hover:underline">
                לעדכון הפרופיל <ArrowLeft size={14} />
              </Link>
            )}
          </div>
        )}
      </section>

      {/* ── closed projects - momentum, not a graveyard ── */}
      {closed.length > 0 && (
        <details className="group bg-white border border-ink-200 rounded-[18px] shadow-sm" data-testid="projects-closed">
          <summary className="cursor-pointer list-none px-5 py-3.5 font-display font-bold text-[14.5px] text-ink-900 flex items-center gap-2">
            <Lock size={14} className="text-ink-500" /> פרויקטים שכבר נסגרו ({closed.length})
            <span className="ms-auto text-[12px] font-normal text-ink-500 group-open:hidden">לפתיחה</span>
          </summary>
          <ul className="px-5 pb-4 flex flex-col divide-y divide-ink-100">
            {closed.map((p) => (
              <li key={p.id} className="py-2 flex items-center gap-3 flex-wrap text-[13.5px]">
                <span className="font-semibold text-ink-900">{p.title}</span>
                <span className="text-[12px] text-ink-500">{p.business_name}</span>
                <span className="ms-auto font-bold text-brand-purple">{PROJECT_STATUS_MEMBER[p.status]}</span>
                {myStatus.has(p.id) && (
                  <Link href={`/projects/${p.id}`} className="text-[12.5px] font-semibold text-brand-purple hover:underline">
                    ההגשה שלי ←
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[14px] bg-white/15 border border-white/25 px-2 py-2.5 flex flex-col">
      <dt className="text-[11px] text-white/85 font-semibold order-2">{label}</dt>
      <dd className="font-display text-[24px] font-black leading-none mb-1 order-1" dir="ltr">
        {value}
      </dd>
    </div>
  );
}
