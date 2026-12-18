import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Gem, Plus } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Badge } from "@/components/ui";
import { ENGAGEMENT_LABEL, PROJECT_STATUS_ADMIN, payView } from "@/lib/freelance";
import type { BusinessLead, FreelanceProject, FreelanceProjectStatus } from "@/types/database";
import { CHALLENGE_LABEL, TEAM_SIZE_LABEL, TOOL_LABEL } from "@/lib/business-leads";
import { ProjectForm, type ProjectInitial } from "./project-form";

export const metadata: Metadata = { title: "זירת הפרויקטים - ניהול" };

const STATUS_VARIANT: Record<FreelanceProjectStatus, "gray" | "mint" | "indigo" | "grad" | "pink"> = {
  draft: "gray",
  open: "mint",
  interviews: "indigo",
  chosen: "grad",
  closed: "pink",
};

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", timeZone: "Asia/Jerusalem" });

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** A business lead becomes the first draft of the project form (18/12: ״קישור לניהול זירת הפרויקטים בסגירה״). */
function initialFromLead(lead: BusinessLead): ProjectInitial {
  const biz = lead.business_name || lead.full_name;
  const lines = [
    `<p><b>מהפנייה בשאלון ההיכרות (${esc(lead.full_name)}${lead.business_name ? ` · ${esc(lead.business_name)}` : ""}):</b></p>`,
    `<p><b>העסק:</b> ${esc([lead.field, TEAM_SIZE_LABEL[lead.team_size]].filter(Boolean).join(" · ") || "-")}</p>`,
    `<p><b>כלים היום:</b> ${esc(lead.tools.map((t) => TOOL_LABEL[t] ?? t).join(", ") || "-")}${lead.tools_other ? ` (${esc(lead.tools_other)})` : ""}</p>`,
    `<p><b>האתגר:</b> ${esc(lead.challenges.map((c) => CHALLENGE_LABEL[c] ?? c).join("; ") || "-")}${lead.challenge_other ? ` - ${esc(lead.challenge_other)}` : ""}</p>`,
  ];
  if (lead.note) lines.push(`<p><b>עוד כתבה:</b> ${esc(lead.note)}</p>`);
  lines.push("<p><b>מה נדרש:</b> </p>");
  return {
    leadId: lead.id,
    leadName: biz,
    title: lead.field ? `מערכת ל${lead.field}` : `מערכת לעסק של ${lead.full_name}`,
    business_name: biz,
    summary: "",
    engagement: lead.direction === "partner" ? "partner" : "one_time",
    description_html: lines.join(""),
  };
}

/**
 * זירת הפרויקטים - the team's side (the owner, 9/12): every project with where
 * it stands and how many applied, and the form that opens a new one.
 */
