import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ExternalLink, ListChecks, Pencil, Users } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert, Badge } from "@/components/ui";
import { ENGAGEMENT_LABEL, PROJECT_STATUS_ADMIN, payView } from "@/lib/freelance";
import type { FreelanceApplication, FreelanceProject, FreelanceProjectStatus } from "@/types/database";
import { ProjectForm } from "../project-form";
import { ProjectQuestionsManager } from "./project-questions";
import { ProjectApplications, type ApplicantRow } from "./project-applications";
import { ProjectStatusActions } from "./project-status";

export const metadata: Metadata = { title: "ניהול פרויקט" };

const cardClass = "bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm";

const STATUS_VARIANT: Record<FreelanceProjectStatus, "gray" | "mint" | "indigo" | "grad" | "pink"> = {
  draft: "gray",
  open: "mint",
  interviews: "indigo",
  chosen: "grad",
  closed: "pink",
};

/**
 * One project, for the team: its status and the moves, the brief (editable),
 * the application questions, and the applications with the interview / choose
 * flow (the owner, 9/12: ״אנחנו נזמן אותה לראיון זום - בשלב ראשון ואז נבחר״).
 */
export default async function AdminProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireRole("admin");
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  const admin = createAdminClient();

  const { data: projectRaw } = await admin.from("freelance_projects").select("*").eq("id", id).maybeSingle();
  if (!projectRaw) notFound();
  const project = projectRaw as FreelanceProject;

  const [{ data: questions }, { data: appsRaw }, { data: lead }] = await Promise.all([
    admin.from("freelance_project_questions").select("*").eq("project_id", id).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
    admin.from("freelance_applications").select("*").eq("project_id", id).order("created_at", { ascending: true }),
    // the business lead this project was opened from (the owner, 30/12: ״תוסיף קישור מהפרויקט לפניה״)
    admin.from("business_leads").select("id, full_name, business_name").eq("project_id", id).maybeSingle(),
  ]);
  const apps = (appsRaw ?? []) as FreelanceApplication[];
  const ids = [...new Set(apps.map((a) => a.applicant_id))];
  const { data: profiles } = ids.length
    ? await admin.from("profiles").select("id, full_name, avatar_initials, specialization, member_tier, status").in("id", ids)
    : { data: [] as { id: string; full_name: string; avatar_initials: string | null; specialization: string | null; member_tier: string; status: string }[] };
  const profileOf = new Map((profiles ?? []).map((p) => [p.id, p]));
  // The chosen one on top, then interviews, then the rest in arrival order.
  const rank: Record<string, number> = { chosen: 0, interview: 1, submitted: 2, declined: 3 };
  const rows: ApplicantRow[] = apps
    .slice()
    .sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.created_at.localeCompare(b.created_at))
    .map((app) => {
      const p = profileOf.get(app.applicant_id);
      const name = p?.full_name || "חברה";
      return {
        app,
        name,
        initials: p?.avatar_initials || name.slice(0, 1),
        meta: [p?.specialization, p?.status === "active" ? "מנויה" : p?.status].filter(Boolean).join(" · "),
      };
    });
  const pay = payView(project);
  const qItems = (questions ?? []).map((q) => ({
    id: q.id,
    question: q.question,
    answer_type: q.answer_type,
    options: Array.isArray(q.options) ? q.options.filter((o): o is string => typeof o === "string") : [],
    required: q.required !== false,
    sort_order: q.sort_order,
  }));

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/projects" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple hover:underline self-start">
        <ArrowRight size={15} /> לכל הפרויקטים
      </Link>

      <div className={`${cardClass} flex flex-col gap-3`} data-testid="project-head">
        <div className="flex items-start gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <span className="font-mono text-xs text-brand-pink-deep">&lt;זירת הפרויקטים/&gt;</span>
            <h1 className="font-display text-[26px] font-black text-ink-1000 mt-1 leading-tight">{project.title}</h1>
            <p className="text-[13px] text-ink-500 mt-1">
              {project.business_name || "ללא שם עסק"} · {ENGAGEMENT_LABEL[project.engagement]}
              {pay ? (
                <>
                  {" · "}
                  <span dir="ltr">{pay.headline}</span> ({pay.caption}) · לה <span dir="ltr">{pay.freelancer.toLocaleString("he-IL")} ₪</span>, לעמותה{" "}
                  <span dir="ltr">{pay.community.toLocaleString("he-IL")} ₪</span> ({pay.sharePercent}%)
                </>
              ) : (
                " · בלי סכום"
              )}
            </p>
            {lead && (
              <p className="text-[13px] text-ink-700 mt-1" data-testid="project-lead-link">
                נפתח מהפנייה של{" "}
                <Link href={`/admin/business-leads/${lead.id}`} className="font-semibold text-brand-purple hover:underline">
                  {lead.full_name}
                  {lead.business_name ? ` · ${lead.business_name}` : ""}
                </Link>
              </p>
            )}
          </div>
          <Badge variant={STATUS_VARIANT[project.status]} className="px-3 py-1 text-[12px]" data-testid="project-status-badge">
            {PROJECT_STATUS_ADMIN[project.status]}
          </Badge>
          {project.status !== "draft" && (
            <Link href={`/projects/${project.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-purple hover:underline">
              כמו שהחברות רואות <ExternalLink size={12} />
            </Link>
          )}
        </div>
        {created === "1" && (
          <Alert variant="success" title="הפרויקט נפתח ✓">
            {project.status === "open" ? "הוא כבר בזירה. " : "הוא עדיין טיוטה - החברות לא רואות אותו עד ״לפרסם בזירה״. "}
            כדאי להוסיף עכשיו את השאלות להגשה.
          </Alert>
        )}
        <ProjectStatusActions projectId={project.id} status={project.status} applications={apps.length} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_1fr] gap-5">
        <section className={cardClass}>
          <h2 className="font-display text-[17px] font-bold text-ink-1000 inline-flex items-center gap-2 mb-3">
            <ListChecks size={17} className="text-brand-purple" /> שאלות להגשה
          </h2>
          <ProjectQuestionsManager projectId={project.id} questions={qItems} />
        </section>

        <section className={cardClass}>
          <h2 className="font-display text-[17px] font-bold text-ink-1000 inline-flex items-center gap-2 mb-3">
            <Pencil size={17} className="text-brand-purple" /> פרטי הפרויקט
          </h2>
          <ProjectForm mode="edit" project={project} />
        </section>
      </div>

      <section className={cardClass} id="applications">
        <h2 className="font-display text-[17px] font-bold text-ink-1000 inline-flex items-center gap-2 mb-3">
          <Users size={17} className="text-brand-purple" /> הגשות ({apps.length})
        </h2>
        <ProjectApplications projectId={project.id} projectStatus={project.status} rows={rows} questions={qItems.map((q) => ({ id: q.id, question: q.question }))} />
      </section>
    </div>
  );
}
