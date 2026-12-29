"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { CHALLENGE_OPTIONS, DIRECTIONS, EMAIL_RE, LEAD_STATUSES, MANUAL_CHANNELS, PHONE_DIGITS_RE, TEAM_SIZES, TOOL_OPTIONS } from "@/lib/business-leads";
import type { BusinessLeadChannel, BusinessLeadStatus } from "@/types/database";

function revalidateLead(id: string) {
  revalidatePath("/admin/business-leads");
  revalidatePath(`/admin/business-leads/${id}`);
}

/** Move a lead along the pipeline (the owner, 18/12: ״עם סטאטוס טיפול כמובן״). */
export async function setBusinessLeadStatus(id: string, status: BusinessLeadStatus): Promise<void> {
  const viewer = await requireRole("admin");
  if (!LEAD_STATUSES.includes(status)) return;
  await createAdminClient()
    .from("business_leads")
    .update({ status, status_changed_at: new Date().toISOString(), handled_by: viewer.id })
    .eq("id", id);
  revalidateLead(id);
}

/** The team's note on the lead - what was said, what was promised. */
export async function saveBusinessLeadNote(id: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const admin_note = String(formData.get("admin_note") ?? "").trim().slice(0, 4000);
  await createAdminClient().from("business_leads").update({ admin_note }).eq("id", id);
  revalidateLead(id);
  redirect(`/admin/business-leads/${id}?saved=1`);
}

/** Delete a lead (a test, a duplicate). The arena project, if one was opened, stays. */
export async function deleteBusinessLead(id: string): Promise<void> {
  await requireRole("admin");
  await createAdminClient().from("business_leads").delete().eq("id", id);
  revalidatePath("/admin/business-leads");
  redirect("/admin/business-leads?deleted=1");
}

/** What the manual form hands back on an error - the fields reset after an action. */
export interface ManualLeadValues {
  channel: string;
  partner_id: string;
  full_name: string;
  business_name: string;
  email: string;
  phone: string;
  field: string;
  team_size: string;
  tools: string[];
  tools_other: string;
  challenges: string[];
  challenge_other: string;
  direction: string;
  note: string;
  admin_note: string;
  status: string;
  received_at: string;
}
export interface ManualLeadFormState {
  error?: string;
  values?: ManualLeadValues;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const todayInIsrael = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

/**
 * פנייה ידנית (the owner, 29/12: ״תוסיף אפשרות להוסיף בפניות מעסיקים גם פניה
 * ידנית ושיהיה ברור שזה נוסף ידני (מטלפון או מייל) וכמובן ממי זה הגיע״): a
 * business owner who phoned or wrote, typed in by the team with every detail of
 * the questionnaire, the channel she came on and the publication that brought
 * her. One way to reach her is enough (a phone lead may have no mail). No mail
 * goes out and no alert is raised - the team is the one writing. Ends on the
 * new lead's page.
 */
export async function createManualBusinessLead(_prev: ManualLeadFormState, formData: FormData): Promise<ManualLeadFormState> {
  const viewer = await requireRole("admin");
  const line = (k: string, max: number) => String(formData.get(k) ?? "").trim().replace(/\s+/g, " ").slice(0, max);
  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max);
  const picks = (k: string, allowed: readonly { key: string }[]) => {
    const ok = new Set(allowed.map((o) => o.key));
    return [...new Set(formData.getAll(k).map(String).filter((v) => ok.has(v)))];
  };
  const channel = line("channel", 20);
  const partnerRaw = line("partner_id", 40);
  const full_name = line("full_name", 80);
  const business_name = line("business_name", 120);
  const email = line("email", 160).toLowerCase();
  const phoneRaw = line("phone", 30);
  const phone = phoneRaw.replace(/\D/g, "");
  const field = line("field", 120);
  const team_size = TEAM_SIZES.some((t) => t.key === formData.get("team_size")) ? String(formData.get("team_size")) : "";
  const tools = picks("tools", TOOL_OPTIONS);
  const tools_other = line("tools_other", 200);
  const challenges = picks("challenges", CHALLENGE_OPTIONS);
  const challenge_other = text("challenge_other", 400);
  const direction = DIRECTIONS.some((o) => o.key === formData.get("direction")) ? String(formData.get("direction")) : "";
  const note = text("note", 1500);
  const admin_note = text("admin_note", 4000);
  const statusRaw = line("status", 20);
  const status: BusinessLeadStatus = LEAD_STATUSES.includes(statusRaw as BusinessLeadStatus) ? (statusRaw as BusinessLeadStatus) : "new";
  const received_at = line("received_at", 10);
  const values: ManualLeadValues = { channel, partner_id: partnerRaw, full_name, business_name, email, phone: phoneRaw, field, team_size, tools, tools_other, challenges, challenge_other, direction, note, admin_note, status, received_at };

  if (!MANUAL_CHANNELS.some((c) => c.key === channel)) return { error: "איך היא הגיעה אלינו? בחרי טלפון, מייל, וואטסאפ או אחר.", values };
  if (!partnerRaw) return { error: "מאיזה פרסום היא הגיעה? בחרי שת״פ מהרשימה, או ״לא ידוע״.", values };
  if (full_name.length < 2) return { error: "שם מלא - שתי אותיות לפחות.", values };
  if (!email && !phone) return { error: "צריך לפחות דרך קשר אחת - טלפון או מייל.", values };
  if (email && !EMAIL_RE.test(email)) return { error: "המייל לא נראה תקין - בדקי אותו שוב.", values };
  if (phone && !PHONE_DIGITS_RE.test(phone)) return { error: "מספר הטלפון לא תקין (למשל 052-1234567).", values };
  const today = todayInIsrael();
  if (received_at && (!DATE_RE.test(received_at) || Number.isNaN(Date.parse(received_at)))) return { error: "התאריך שבו הגיעה לא תקין.", values };
  if (received_at && received_at > today) return { error: "התאריך שבו הגיעה עוד לא הגיע - בחרי היום או תאריך קודם.", values };

  const admin = createAdminClient();
  let partner_id: string | null = null;
  if (partnerRaw !== "none") {
    const { data: partner } = await admin.from("business_partners").select("id").eq("id", partnerRaw).maybeSingle();
    if (!partner) return { error: "השת״פ שנבחר לא נמצא. רענני את הדף ונסי שוב.", values };
    partner_id = partner.id;
  }
  // a call from last week typed in today keeps its own day (noon, Israel) - today stays ״now״
  const created_at = received_at && received_at !== today ? new Date(`${received_at}T12:00:00+02:00`).toISOString() : undefined;
  const handled = status !== "new";
  const { data, error } = await admin
    .from("business_leads")
    .insert({
      full_name,
      business_name,
      email,
      phone,
      field,
      team_size,
      tools,
      tools_other,
      challenges,
      challenge_other,
      direction,
      note,
      source: "",
      partner_id,
      channel: channel as BusinessLeadChannel,
      added_by: viewer.id,
      status,
      admin_note,
      status_changed_at: handled ? new Date().toISOString() : null,
      handled_by: handled ? viewer.id : null,
      ...(created_at ? { created_at } : {}),
    })
    .select("id")
    .single();
  if (error || !data) return { error: "לא הצלחנו לשמור את הפנייה. נסי שוב בעוד רגע.", values };
  revalidatePath("/admin/business-leads");
  revalidatePath("/admin/business-partners");
  redirect(`/admin/business-leads/${data.id}?created=1`);
}
