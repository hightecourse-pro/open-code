"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProfile, isSubscriber } from "@/lib/auth";
import { sendResendEmail } from "@/lib/email/resend";
import { projectApplyConfirmationEmail } from "@/lib/email/templates";
import { fireTaskTrigger } from "@/lib/admin/tasks";
import { getSiteUrl } from "@/lib/site";
import { FREELANCE_ANSWER_TYPES, acceptsApplications, type FreelanceAnswers } from "@/lib/freelance";
import type { FreelanceAnswerType, Json } from "@/types/database";

export type ProjectApplyState = { error?: string };

/**
 * זירת הפרויקטים (the owner, 9/12): a subscriber applies to a project - the
 * project's questions (validated against the DB, never the form), the built-in
 * ״למה דווקא את״, an optional link to her work, and the acknowledgement that
 * the community's share of the payment goes to the nonprofit for the
 * accompaniment. Subscribers only - here AND in the insert policy.
 */
export async function applyToProject(projectId: string, _prev: ProjectApplyState, formData: FormData): Promise<ProjectApplyState> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (!isSubscriber(profile)) {
    return { error: "ההגשה לפרויקטים פתוחה למנויות הקהילה. ברגע שיש מנוי פעיל - הדלת פתוחה." };
  }

  const supabase = await createClient();
  const { data: project } = await supabase
    .from("freelance_projects")
    .select("id, title, status, is_visible, community_share_percent")
    .eq("id", projectId)
    .maybeSingle();
  if (!project || !acceptsApplications(project)) return { error: "הפרויקט הזה כבר לא פתוח להגשות." };

  const { data: questions } = await supabase
    .from("freelance_project_questions")
    .select("id, question, required, answer_type, options")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  const answers: FreelanceAnswers = {};
  for (const q of questions ?? []) {
    const required = q.required !== false;
    const type: FreelanceAnswerType = FREELANCE_ANSWER_TYPES.includes(q.answer_type) ? q.answer_type : "paragraph";
    const options = Array.isArray(q.options) ? q.options.filter((o): o is string => typeof o === "string") : [];
    if (type === "multiselect") {
      const values = formData.getAll(`q_${q.id}`).map((v) => String(v).trim()).filter(Boolean);
      if (values.length === 0) {
        if (required) return { error: `חסרה תשובה לשאלה: ${q.question}` };
        continue;
      }
      if (!values.every((v) => options.includes(v))) return { error: `תשובה לא תקינה לשאלה: ${q.question}` };
      answers[q.id] = values;
      continue;
    }
    const v = String(formData.get(`q_${q.id}`) ?? "").trim();
    if (!v) {
      if (required) return { error: `חסרה תשובה לשאלה: ${q.question}` };
      continue;
    }
    if (type === "number") {
      const n = Number(v);
      if (!Number.isFinite(n)) return { error: `תשובה לא תקינה לשאלה: ${q.question}` };
      answers[q.id] = n;
    } else if (type === "select") {
      if (!options.includes(v)) return { error: `תשובה לא תקינה לשאלה: ${q.question}` };
      answers[q.id] = v;
    } else {
      answers[q.id] = v.slice(0, 4000);
    }
  }

  const pitch = String(formData.get("pitch") ?? "").trim();
  if (!pitch) return { error: "ספרי לנו למה דווקא את לפרויקט הזה - זו הדרך שלך לבלוט." };
  answers.pitch = pitch.slice(0, 4000);

  const portfolio = String(formData.get("portfolio_url") ?? "").trim();
  if (portfolio) {
    if (portfolio.length > 300 || !/^https?:\/\/\S+$/i.test(portfolio)) {
      return { error: "הקישור לעבודות שלך צריך להיות כתובת מלאה שמתחילה ב-https://" };
    }
    answers.portfolio_url = portfolio;
  }

  // ״צריך להיות ברור ש-10% מהתשלום הוא לעמותה על הליווי״ - she confirms she read it.
  if (formData.get("ack_share") === null) {
    return { error: `כדי להגיש, סמני שקראת: ${project.community_share_percent}% מהתשלום על הפרויקט הולכים לעמותה על תיאום, ייעוץ וליווי מקצועי מול הלקוח.` };
  }
  answers.ack_share = true;

  // המערכות שבניתי (the owner, 30/12): her systems as they stand now travel with the application.
  const { data: systemsRows } = await supabase
    .from("member_systems")
    .select("url, description, client")
    .eq("profile_id", profile.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (systemsRows?.length) answers.systems = systemsRows.map((s) => ({ url: s.url, description: s.description, client: s.client }));

  // The insert runs as HER - the policy re-checks subscriber + open project.
  const { error } = await supabase
    .from("freelance_applications")
    .insert({ project_id: projectId, applicant_id: profile.id, answers: answers as unknown as Json, status: "submitted" });
  if (error?.code === "23505") return { error: "כבר הגשת לפרויקט הזה." };
  if (error) return { error: "ההגשה נכשלה. נסי שוב." };

  // The server-side draft of this form is done with (the browser clears its own copy).
  await supabase.from("form_drafts").delete().eq("profile_id", profile.id).eq("key", `draft:project:${projectId}`);

  await fireTaskTrigger("new_project_application", {
    title: `הגשה חדשה בזירת הפרויקטים: ${project.title}`,
    link: `/admin/projects/${projectId}`,
  });

  // Best-effort confirmation - the application is already in.
  try {
    const { data: authUser } = await createAdminClient().auth.admin.getUserById(profile.id);
    const email = authUser?.user?.email;
    if (email) {
      const name = profile.first_name || profile.full_name?.split(" ")[0] || undefined;
      const built = projectApplyConfirmationEmail(name, project.title, `${getSiteUrl()}/projects/${projectId}`);
      const sent = await sendResendEmail({ to: email, subject: built.subject, html: built.html });
      if (!sent.ok) console.error("[project apply confirmation] send failed:", sent.error);
    }
  } catch (e) {
    console.error("[project apply confirmation] failed:", e);
  }

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  redirect(`/projects/${projectId}?applied=1`);
}

/** Withdraw her application while it is still plain ״הוגשה״ and the project still takes applications. */
export async function withdrawProjectApplication(projectId: string): Promise<ProjectApplyState> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const supabase = await createClient();
  const [{ data: app }, { data: project }] = await Promise.all([
    supabase.from("freelance_applications").select("id, status").eq("project_id", projectId).eq("applicant_id", profile.id).maybeSingle(),
    supabase.from("freelance_projects").select("id, status, is_visible").eq("id", projectId).maybeSingle(),
  ]);
  if (!app) return { error: "לא נמצאה הגשה." };
  if (app.status !== "submitted" || !project || !acceptsApplications(project)) {
    return { error: "ההגשה שלך כבר בטיפול הצוות - אי אפשר להסיר אותה. אפשר לפנות אלינו מהכפתור הצף." };
  }
  // Members have no delete policy (by design) - ownership was just verified.
  const { error } = await createAdminClient().from("freelance_applications").delete().eq("id", app.id).eq("applicant_id", profile.id);
  if (error) return { error: "ההסרה נכשלה. נסי שוב." };
  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  redirect(`/projects/${projectId}?withdrawn=1`);
}
