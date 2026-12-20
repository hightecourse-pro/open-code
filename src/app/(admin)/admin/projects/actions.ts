"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { htmlToPlainText, sanitizeRichHtml } from "@/lib/rich-text";
import { sendResendEmail } from "@/lib/email/resend";
import { projectChosenEmail, projectInterviewEmail, projectNotChosenEmail, type BuiltEmail } from "@/lib/email/templates";
import { getSiteUrl } from "@/lib/site";
import { COMMUNITY_SHARE_DEFAULT, FREELANCE_ANSWER_TYPES } from "@/lib/freelance";
import type { Database, FreelanceAnswerType, FreelanceApplicationStatus, FreelanceEngagement, FreelanceProjectStatus } from "@/types/database";

type ProjectInsert = Database["public"]["Tables"]["freelance_projects"]["Insert"];
type ProjectUpdate = Database["public"]["Tables"]["freelance_projects"]["Update"];
/** The fields both forms edit - the brief, the stack, the engagement and its money. */
type ProjectFieldValues = Pick<
  ProjectInsert,
  | "title"
  | "business_name"
  | "summary"
  | "engagement"
  | "fee_amount"
  | "partner_percent"
  | "monthly_amount"
  | "community_share_percent"
  | "duration_note"
  | "tech_tags"
  | "description_html"
  | "description"
>;

export type ProjectFormState = { ok?: boolean; error?: string };

const ENGAGEMENTS: FreelanceEngagement[] = ["one_time", "partner"];

/** Every path that shows a project - the arena, the project page, the admin screens. */
function revalidateProject(id: string) {
  revalidatePath("/projects");
  revalidatePath(`/projects/${id}`);
  revalidatePath("/admin/projects");
  revalidatePath(`/admin/projects/${id}`);
}

