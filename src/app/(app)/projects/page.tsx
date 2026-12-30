import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSubscriber, requireCommunityAccess } from "@/lib/auth";
import { UpgradeCard } from "@/components/patterns/upgrade-prompt";
import { APPLICATION_STATUS_MEMBER, PROJECT_STATUS_MEMBER, isClosedProject } from "@/lib/freelance";
import type { FreelanceApplicationStatus, FreelanceProject } from "@/types/database";
import { ProjectCard } from "./project-card";
import { Glow } from "./shared";

export const metadata: Metadata = { title: "זירת הפרויקטים" };
// A project the team just opened shows at once.
export const dynamic = "force-dynamic";

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", timeZone: "Asia/Jerusalem" });

/**
 * זירת הפרויקטים (the owner, 9/12): real projects from business owners, for
 * the community's subscribers. Everyone signed in may look (״השאר לראות״); a
 * subscriber applies, is invited to a Zoom interview, and may be chosen.
 * Second round (the owner: ״יותר מדי הסברים בזירה והעיצוב סטנדרטי מדי״): a
 * stage for a hero with one sentence, and the projects as tickets. Third
 * (״פחות שחור ותוסיף אנימציה״): the stage is deep indigo, the stubs are light,
 * and everything arrives in sequence.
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

  const mine = projects
    .filter((p) => myStatus.has(p.id))
    .map((p) => ({ project: p, status: myStatus.get(p.id)!, at: (mineRaw ?? []).find((a) => a.project_id === p.id)?.created_at ?? null }));

  const mentorWaiting = profile.role === "mentor" && profile.status !== "active";

  return (
    <div className="flex flex-col gap-5 max-w-[960px]">
      {/* ── the stage ── */}
      <section className="relative overflow-hidden rounded-[28px] bg-[linear-gradient(135deg,#3B3F93_0%,#2E2E6E_55%,#262457_100%)] text-white px-6 py-8 md:px-10 md:py-10" data-testid="projects-hero">
        <span aria-hidden className="oc-arena-sheen absolute inset-x-0 top-0 h-[3px]" />
        <Glow />
        <div className="relative">
          <h1 className="font-display font-black leading-[0.95] tracking-[-0.02em] text-[52px] md:text-[80px]">
            <span className="block oc-arena-in">זירת</span>
            <span className="block oc-outline oc-arena-in [animation-delay:120ms]">הפרויקטים</span>
          </h1>
          <p className="oc-arena-in [animation-delay:240ms] mt-5 text-[16px] md:text-[19px] text-white/85 leading-snug max-w-[36ch]">
            פרויקטים אמיתיים מבעלי עסקים. את מגישה, מתראיינת בזום - ומתחילה לעבוד.
          </p>
          <ul className="oc-arena-in [animation-delay:360ms] mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] font-semibold text-white/90">
            <li>{openCount === 0 ? "הפרויקט הראשון בדרך" : openCount === 1 ? "פרויקט אחד פתוח" : `${openCount} פרויקטים פתוחים`}</li>
            <li aria-hidden className="text-white/35">·</li>
            <li>ההגשה למנויות הקהילה</li>
            <li aria-hidden className="text-white/35">·</li>
            <li data-testid="share-note">10% מהתשלום לעמותה - על תיאום, ייעוץ וליווי מקצועי מול הלקוח</li>
          </ul>
        </div>
      </section>

      {!subscriber && (
        <UpgradeCard
          title="הזירה פתוחה לצפייה - ההגשה למנויות הקהילה"
          body="לקרוא על כל פרויקט - כולן. להגיש, להתראיין ולהיבחר - עם מנוי פעיל."
          mentorWaiting={mentorWaiting}
        />
      )}

      {/* ── the board ── */}
      {active.length > 0 ? (
        <div className="flex flex-col gap-4" data-testid="projects-board">
          {active.map((p, i) => (
            <ProjectCard key={p.id} project={p} subscriber={subscriber} myStatus={myStatus.get(p.id) ?? null} index={i} />
          ))}
        </div>
      ) : (
        <div className="oc-arena-in [animation-delay:320ms] bg-white border border-dashed border-ink-300 rounded-[22px] px-6 py-8 text-center shadow-sm" data-testid="projects-empty">
          <div className="font-display font-black text-[20px] text-ink-1000">עוד אין פרויקט פתוח</div>
          <p className="text-[14px] text-ink-700 mt-1">הראשון כבר בדרך - הוא יופיע כאן.</p>
        </div>
      )}

      {/* ── her applications ── */}
      {mine.length > 0 && (
        <section className="bg-white border border-ink-200 rounded-[22px] px-5 py-4 shadow-sm flex flex-col gap-1" data-testid="my-project-applications">
          <h2 className="font-display text-[15px] font-black text-ink-1000">ההגשות שלי</h2>
          <ul className="flex flex-col divide-y divide-ink-100">
            {mine.map(({ project, status, at }) => (
              <li key={project.id} className="flex items-center gap-3 flex-wrap py-2 text-[13.5px]">
                <Link href={`/projects/${project.id}`} className="font-semibold text-ink-1000 hover:text-brand-purple">
                  {project.title}
                </Link>
                {at && <span className="text-[12px] text-ink-500">{WHEN.format(new Date(at))}</span>}
                <span className={`ms-auto font-bold ${APPLICATION_STATUS_MEMBER[status].cls}`}>{APPLICATION_STATUS_MEMBER[status].label}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ── closed projects ── */}
      {closed.length > 0 && (
        <details className="group bg-white border border-ink-200 rounded-[22px] shadow-sm" data-testid="projects-closed">
          <summary className="cursor-pointer list-none px-5 py-3.5 font-display font-bold text-[14.5px] text-ink-900 flex items-center gap-2">
            פרויקטים שכבר נסגרו ({closed.length})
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
                    ההגשה שלי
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