export default async function AdminProjectsPage({ searchParams }: { searchParams: Promise<{ new?: string; lead?: string }> }) {
  await requireRole("admin");
  const { new: openForm, lead: leadId } = await searchParams;
  const admin = createAdminClient();
  const { data: leadRaw } = leadId && /^[0-9a-f-]{36}$/i.test(leadId) ? await admin.from("business_leads").select("*").eq("id", leadId).maybeSingle() : { data: null };
  const initial = leadRaw ? initialFromLead(leadRaw as BusinessLead) : undefined;
  const [{ data: projectsRaw }, { data: apps }] = await Promise.all([
    admin.from("freelance_projects").select("*").order("created_at", { ascending: false }),
    admin.from("freelance_applications").select("project_id, status"),
  ]);
  const projects = (projectsRaw ?? []) as FreelanceProject[];
  const counts = new Map<string, { total: number; fresh: number; interview: number }>();
  for (const a of apps ?? []) {
    const c = counts.get(a.project_id) ?? { total: 0, fresh: 0, interview: 0 };
    c.total += 1;
    if (a.status === "submitted") c.fresh += 1;
    if (a.status === "interview") c.interview += 1;
    counts.set(a.project_id, c);
  }
  const live = projects.filter((p) => p.status === "open" || p.status === "interviews").length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <span className="font-mono text-xs text-brand-pink-deep">&lt;זירת הפרויקטים/&gt;</span>
          <h1 className="font-display text-[28px] font-black text-ink-1000 mt-1 inline-flex items-center gap-2">
            <Gem size={24} className="text-brand-pink-deep" /> זירת הפרויקטים
          </h1>
          <p className="text-sm text-ink-500 mt-1">
            פרויקטים של בעלי עסקים למנויות הקהילה. כל פרויקט נפתח לדף ניהול - התיאור, השאלות להגשה, ההגשות והראיונות.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[13px] text-ink-700">
          <span>
            <b className="font-display text-[18px] text-ink-1000">{live}</b> בזירה עכשיו
          </span>
          <span className="text-ink-300">·</span>
          <span>
            <b className="font-display text-[18px] text-ink-1000">{(apps ?? []).length}</b> הגשות סה״כ
          </span>
        </div>
      </div>

      {/* ── open a project ── */}
      <details className="bg-white border border-ink-200 rounded-[18px] shadow-sm group" open={openForm === "1" || !!initial || projects.length === 0}>
        <summary className="cursor-pointer list-none px-5 py-4 font-display font-bold text-[15px] text-ink-1000 flex items-center gap-2" data-testid="new-project-toggle">
          <span className="w-7 h-7 rounded-full bg-brand-gradient text-white flex items-center justify-center">
            <Plus size={15} />
          </span>
          פרויקט חדש
          <span className="text-[12.5px] font-normal text-ink-500 ms-1">מה נדרש, איזה סוג שותפות, כמה משלמים - והחלוקה עם העמותה</span>
        </summary>
        <div className="px-5 pb-5">
          <ProjectForm mode="create" initial={initial} />
        </div>
      </details>

      {/* ── the list ── */}
      <section className="bg-white border border-ink-200 rounded-[18px] shadow-sm overflow-hidden">
        {projects.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-500">עוד אין פרויקטים בזירה - הראשון נפתח למעלה.</p>
        ) : (
          <table className="w-full text-[13.5px]" data-testid="admin-projects-table">
            <thead className="bg-ink-50 text-ink-500 text-[12px]">
              <tr>
                <th className="text-start font-semibold px-4 py-2.5">פרויקט</th>
                <th className="text-start font-semibold px-4 py-2.5">סוג ותשלום</th>
                <th className="text-start font-semibold px-4 py-2.5">מצב</th>
                <th className="text-start font-semibold px-4 py-2.5">הגשות</th>
                <th className="text-start font-semibold px-4 py-2.5">נפתח</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {projects.map((p) => {
                const c = counts.get(p.id);
                const pay = payView(p);
                return (
                  <tr key={p.id} className="hover:bg-ink-50/60">
                    <td className="px-4 py-3">
                      <Link href={`/admin/projects/${p.id}`} className="font-semibold text-ink-1000 hover:text-brand-purple">
                        {p.title}
                      </Link>
                      {p.business_name && <div className="text-[12px] text-ink-500 mt-0.5">{p.business_name}</div>}
                    </td>
                    <td className="px-4 py-3 text-ink-700">
                      <div>{ENGAGEMENT_LABEL[p.engagement]}</div>
                      {pay && (
                        <div className="text-[12px] text-ink-500" dir="ltr">
                          {pay.headline}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_VARIANT[p.status]} className="px-2.5 py-0.5 text-[11px]">
                        {PROJECT_STATUS_ADMIN[p.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-700">
                      {c ? (
                        <span>
                          <b className="text-ink-1000">{c.total}</b>
                          {c.fresh > 0 && <span className="text-success font-semibold"> · {c.fresh} חדשות</span>}
                          {c.interview > 0 && <span className="text-brand-indigo font-semibold"> · {c.interview} בראיון</span>}
                        </span>
                      ) : (
                        <span className="text-ink-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-500 text-[12.5px]">{WHEN.format(new Date(p.published_at ?? p.created_at))}</td>
                    <td className="px-4 py-3 text-end">
                      <Link href={`/admin/projects/${p.id}`} className="inline-flex items-center gap-1 font-semibold text-brand-purple hover:underline">
                        לניהול <ArrowLeft size={13} />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