function numberOrNull(raw: unknown): number | null {
  const s = String(raw ?? "").trim().replace(/,/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** The project fields of the create and edit forms, validated. */
function projectFields(formData: FormData): { error: string } | { fields: ProjectFieldValues } {
  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 2) return { error: "כתבי שם לפרויקט." };
  if (title.length > 140) return { error: "שם הפרויקט ארוך מדי (עד 140 תווים)." };
  const business_name = String(formData.get("business_name") ?? "").trim().slice(0, 140);
  const summary = String(formData.get("summary") ?? "").trim();
  if (summary.length > 240) return { error: "התקציר ארוך מדי - עד 240 תווים (הוא השורה שבכרטיס)." };
  const engagementRaw = String(formData.get("engagement") ?? "one_time");
  const engagement: FreelanceEngagement = ENGAGEMENTS.includes(engagementRaw as FreelanceEngagement) ? (engagementRaw as FreelanceEngagement) : "one_time";

  const fee = numberOrNull(formData.get("fee_amount"));
  const monthly = numberOrNull(formData.get("monthly_amount"));
  const percent = numberOrNull(formData.get("partner_percent"));
  if (fee !== null && (Number.isNaN(fee) || fee < 0)) return { error: "הסכום לפרויקט צריך להיות מספר." };
  if (monthly !== null && (Number.isNaN(monthly) || monthly < 0)) return { error: "הסכום החודשי צריך להיות מספר." };
  if (percent !== null && (Number.isNaN(percent) || percent < 1 || percent > 100)) return { error: "אחוז המשרה צריך להיות בין 1 ל-100." };

  const shareRaw = numberOrNull(formData.get("community_share_percent"));
  const community_share_percent = shareRaw === null ? COMMUNITY_SHARE_DEFAULT : shareRaw;
  if (Number.isNaN(community_share_percent) || community_share_percent < 0 || community_share_percent > 100) {
    return { error: "חלק העמותה צריך להיות אחוז בין 0 ל-100." };
  }

  const duration_note = String(formData.get("duration_note") ?? "").trim().slice(0, 120) || null;
  const tech_tags = [...new Set(String(formData.get("tech") ?? "").split(/[,\n]/).map((t) => t.trim()).filter(Boolean))].slice(0, 20);
  const rawHtml = String(formData.get("description_html") ?? "");
  const description_html = sanitizeRichHtml(rawHtml) || null;
  const description = htmlToPlainText(description_html).trim();

  return {
    fields: {
      title,
      business_name,
      summary,
      engagement,
      fee_amount: engagement === "one_time" ? fee : null,
      partner_percent: engagement === "partner" ? (percent === null ? null : Math.round(percent)) : null,
      monthly_amount: engagement === "partner" ? monthly : null,
      community_share_percent: Math.round(community_share_percent),
      duration_note,
      tech_tags,
      description_html,
      description,
    },
  };
}

/** Open a new project (the owner, 9/12: ״בניהול אני יכולה לפתוח פרויקט חדש, לכתוב מה נדרש״). */
export async function createFreelanceProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  const viewer = await requireRole("admin");
  const parsed = projectFields(formData);
  if ("error" in parsed) return { error: parsed.error };
  const publishNow = formData.get("publish_now") !== null;
  const { data, error } = await createAdminClient()
    .from("freelance_projects")
    .insert({
      ...parsed.fields,
      created_by: viewer.id,
      status: publishNow ? "open" : "draft",
      published_at: publishNow ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (error || !data) return { error: error?.message ?? "השמירה נכשלה. נסי שוב." };
  // Opened from a business lead (18/12): the lead closes and points at its project.
  const leadId = String(formData.get("lead_id") ?? "").trim();
  if (/^[0-9a-f-]{36}$/i.test(leadId)) {
    await createAdminClient()
      .from("business_leads")
      .update({ project_id: data.id, status: "won", status_changed_at: new Date().toISOString(), handled_by: viewer.id })
      .eq("id", leadId);
    revalidatePath("/admin/business-leads");
    revalidatePath(`/admin/business-leads/${leadId}`);
  }
  revalidateProject(data.id);
  redirect(`/admin/projects/${data.id}?created=1`);
}

/** Edit the brief and the money of an existing project. */
export async function updateFreelanceProject(id: string, _prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireRole("admin");
  const parsed = projectFields(formData);
  if ("error" in parsed) return { error: parsed.error };
  const { error } = await createAdminClient().from("freelance_projects").update(parsed.fields).eq("id", id);
  if (error) return { error: error.message };
  revalidateProject(id);
  return { ok: true };
}

/**
 * The project's door: draft → open (publish), open ↔ interviews, and closed
 * without a choice. ״נבחרה״ is reached only through chooseFreelanceApplicant.
 */
export async function setFreelanceProjectStatus(id: string, status: Exclude<FreelanceProjectStatus, "chosen">): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: project } = await admin.from("freelance_projects").select("id, status, published_at").eq("id", id).maybeSingle();
  if (!project) return;
  const now = new Date().toISOString();
  const patch: ProjectUpdate = { status };
  if (status === "open") {
    patch.published_at = project.published_at ?? now;
    patch.closed_at = null;
    patch.chosen_application_id = null;
  } else if (status === "closed") {
    patch.closed_at = now;
  } else if (status === "draft") {
    // Back to a draft only while nobody applied - an application is a promise.
    const { count } = await admin.from("freelance_applications").select("id", { count: "exact", head: true }).eq("project_id", id);
    if ((count ?? 0) > 0) return;
    patch.published_at = null;
    patch.closed_at = null;
  }
  await admin.from("freelance_projects").update(patch).eq("id", id);
  revalidateProject(id);
}

/** Delete a project that nobody applied to (a draft, a test). */
export async function deleteFreelanceProject(id: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { count } = await admin.from("freelance_applications").select("id", { count: "exact", head: true }).eq("project_id", id);
  if ((count ?? 0) > 0) return;
  await admin.from("freelance_projects").delete().eq("id", id);
  revalidatePath("/projects");
  revalidatePath("/admin/projects");
  redirect("/admin/projects");
}

// ---------------------------------------------------------------- questions

function cleanQuestion(formData: FormData): { question: string; answer_type: FreelanceAnswerType; options: string[] | null; required: boolean } | null {
  const question = String(formData.get("question") ?? "").trim();
  if (!question) return null;
  const rawType = String(formData.get("answer_type") ?? "paragraph");
  let answer_type: FreelanceAnswerType = FREELANCE_ANSWER_TYPES.includes(rawType as FreelanceAnswerType) ? (rawType as FreelanceAnswerType) : "paragraph";
  let options: string[] | null = null;
  if (answer_type === "select" || answer_type === "multiselect") {
    const clean = [...new Set(String(formData.get("options") ?? "").split(",").map((o) => o.trim()).filter(Boolean))].slice(0, 20);
    if (clean.length >= 2) options = clean;
    else answer_type = "paragraph";
  }
  // Checkbox present in the form data = required; unchecked = רשות.
  const required = formData.get("required") !== null;
  return { question, answer_type, options, required };
}

export async function addProjectQuestion(projectId: string, _prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireRole("admin");
  const parsed = cleanQuestion(formData);
  if (!parsed) return { error: "כתבי את נוסח השאלה." };
  const admin = createAdminClient();
  const { data: last } = await admin
    .from("freelance_project_questions")
    .select("sort_order")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await admin.from("freelance_project_questions").insert({ project_id: projectId, ...parsed, sort_order: (last?.sort_order ?? -1) + 1 });
  if (error) return { error: error.message };
  revalidateProject(projectId);
  return { ok: true };
}

export async function updateProjectQuestion(questionId: string, projectId: string, _prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  await requireRole("admin");
  const parsed = cleanQuestion(formData);
  if (!parsed) return { error: "כתבי את נוסח השאלה." };
  const { error } = await createAdminClient().from("freelance_project_questions").update(parsed).eq("id", questionId).eq("project_id", projectId);
  if (error) return { error: error.message };
  revalidateProject(projectId);
  return { ok: true };
}

export async function deleteProjectQuestion(questionId: string, projectId: string): Promise<void> {
  await requireRole("admin");
  await createAdminClient().from("freelance_project_questions").delete().eq("id", questionId).eq("project_id", projectId);
  revalidateProject(projectId);
}

export async function moveProjectQuestion(questionId: string, projectId: string, dir: "up" | "down"): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: rows } = await admin
    .from("freelance_project_questions")
    .select("id, sort_order")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (!rows || rows.length < 2) return;
  const idx = rows.findIndex((r) => r.id === questionId);
  const swapIdx = dir === "up" ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= rows.length) return;
  const order = rows.map((r) => r.id);
  [order[idx], order[swapIdx]] = [order[swapIdx], order[idx]];
  await Promise.all(order.map((qid, i) => admin.from("freelance_project_questions").update({ sort_order: i }).eq("id", qid)));
  revalidateProject(projectId);
}

// ---------------------------------------------------------------- applications

/** The applicant's first name + address, for a status mail. */
async function applicantContact(applicantId: string): Promise<{ name: string | undefined; email: string | null }> {
  const admin = createAdminClient();
  const [{ data: profile }, { data: authUser }] = await Promise.all([
    admin.from("profiles").select("first_name, full_name").eq("id", applicantId).maybeSingle(),
    admin.auth.admin.getUserById(applicantId),
  ]);
  return { name: profile?.first_name || profile?.full_name?.split(" ")[0] || undefined, email: authUser?.user?.email ?? null };
}

/** Best-effort: one status mail to one applicant, stamped on the row when it went. */
async function mailApplicant(appId: string, applicantId: string, build: (name: string | undefined) => BuiltEmail): Promise<void> {
  try {
    const { name, email } = await applicantContact(applicantId);
    if (!email) return;
    const built = build(name);
    const sent = await sendResendEmail({ to: email, subject: built.subject, html: built.html });
    if (sent.ok) {
      await createAdminClient().from("freelance_applications").update({ status_email_sent_at: new Date().toISOString() }).eq("id", appId);
    } else {
      console.error("[projects arena] status mail failed:", sent.error);
    }
  } catch (e) {
    console.error("[projects arena] status mail failed:", e);
  }
}

/**
 * Move one application: ״לזמן לראיון זום״ (with an optional line for the mail),
 * ״לא הפעם״, or back to ״הוגשה״. Undoing a choice sends the project back to
 * its interviews. ״נבחרה״ itself is chooseFreelanceApplicant.
 */
export async function setFreelanceApplicationStatus(
  appId: string,
  projectId: string,
  status: Exclude<FreelanceApplicationStatus, "chosen">,
  formData?: FormData
): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: app } = await admin
    .from("freelance_applications")
    .select("id, applicant_id, status, project_id")
    .eq("id", appId)
    .eq("project_id", projectId)
    .maybeSingle();
  if (!app || app.status === status) return;
  const { data: project } = await admin.from("freelance_projects").select("id, title, status, chosen_application_id").eq("id", projectId).maybeSingle();
  if (!project) return;

  const now = new Date().toISOString();
  await admin.from("freelance_applications").update({ status, status_changed_at: now }).eq("id", appId);
  // Her choice undone - the project is back in its interviews.
  if (app.status === "chosen" && project.chosen_application_id === appId) {
    await admin.from("freelance_projects").update({ status: "interviews", chosen_application_id: null, closed_at: null }).eq("id", projectId);
  }

  const url = `${getSiteUrl()}/projects/${projectId}`;
  if (status === "interview") {
    const note = formData ? String(formData.get("note") ?? "").trim().slice(0, 500) : "";
    await mailApplicant(appId, app.applicant_id, (name) => projectInterviewEmail(name, project.title, url, note || null));
  } else if (status === "declined") {
    await mailApplicant(appId, app.applicant_id, (name) => projectNotChosenEmail(name, project.title, `${getSiteUrl()}/projects`));
  }
  revalidateProject(projectId);
}

/**
 * ״ואז נבחר״: one applicant is chosen - the project closes as ״נבחרה שותפה״,
 * every other live application becomes ״לא נבחרה״, and everyone hears.
 */
export async function chooseFreelanceApplicant(appId: string, projectId: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: app } = await admin.from("freelance_applications").select("id, applicant_id, status").eq("id", appId).eq("project_id", projectId).maybeSingle();
  const { data: project } = await admin.from("freelance_projects").select("id, title, community_share_percent").eq("id", projectId).maybeSingle();
  if (!app || !project) return;
  const now = new Date().toISOString();

  await admin.from("freelance_applications").update({ status: "chosen", status_changed_at: now }).eq("id", appId);
  await admin.from("freelance_projects").update({ status: "chosen", chosen_application_id: appId, closed_at: now }).eq("id", projectId);
  const { data: others } = await admin
    .from("freelance_applications")
    .select("id, applicant_id")
    .eq("project_id", projectId)
    .neq("id", appId)
    .in("status", ["submitted", "interview"]);
  if (others?.length) {
    await admin
      .from("freelance_applications")
      .update({ status: "declined", status_changed_at: now })
      .in("id", others.map((o) => o.id));
  }

  const url = `${getSiteUrl()}/projects/${projectId}`;
  await mailApplicant(appId, app.applicant_id, (name) => projectChosenEmail(name, project.title, url, project.community_share_percent));
  for (const o of others ?? []) {
    await mailApplicant(o.id, o.applicant_id, (name) => projectNotChosenEmail(name, project.title, `${getSiteUrl()}/projects`));
  }
  revalidateProject(projectId);
}

/** The team's private note on an application (never shown to her). */
export async function saveFreelanceApplicationNote(appId: string, projectId: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000) || null;
  await createAdminClient().from("freelance_applications").update({ admin_note: note }).eq("id", appId).eq("project_id", projectId);
  revalidatePath(`/admin/projects/${projectId}`);
}
