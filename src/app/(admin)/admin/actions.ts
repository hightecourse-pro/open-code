"use server";

import { withPrevSurnames } from "@/lib/prev-surname";
import { closedMailApplies } from "@/lib/jobs/closed-mail";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { recordCommunityHire, removeCommunityHireIfUnbilled } from "@/lib/admin/hires";
import { fireTaskTrigger } from "@/lib/admin/tasks";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { sendResendEmail, sendResendBatch } from "@/lib/email/resend";
import {
  applicationPipelineEmail,
  applicationStatusEmail,
  candidateSubmittedEmail,
  jobCandidatesEmail,
  jobClosedNoHireEmail,
  jobRegretEmail,
  jobSubmittedEmail,
  jobPublishedEmail,
  mentorApprovedEmail,
  mentorDeclinedEmail,
  emailChangeConfirmEmail,
  emailChangeNoticeEmail,
  teamPersonalEmail,
  jobChatNudgeEmail,
  jobCandidatesUpdateEmail,
  mentorsMailEmail,
  teamRepliedEmail,
  mentorAssignmentInviteEmail,
} from "@/lib/email/templates";
import { mentorReasonLabel } from "@/lib/mentor-requests";
import { queueRevokeAll } from "@/lib/drive-shares";
import { raiseAlert } from "@/lib/alerts";
import { activateSubscription } from "@/lib/payments/subscription";
import { loadAudiencePools } from "@/lib/admin/audience";
import { loadClientJob } from "@/lib/portal/jobs";
import { decryptPassword } from "@/lib/portal/auth";
import { getSiteUrl } from "@/lib/site";
import { signEmailChange } from "@/lib/email-change";
import { htmlToPlainText, sanitizeRichHtml } from "@/lib/rich-text";
import { buildTechLabelMap, techKey } from "@/lib/tech-match";
import type {
  ApplicationStatus,
  ClientCrmStatus,
  EmploymentType,
  JobKind,
  JobSource,
  JobStatus,
  ProfileStatus,
  QuestionAnswerType,
  ReportStatus,
  TaxonomyKind,
  UserRole,
} from "@/types/database";

/** Promote/demote a member's role (void wrapper for direct form actions). */
export async function setMemberRoleAction(id: string, role: UserRole): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("profiles").update({ role }).eq("id", id);
  revalidatePath("/admin/mentors");
  revalidatePath("/admin/members");
}

/**
 * Crown a member as mentor from the picker (the owner, 15/9: Esti Affen was
 * invisible - a paid member whose account is still pending). The appointment
 * IS the approval, so a pending account goes active with it; her tier is left
 * untouched - a paying member keeps her subscription.
 */
export async function appointMentorAction(id: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: p } = await admin
    .from("profiles")
    .select("id, role, status")
    .eq("id", id)
    .maybeSingle();
  if (!p || p.role !== "junior" || !["active", "pending"].includes(p.status)) return;
  await admin
    .from("profiles")
    .update({ role: "mentor", ...(p.status === "pending" ? { status: "active" } : {}) })
    .eq("id", id);
  revalidatePath("/admin/mentors");
  revalidatePath("/admin/members");
}

/**
 * Resolve or dismiss a report. Resolving ("טופל") also removes the reported
 * content from the community - that's what handling a report means.
 */
export async function updateReportStatus(id: string, status: ReportStatus) {
  await requireRole("admin");
  const supabase = await createClient();

  if (status === "reviewed") {
    const { data: report } = await supabase
      .from("reports")
      .select("target_type, target_id")
      .eq("id", id)
      .maybeSingle();
    if (report) {
      const admin = createAdminClient();
      if (report.target_type === "post") {
        // Clear children first in case the FK isn't cascading.
        await admin.from("reactions").delete().eq("post_id", report.target_id);
        await admin.from("comments").delete().eq("post_id", report.target_id);
        await admin.from("posts").delete().eq("id", report.target_id);
      } else {
        await admin.from("comments").delete().eq("id", report.target_id);
      }
    }
  }

  await supabase.from("reports").update({ status }).eq("id", id);
  revalidatePath("/admin/moderation");
  revalidatePath("/forum");
  revalidatePath("/feed");
}

/** Resolve (or reopen) a member's request to be matched with a mentor. */
export async function setMentorRequestStatus(id: string, status: "open" | "handled"): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase
    .from("mentor_requests")
    .update({ status, handled_at: status === "handled" ? new Date().toISOString() : null })
    .eq("id", id);
  revalidatePath("/admin/mentor-requests");
  revalidatePath("/mentor");
}

/**
 * Reopen a handled request WITH a documented reason (Shira: no reopen without
 * why). Clears the existing assignment - the assigned mentor's invite dies
 * with it, which the confirm dialog says out loud.
 */
export async function reopenMentorRequest(id: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (!reason) return; // the UI requires it; the server won't act without it
  const supabase = await createClient();
  await supabase
    .from("mentor_requests")
    .update({
      status: "open",
      handled_at: null,
      assigned_mentor_id: null,
      mentor_accepted_at: null,
      reopen_reason: reason,
      reopened_at: new Date().toISOString(),
    })
    .eq("id", id);
  revalidatePath("/admin/mentor-requests");
  revalidatePath("/mentor");
}

/** Mark a mentor temporarily unavailable / available again, with a log line. */
export async function setMentorAvailability(
  mentorId: string,
  available: boolean,
  reason?: string
): Promise<void> {
  const me = await requireRole("admin");
  const admin = createAdminClient();
  await admin.from("profiles").update({ mentor_available: available }).eq("id", mentorId);
  await admin.from("mentor_admin_log").insert({
    mentor_id: mentorId,
    action: available ? "available" : "unavailable",
    reason: reason?.trim().slice(0, 300) || null,
    created_by: me.id,
  });
  revalidatePath("/admin/mentors");
  revalidatePath("/admin/mentor-requests");
}

/**
 * Cancel a mentor's appointment - reason required, logged, and every member
 * she actively accompanies is emailed and her request reopened for a new
 * match. (Shira: no cancel without a reason and without telling the members.)
 */
export async function cancelMentorRole(mentorId: string, formData: FormData): Promise<void> {
  const me = await requireRole("admin");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (!reason) return;
  const admin = createAdminClient();

  const { data: mentor } = await admin
    .from("profiles")
    .select("id, full_name")
    .eq("id", mentorId)
    .maybeSingle();
  if (!mentor) return;

  // Active accompaniments: assigned to her and accepted (the member SEES her).
  const { data: active } = await admin
    .from("mentor_requests")
    .select("id, profile_id")
    .eq("assigned_mentor_id", mentorId)
    .eq("status", "handled")
    .not("mentor_accepted_at", "is", null);

  for (const req of active ?? []) {
    await admin
      .from("mentor_requests")
      .update({
        status: "open",
        handled_at: null,
        assigned_mentor_id: null,
        mentor_accepted_at: null,
        reopen_reason: `המנטורית ${mentor.full_name} סיימה את תפקידה`,
        reopened_at: new Date().toISOString(),
      })
      .eq("id", req.id);
    try {
      const { data: authUser } = await admin.auth.admin.getUserById(req.profile_id);
      const to = authUser?.user?.email;
      if (to) {
        const { data: memberRow } = await admin
          .from("profiles")
          .select("first_name, full_name")
          .eq("id", req.profile_id)
          .maybeSingle();
        const first = memberRow?.first_name || memberRow?.full_name?.split(" ")[0] || "";
        await sendResendEmail({
          to,
          subject: "עדכון על הליווי שלך בקוד פתוח 💜",
          html: `<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.7"><p>היי ${first},</p><p>${mentor.full_name} מסיימת את תפקידה כמנטורית בקהילה, ולכן הליווי איתה נעצר. הבקשה שלך חזרה אלינו - אנחנו כבר מחפשות לך מנטורית חדשה ונעדכן אותך ברגע שנשבץ 💜</p><p>צוות קוד פתוח</p></div>`,
        });
      }
    } catch (e) {
      console.error("[mentors] cancel email failed:", e);
    }
  }

  await admin.from("mentor_admin_log").insert({
    mentor_id: mentorId,
    action: "role_cancelled",
    reason,
    created_by: me.id,
  });
  await admin.from("profiles").update({ role: "junior", mentor_available: true }).eq("id", mentorId);
  revalidatePath("/admin/mentors");
  revalidatePath("/admin/mentor-requests");
  revalidatePath("/mentor");
}

/**
 * Assign a mentor to a member's request: marks it handled with the mentor
 * recorded, and tells the member who will accompany her (best-effort email).
 */
export async function assignMentorToRequest(requestId: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const mentorId = String(formData.get("mentor_id") ?? "");
  if (!mentorId) return;
  const supabase = await createClient();

  const { data: req } = await supabase
    .from("mentor_requests")
    .select("id, profile_id")
    .eq("id", requestId)
    .maybeSingle();
  if (!req) return;

  const { error } = await supabase
    .from("mentor_requests")
    .update({
      assigned_mentor_id: mentorId,
      status: "handled",
      handled_at: new Date().toISOString(),
      // The MENTOR must accept before the member sees her (owner's flow).
      mentor_accepted_at: null,
    })
    .eq("id", requestId);
  if (error) return;

  await inviteMentorToAssignment(requestId);

  revalidatePath("/admin/mentor-requests");
  revalidatePath("/mentor");
}

/**
 * Email the assigned MENTOR: who was matched to her and for what purpose -
 * with the acceptance ask. Best-effort; never rolls back the assignment.
 */
async function inviteMentorToAssignment(requestId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: req } = await admin
      .from("mentor_requests")
      .select("id, profile_id, assigned_mentor_id, reason, note, kind")
      .eq("id", requestId)
      .maybeSingle();
    if (!req?.assigned_mentor_id) return;
    const [{ data: member }, { data: mentor }, { data: mentorAuth }] = await Promise.all([
      admin.from("profiles").select("full_name").eq("id", req.profile_id).maybeSingle(),
      admin.from("profiles").select("first_name, full_name").eq("id", req.assigned_mentor_id).maybeSingle(),
      admin.auth.admin.getUserById(req.assigned_mentor_id),
    ]);
    const email = mentorAuth?.user?.email;
    if (!email) return;
    const purpose =
      req.kind === "employment" ? "ליווי בחודשי עבודה ראשונים" : mentorReasonLabel(req.reason);
    const built = mentorAssignmentInviteEmail(
      mentor?.first_name || mentor?.full_name?.split(" ")[0] || undefined,
      member?.full_name || "חברת קהילה",
      purpose,
      req.note ?? null
    );
    const sent = await sendResendEmail({ to: email, subject: built.subject, html: built.html });
    if (!sent.ok) console.error("[mentor invite email] send failed:", sent.error);
  } catch (e) {
    console.error("[mentor invite email] failed:", e);
  }
}

/**
 * Employment accompaniment is the admin's call - assign a mentor to accompany
 * a member in her first months on the job. Upsert-style: an existing
 * employment mentor_request row (latest) is updated, otherwise one is
 * inserted already handled. The member is told by email (best-effort).
 */
export async function assignEmploymentMentor(
  profileId: string,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  await requireRole("admin");
  const mentorId = String(formData.get("mentor_id") ?? "");
  if (!mentorId) return { error: "בחרי מנטורית מהרשימה." };
  // Proactive assignment for ANY member (the owner, 23/9: "לא מצליחה לצוות
  // מנטורית באופן יזום") - general mentoring unless she is employed, then
  // the first-months accompaniment.
  const kind: "general" | "employment" = formData.get("kind") === "general" ? "general" : "employment";
  // Service role: RLS only lets a member insert her OWN request - here the
  // ADMIN creates the assignment on the member's behalf (role verified above).
  const supabase = createAdminClient();
  const now = new Date().toISOString();

  const { data: existing } = await supabase
    .from("mentor_requests")
    .select("id")
    .eq("profile_id", profileId)
    .eq("kind", kind)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const inserted = existing
    ? await supabase
        .from("mentor_requests")
        .update({
          assigned_mentor_id: mentorId,
          status: "handled",
          handled_at: now,
          mentor_accepted_at: null,
        })
        .eq("id", existing.id)
        .select("id")
        .maybeSingle()
    : await supabase
        .from("mentor_requests")
        .insert({
          profile_id: profileId,
          kind,
          reason: kind === "employment" ? "first_months" : "admin_assigned",
          status: "handled",
          assigned_mentor_id: mentorId,
          handled_at: now,
        })
        .select("id")
        .maybeSingle();
  if (inserted.error || !inserted.data) return { error: "השיוך נכשל. רענני את הדף ונסי שוב." };

  // The mentor gets the invite - the member hears about it when she accepts.
  await inviteMentorToAssignment(inserted.data.id);

  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/profile");
  revalidatePath("/admin/mentor-requests");
  return { ok: true };
}

/**
 * Admin-set employment status on a member's profile (retroactive marking).
 * hired_at is only ever set while found_job is on; turning found_job off
 * clears hired_via_us, hired_at and workplace together.
 */
export async function setMemberEmployment(
  profileId: string,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  await requireRole("admin");

  const foundJob = formData.get("found_job") === "on";
  const hiredViaUs = formData.get("hired_via_us") === "on";
  const workplace = String(formData.get("workplace") ?? "").trim().slice(0, 200);
  const dateRaw = String(formData.get("hired_at") ?? "").trim();

  let update: {
    found_job: boolean;
    hired_via_us: boolean;
    hired_at: string | null;
  };
  if (foundJob) {
    const parsed = dateRaw ? new Date(dateRaw) : new Date();
    update = {
      found_job: true,
      hired_via_us: hiredViaUs,
      hired_at: (Number.isNaN(parsed.getTime()) ? new Date() : parsed).toISOString(),
    };
  } else {
    update = { found_job: false, hired_via_us: false, hired_at: null };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update(update).eq("id", profileId);
  if (error) return { error: "השמירה נכשלה. רענני את הדף ונסי שוב." };

  // The hires registry follows the mark (the owner, 3/9): placed-by-us opens
  // a גיוסים row; unmarking clears it only while nothing financial happened.
  if (update.found_job && update.hired_via_us) {
    await recordCommunityHire(profileId, update.hired_at ?? undefined);
    await fireTaskTrigger("member_hired", {
      title: "חברה סומנה כגויסה 🎉",
      link: "/admin/hires",
    });
  } else {
    await removeCommunityHireIfUnbilled(profileId);
  }

  // The workplace name lives in member_private - other members must never be
  // able to read where she works (and for an internal job it IS the client).
  const { error: wpError } = await createAdminClient()
    .from("member_private")
    .upsert(
      { profile_id: profileId, workplace: foundJob ? workplace || null : null },
      { onConflict: "profile_id" }
    );
  if (wpError) return { error: "השמירה נכשלה. רענני את הדף ונסי שוב." };

  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/forum"); // the hired-celebration banner lives there
  return { ok: true };
}

// Off-community placements moved to /admin/hires (the owner, 3/9).


export type CrmState = { error?: string };

/**
 * Toggle a member's VIP star, with an optional admin-only reason. Lives in
 * member_crm (admin-only RLS) - never on profiles, which members can read.
 */
export async function toggleVip(id: string, isVip: boolean, reason?: string): Promise<CrmState> {
  await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("member_crm").upsert(
    { profile_id: id, is_vip: isVip, vip_reason: isVip ? reason?.trim() || null : null },
    { onConflict: "profile_id" }
  );
  revalidatePath("/admin/members");
  revalidatePath(`/admin/members/${id}`);
  if (error) return { error: "השמירה נכשלה. רענני את הדף ונסי שוב." };
  return {};
}

/** Save internal notes on a member (admin-only, for screening). */
export async function saveInternalNotes(id: string, notes: string): Promise<CrmState> {
  await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("member_crm").upsert(
    { profile_id: id, internal_notes: notes.trim() || null },
    { onConflict: "profile_id" }
  );
  revalidatePath("/admin/members");
  revalidatePath(`/admin/members/${id}`);
  if (error) return { error: "השמירה נכשלה. רענני את הדף ונסי שוב." };
  return {};
}

/**
 * רישום תשלום ידני - the fallback for a real charge whose CallBack never
 * arrived (or arrived broken). Flipping the profile to active by hand creates
 * a ghost: no subscription row, so she never expires and appears in no
 * payment report. This goes through activateSubscription - the same single
 * door the webhook uses - so a subscription AND a payment row are written,
 * and if the CallBack shows up later the webhook's idempotency check finds
 * the asmachta already recorded and skips it.
 */
export async function recordManualPayment(
  profileId: string,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  await requireRole("admin");
  const transactionId = String(formData.get("asmachta") ?? "").trim();
  const amountShekels = Number(formData.get("amount"));
  if (!transactionId) {
    return { error: "צריך את מספר האסמכתא מנדרים - בלעדיו אי אפשר לזהות את החיוב." };
  }
  if (!Number.isFinite(amountShekels) || amountShekels <= 0) {
    return { error: "סכום לא תקין." };
  }

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("payments")
    .select("id")
    .eq("provider_payment_id", transactionId)
    .maybeSingle();
  if (existing) {
    return { error: "האסמכתא הזו כבר רשומה - התשלום נקלט, אין צורך לרשום שוב." };
  }

  await activateSubscription({
    profileId,
    plan: "monthly",
    providerPaymentId: transactionId,
    amountAgorot: Math.round(amountShekels * 100),
    raw: { manual: true, recordedBy: "admin", at: new Date().toISOString() },
  });

  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/admin/members");
  return {};
}

/**
 * תיקון תאריך החידוש (the owner, 4/10 - טובה זק): Nedarim charged her on
 * 14/8, then on 31/8 instead of 14/9, and the next charge is 14/10 - so the
 * app's "paid until 1/10" was wrong and the cron paused her. This sets the
 * period end by hand and reactivates her WITHOUT inventing a payment row:
 * the next keva callback extends from the real charge as usual.
 */
export async function setSubscriptionRenewalDate(
  profileId: string,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  await requireRole("admin");
  const raw = String(formData.get("renewal_date") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return { error: "בחרי תאריך." };
  // Noon Israel time - never a midnight that flips a day across time zones.
  const periodEnd = new Date(`${raw}T09:00:00.000Z`);
  const now = Date.now();
  if (Number.isNaN(periodEnd.getTime())) return { error: "תאריך לא תקין." };
  if (periodEnd.getTime() < now - 24 * 3600 * 1000) return { error: "התאריך כבר עבר - בחרי את מועד החיוב הבא." };
  if (periodEnd.getTime() > now + 400 * 24 * 3600 * 1000) return { error: "יותר משנה קדימה? בדקי את התאריך." };

  const admin = createAdminClient();
  const { data: sub } = await admin
    .from("subscriptions")
    .select("id, plan")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const patch = {
    status: "active" as const,
    current_period_end: periodEnd.toISOString(),
    canceled_at: null,
    ending_reminder_sent_at: null,
    ended_email_sent_at: null,
  };
  if (sub) {
    const { error } = await admin.from("subscriptions").update(patch).eq("id", sub.id);
    if (error) return { error: "העדכון נכשל. רענני ונסי שוב." };
  } else {
    const { error } = await admin.from("subscriptions").insert({
      profile_id: profileId,
      plan: "monthly",
      provider: "nedarim",
      min_term_months: 0,
      ...patch,
    });
    if (error) return { error: "העדכון נכשל. רענני ונסי שוב." };
  }

  // Same profile side as a real activation: paused/pending → active, paid tier
  // for juniors (admins and mentors keep their role's tier).
  await admin.from("profiles").update({ status: "active" }).eq("id", profileId).in("status", ["paused", "pending"]);
  await admin.from("profiles").update({ member_tier: "paid" }).eq("id", profileId).eq("role", "junior");

  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/admin/members");
  revalidatePath("/admin/payments");
  return {};
}

/** Approve / reject / pause a member. Admin-gated (action + RLS + role check). */
/**
 * Hide (or unhide) a profile from the other members - for the team's
 * test/preview accounts. The account itself stays fully functional: it
 * leaves the members directory, the chat search and the employer portal,
 * but its own login sees the app exactly like any member.
 */
export async function setMemberHidden(profileId: string, hidden: boolean): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  await admin.from("profiles").update({ is_hidden: hidden }).eq("id", profileId);
  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/admin/members");
  revalidatePath("/members");
}

export async function setMemberStatus(profileId: string, status: ProfileStatus) {
  await requireRole("admin");
  const supabase = await createClient();

  // "פעילה" means PAYING for a junior - activation comes from the payment
  // webhook, not from a button. Without this guard a well-meaning אישור used
  // to open chat, courses and Drive to someone who never paid (2026-08-30:
  // "הוא ללא מנוי ועדיין יכול להתכתב"). Mentors' activation is the mentor
  // acceptance flow; admins are never gated.
  if (status === "active") {
    const admin = createAdminClient();
    const [{ data: target }, { count: liveSubs }] = await Promise.all([
      admin.from("profiles").select("role").eq("id", profileId).maybeSingle(),
      admin
        .from("subscriptions")
        .select("*", { count: "exact", head: true })
        .eq("profile_id", profileId)
        .eq("status", "active"),
    ]);
    if (target?.role === "junior" && (liveSubs ?? 0) === 0) {
      return {
        error:
          "אין לה מנוי פעיל - חברה ללא תשלום נכנסת חופשי בלי אישור, והפעלה מלאה קורית אוטומטית עם התשלום. אם שולם מחוץ למערכת, שייכי את התשלום במסך התשלומים.",
      };
    }
  }

  const { error } = await supabase.from("profiles").update({ status }).eq("id", profileId);
  if (error) return { error: error.message };

  // Drive access follows membership - but only one way now. Approving her
  // grants nothing: it decides what she MAY open, and the material reaches her
  // when she opens it. Pausing or rejecting still takes back everything she
  // really did open.
  try {
    if (status === "paused" || status === "rejected") {
      await queueRevokeAll(profileId);
    }
  } catch (e) {
    console.error("[drive] member status queue failed:", e);
  }

  revalidatePath("/admin");
  revalidatePath("/admin/members");
  revalidatePath("/admin/shares");
  return {};
}

export type MemberEmailState = { error?: string; ok?: boolean };

/**
 * Change the login email of a member for her (מלכה מרילס, 7/10: "אני רוצה
 * לשנות את המייל שעל החשבון שלי"). Done by the team from her member file -
 * no confirmation round trip, the new address is marked confirmed. Every
 * place that keys on the email (external payments, the keva registry) is
 * matched by the email in auth, so the change is immediate there too.
 */
export async function setMemberEmail(profileId: string, _prev: MemberEmailState, formData: FormData): Promise<MemberEmailState> {
  await requireRole("admin");
  const email = String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "כתובת המייל לא נראית תקינה." };
  const admin = createAdminClient();
  const { data: current } = await admin.auth.admin.getUserById(profileId);
  if (!current?.user) return { error: "החשבון לא נמצא." };
  if ((current.user.email ?? "").toLowerCase() === email) return { error: "זו כבר הכתובת של החשבון." };
  // Taken by another account? Ask first - same lookup the payment webhook
  // uses to match an email to a member.
  const { data: owner } = await admin.rpc("auth_user_id_by_email", { p_email: email });
  if (owner && owner !== profileId) return { error: "הכתובת הזו כבר שייכת לחשבון אחר." };

  // Nothing changes yet (the owner, 14/10: "למה בלי אימות?"): the NEW address
  // gets a signed link that applies the change when she clicks it, the OLD
  // address gets a notice. A typo can never lock her out, and a change she
  // did not ask for never goes unnoticed.
  const { data: prof } = await admin.from("profiles").select("first_name, full_name").eq("id", profileId).maybeSingle();
  const first = prof?.first_name ?? prof?.full_name?.split(" ")[0] ?? undefined;
  const link = `${getSiteUrl()}/auth/email-change?token=${encodeURIComponent(signEmailChange(profileId, email))}`;
  const confirm = emailChangeConfirmEmail(first, link, email);
  const sent = await sendResendEmail({ to: email, subject: confirm.subject, html: confirm.html });
  if (!sent.ok) {
    return {
      error:
        sent.error === "blocked_by_allowlist"
          ? "בסביבת הבדיקות מיילים נשלחים רק לכתובות מאושרות - מייל האישור לא נשלח."
          : "מייל האישור לא נשלח. נסי שוב בעוד רגע.",
    };
  }
  if (current.user.email) {
    const notice = emailChangeNoticeEmail(first, email);
    await sendResendEmail({ to: current.user.email, subject: notice.subject, html: notice.html });
  }
  revalidatePath(`/admin/members/${profileId}`);
  return { ok: true };
}

/** Change a member's role (e.g. promote to mentor). */
export async function setMemberRole(profileId: string, role: UserRole) {
  await requireRole("admin");
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ role }).eq("id", profileId);
  if (error) return { error: error.message };
  revalidatePath("/admin/members");
  return {};
}

/** Add a tag/value to a taxonomy list (technologies, regions, specializations…). */
export async function addTaxonomy(
  kind: TaxonomyKind,
  labelHe: string,
  groupHe?: string
): Promise<void> {
  await requireRole("admin");
  const label = labelHe.trim();
  if (!label) return;
  // Derive a stable machine value; Hebrew labels fall back to a random slug.
  const ascii = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const value = ascii || `v${Math.random().toString(36).slice(2, 8)}`;
  const supabase = await createClient();
  // Land at the end of the group (or the whole list) so the new chip shows
  // where it was added, not at a random spot.
  const { data: last } = await supabase
    .from("config_taxonomies")
    .select("sort_order")
    .eq("kind", kind)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  await supabase.from("config_taxonomies").insert({
    kind,
    value,
    label_he: label,
    group_he: groupHe?.trim() || null,
    sort_order: (last?.sort_order ?? 0) + 1,
  });
  revalidatePath("/admin/config");
}

/** Remove a tag/value from a taxonomy list. */
export async function removeTaxonomy(id: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("config_taxonomies").delete().eq("id", id);
  revalidatePath("/admin/config");
}

type QOption = { value: string; label: string };

/** Add an option to a select/multiselect profile question's list. */
export async function addQuestionOption(questionId: string, labelHe: string): Promise<void> {
  await requireRole("admin");
  const label = labelHe.trim();
  if (!label) return;
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("config_questions")
    .select("options")
    .eq("id", questionId)
    .single();
  const current: QOption[] = Array.isArray(q?.options) ? (q!.options as unknown as QOption[]) : [];
  const ascii = label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const value = ascii || `v${Math.random().toString(36).slice(2, 8)}`;
  if (current.some((o) => o.value === value || o.label === label)) return;
  const next = [...current, { value, label }];
  await supabase.from("config_questions").update({ options: next as never }).eq("id", questionId);
  revalidatePath("/admin/config");
}

/** Remove an option (by value) from a profile question's list. */
export async function removeQuestionOption(questionId: string, value: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("config_questions")
    .select("options")
    .eq("id", questionId)
    .single();
  const current: QOption[] = Array.isArray(q?.options) ? (q!.options as unknown as QOption[]) : [];
  const next = current.filter((o) => o.value !== value);
  await supabase.from("config_questions").update({ options: next as never }).eq("id", questionId);
  revalidatePath("/admin/config");
}

// Questions that drive the form's structure and must never be disabled.
const STRUCTURAL_QUESTION_KEYS = ["has_experience"];

/** Show / hide a profile question (the dynamic configuration screen). */
export async function toggleQuestionActive(id: string, active: boolean) {
  await requireRole("admin");
  const supabase = await createClient();
  // Never allow disabling a structural question (it breaks the form's branching).
  if (!active) {
    const { data: q } = await supabase.from("config_questions").select("key").eq("id", id).maybeSingle();
    if (q && STRUCTURAL_QUESTION_KEYS.includes(q.key)) {
      return { error: "לא ניתן לכבות שאלה מובנית." };
    }
  }
  const { error } = await supabase.from("config_questions").update({ active }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/admin/config");
  return {};
}

export type PricingState = { error?: string; ok?: boolean };

/** Set community membership pricing (monthly fee ₪, annual discount %, min term). */
export async function updatePricing(
  _prev: PricingState,
  formData: FormData
): Promise<PricingState> {
  await requireRole("admin");

  const monthlyShekels = Number(formData.get("monthly"));
  const annualDiscountPct = Number(formData.get("discount"));
  const minTermMonths = Number(formData.get("minTerm"));

  if (!Number.isFinite(monthlyShekels) || monthlyShekels <= 0) {
    return { error: "מחיר חודשי לא תקין." };
  }
  if (!Number.isFinite(annualDiscountPct) || annualDiscountPct < 0 || annualDiscountPct > 100) {
    return { error: "אחוז הנחה צריך להיות בין 0 ל-100." };
  }
  // 0 is a real choice - it means no commitment, and the join screen says so.
  if (!Number.isFinite(minTermMonths) || minTermMonths < 0) {
    return { error: "מינימום חודשים לא תקין." };
  }

  const value = {
    monthlyAgorot: Math.round(monthlyShekels * 100),
    annualDiscountPct: Math.round(annualDiscountPct),
    minTermMonths: Math.round(minTermMonths),
  };

  const supabase = await createClient();
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key: "pricing", value }, { onConflict: "key" });
  if (error) return { error: error.message };

  revalidatePath("/admin/config");
  revalidatePath("/join");
  return { ok: true };
}

/**
 * Word the four session-feedback rating questions (the PM: the admin decides
 * what each session's feedback asks). Empty input falls back to the default
 * wording - the slots themselves are fixed DB columns.
 */
export async function updateFeedbackLabels(
  _prev: PricingState,
  formData: FormData
): Promise<PricingState> {
  await requireRole("admin");

  const value: Record<string, string> = {};
  for (const name of ["content", "practical", "clarity", "speaker"]) {
    const label = String(formData.get(name) ?? "").trim();
    if (label) value[name] = label.slice(0, 80);
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("app_settings")
    .upsert({ key: "session_feedback_labels", value }, { onConflict: "key" });
  if (error) return { error: error.message };

  revalidatePath("/admin/config");
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * The "מאגר המנטוריות עוד בבנייה" notice on the member's mentor screen -
 * on while the pool is small, off with one click when it's ready.
 */
export async function setMentorPoolNotice(on: boolean): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase
    .from("app_settings")
    .upsert({ key: "mentor_pool_notice", value: { on } }, { onConflict: "key" });
  revalidatePath("/admin/config");
  revalidatePath("/mentor");
}

/**
 * The launch-period nudge above the request widget ("הקהילה בהרצה 🚀") -
 * the owner turns it off here when the launch settles (30/8).
 */
export async function setLaunchNudge(on: boolean): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase
    .from("app_settings")
    .upsert({ key: "launch_nudge", value: { on } }, { onConflict: "key" });
  revalidatePath("/admin/config");
  revalidatePath("/", "layout");
}

export type FormState = { ok?: boolean; error?: string };

const EMPLOYMENT: EmploymentType[] = ["full", "part", "student", "freelance"];
const JOB_KINDS: JobKind[] = [
  "immediate",
  "practicum_placement",
  "practicum_percent",
  "practicum_free",
  "other",
];

function jobFields(formData: FormData) {
  // Linking a job to a portal client is what routes the right CV to the right
  // employer: a candidate's application to this job is what that client
  // downloads from the portal.
  const clientRaw = String(formData.get("client_id") ?? "").trim();
  const client_id = clientRaw || null;
  const company = String(formData.get("company") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const source: JobSource = String(formData.get("source") ?? "open") === "ours" ? "ours" : "open";
  const empRaw = String(formData.get("employment_type") ?? "full");
  const employment_type: EmploymentType = EMPLOYMENT.includes(empRaw as EmploymentType)
    ? (empRaw as EmploymentType)
    : "full";
  const external_url = String(formData.get("external_url") ?? "").trim() || null;
  // The member board's role filter (30/8) - a fixed vocabulary, אחר as the
  // honest fallback.
  const ROLES = ["פיתוח", "בדיקות", "יישום", "ניתוח מערכות", "דאטה", "ניהול מוצר", "עיצוב", "אחר"];
  const roleRaw = String(formData.get("role_category") ?? "").trim();
  const role_category = ROLES.includes(roleRaw) ? roleRaw : "אחר";

  const kindRaw = String(formData.get("job_kind") ?? "immediate");
  const job_kind: JobKind = JOB_KINDS.includes(kindRaw as JobKind)
    ? (kindRaw as JobKind)
    : "immediate";
  // The employer's hire-percentage only means something on a percent-practicum
  // job - anything else (or an empty/invalid value) is stored as null.
  const pctRaw = String(formData.get("practicum_percent") ?? "").trim();
  const pct = pctRaw ? Math.round(Number(pctRaw)) : NaN;
  const practicum_percent =
    job_kind === "practicum_percent" && Number.isFinite(pct) && pct >= 1 && pct <= 100 ? pct : null;

  return {
    company,
    title,
    source,
    client_id,
    employment_type,
    location: String(formData.get("location") ?? "").trim() || null,
    description: String(formData.get("description") ?? ""),
    tech_tags: String(formData.get("tech") ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    external_url,
    job_kind,
    practicum_percent,
    role_category,
    description_html: sanitizeRichHtml(String(formData.get("description_html") ?? "")) || null,
  };
}

/**
 * The plain description mirrors the rich one (line breaks kept, styling
 * dropped) - the admin writes once. A manually typed plain text only wins
 * when no rich text exists.
 */
function withDerivedDescription(f: ReturnType<typeof jobFields>) {
  const derived = htmlToPlainText(f.description_html);
  return { ...f, description: derived || f.description };
}

function validateJob(f: ReturnType<typeof jobFields>): string | null {
  if (!f.company || !f.title) return "חברה ותפקיד הם שדות חובה.";
  // Our jobs always belong to a client - the whole pipeline (portal, send-to-
  // client, CRM) hangs off that link, so it's chosen first, never afterthought.
  if (f.source === "ours" && !f.client_id)
    return "למשרה שלנו חובה לבחור לקוח - בחרי מהרשימה או צרי לקוח חדש.";
  // Market ("open") jobs are applied to off-site - a link is required.
  if (f.source === "open" && !f.external_url) return "למשרה מהשוק חובה קישור להגשה.";
  return null;
}

/** Everything except the portal link - used to retry before that migration. */
function withoutClient<T extends { client_id: string | null }>(f: T) {
  const { client_id: _drop, ...rest } = f;
  void _drop;
  return rest;
}

/** Everything except the CRM-migration columns (_jobs_crm.sql) - retry before it ran. */
function withoutCrmColumns<T extends { job_kind: JobKind; practicum_percent: number | null; description_html: string | null }>(
  f: T
) {
  const { job_kind: _k, practicum_percent: _p, description_html: _d, ...rest } = f;
  void _k;
  void _p;
  void _d;
  return rest;
}

/** Postgres/PostgREST "column does not exist" - the pre-migration case only. */
function isMissingColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === "42703" ||
    /client_id|cv_document_id|job_kind|practicum_percent|description_html|column/i.test(
      error.message ?? ""
    )
  );
}

const ANSWER_TYPES: QuestionAnswerType[] = ["paragraph", "number", "select", "multiselect", "file"];

interface CleanJobQuestion {
  question: string;
  answer_type: QuestionAnswerType;
  options: string[] | null;
  required: boolean;
}

/**
 * Sanitize an admin-typed application question: trimmed non-empty text, a
 * valid answer type (anything else → paragraph) and - for the two choice
 * types - deduped non-empty options (max 20). A choice question with fewer
 * than two options degrades to a free-text paragraph.
 */
function sanitizeJobQuestion(
  rawQuestion: unknown,
  rawType: unknown,
  rawOptions: unknown,
  rawRequired?: unknown
): CleanJobQuestion | null {
  const question = String(rawQuestion ?? "").trim();
  if (!question) return null;
  let answer_type: QuestionAnswerType = ANSWER_TYPES.includes(rawType as QuestionAnswerType)
    ? (rawType as QuestionAnswerType)
    : "paragraph";
  let options: string[] | null = null;
  if (answer_type === "select" || answer_type === "multiselect") {
    const list = Array.isArray(rawOptions) ? rawOptions : [];
    const clean = [...new Set(list.map((o) => String(o ?? "").trim()).filter(Boolean))].slice(0, 20);
    if (clean.length >= 2) options = clean;
    else answer_type = "paragraph";
  }
  // Anything except an explicit "off" keeps the default: required.
  const required = rawRequired === false || rawRequired === "false" || rawRequired === "off" ? false : true;
  return { question, answer_type, options, required };
}

/**
 * Free-typed tech tags settle to the taxonomy's label when recognized -
 * "pyton" and "SQL..." were live on the board, and free text that matches
 * nothing in the taxonomy is exactly what broke profile matching (BUG-007).
 * Unrecognized tags stay as typed; matching canonicalizes anyway.
 */
async function normalizeTechTags(tags: string[]): Promise<string[]> {
  if (tags.length === 0) return tags;
  const { data } = await createAdminClient()
    .from("config_taxonomies")
    .select("value, label_he")
    .eq("kind", "tech");
  const labelByKey = buildTechLabelMap(data ?? []);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    const pretty = labelByKey.get(techKey(tag)) ?? tag;
    const key = techKey(pretty);
    if (seen.has(key)) continue; // "JS, javascript" collapses to one tag
    seen.add(key);
    out.push(pretty);
  }
  return out;
}

/** Post a new job to the board. */
export async function createJob(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const fields = jobFields(formData);
  fields.tech_tags = await normalizeTechTags(fields.tech_tags);
  const err = validateJob(fields);
  if (err) return { error: err };

  // An "ours" job is born CLOSED (invisible on the board) - it goes live only
  // when the admin publishes it to its audience. Market jobs open immediately.
  const f = {
    ...withDerivedDescription(fields),
    status: (fields.source === "ours" ? "closed" : "open") as JobStatus,
  };

  const supabase = await createClient();
  let jobId: string | null = null;
  const { data: created, error } = await supabase.from("jobs").insert(f).select("id").single();
  jobId = created?.id ?? null;
  if (error) {
    // Backward-safe: retry without newer-migration columns ONLY when a column
    // is what's missing - a real error must still surface. First without the
    // CRM columns (_jobs_crm.sql), then also without the portal link.
    if (!isMissingColumn(error)) return { error: error.message };
    const { data: r1, error: retry } = await supabase
      .from("jobs")
      .insert(withoutCrmColumns(f))
      .select("id")
      .single();
    jobId = r1?.id ?? null;
    if (retry) {
      if (!isMissingColumn(retry)) return { error: retry.message };
      const { data: r2, error: retry2 } = await supabase
        .from("jobs")
        .insert(withoutClient(withoutCrmColumns(f)))
        .select("id")
        .single();
      jobId = r2?.id ?? null;
      if (retry2) return { error: retry2.message };
    }
  }

  // Required application questions typed during creation (JSON array of
  // {question, answer_type, options} objects - legacy plain strings still
  // parse). Best-effort - the job itself is already saved.
  if (jobId) {
    try {
      const raw = JSON.parse(String(formData.get("questions") ?? "[]")) as unknown;
      const questions = (Array.isArray(raw) ? raw : [])
        .map((q) =>
          typeof q === "object" && q !== null
            ? sanitizeJobQuestion(
                (q as Record<string, unknown>).question,
                (q as Record<string, unknown>).answer_type,
                (q as Record<string, unknown>).options,
                (q as Record<string, unknown>).required
              )
            : sanitizeJobQuestion(q, "paragraph", null)
        )
        .filter((q): q is CleanJobQuestion => q !== null)
        .slice(0, 20);
      if (questions.length) {
        const { error: qError } = await supabase.from("job_questions").insert(
          questions.map((q, i) => ({
            job_id: jobId!,
            question: q.question,
            answer_type: q.answer_type,
            options: q.options,
            required: q.required,
            sort_order: i,
          }))
        );
        if (qError && isMissingColumn(qError)) {
          // Pre-migration DB: keep the questions, drop the answer-type columns.
          await supabase
            .from("job_questions")
            .insert(questions.map((q, i) => ({ job_id: jobId!, question: q.question, sort_order: i })));
        } else if (qError) {
          console.error("[create job] questions insert failed:", qError);
        }
      }
    } catch (e) {
      console.error("[create job] questions insert failed:", e);
    }
  }

  revalidatePath("/admin/jobs");
  revalidatePath("/jobs");
  // Back to the list, with the fresh job on top.
  redirect("/admin/jobs?created=1");
}

/** Edit an existing job. */
export async function editJob(jobId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const fields = jobFields(formData);
  fields.tech_tags = await normalizeTechTags(fields.tech_tags);
  const f = withDerivedDescription(fields);
  const err = validateJob(f);
  if (err) return { error: err };
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").update(f).eq("id", jobId);
  if (error) {
    if (!isMissingColumn(error)) return { error: error.message };
    const { error: retry } = await supabase.from("jobs").update(withoutCrmColumns(f)).eq("id", jobId);
    if (retry) {
      if (!isMissingColumn(retry)) return { error: retry.message };
      const { error: retry2 } = await supabase
        .from("jobs")
        .update(withoutClient(withoutCrmColumns(f)))
        .eq("id", jobId);
      if (retry2) return { error: retry2.message };
    }
  }
  revalidatePath("/admin/jobs");
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/jobs");
  return { ok: true };
}

/** Close (or reopen) a job - closed jobs disappear from the members' board. */
export async function setJobStatus(jobId: string, open: boolean): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("jobs").update({ status: open ? "open" : "closed" }).eq("id", jobId);
  revalidatePath("/admin/jobs");
  revalidatePath("/jobs");
}

/** Hide/show a job on the members' board without touching its status
    (the owner, 3/9: "אפשרות נוחה להסתיר כל משרה"). */
export async function setJobVisibility(jobId: string, visible: boolean): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("jobs").update({ is_visible: visible }).eq("id", jobId);
  revalidatePath("/admin/jobs");
  revalidatePath("/admin/crm");
  revalidatePath("/jobs");
}

/** Bulk close/reopen/delete - the PM's checkbox actions on several jobs. */
export async function bulkJobs(jobIds: string[], op: "close" | "open" | "delete"): Promise<void> {
  await requireRole("admin");
  const ids = [...new Set(jobIds.filter(Boolean))].slice(0, 200);
  if (ids.length === 0) return;
  const supabase = await createClient();
  if (op === "delete") {
    await supabase.from("jobs").delete().in("id", ids);
  } else {
    await supabase.from("jobs").update({ status: op === "open" ? "open" : "closed" }).in("id", ids);
  }
  revalidatePath("/admin/jobs");
  revalidatePath("/jobs");
}

/** Delete a job permanently. */
export async function deleteJob(jobId: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("jobs").delete().eq("id", jobId);
  revalidatePath("/admin/jobs");
  revalidatePath("/jobs");
}

// ------------------------------------------------------------ job questions
// The built-in question ("למה את חושבת שאת מתאימה למשרה?") lives in code -
// these are only the extra, per-job questions the admin defines.

/** Add a required application question to a job (appended last). */
export async function addJobQuestion(
  jobId: string,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  await requireRole("admin");
  const parsed = sanitizeJobQuestion(
    formData.get("question"),
    String(formData.get("answer_type") ?? "paragraph"),
    String(formData.get("options") ?? "").split(","),
    formData.get("required") === null ? "off" : "on"
  );
  if (!parsed) return { error: "כתבי את נוסח השאלה." };

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("job_questions")
    .select("sort_order")
    .eq("job_id", jobId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const sort_order = (last?.sort_order ?? -1) + 1;
  const { error } = await supabase.from("job_questions").insert({
    job_id: jobId,
    question: parsed.question,
    answer_type: parsed.answer_type,
    options: parsed.options,
    required: parsed.required,
    sort_order,
  });
  if (error) {
    // Pre-migration DB: keep the question, drop the answer-type columns.
    if (!isMissingColumn(error)) return { error: error.message };
    const { error: retry } = await supabase
      .from("job_questions")
      .insert({ job_id: jobId, question: parsed.question, sort_order });
    if (retry) return { error: retry.message };
  }

  revalidatePath(`/admin/jobs/${jobId}`);
  return { ok: true };
}

/** Edit an existing application question: text, answer type, options, required. */
export async function updateJobQuestion(
  questionId: string,
  jobId: string,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  await requireRole("admin");
  const parsed = sanitizeJobQuestion(
    formData.get("question"),
    String(formData.get("answer_type") ?? "paragraph"),
    String(formData.get("options") ?? "").split(","),
    formData.get("required") === null ? "off" : "on"
  );
  if (!parsed) return { error: "כתבי את נוסח השאלה." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("job_questions")
    .update({
      question: parsed.question,
      answer_type: parsed.answer_type,
      options: parsed.options,
      required: parsed.required,
    })
    .eq("id", questionId)
    .eq("job_id", jobId);
  if (error) {
    // Pre-migration DB: keep the text edit, drop the answer-type columns.
    if (!isMissingColumn(error)) return { error: error.message };
    const { error: retry } = await supabase
      .from("job_questions")
      .update({ question: parsed.question })
      .eq("id", questionId)
      .eq("job_id", jobId);
    if (retry) return { error: retry.message };
  }

  revalidatePath(`/admin/jobs/${jobId}`);
  return { ok: true };
}

/** Remove a question from a job. */
export async function deleteJobQuestion(id: string, jobId: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("job_questions").delete().eq("id", id).eq("job_id", jobId);
  revalidatePath(`/admin/jobs/${jobId}`);
}

/** Move a question one step up/down by swapping sort_order with its neighbor. */
export async function moveJobQuestion(id: string, jobId: string, dir: "up" | "down"): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("job_questions")
    .select("id, sort_order")
    .eq("job_id", jobId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (!rows || rows.length < 2) return;

  const idx = rows.findIndex((r) => r.id === id);
  const swapIdx = dir === "up" ? idx - 1 : idx + 1;
  if (idx < 0 || swapIdx < 0 || swapIdx >= rows.length) return;

  const a = rows[idx];
  const b = rows[swapIdx];
  if (a.sort_order !== b.sort_order) {
    await Promise.all([
      supabase.from("job_questions").update({ sort_order: b.sort_order }).eq("id", a.id),
      supabase.from("job_questions").update({ sort_order: a.sort_order }).eq("id", b.id),
    ]);
  } else {
    // Legacy rows can share a sort_order - reindex the whole list (with the
    // two swapped) so every question gets a distinct integer again.
    const order = rows.map((r) => r.id);
    [order[idx], order[swapIdx]] = [order[swapIdx], order[idx]];
    await Promise.all(
      order.map((qid, i) =>
        supabase.from("job_questions").update({ sort_order: i }).eq("id", qid)
      )
    );
  }
  revalidatePath(`/admin/jobs/${jobId}`);
}

// ---------------------------------------------------- targeted job publishing

export interface AudienceFilters {
  /**
   * question key → selected catalogue values (display labels). A key with an
   * empty selection doesn't filter; keys come from buildAudienceCatalogue().
   */
  criteria?: Record<string, string[]>;
  /** true = experienced only, false = juniors only, undefined = everyone. */
  experienced?: boolean;
  /** Also offer the job to mentors (senior roles) - per-job admin decision. */
  includeMentors?: boolean;
  /** Also reach members still MID-questionnaire (the owner, 1/9: "צריך
      לשלוח לכל מי שנכנסה") - they can't be criteria-matched (no answers
      yet), so they join wholesale, criteria or not. */
  includeIncomplete?: boolean;
}

export interface AudienceMember {
  id: string;
  full_name: string;
  specialization: string | null;
  region: string | null;
  /** Paying member (active) vs free (pending). Admin-only indication. */
  is_subscriber: boolean;
  /** Internal VIP flag from member_crm - never leaves admin screens. */
  is_vip: boolean;
}

/**
 * Members eligible for a targeted publish: active/pending juniors with a
 * completed profile, matched against ANY profile criterion. A member passes
 * when, for every criterion with selected values, at least one of them appears
 * in her pool (case-insensitive; pools are label-resolved). Pools come from
 * src/lib/admin/audience.ts - the same pass that builds the panel's catalogue -
 * so what the admin picks and what a member "has" can never drift apart.
 */
export async function previewAudience(
  jobId: string,
  filters: AudienceFilters
): Promise<{ members?: AudienceMember[]; pool?: number; error?: string }> {
  await requireRole("admin");
  const admin = createAdminClient();

  const { data: job } = await admin.from("jobs").select("id").eq("id", jobId).maybeSingle();
  if (!job) return { error: "המשרה לא נמצאה." };

  const { members: eligible, pools } = await loadAudiencePools(undefined, {
    includeMentors: filters.includeMentors === true,
  });

  let members = eligible;
  if (typeof filters.experienced === "boolean") {
    members = members.filter((p) => p.is_experienced === filters.experienced);
  }

  // OR within one criterion, AND across criteria - like the portal search.
  const criteria = Object.entries(filters.criteria ?? {})
    .map(([key, values]) => ({
      key,
      wanted: (values ?? []).filter(Boolean).map((v) => v.trim().toLowerCase()),
    }))
    .filter((c) => c.wanted.length > 0);
  if (criteria.length > 0) {
    members = members.filter((m) => {
      const mine = pools.get(m.id);
      return criteria.every(({ key, wanted }) => {
        const have = mine?.get(key) ?? [];
        return wanted.some((w) => have.includes(w));
      });
    });
  }

  // Mid-questionnaire members join AFTER criteria (they have no answers to
  // match) - the email nudges them to finish the wizard and apply.
  if (filters.includeIncomplete) {
    const { data: incomplete } = await admin
      .from("profiles")
      .select("id, full_name, specialization, region, is_experienced, status")
      .eq("role", "junior")
      .in("status", ["active", "pending"])
      .eq("profile_completed", false);
    const seen = new Set(members.map((m) => m.id));
    for (const p of await withPrevSurnames(incomplete)) {
      if (seen.has(p.id)) continue;
      members = [
        ...members,
        {
          id: p.id,
          full_name: p.full_name,
          is_experienced: !!p.is_experienced,
          status: p.status,
          specialization: p.specialization ?? "באמצע השאלון",
          region: p.region,
        },
      ];
    }
  }

  // VIP flags (member_crm is admin-only - this stays in admin surfaces, never
  // the portal). VIPs float to the top of the audience list.
  const { data: crm } = members.length
    ? await admin.from("member_crm").select("profile_id, is_vip").in("profile_id", members.map((m) => m.id))
    : { data: [] as { profile_id: string; is_vip: boolean | null }[] };
  const vipSet = new Set((crm ?? []).filter((c) => c.is_vip === true).map((c) => c.profile_id));

  const shaped = members.map((m) => ({
    id: m.id,
    full_name: m.full_name,
    specialization: m.specialization,
    region: m.region,
    is_subscriber: m.status === "active",
    is_vip: vipSet.has(m.id),
  }));
  shaped.sort((a, b) => Number(b.is_vip) - Number(a.is_vip) || a.full_name.localeCompare(b.full_name, "he"));

  return {
    members: shaped,
    // The pre-criteria pool - lets the UI distinguish "the community has no
    // eligible members yet" from "the criteria filtered everyone out".
    pool: eligible.length,
  };
}

/** Plain-text excerpt of the job description for the email body. */
function jobExcerpt(html: string | null, fallback: string, max = 200): string {
  const text = (html ? html.replace(/<[^>]*>/g, " ") : fallback)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/**
 * Publish a job to its chosen audience: write job_targets, flip the job to
 * published/open, and email every target that wasn't emailed yet - so
 * re-publishing with a wider audience only mails the newly added members.
 */
export async function publishJob(
  jobId: string,
  profileIds: string[],
  /** Hand-picked additions ("מעבר לקריטריונים") - recorded as source 'manual'
      so criteria-matched and hand-picked targets stay distinguishable. */
  manualIds: string[] = [],
  /** Board-visible to the WHOLE community - future joiners included (the
      owner, 1/9). Emails still go only to the selected audience. */
  openToAll = false,
  /** Board-visible to every EXPERIENCED member - future joiners included
      (the owner, 6/9). */
  openToExperienced = false
): Promise<{ ok?: boolean; error?: string; sent?: number; failed?: number; queued?: number }> {
  await requireRole("admin");
  const admin = createAdminClient();

  const { data: job } = await admin
    .from("jobs")
    .select("id, title, company, description, description_html, published_at")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return { error: "המשרה לא נמצאה." };

  const ids = [...new Set(profileIds.filter(Boolean))];
  if (ids.length === 0) return { error: "בחרי לפחות חברה אחת לפרסום המשרה." };

  const manual = new Set(manualIds);
  const { error: targetsError } = await admin.from("job_targets").upsert(
    ids.map((profile_id) => ({
      job_id: jobId,
      profile_id,
      source: (manual.has(profile_id) ? "manual" : "criteria") as "manual" | "criteria",
    })),
    { onConflict: "job_id,profile_id", ignoreDuplicates: true }
  );
  if (targetsError) {
    if (isMissingColumn(targetsError)) {
      return { error: "צריך להריץ קודם את ה-SQL האחרון (_jobs_crm.sql) ב-Supabase." };
    }
    return { error: "שמירת קהל היעד נכשלה. נסי שוב." };
  }

  const { error: jobError } = await admin
    .from("jobs")
    .update({
      pipeline_status: "published",
      status: "open",
      // Publishing IS the request to be seen - a quick-created job is born
      // hidden and stayed hidden through publish (וורדפרס, 3/9: members
      // "couldn't see" a published job).
      is_visible: true,
      open_to_all: openToAll,
      open_to_experienced: openToExperienced,
      published_at: job.published_at ?? new Date().toISOString(),
    })
    .eq("id", jobId);
  if (jobError) return { error: "עדכון סטטוס המשרה נכשל. נסי שוב." };

  // Email only targets that never got the announcement. A small audience is
  // mailed right here (publishing feels instant); anything bigger is left on
  // the queue for the 10-minute notifications cron - a serverless action must
  // never loop thousands of sends (it gets killed mid-loop and nobody knows).
  // One batch request (100 emails) goes out right here; the rest stays on
  // the queue, and the drain is kicked the moment this response is sent
  // (after()) - so a 950-member audience is done in under a minute, not
  // "by tonight" (the owner, 5/10).
  const INLINE_LIMIT = 100;
  const { data: pending } = await admin
    .from("job_targets")
    .select("profile_id")
    .eq("job_id", jobId)
    .is("emailed_at", null)
    .is("email_failed_at", null);
  const toEmail = (pending ?? []).map((t) => t.profile_id);
  const inline = toEmail.slice(0, INLINE_LIMIT);
  const queued = Math.max(0, toEmail.length - inline.length);

  let sent = 0;
  let failed = 0;
  if (inline.length > 0) {
    const [{ data: named }, { data: emailRows }] = await Promise.all([
      admin.from("profiles").select("id, first_name, full_name").in("id", inline),
      admin.rpc("member_emails", { p_ids: inline }),
    ]);
    const nameOf = new Map((named ?? []).map((p) => [p.id, p]));
    const emailOf = new Map(
      ((emailRows ?? []) as { id: string; email: string | null }[]).map((r) => [r.id, r.email])
    );
    const excerpt = jobExcerpt(job.description_html, job.description);
    const applyUrl = `${getSiteUrl()}/jobs`;
    const items: { profileId: string; to: string; subject: string; html: string }[] = [];
    // "בלי מיילים בכלל" (the owner, 6/10): the job still shows on her board,
    // the announcement mail does not go out - recorded as opted out.
    const { optedOutOfEmails } = await import("@/lib/email-prefs");
    const optedOut = await optedOutOfEmails(admin, inline);
    if (optedOut.size > 0) {
      await admin
        .from("job_targets")
        .update({ emailed_at: new Date().toISOString(), email_error: "opted_out" })
        .eq("job_id", jobId)
        .in("profile_id", [...optedOut]);
    }
    for (const profileId of inline) {
      if (optedOut.has(profileId)) continue;
      const email = emailOf.get(profileId);
      if (!email) {
        failed++;
        continue;
      }
      const p = nameOf.get(profileId);
      const name = p?.first_name || p?.full_name?.split(" ")[0] || undefined;
      const built = jobPublishedEmail(name, job.title, excerpt, applyUrl);
      items.push({ profileId, to: email, subject: built.subject, html: built.html });
    }
    const outcomes = items.length ? await sendResendBatch(items.map(({ to, subject, html }) => ({ to, subject, html }))) : [];
    const delivered: string[] = [];
    const nowIso = new Date().toISOString();
    for (let i = 0; i < items.length; i++) {
      const res = outcomes[i];
      if (res.ok || res.error === "blocked_by_allowlist") {
        if (res.ok) sent++;
        delivered.push(items[i].profileId);
      } else {
        failed++;
        console.error("[publish job email] send failed:", res.error);
        await admin
          .from("job_targets")
          .update({ email_failed_at: nowIso, email_error: res.error.slice(0, 300) })
          .eq("job_id", jobId)
          .eq("profile_id", items[i].profileId);
      }
    }
    if (delivered.length > 0) {
      await admin
        .from("job_targets")
        .update({ emailed_at: nowIso })
        .eq("job_id", jobId)
        .in("profile_id", delivered);
    }
  }

  // Kick the queue drain now - not in up to ten minutes. Anything pending
  // anywhere (this job's remainder, or an earlier job's backlog) goes out.
  const { count: pendingAnywhere } = await admin
    .from("job_targets")
    .select("*", { count: "exact", head: true })
    .is("emailed_at", null)
    .is("email_failed_at", null);
  if ((pendingAnywhere ?? 0) > 0) {
    const secret = process.env.CRON_SECRET;
    if (secret) {
      const url = `${getSiteUrl()}/api/cron/session-reminders?secret=${encodeURIComponent(secret)}`;
      after(async () => {
        try {
          await fetch(url, { cache: "no-store" });
        } catch (e) {
          console.error("[publish job] immediate drain failed (the cron will catch up):", e);
        }
      });
    }
  }

  revalidatePath("/admin/jobs");
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/jobs");
  revalidatePath("/forum");
  return { ok: true, sent, failed, queued };
}

/**
 * Bring a published job back to draft so the admin can adjust the audience and
 * publish again. Existing targets keep seeing the job (status stays open);
 * re-publishing emails only newly added members.
 */
export async function reopenJobPublish(jobId: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("jobs").update({ pipeline_status: "draft" }).eq("id", jobId);
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/jobs");
}

// ------------------------------------------------------- portal job candidates

/** Curate a candidate onto a client's job (shown to the client in the portal). */
export interface MemberFilterInput {
  defId: string;
  type: "choice" | "text" | "language";
  values: string[];
  text: string;
}

/**
 * The candidate finder's matching, moved server-side (2026-08-29): each
 * criterion resolves to member ids in SQL; AND across criteria happens here.
 * The old model preloaded every profile_answers row into the browser - at
 * 3,000 members that was ~90k rows per page view.
 */
export async function evaluateMemberFilters(filters: MemberFilterInput[]): Promise<string[]> {
  await requireRole("admin");
  const admin = createAdminClient();
  let matched: Set<string> | null = null;

  for (const f of filters.slice(0, 12)) {
    let ids: string[] = [];
    if (f.type === "text") {
      const needle = f.text.trim().slice(0, 80);
      if (!needle) continue;
      const { data } = await admin.rpc("match_answer_text", {
        p_question: f.defId,
        p_needle: needle,
      });
      ids = ((data ?? []) as { profile_id: string }[]).map((r) => r.profile_id);
    } else if (f.type === "language") {
      const wanted = f.values.filter(Boolean);
      if (wanted.length === 0) continue;
      // One question's rows only (bounded by member count) - the lang/level
      // pairs live inside a jsonb array of objects, parsed here.
      const { data } = await admin
        .from("profile_answers")
        .select("profile_id, value")
        .eq("question_id", f.defId);
      const { parseLangSkills } = await import("@/lib/language-skills");
      ids = (data ?? [])
        .filter((a) => {
          const skills = parseLangSkills(a.value);
          return wanted.some((sel) => {
            const sep = sel.lastIndexOf("::");
            const lang = sel.slice(0, sep);
            const level = sel.slice(sep + 2);
            return skills.some((s) => s.lang === lang && (level === "*" || s.level === level));
          });
        })
        .map((a) => a.profile_id);
    } else {
      const wanted = f.values.filter(Boolean).slice(0, 40);
      if (wanted.length === 0) continue;
      const { data } = await admin.rpc("match_answer_ids", {
        p_question: f.defId,
        p_values: wanted,
      });
      ids = ((data ?? []) as { profile_id: string }[]).map((r) => r.profile_id);
    }
    const set = new Set(ids);
    matched =
      matched === null ? set : new Set([...(matched as Set<string>)].filter((id) => set.has(id)));
    if (matched.size === 0) break;
  }

  return matched === null ? [] : [...matched].slice(0, 5000);
}

/** The per-job internal note for whoever reviews its applicants. */
export async function setJobTeamNote(jobId: string, note: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase
    .from("jobs")
    .update({ team_note: note.trim().slice(0, 2000) || null })
    .eq("id", jobId);
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function addJobCandidate(jobId: string, profileId: string): Promise<void> {
  const me = await requireRole("admin");
  const supabase = await createClient();
  await supabase
    .from("job_candidates")
    .upsert({ job_id: jobId, profile_id: profileId, created_by: me.id }, { onConflict: "job_id,profile_id" });
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/jobs");
}

/** Remove a curated candidate from a job. */
export async function removeJobCandidate(jobId: string, profileId: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("job_candidates").delete().eq("job_id", jobId).eq("profile_id", profileId);
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/jobs");
}

/**
 * Email the client the candidates curated for their job, with a link straight
 * into that job in the portal. The names are resolved through loadClientJob -
 * the same privacy gate the portal renders behind - so a member who opted out
 * (or is paused / no longer a listed junior) is never named to the client,
 * even if she is still a row in job_candidates.
 *
 * The email also carries the client's portal credentials and an optional
 * personal note; each candidate actually sent gets her own "הגשנו אותך" email
 * and - if she applied - her application flips to status "sent".
 */
export async function sendJobCandidatesToClient(
  jobId: string,
  personalNote?: string,
  opts: { clientEmailManual?: boolean } = {}
): Promise<{ ok?: boolean; error?: string; needsManual?: boolean; clientEmailed?: boolean }> {
  const me = await requireRole("admin");
  const admin = createAdminClient();

  const { data: job } = await admin
    .from("jobs")
    .select("id, title, client_id")
    .eq("id", jobId)
    .maybeSingle();
  if (!job) return { error: "המשרה לא נמצאה." };
  if (!job.client_id) return { error: "המשרה לא מקושרת ללקוח פורטל. חברי אותה ללקוח בעריכת המשרה." };

  // Service-role read: the password is stored encrypted (reversible - see
  // portal/auth.ts) exactly so it can be handed to the client here.
  const { data: client } = await admin
    .from("portal_clients")
    .select("company_name, contact_email, username, password_enc")
    .eq("id", job.client_id)
    .maybeSingle();
  // The client email needs an address AND portal credentials. Missing either:
  // the team may still move the step (the owner, 4/10) - candidates are
  // stamped and told, the job moves to "בטיפול אצל הלקוח", and the client gets
  // the list by hand. That choice is explicit (clientEmailManual).
  const password = client ? decryptPassword(client.password_enc) : null;
  const clientReady = !!client?.contact_email && !!client?.username && !!password;
  if (!clientReady && !opts.clientEmailManual) {
    if (!client?.contact_email) {
      return { error: "ללקוח אין אימייל ליצירת קשר. הוסיפי אותו במסך לקוחות פורטל.", needsManual: true };
    }
    return { error: "ללקוח אין עדיין פרטי גישה - הקצי במסך לקוחות פורטל.", needsManual: true };
  }

  // Forgiving auto-curation: "אישור סופי" alone is enough to send - every
  // approved application joins job_candidates first (existing rows untouched).
  // Best-effort: a pre-migration DB without admin_mark simply adds nothing.
  const { data: approvedApps } = await admin
    .from("applications")
    .select("applicant_id")
    .eq("job_id", jobId)
    .eq("admin_mark", "approved");
  if (approvedApps?.length) {
    const { error: curateError } = await admin.from("job_candidates").upsert(
      [...new Set(approvedApps.map((a) => a.applicant_id))].map((profileId) => ({
        job_id: jobId,
        profile_id: profileId,
        created_by: me.id,
      })),
      { onConflict: "job_id,profile_id", ignoreDuplicates: true }
    );
    if (curateError) console.error("[job candidates] auto-curate failed:", curateError);
  }

  // Whoever the client already has (a stamped job_candidates row) is never
  // touched again: a second send (one more ״אישור סופי״ after the first
  // round, 23/12) used to mail ״הגשנו אותך״ again to everyone already sent
  // and overwrite their send date - and a sent woman who paused since must
  // not block the next round either.
  const { data: priorSent } = await admin
    .from("job_candidates")
    .select("profile_id")
    .eq("job_id", jobId)
    .not("sent_at", "is", null);
  const alreadySent = new Set((priorSent ?? []).map((r) => r.profile_id));

  // Resolve names through the portal's single door, never from profiles
  // directly - this drops any curated candidate the client can't actually see,
  // so the email and the portal job page always name exactly the same people.
  // includeUnsent: this IS the send - we preview what's about to go out.
  const clientJob = await loadClientJob(job.client_id, jobId, { includeUnsent: true });
  const sentCandidates = clientJob?.candidates ?? [];
  const names = sentCandidates.map((c) => c.name).filter(Boolean);
  // Why the portal's privacy gate hides a curated member - admin-facing only,
  // never reaches the client.
  const hiddenReason = (p: {
    role: string;
    status: string;
    profile_completed: boolean | null;
    portal_listed: boolean | null;
  }) =>
    p.role === "admin"
      ? "חשבון אדמין (רק ג'וניוריות מוצגות)"
      : p.role !== "junior"
        ? "חשבון מנטורית (רק ג'וניוריות מוצגות)"
        : p.status !== "active" && p.status !== "pending"
          ? "חברה מושהית"
          : p.profile_completed !== true
            ? "הפרופיל לא הושלם"
            : p.portal_listed === false
              ? "ביקשה לא להופיע בפורטל"
              : "לא עומדת בתנאי התצוגה בפורטל";
  // An ״אישור סופי״ the gate hides used to drop out in silence: not sent, no
  // mail, waitlisted like everyone else (23/12 - the 1000-row cap).
  // The send now stops and names her; the team fixes the cause or clears the
  // mark, then sends again. Nothing goes out until every approved woman is in.
  {
    const shownIds = new Set(sentCandidates.map((c) => c.id));
    const hiddenApproved = [...new Set((approvedApps ?? []).map((a) => a.applicant_id))].filter(
      (id) => !shownIds.has(id) && !alreadySent.has(id)
    );
    if (hiddenApproved.length) {
      const { data: hiddenProfiles } = await admin
        .from("profiles")
        .select("id, full_name, role, status, profile_completed, portal_listed")
        .in("id", hiddenApproved);
      const parts = (await withPrevSurnames(hiddenProfiles)).map((p) => `${p.full_name} - ${hiddenReason(p)}`);
      return {
        error: `יש אישור סופי למועמדות שלא ניתן להציג ללקוח: ${parts.join(", ")}. תקני את הסיבה או בטלי את האישור הסופי שלהן ושלחי שוב - שום דבר לא נשלח.`,
      };
    }
  }
  if (names.length === 0) {
    // Curated rows exist but the privacy gate hides every one of them - tell
    // the admin exactly who is hidden and why (service-role read; this list is
    // admin-facing only and never reaches the client).
    const { data: curatedRows } = await admin
      .from("job_candidates")
      .select("profile_id")
      .eq("job_id", jobId);
    const hiddenIds = [...new Set((curatedRows ?? []).map((r) => r.profile_id))];
    if (hiddenIds.length) {
      const { data: hiddenProfiles } = await admin
        .from("profiles")
        .select("id, full_name, role, status, profile_completed, portal_listed")
        .in("id", hiddenIds);
      const parts = (await withPrevSurnames(hiddenProfiles)).map((p) => `${p.full_name} - ${hiddenReason(p)}`);
      if (parts.length) {
        return {
          error: `אף אחת מהמועמדות שנבחרו לא ניתנת להצגה ללקוח: ${parts.join(", ")}.`,
        };
      }
    }
    return {
      error:
        "אין מועמדות שניתן להציג ללקוח למשרה הזו. ודאי שהוספת מועמדות פעילות המפורסמות בפורטל.",
    };
  }

  if (clientReady && client) {
    const built = jobCandidatesEmail(
      client.company_name,
      job.title,
      names,
      `${getSiteUrl()}/portal/job/${jobId}`,
      {
        personalNote: personalNote?.trim() || null,
        credentials: { username: client.username!, password: password! },
      }
    );
    const sent = await sendResendEmail({ to: client.contact_email!, subject: built.subject, html: built.html });
    if (!sent.ok) {
      console.error("[job candidates email] send failed:", sent.error);
      return { error: "המייל לא נשלח. נסי שוב." };
    }
  }

  // The client has the list - the job pipeline moves to "candidates sent".
  const { error: pipelineError } = await admin
    .from("jobs")
    .update({ pipeline_status: "candidates_sent" })
    .eq("id", jobId);
  if (pipelineError) console.error("[job candidates] pipeline update failed:", pipelineError);

  // Everything below is best-effort per candidate - the client email is out.
  const now = new Date().toISOString();
  const candidateIds = sentCandidates.map((c) => c.id);

  // Stamp the send: only from this moment do these candidates exist for the
  // client (the portal filters on sent_at). First send time is preserved.
  if (candidateIds.length) {
    const { error: stampError } = await admin
      .from("job_candidates")
      .update({ sent_at: now })
      .eq("job_id", jobId)
      .in("profile_id", candidateIds)
      .is("sent_at", null);
    if (stampError) console.error("[job candidates] sent_at stamp failed:", stampError);
  }
  const { data: apps } = candidateIds.length
    ? await admin
        .from("applications")
        .select("id, applicant_id")
        .eq("job_id", jobId)
        .in("applicant_id", candidateIds)
    : { data: [] as { id: string; applicant_id: string }[] };
  const appOf = new Map((apps ?? []).map((a) => [a.applicant_id, a.id]));

  const { data: people } = candidateIds.length
    ? await admin.from("profiles").select("id, first_name, full_name").in("id", candidateIds)
    : { data: [] as { id: string; first_name: string | null; full_name: string }[] };
  const personOf = new Map((people ?? []).map((p) => [p.id, p]));

  for (const candidate of sentCandidates) {
    if (alreadySent.has(candidate.id)) continue;
    const applicationId = appOf.get(candidate.id);
    if (applicationId) {
      const { error: appError } = await admin
        .from("applications")
        .update({ status: "sent", sent_to_client_at: now })
        .eq("id", applicationId);
      if (appError) console.error("[job candidates] application update failed:", appError);
    }
    try {
      const { data: authUser } = await admin.auth.admin.getUserById(candidate.id);
      const email = authUser?.user?.email;
      if (!email) continue;
      const p = personOf.get(candidate.id);
      const name = p?.first_name || p?.full_name?.split(" ")[0] || undefined;
      const memberBuilt = candidateSubmittedEmail(name, job.title, !!applicationId);
      const memberSent = await sendResendEmail({
        to: email,
        subject: memberBuilt.subject,
        html: memberBuilt.html,
      });
      if (!memberSent.ok) console.error("[candidate submitted email] send failed:", memberSent.error);
      else if (applicationId)
        await admin
          .from("applications")
          .update({ outcome_email_sent_at: now })
          .eq("id", applicationId)
          .is("outcome_email_sent_at", null);
    } catch (e) {
      console.error("[candidate submitted email] failed:", e);
    }
  }

  // The client has the shortlist - every fresh application that is NOT part of
  // it moves to the waitlist. No email: the member just sees the gentle
  // "התקדמנו בינתיים עם מועמדות אחרות 💜" label in her jobs area.
  {
    let waitQuery = admin
      .from("applications")
      .update({ status: "waitlisted" })
      .eq("job_id", jobId)
      .in("status", ["submitted", "in_review"]);
    if (candidateIds.length) {
      waitQuery = waitQuery.not("applicant_id", "in", `(${candidateIds.join(",")})`);
    }
    const { error: waitError } = await waitQuery;
    if (waitError) console.error("[job candidates] waitlist update failed:", waitError);
  }

  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/jobs");
  revalidatePath("/jobs");
  return { ok: true, clientEmailed: clientReady };
}

// ------------------------------------------------------------- review center

export type AdminMark = "optional" | "not_fit" | "approved";

/**
 * Internal review mark on an application (אופציונלית / לא מתאימה / אישור
 * סופי). Admin-only - never surfaces to the member or the client.
 */
/**
 * The per-application internal note - "הערה ספציפית שמקושרת לבת במשרה זו"
 * (the owner, 2026-08-30). Lives in admin-only application_notes, so it can
 * never surface through the member's own application rows.
 */
/**
 * A candidate who applied OUTSIDE the community, recorded by email (the
 * owner, 31/8): the moment she signs in with this email she gets a real
 * application on this job, dated to when the team recorded her.
 */
export async function addExternalApplication(jobId: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;
  const note = String(formData.get("note") ?? "").trim().slice(0, 200) || null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase
    .from("external_applications")
    .upsert(
      { job_id: jobId, email, note, created_by: user?.id ?? null },
      { onConflict: "job_id,email", ignoreDuplicates: true }
    );
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function deleteExternalApplication(jobId: string, id: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("external_applications").delete().eq("id", id);
  revalidatePath(`/admin/jobs/${jobId}`);
}

export async function setApplicationNote(
  applicationId: string,
  note: string
): Promise<FormState> {
  await requireRole("admin");
  const admin = createAdminClient();

  const { data: app } = await admin
    .from("applications")
    .select("id, job_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return { error: "ההגשה לא נמצאה." };

  const clean = note.trim().slice(0, 500) || null;
  const { error } = await admin
    .from("application_notes")
    .upsert(
      { application_id: applicationId, note: clean, updated_at: new Date().toISOString() },
      { onConflict: "application_id" }
    );
  if (error) return { error: "שמירת ההערה נכשלה. נסי שוב." };

  revalidatePath(`/admin/jobs/${app.job_id}`);
  return { ok: true };
}

export async function setApplicationMark(
  applicationId: string,
  mark: AdminMark | null,
  reason?: string | null
): Promise<FormState> {
  await requireRole("admin");
  const admin = createAdminClient();

  const { data: app } = await admin
    .from("applications")
    .select("id, job_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return { error: "ההגשה לא נמצאה." };

  // The reason rides only with "לא מתאימה" - clearing/other marks clear it.
  const admin_mark_reason =
    mark === "not_fit" ? (reason ?? "").trim().slice(0, 500) || null : null;
  const { error } = await admin
    .from("applications")
    .update({ admin_mark: mark, admin_mark_reason })
    .eq("id", applicationId);
  if (error) {
    if (isMissingColumn(error)) {
      return { error: "צריך להריץ קודם את ה-SQL האחרון (_jobs_crm.sql) ב-Supabase." };
    }
    return { error: "השמירה נכשלה. רענני את הדף ונסי שוב." };
  }

  revalidatePath(`/admin/jobs/${app.job_id}`);
  return { ok: true };
}

/**
 * The same internal mark, applied to a whole selection at once (the review
 * center's bulk bar). One reason is shared by every row - and rides only with
 * "לא מתאימה", any other mark clears it. Admin-only, capped at 200 rows.
 */
export async function setApplicationMarkBulk(
  applicationIds: string[],
  mark: AdminMark | null,
  reason?: string | null
): Promise<FormState> {
  await requireRole("admin");
  const ids = [...new Set(applicationIds.filter((id) => typeof id === "string" && id))].slice(
    0,
    200
  );
  if (ids.length === 0) return { error: "לא נבחרו הגשות." };
  const admin = createAdminClient();

  // All rows in one bulk come from a single job's review center - resolve the
  // job from the first row for the revalidation.
  const { data: rows } = await admin
    .from("applications")
    .select("job_id")
    .in("id", ids)
    .limit(1);
  const jobId = rows?.[0]?.job_id;
  if (!jobId) return { error: "ההגשות לא נמצאו." };

  const admin_mark_reason =
    mark === "not_fit" ? (reason ?? "").trim().slice(0, 500) || null : null;
  const { error } = await admin
    .from("applications")
    .update({ admin_mark: mark, admin_mark_reason })
    .in("id", ids);
  if (error) {
    if (isMissingColumn(error)) {
      return { error: "צריך להריץ קודם את ה-SQL האחרון (_jobs_crm.sql) ב-Supabase." };
    }
    return { error: "השמירה נכשלה. רענני את הדף ונסי שוב." };
  }

  revalidatePath(`/admin/jobs/${jobId}`);
  return { ok: true };
}

export type PipelineStatus = "sent" | "interview" | "exam" | "hired" | "declined";

// "sent" = we submitted her to the employer - with or without a portal
// client (the PM's quick "הוגשה ✓"). The rest move her along the pipeline.
const PIPELINE_STATUSES: PipelineStatus[] = ["sent", "interview", "exam", "hired", "declined"];

/**
 * Move an application along the client pipeline (ראיון/מבחן/גויסה/בפעם הבאה)
 * and email the member a warm update. Hiring also celebrates on her profile -
 * found_job / hired_via_us / hired_at / workplace.
 */
/**
 * Close a job's journey - "גויס" (filled, possibly by several members) or
 * "נסגר ללא גיוס" - or reopen it. Closing also takes it off the board.
 */
/**
 * Manually close (or reopen) an open job to NEW submissions - for the times
 * the admin hands candidates to the client outside the system, so the
 * automatic "candidates sent" stamp (the client-email flow) never fired.
 * Members then see "המשרה התקדמה לשלב הבא" and the apply door closes.
 * Only swaps between the open-board stages; draft/closed are never touched.
 */
export async function setJobSubmissionsClosed(jobId: string, closed: boolean): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: job } = await admin
    .from("jobs")
    .select("pipeline_status, status, source")
    .eq("id", jobId)
    .maybeSingle();
  if (!job || job.source !== "ours" || job.status !== "open") return;
  if (closed && job.pipeline_status === "published") {
    await admin.from("jobs").update({ pipeline_status: "candidates_sent" }).eq("id", jobId);
    // Closing the round IS the moment everyone hears from us (the owner, 8/9):
    // forwarded women get "הגשנו אותך", the rest get the regret email. Stamps
    // make this idempotent; the ✉️ button in the review center completes any
    // failures or late applicants.
    try {
      await sendJobOutcomeEmails(jobId);
    } catch (e) {
      console.error("[outcome emails on close] failed:", e);
    }
  } else if (!closed && (job.pipeline_status === "candidates_sent" || job.pipeline_status === "interviews")) {
    await admin.from("jobs").update({ pipeline_status: "published" }).eq("id", jobId);
  }
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/jobs");
  revalidatePath("/admin/crm");
  revalidatePath("/jobs");
}

export async function setJobOutcome(
  jobId: string,
  outcome: "hired" | "closed_no_hire" | "reopen"
): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  if (outcome === "reopen") {
    await admin
      .from("jobs")
      .update({ pipeline_status: "published", status: "open" })
      .eq("id", jobId);
  } else {
    await admin
      .from("jobs")
      .update({ pipeline_status: outcome, status: "closed" })
      .eq("id", jobId);
  }
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/jobs");
  revalidatePath("/admin/crm");
  revalidatePath("/jobs");
}

/**
 * ״סגירה ללא גיוס״ tells every applicant (the owner, 29/11: ״זה צריך להיות שקוף - צריך
 * להיות כמו משרה שגויסה״): each woman who applied and was not already answered with
 * ״בפעם הבאה״ gets the ״המשרה נסגרה״ mail (the same wording for all - the members never read
 * ״ללא גיוס״). One stamp per application keeps it idempotent - a second call (״להשלים שליחה״)
 * reaches only who is still missing; a blocked or failed send leaves her unstamped.
 */
export async function sendJobClosedEmails(
  jobId: string
): Promise<{ ok: boolean; sent: number; skipped: number; failed: number; error?: string }> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: job } = await admin.from("jobs").select("id, title, source").eq("id", jobId).maybeSingle();
  if (!job || job.source !== "ours") return { ok: false, sent: 0, skipped: 0, failed: 0, error: "המשרה לא נמצאה." };

  const { data: apps } = await admin
    .from("applications")
    .select("id, applicant_id, status, closed_email_sent_at")
    .eq("job_id", jobId);
  const targets: { appId: string; applicantId: string }[] = [];
  let skipped = 0;
  for (const a of apps ?? []) {
    if (!closedMailApplies(a.status)) continue;
    if (a.closed_email_sent_at) {
      skipped++;
      continue;
    }
    targets.push({ appId: a.id, applicantId: a.applicant_id });
  }
  if (targets.length === 0) return { ok: true, sent: 0, skipped, failed: 0 };

  const ids = [...new Set(targets.map((t) => t.applicantId))];
  const { data: profiles } = await admin.from("profiles").select("id, first_name, full_name").in("id", ids);
  const profileOf = new Map((profiles ?? []).map((p) => [p.id, p]));

  let sent = 0;
  let failed = 0;
  for (const t of targets) {
    const { data: authUser } = await admin.auth.admin.getUserById(t.applicantId);
    const email = authUser?.user?.email;
    if (!email) {
      failed++;
      continue;
    }
    const p = profileOf.get(t.applicantId);
    const name = p?.first_name || p?.full_name?.split(" ")[0] || undefined;
    const built = jobClosedNoHireEmail(name, job.title);
    const r = await sendResendEmail({ to: email, subject: built.subject, html: built.html });
    if (r.ok) {
      await admin.from("applications").update({ closed_email_sent_at: new Date().toISOString() }).eq("id", t.appId);
      sent++;
    } else {
      failed++;
      console.error("[closed-no-hire email] send failed:", r.error);
    }
  }
  revalidatePath(`/admin/jobs/${jobId}`);
  return { ok: true, sent, skipped, failed };
}

/** The ״סגירה ללא גיוס״ button: close the job, then tell the applicants (best effort - the close itself never fails on mail). */
export async function closeJobWithoutHire(
  jobId: string
): Promise<{ ok: boolean; sent: number; skipped: number; failed: number; error?: string }> {
  await setJobOutcome(jobId, "closed_no_hire");
  try {
    return await sendJobClosedEmails(jobId);
  } catch (e) {
    console.error("[closed-no-hire emails] failed:", e);
    return { ok: false, sent: 0, skipped: 0, failed: 0, error: "המשרה נסגרה, אבל שליחת המיילים נכשלה - ״להשלים שליחה״ בדף המשרה." };
  }
}

export async function updateApplicationPipeline(
  applicationId: string,
  status: PipelineStatus
): Promise<FormState> {
  await requireRole("admin");
  if (!PIPELINE_STATUSES.includes(status)) return { error: "סטטוס לא תקין." };
  const admin = createAdminClient();

  const { data: app } = await admin
    .from("applications")
    .select("id, applicant_id, job_id")
    .eq("id", applicationId)
    .maybeSingle();
  if (!app) return { error: "ההגשה לא נמצאה." };

  const { data: job } = await admin
    .from("jobs")
    .select("title, company, pipeline_status, client_id")
    .eq("id", app.job_id)
    .maybeSingle();

  const { error } = await admin
    .from("applications")
    .update(status === "sent" ? { status, sent_to_client_at: new Date().toISOString() } : { status })
    .eq("id", applicationId);
  if (error) return { error: "עדכון הסטטוס נכשל. נסי שוב." };

  // "הוגשה ✓" on a candidate is a submission (the owner, 25/9: the COBOL job
  // had three sent candidates and still read "פתוחה"): stamp it and move
  // the job to "בטיפול אצל הלקוח".
  if (status === "sent" && job?.pipeline_status === "published") {
    await admin.from("jobs").update({ pipeline_status: "candidates_sent" }).eq("id", app.job_id);
  }

  // The first candidate reaching an interview/exam moves the JOB to
  // "ראיונות" automatically. Hiring never auto-closes the job - a role can
  // hire several members, so that call stays with the admin.
  if (
    (status === "interview" || status === "exam") &&
    (job?.pipeline_status === "published" || job?.pipeline_status === "candidates_sent")
  ) {
    await admin.from("jobs").update({ pipeline_status: "interviews" }).eq("id", app.job_id);
  }

  // גויסה 🎉 - mark the placement on her profile so the community stats know
  // she found her job through us.
  if (status === "hired") {
    const { error: hiredError } = await admin
      .from("profiles")
      .update({
        found_job: true,
        hired_via_us: true,
        hired_at: new Date().toISOString(),
      })
      .eq("id", app.applicant_id);
    if (hiredError) console.error("[pipeline] hired profile update failed:", hiredError);
    await recordCommunityHire(app.applicant_id, undefined, {
      jobId: app.job_id,
      clientId: job?.client_id ?? null,
      company: job?.company ?? null,
    });
    await fireTaskTrigger("member_hired", {
      title: "חברה סומנה כגויסה 🎉",
      link: "/admin/hires",
    });

    // Where she works is team-only (member_private) - on an internal job the
    // company IS the client, and rule 1 says that name never leaves the team.
    if (job?.company) {
      const { error: wpError } = await admin
        .from("member_private")
        .upsert(
          { profile_id: app.applicant_id, workplace: job.company },
          { onConflict: "profile_id" }
        );
      if (wpError) console.error("[pipeline] workplace write failed:", wpError);
    }
  }

  // Best-effort: the warm status email must not fail the update itself.
  try {
    const [{ data: profile }, { data: authUser }] = await Promise.all([
      admin.from("profiles").select("first_name, full_name").eq("id", app.applicant_id).single(),
      admin.auth.admin.getUserById(app.applicant_id),
    ]);
    const email = authUser?.user?.email;
    if (email && job) {
      const name = profile?.first_name || profile?.full_name?.split(" ")[0] || undefined;
      const built = applicationPipelineEmail(name, job.title, status);
      const sentEmail = await sendResendEmail({ to: email, subject: built.subject, html: built.html });
      if (!sentEmail.ok) console.error("[pipeline email] send failed:", sentEmail.error);
      // "הגשנו אותך" went out - stamp it so the review center shows it (and
      // the outcome-emails pass does not send her a second one).
      else if (status === "sent")
        await admin
          .from("applications")
          .update({ outcome_email_sent_at: new Date().toISOString() })
          .eq("id", applicationId)
          .is("outcome_email_sent_at", null);
    }
  } catch (e) {
    console.error("[pipeline email] failed:", e);
  }

  revalidatePath(`/admin/jobs/${app.job_id}`);
  revalidatePath("/admin/jobs");
  revalidatePath("/jobs");
  return { ok: true };
}

/**
 * Close a job as hired WITH the hired candidates (the owner, 23/9: the
 * job-level close never knew who was hired, so עדינה טייטלבוים never reached
 * the hires list). Every chosen application goes through the same path as
 * "גויסה" in the review pane, then the job closes.
 */
export async function closeJobAsHired(jobId: string, applicationIds: string[]): Promise<{ error?: string; ok?: boolean }> {
  await requireRole("admin");
  const admin = createAdminClient();
  const ids = [...new Set(applicationIds)].filter((v) => /^[0-9a-f-]{36}$/i.test(v)).slice(0, 50);
  if (ids.length) {
    const { data: apps } = await admin.from("applications").select("id, job_id, status").in("id", ids).eq("job_id", jobId);
    for (const a of apps ?? []) {
      if (a.status === "hired") continue;
      const r = await updateApplicationPipeline(a.id, "hired");
      if (r.error) return { error: r.error };
    }
  }
  await setJobOutcome(jobId, "hired");
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/hires");
  return { ok: true };
}

/**
 * The one-click step the owner could not find (25/9): send the approved
 * candidates to the client, then tell EVERY applicant where she stands and
 * move the job to "בטיפול אצל הלקוח". Both halves are idempotent (stamps),
 * so a second click never double-mails.
 */
export async function submitToClientAndNotify(
  jobId: string,
  opts: { clientEmailManual?: boolean } = {}
): Promise<{ ok?: boolean; error?: string; needsManual?: boolean; clientEmailed?: boolean; submitted: number; regrets: number }> {
  await requireRole("admin");
  const sent = await sendJobCandidatesToClient(jobId, undefined, opts);
  if (sent.error) return { error: sent.error, needsManual: sent.needsManual, submitted: 0, regrets: 0 };
  const outcome = await sendJobOutcomeEmails(jobId);
  // The submitted ones were mailed (and stamped) by the send itself - count
  // them from the rows, not from the outcome pass that now skips them.
  const { count: submittedCount } = await createAdminClient()
    .from("applications")
    .select("*", { count: "exact", head: true })
    .eq("job_id", jobId)
    .in("status", ["sent", "interview", "exam", "hired"]);
  revalidatePath(`/admin/jobs/${jobId}`);
  revalidatePath("/admin/jobs");
  revalidatePath("/jobs");
  return { ok: true, clientEmailed: sent.clientEmailed, submitted: submittedCount ?? outcome.submitted, regrets: outcome.regrets };
}

/** Update a candidate application's status (internal-job pipeline). */
export async function setApplicationStatus(applicationId: string, status: ApplicationStatus): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("applications").update({ status }).eq("id", applicationId);
  revalidatePath("/admin/jobs");
  // The member sees the new status on her jobs page.
  revalidatePath("/jobs");

  // Best-effort: tell the applicant by email so the status change actually
  // reaches her (in-review / accepted / rejected only).
  if (status === "in_review" || status === "accepted" || status === "rejected") {
    try {
      const { data: app } = await supabase
        .from("applications")
        .select("applicant_id, job_id")
        .eq("id", applicationId)
        .single();
      if (app) {
        const [{ data: job }, { data: profile }] = await Promise.all([
          supabase.from("jobs").select("title, company").eq("id", app.job_id).single(),
          supabase.from("profiles").select("first_name, full_name").eq("id", app.applicant_id).single(),
        ]);
        const { data: authUser } = await createAdminClient().auth.admin.getUserById(app.applicant_id);
        const email = authUser?.user?.email;
        if (email && job) {
          const name = profile?.first_name || profile?.full_name?.split(" ")[0] || undefined;
          const built = applicationStatusEmail(job.title, null, status, name);
          const sent = await sendResendEmail({ to: email, subject: built.subject, html: built.html });
          if (!sent.ok) console.error("[application email] send failed:", sent.error);
        }
      }
    } catch (e) {
      console.error("[application email] failed:", e);
    }
  }
}

// ------------------------------------------------------------- client CRM

const CRM_STATUSES: ClientCrmStatus[] = ["initial_call", "materials_sent", "job_active", "hired"];

/** Shared parse for the CRM contact fields (empty strings become null). */
function crmContactFields(formData: FormData) {
  return {
    contact_name: String(formData.get("contact_name") ?? "").trim() || null,
    contact_phone: String(formData.get("contact_phone") ?? "").trim() || null,
    contact_email: String(formData.get("contact_email") ?? "").trim() || null,
  };
}

/**
 * Add a lead to the client CRM. The lead and the portal client are the same
 * portal_clients row - credentials (username/password) are assigned later, on
 * the clients screen, once the lead reaches "משרה בטיפול".
 */
export async function createCrmLead(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");

  const company_name = String(formData.get("company_name") ?? "").trim();
  if (!company_name) return { error: "שם החברה הוא שדה חובה." };

  const { error } = await createAdminClient()
    .from("portal_clients")
    .insert({ company_name, ...crmContactFields(formData), crm_status: "initial_call" });
  if (error) {
    if (isMissingColumn(error)) {
      return { error: "צריך להריץ קודם את ה-SQL האחרון (_jobs_crm.sql) ב-Supabase." };
    }
    return { error: "לא הצלחנו להוסיף את הליד. נסי שוב." };
  }

  revalidatePath("/admin/crm");
  revalidatePath("/admin/clients");
  return { ok: true };
}

/**
 * Create a client inline from the new-job flow and hand its id back so the
 * form can select it. Born as job_active - a client created while adding a
 * job is by definition one with a job in progress.
 */
export async function quickCreateClientForJob(
  company: string,
  contactName?: string,
  contactEmail?: string
): Promise<{ id?: string; company_name?: string; error?: string }> {
  await requireRole("admin");
  const company_name = company.trim();
  if (!company_name) return { error: "שם החברה הוא שדה חובה." };

  const { data, error } = await createAdminClient()
    .from("portal_clients")
    .insert({
      company_name,
      contact_name: contactName?.trim() || null,
      contact_email: contactEmail?.trim() || null,
      crm_status: "job_active",
    })
    .select("id, company_name")
    .single();
  if (error || !data) {
    if (isMissingColumn(error)) {
      return { error: "צריך להריץ קודם את ה-SQL האחרון (_jobs_crm.sql) ב-Supabase." };
    }
    return { error: "לא הצלחנו ליצור את הלקוח. נסי שוב." };
  }

  revalidatePath("/admin/crm");
  revalidatePath("/admin/clients");
  return { id: data.id, company_name: data.company_name };
}

/** Update a CRM client's contact details, pipeline status and internal notes. */
export async function updateCrmClient(
  id: string,
  _prev: FormState,
  formData: FormData
): Promise<FormState> {
  await requireRole("admin");

  const statusRaw = String(formData.get("crm_status") ?? "");
  if (!CRM_STATUSES.includes(statusRaw as ClientCrmStatus)) {
    return { error: "סטטוס לא תקין." };
  }

  const { error } = await createAdminClient()
    .from("portal_clients")
    .update({
      ...crmContactFields(formData),
      crm_status: statusRaw as ClientCrmStatus,
      crm_notes: String(formData.get("crm_notes") ?? "").trim() || null,
    })
    .eq("id", id);
  if (error) {
    if (isMissingColumn(error)) {
      return { error: "צריך להריץ קודם את ה-SQL האחרון (_jobs_crm.sql) ב-Supabase." };
    }
    return { error: "השמירה נכשלה. נסי שוב." };
  }

  // The clients screen shows only "משרה בטיפול" - a status change moves rows
  // between the two screens, so both must refresh.
  revalidatePath("/admin/crm");
  revalidatePath("/admin/clients");
  return { ok: true };
}

/** Soft-cancel a session: shows "בוטל" and auto-hides from members after 24h. */
export async function cancelSession(sessionId: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("sessions").update({ canceled_at: new Date().toISOString() }).eq("id", sessionId);
  revalidatePath("/admin/sessions");
  revalidatePath("/events");
}

/** Delete a session immediately (e.g. added by mistake). */
export async function deleteSession(sessionId: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("sessions").delete().eq("id", sessionId);
  revalidatePath("/admin/sessions");
  revalidatePath("/admin/content");
  revalidatePath("/events");
}

/** Mark a session as finished. */
export async function markSessionDone(sessionId: string): Promise<void> {
  await requireRole("admin");
  const supabase = await createClient();
  await supabase.from("sessions").update({ status: "done" }).eq("id", sessionId);
  revalidatePath("/admin/sessions");
  revalidatePath("/events");
}

/** Schedule a new community session. */
export async function createSession(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireRole("admin");
  const title = String(formData.get("title") ?? "").trim();
  const scheduledAt = String(formData.get("scheduled_at") ?? "");
  if (!title || !scheduledAt) return { error: "כותרת ומועד הם שדות חובה." };

  const supabase = await createClient();
  const { error } = await supabase.from("sessions").insert({
    title,
    topic: String(formData.get("topic") ?? "") || null,
    scheduled_at: new Date(scheduledAt).toISOString(),
    zoom_url: String(formData.get("zoom_url") ?? "") || null,
    syllabus_url: String(formData.get("syllabus_url") ?? "").trim() || null,
    materials_url: String(formData.get("materials_url") ?? "").trim() || null,
    duration_minutes: (() => {
      const n = Number(formData.get("duration_minutes"));
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    })(),
    // The form's checkbox is on by default; unchecked = ״בלי משוב״.
    feedback_enabled: formData.get("feedback_enabled") === "on",
  });
  if (error) return { error: error.message };
  revalidatePath("/admin/sessions");
  revalidatePath("/events");
  return { ok: true };
}

// ------------------------------------------------------- mentor applications

/**
 * Approve a self-served mentor application: pending+mentor → active, and the
 * promised email goes out. The free tier means no subscription row is ever
 * created - nothing here will expire.
 */
export async function approveMentorApplication(profileId: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: p } = await admin
    .from("profiles")
    .select("id, role, status, first_name, full_name")
    .eq("id", profileId)
    .maybeSingle();
  if (!p || p.role !== "mentor" || p.status !== "pending") return;

  await admin.from("profiles").update({ status: "active", member_tier: "free" }).eq("id", profileId);

  try {
    const { data: authUser } = await admin.auth.admin.getUserById(profileId);
    const email = authUser?.user?.email;
    if (email) {
      const mail = mentorApprovedEmail(p.first_name ?? p.full_name?.split(" ")[0] ?? undefined);
      await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
    }
  } catch (e) {
    console.error("[mentors] approval email failed:", profileId, e);
  }

  revalidatePath("/admin/mentors");
  revalidatePath("/admin");
}

/**
 * Demote an APPROVED mentor back to a regular, not-subscribed member (the
 * owner, 1/9): role junior on the paid track, pending (not active - active
 * juniors are payers), and the member questionnaire reopens. Her mentor
 * answers stay stored; assignments should be reassigned first if any.
 */
export async function demoteMentorToMember(profileId: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: p } = await admin
    .from("profiles")
    .select("role")
    .eq("id", profileId)
    .maybeSingle();
  if (p?.role !== "mentor") return;
  await admin
    .from("profiles")
    .update({ role: "junior", member_tier: "paid", status: "pending", profile_completed: false })
    .eq("id", profileId);
  // A payer never lands as "pending" - her live/claimable payment activates
  // her right back (הדסה, 1/9).
  try {
    const { data: au } = await admin.auth.admin.getUserById(profileId);
    const { reconcileSubscriberStatus } = await import("@/lib/payments/external");
    await reconcileSubscriberStatus(profileId, au?.user?.email);
  } catch (e) {
    console.error("[members] demote reconcile failed:", profileId, e);
  }
  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/admin/members");
  revalidatePath("/admin/mentors");
  revalidatePath("/members");
}

/**
 * Junk-account block (the owner, 1/9): a spam/garbage signup is locked all
 * the way - login banned, community access revoked (rejected) and hidden
 * from every member-facing list. Reversible from the same button.
 */
export async function setMemberJunk(profileId: string, junk: boolean): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  await admin
    .from("profiles")
    .update(junk ? { status: "rejected", is_hidden: true } : { status: "pending", is_hidden: false })
    .eq("id", profileId);
  try {
    // 100 years is Supabase's idiom for a permanent ban; "none" lifts it.
    await admin.auth.admin.updateUserById(profileId, { ban_duration: junk ? "876000h" : "none" });
  } catch (e) {
    console.error("[members] junk ban update failed:", profileId, e);
  }
  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/admin/members");
  revalidatePath("/members");
}

/**
 * A personal email from the team to one member, from her file page (the
 * owner, 1/9: "תן לי אפשרות לכתוב הודעה גם לאלה שדחיתי כבר") - a branded
 * email carrying exactly the admin's words.
 */
export async function sendPersonalEmail(profileId: string, formData: FormData): Promise<void> {
  const me = await requireRole("admin");
  const note = String(formData.get("note") ?? "").trim().slice(0, 4000);
  if (!note) return;
  const admin = createAdminClient();

  // The note ALSO lands in her chat with the acting admin, and the email
  // invites her to answer there (the owner, 1/9: "להחזיר תשובה דרך הצ'אט").
  const [a_id, b_id] = [me.id, profileId].sort();
  const { data: existing } = await admin
    .from("conversations")
    .select("id")
    .eq("a_id", a_id)
    .eq("b_id", b_id)
    .maybeSingle();
  let convId = existing?.id;
  if (!convId) {
    const { data: created } = await admin
      .from("conversations")
      .insert({ a_id, b_id })
      .select("id")
      .single();
    convId = created?.id;
  }
  if (convId) {
    // email_notified_at: this flow sends its OWN email - the grace cron skips it.
    await admin.from("messages").insert({ conversation_id: convId, sender_id: me.id, body: note, email_notified_at: new Date().toISOString() });
    await admin.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", convId);
  }

  const { data: p } = await admin
    .from("profiles")
    .select("first_name, full_name")
    .eq("id", profileId)
    .maybeSingle();
  const { data: authUser } = await admin.auth.admin.getUserById(profileId);
  const email = authUser?.user?.email;
  if (!email) return;
  const chatUrl = `${getSiteUrl()}/chat${convId ? `?c=${convId}` : ""}`;
  const mail = teamPersonalEmail(p?.first_name ?? p?.full_name?.split(" ")[0] ?? undefined, note, chatUrl);
  const sent = await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
  if (!sent.ok) console.error("[members] personal email failed:", profileId, sent.error);
  // The record the owner asked for (1/9): what was sent, by whom, when - the
  // file page shows it and warns before a double send.
  await admin.from("personal_emails").insert({ profile_id: profileId, sender_id: me.id, body: note });
  revalidatePath(`/admin/members/${profileId}`);
}

/**
 * A chat message to a candidate straight from a job's review center (the
 * owner, 16/9) - lands in her chat with the acting admin, plus a nudge email
 * in the owner's exact copy: "יש לך הודעה מקוד פתוח / בקשר למשרה - {משרה} /
 * המשך ההתכתבות בצ'אט". The message text itself stays in the chat only.
 */
export async function sendJobChatMessage(
  applicantId: string,
  jobId: string,
  message: string
): Promise<{ error?: string }> {
  const me = await requireRole("admin");
  const body = message.trim().slice(0, 4000);
  if (!body) return { error: "כתבי הודעה קודם 🙂" };
  const admin = createAdminClient();

  const { data: job } = await admin.from("jobs").select("title").eq("id", jobId).maybeSingle();
  const chatBody = job?.title ? `בקשר למשרת «${job.title}»:\n${body}` : body;

  const [a_id, b_id] = [me.id, applicantId].sort();
  const { data: existing } = await admin
    .from("conversations")
    .select("id")
    .eq("a_id", a_id)
    .eq("b_id", b_id)
    .maybeSingle();
  let convId = existing?.id;
  if (!convId) {
    const { data: created } = await admin
      .from("conversations")
      .insert({ a_id, b_id })
      .select("id")
      .single();
    convId = created?.id;
  }
  if (!convId) return { error: "פתיחת הצ'אט נכשלה - נסי שוב." };
  const { error: msgErr } = await admin.from("messages").insert({
    conversation_id: convId,
    sender_id: me.id,
    body: chatBody,
    // This flow sends its OWN email - the grace cron skips it.
    email_notified_at: new Date().toISOString(),
  });
  if (msgErr) return { error: "ההודעה לא נשלחה - נסי שוב." };
  await admin.from("conversations").update({ last_message_at: new Date().toISOString() }).eq("id", convId);

  // The nudge email (best effort - the chat copy is already there).
  const { data: p } = await admin
    .from("profiles")
    .select("first_name, full_name")
    .eq("id", applicantId)
    .maybeSingle();
  const { data: authUser } = await admin.auth.admin.getUserById(applicantId);
  const email = authUser?.user?.email;
  if (email && job?.title) {
    const chatUrl = `${getSiteUrl()}/chat?c=${convId}`;
    const mail = jobChatNudgeEmail(
      p?.first_name ?? p?.full_name?.split(" ")[0] ?? undefined,
      job.title,
      chatUrl
    );
    const sent = await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
    if (!sent.ok) console.error("[jobs] chat nudge email failed:", applicantId, sent.error);
  }
  return {};
}

/** The chat between the acting admin and a member - found or opened. */
async function ensureConversation(
  admin: ReturnType<typeof createAdminClient>,
  meId: string,
  otherId: string
): Promise<string | null> {
  const [a_id, b_id] = [meId, otherId].sort();
  const { data: existing } = await admin.from("conversations").select("id").eq("a_id", a_id).eq("b_id", b_id).maybeSingle();
  if (existing?.id) return existing.id;
  const { data: created } = await admin.from("conversations").insert({ a_id, b_id }).select("id").single();
  return created?.id ?? null;
}

export interface JobCandidatesMailInput {
  /** "sent" = the women submitted to the client (default); "all" = everyone who applied (minus draft / declined / rejected). */
  audience: "sent" | "all";
  subject: string;
  body: string;
  /** A copy of the text in each candidate's chat with the acting admin - the review center shows it, she can answer there. */
  chatCopy: boolean;
}

export interface JobCandidatesMailResult {
  error?: string;
  total?: number;
  sent?: number;
  /** Staging guard: addresses outside the allowlist are not mailed. */
  skipped?: number;
  failed?: number;
  names?: string[];
}

/**
 * One email, in the admin's own words, to every candidate of a job that is
 * already with the client (the owner, 10/10: "למשרה שכבר אצל הלקוח לשלוח מייל
 * בתוכן שנבחר לכל המועמדות יחד"). Transactional - it goes out regardless of
 * digest preferences, like a personal mail. Each recipient gets her own copy
 * (first name in the heading); nobody sees the others.
 */
export async function sendJobCandidatesMail(jobId: string, input: JobCandidatesMailInput): Promise<JobCandidatesMailResult> {
  const me = await requireRole("admin");
  const subject = (input.subject ?? "").trim().slice(0, 200);
  const body = (input.body ?? "").trim().slice(0, 6000);
  if (!subject) return { error: "כתבי נושא למייל." };
  if (!body) return { error: "כתבי את תוכן המייל." };
  const admin = createAdminClient();
  const { data: job } = await admin.from("jobs").select("id, title, company").eq("id", jobId).maybeSingle();
  if (!job) return { error: "המשרה לא נמצאה." };

  const FORWARDED = new Set(["sent", "interview", "exam", "hired"]);
  const EXCLUDED = new Set(["draft", "declined", "rejected"]);
  const { data: apps } = await admin.from("applications").select("applicant_id, status, sent_to_client_at").eq("job_id", jobId);
  const ids = [
    ...new Set(
      (apps ?? [])
        .filter((a) => (input.audience === "all" ? !EXCLUDED.has(a.status) : FORWARDED.has(a.status) || !!a.sent_to_client_at))
        .map((a) => a.applicant_id)
    ),
  ];
  if (ids.length === 0) return { error: "אין מועמדות לשלוח להן." };

  const { inChunks } = await import("@/lib/chunk");
  const profiles = await withPrevSurnames(
    await inChunks<{ id: string; first_name: string | null; full_name: string }>(ids, (chunk) =>
      admin.from("profiles").select("id, first_name, full_name").in("id", chunk)
    )
  );
  const { data: emailRows } = await admin.rpc("member_emails", { p_ids: ids });
  const emailOf = new Map(((emailRows ?? []) as { id: string; email: string | null }[]).map((r) => [r.id, r.email]));
  const site = getSiteUrl();
  const now = new Date().toISOString();

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const names: string[] = [];
  for (const p of profiles) {
    let chatUrl: string | null = null;
    if (input.chatCopy) {
      const convId = await ensureConversation(admin, me.id, p.id);
      if (convId) {
        // email_notified_at: this flow sends its OWN email - the grace cron skips it.
        await admin.from("messages").insert({ conversation_id: convId, sender_id: me.id, body: `בקשר למשרת «${job.title}»:\n${body}`, email_notified_at: now });
        await admin.from("conversations").update({ last_message_at: now }).eq("id", convId);
        chatUrl = `${site}/chat?c=${convId}`;
      }
    }
    const email = emailOf.get(p.id);
    if (!email) {
      failed++;
      continue;
    }
    const mail = jobCandidatesUpdateEmail(p.first_name ?? p.full_name.split(" ")[0], job.title, job.company ?? null, subject, body, chatUrl);
    const r = await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
    if (r.ok) {
      sent++;
      names.push(p.full_name);
    } else if (r.error === "blocked_by_allowlist") {
      skipped++;
    } else {
      failed++;
      console.error("[jobs] candidates mail failed:", p.id, r.error);
    }
  }
  revalidatePath(`/admin/jobs/${jobId}`);
  return { total: profiles.length, sent, skipped, failed, names };
}

export interface MentorsMailInput {
  /** The mentors the list showed after filtering - re-checked here: active mentors only. */
  mentorIds: string[];
  subject: string;
  body: string;
  /** A copy in each mentor's chat with the acting admin, so she can answer there. */
  chatCopy: boolean;
}
export type MentorsMailResult = JobCandidatesMailResult;

/**
 * One email, in the admin's own words, to the mentors she filtered (the
 * owner, 14/10: "לסנן לפי קריטריונים ולשלוח מייל שאני אנסח לכל המסוננות").
 * Transactional, one copy per mentor with her first name; whatever ids the
 * client sends, only active mentors are mailed.
 */
export async function sendMentorsMail(input: MentorsMailInput): Promise<MentorsMailResult> {
  const me = await requireRole("admin");
  const subject = (input.subject ?? "").trim().slice(0, 200);
  const body = (input.body ?? "").trim().slice(0, 6000);
  if (!subject) return { error: "כתבי נושא למייל." };
  if (!body) return { error: "כתבי את תוכן המייל." };
  const ids = [...new Set((input.mentorIds ?? []).filter((x) => typeof x === "string" && x))].slice(0, 500);
  if (ids.length === 0) return { error: "אין מנטוריות ברשימה המסוננת." };
  const admin = createAdminClient();
  const { inChunks } = await import("@/lib/chunk");
  const profiles = await withPrevSurnames(
    await inChunks<{ id: string; first_name: string | null; full_name: string }>(ids, (chunk) =>
      admin.from("profiles").select("id, first_name, full_name").in("id", chunk).eq("role", "mentor").eq("status", "active")
    )
  );
  if (profiles.length === 0) return { error: "אף אחת מהרשימה אינה מנטורית פעילה." };
  const { data: emailRows } = await admin.rpc("member_emails", { p_ids: profiles.map((p) => p.id) });
  const emailOf = new Map(((emailRows ?? []) as { id: string; email: string | null }[]).map((r) => [r.id, r.email]));
  const site = getSiteUrl();
  const now = new Date().toISOString();

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const names: string[] = [];
  for (const p of profiles) {
    let chatUrl: string | null = null;
    if (input.chatCopy) {
      const convId = await ensureConversation(admin, me.id, p.id);
      if (convId) {
        // email_notified_at: this flow sends its OWN email - the grace cron skips it.
        await admin.from("messages").insert({ conversation_id: convId, sender_id: me.id, body: `${subject}\n${body}`, email_notified_at: now });
        await admin.from("conversations").update({ last_message_at: now }).eq("id", convId);
        chatUrl = `${site}/chat?c=${convId}`;
      }
    }
    const email = emailOf.get(p.id);
    if (!email) {
      failed++;
      continue;
    }
    const mail = mentorsMailEmail(p.first_name ?? p.full_name.split(" ")[0], subject, body, chatUrl);
    const r = await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
    if (r.ok) {
      sent++;
      names.push(p.full_name);
    } else if (r.error === "blocked_by_allowlist") {
      skipped++;
    } else {
      failed++;
      console.error("[mentors] mail failed:", p.id, r.error);
    }
  }
  revalidatePath("/admin/mentors");
  return { total: profiles.length, sent, skipped, failed, names };
}

/**
 * Decline a mentor application (the owner, 1/9): the admin writes a PERSONAL
 * note that goes to her by email, and she stays in the community as a regular
 * (not-subscribed) member - role junior on the paid track, wizard reopened so
 * she fills the member questionnaire.
 */
export async function rejectMentorApplication(profileId: string, formData: FormData): Promise<void> {
  const me = await requireRole("admin");
  const note = String(formData.get("note") ?? "").trim().slice(0, 2000);
  if (!note) return; // the personal explanation is the point - never silent
  const admin = createAdminClient();
  const { data: p } = await admin
    .from("profiles")
    .select("id, role, status, first_name, full_name")
    .eq("id", profileId)
    .maybeSingle();
  if (!p || p.role !== "mentor" || p.status !== "pending") return;
  await admin
    .from("profiles")
    .update({
      role: "junior",
      member_tier: "paid",
      profile_completed: false,
      // The registry in ניהול מנטוריות lists past declines by this stamp.
      mentor_declined_at: new Date().toISOString(),
    })
    .eq("id", profileId);

  try {
    const { data: authUser } = await admin.auth.admin.getUserById(profileId);
    const email = authUser?.user?.email;
    if (email) {
      const mail = mentorDeclinedEmail(p.first_name ?? p.full_name?.split(" ")[0] ?? undefined, note);
      await sendResendEmail({ to: email, subject: mail.subject, html: mail.html });
    }
  } catch (e) {
    console.error("[mentors] decline email failed:", profileId, e);
  }
  // The decline note is a personal email too - same record, same visibility.
  await admin
    .from("personal_emails")
    .insert({ profile_id: profileId, sender_id: me.id, kind: "mentor_decline", body: note });
  // A declined applicant who already PAID comes back as an active מנויה.
  try {
    const { data: au } = await admin.auth.admin.getUserById(profileId);
    const { reconcileSubscriberStatus } = await import("@/lib/payments/external");
    await reconcileSubscriberStatus(profileId, au?.user?.email);
  } catch (e) {
    console.error("[mentors] decline reconcile failed:", profileId, e);
  }

  revalidatePath("/admin/mentors");
  revalidatePath("/admin");
}

// --------------------------------------------------------- member requests

/**
 * Answer a member's request from the floating widget: the reply lands in her
 * CHAT (from the acting admin), and the request is marked handled. No emails.
 */
export async function replyToMemberRequest(
  requestId: string,
  formData: FormData
): Promise<void> {
  const me = await requireRole("admin");
  const reply = String(formData.get("reply") ?? "").trim().slice(0, 4000);
  // An explicit "handle without answering" - never an accidental empty send.
  const skipReply = formData.get("skip_reply") === "1";
  if (!reply && !skipReply) return;
  const handledByName = String(formData.get("handled_by_name") ?? "").trim().slice(0, 60) || null;
  const admin = createAdminClient();
  const { data: req } = await admin
    .from("member_requests")
    .select("id, profile_id, subject, body, status")
    .eq("id", requestId)
    .maybeSingle();
  if (!req || req.status !== "open") return;

  if (reply) {
    // Find-or-create the 1:1 with the member, then drop the reply in.
    const [a_id, b_id] = [me.id, req.profile_id].sort();
    const { data: existing } = await admin
      .from("conversations")
      .select("id")
      .eq("a_id", a_id)
      .eq("b_id", b_id)
      .maybeSingle();
    let convId = existing?.id;
    if (!convId) {
      const { data: created } = await admin
        .from("conversations")
        .insert({ a_id, b_id })
        .select("id")
        .single();
      convId = created?.id;
    }
    if (convId) {
      // The FULL question rides with the answer (the owner, 3/9: "אני כבר
      // לא זוכרת מה היתה השאלה") - days may pass between asking and answering.
      const questionQuote = [`📝 פנית אלינו: "${req.subject}"`, req.body ? String(req.body) : null]
        .filter(Boolean)
        .join("\n");
      await admin.from("messages").insert({
        conversation_id: convId,
        sender_id: me.id,
        body: `${questionQuote}\n\n💬 התשובה שלנו:\n${reply}`,
        // This flow mails teamRepliedEmail itself - the grace cron skips it.
        email_notified_at: new Date().toISOString(),
      });
      await admin
        .from("conversations")
        .update({ last_message_at: new Date().toISOString() })
        .eq("id", convId);
      // The reply lands in chat directly (not through the chat action), so
      // the "someone wrote to you" nudge is sent here (30/8: "נוטיפיקציות
      // כשיש תשובה מהצוות"). The chat badge lights up on its own.
      try {
        const { data: ru } = await admin.auth.admin.getUserById(req.profile_id);
        const email = ru?.user?.email;
        if (email) {
          const { data: rp } = await admin
            .from("profiles")
            .select("first_name, full_name")
            .eq("id", req.profile_id)
            .maybeSingle();
          const built = teamRepliedEmail(req.subject, rp?.first_name || rp?.full_name?.split(" ")[0] || undefined);
          await sendResendEmail({ to: email, subject: built.subject, html: built.html });
        }
      } catch (e) {
        console.error("[requests] reply email failed:", requestId, e);
      }
    }
  }

  await admin
    .from("member_requests")
    .update({
      status: "handled",
      handled_at: new Date().toISOString(),
      handled_by: me.id,
      handled_by_name: handledByName,
      reply: reply || null,
    })
    .eq("id", requestId);
  revalidatePath("/admin/requests");
}

/**
 * The inbox's two preset lists - who is on the team, and the canned replies
 * for recurring questions. Both live in app_settings so every admin sees the
 * same lists.
 */
export async function saveInboxSettings(formData: FormData): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const names = String(formData.get("team_names") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20);
  const canned: { title: string; body: string }[] = [];
  try {
    const parsed = JSON.parse(String(formData.get("canned_replies") ?? "[]"));
    if (Array.isArray(parsed)) {
      for (const c of parsed.slice(0, 30)) {
        const title = String(c?.title ?? "").trim().slice(0, 80);
        const body = String(c?.body ?? "").trim().slice(0, 2000);
        if (title && body) canned.push({ title, body });
      }
    }
  } catch {
    // Malformed canned list - keep the names update, drop the bad list.
  }
  await admin
    .from("app_settings")
    .upsert({ key: "team_names", value: { names } as never }, { onConflict: "key" });
  await admin
    .from("app_settings")
    .upsert({ key: "canned_replies", value: { items: canned } as never }, { onConflict: "key" });
  revalidatePath("/admin/requests");
}

// -------------------------------------------------- subscription + keva ops

/**
 * Cancel a member's subscription from OUR side (the owner, 3/9: "לבטל מנוי
 * מהמערכת, כשתשלום נכשל למשל"): subscription rows → canceled, tier → free,
 * Drive access queued for revoke - and, since 13/12 (the owner: ״כל התהליך
 * של ביטול המנוי לא אוטומטי״), her newest standing order frozen at Nedarim in
 * the same breath. A failed freeze is a red alert, never silence.
 */
export async function adminCancelSubscription(profileId: string): Promise<{ error?: string; kevaLine?: string }> {
  const me = await requireRole("admin");
  const admin = createAdminClient();

  const { error: subErr } = await admin
    .from("subscriptions")
    .update({ status: "canceled", canceled_at: new Date().toISOString() })
    .eq("profile_id", profileId)
    .in("status", ["active", "trialing", "past_due"]);
  if (subErr) return { error: "ביטול המנוי נכשל - נסי שוב." };

  await admin.from("profiles").update({ member_tier: "free" }).eq("id", profileId);
  try {
    const { queueRevokeAll } = await import("@/lib/drive-shares");
    await queueRevokeAll(profileId);
  } catch (e) {
    console.error("[admin cancel] drive revoke queue failed:", e);
  }

  // The standing order goes with the membership: freeze her newest keva now.
  const { kevaIdsFor } = await import("@/lib/payments/subscription");
  const { freezeKeva, kevaFreezeLine } = await import("@/lib/payments/keva-freeze");
  const kevaIds = await kevaIdsFor(profileId);
  const frozen = kevaIds[0] ? await freezeKeva(kevaIds[0], "admin_cancel") : null;
  const kevaOk = !!frozen?.ok;
  const kevaLine = kevaFreezeLine(kevaIds[0] ?? null, frozen, { retries: true });

  const { data: who } = await admin.from("profiles").select("full_name").eq("id", profileId).maybeSingle();
  await raiseAlert({
    kind: "subscription_admin_canceled",
    severity: kevaOk ? "warning" : "critical",
    title: `המנוי של ${who?.full_name ?? profileId} בוטל ידנית${kevaOk ? "" : " - לבדוק את הוראת הקבע בנדרים"}`,
    body: `בוטל על ידי חברת צוות מתוך המערכת. ${kevaLine}`,
    context: { profileId, kevaIds },
    dedupeKey: `admin-cancel-${profileId}`,
  });

  console.log("[admin cancel] subscription canceled", { profileId, by: me.id, kevaOk });
  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/admin/members");
  return { kevaLine };
}

/**
 * Nedarim standing-order controls (their support, 3/9): freeze, reactivate,
 * or permanently delete a keva by id. Production-only inside the lib; the raw
 * Nedarim reply is surfaced to the admin verbatim.
 */
export async function adminKevaAction(
  kevaId: string,
  action: "DisableKeva" | "EnableKevaNew" | "DeleteKeva"
): Promise<{ ok: boolean; detail: string }> {
  const me = await requireRole("admin");
  // Through the registry, so the member page knows what was done; a manual
  // freeze is forced - the admin asked for the call itself.
  const { freezeKeva, unfreezeKeva, deleteKeva } = await import("@/lib/payments/keva-freeze");
  const result =
    action === "DisableKeva"
      ? await freezeKeva(kevaId, "admin_button", { force: true })
      : action === "EnableKevaNew"
        ? await unfreezeKeva(kevaId)
        : await deleteKeva(kevaId);
  console.log("[keva]", action, kevaId, "by", me.id, "→", result.ok, result.detail.slice(0, 120));
  await raiseAlert({
    kind: "keva_action",
    severity: "warning",
    title: `פעולת הו"ק בנדרים: ${action} על ${kevaId} - ${result.ok ? "הצליחה" : "נכשלה"}`,
    body: result.detail.slice(0, 300),
    dedupeKey: `keva-${action}-${kevaId}-${result.ok}`,
  });
  return result;
}

// ------------------------------------------------- outcome emails (8/9)

/**
 * One button closes the loop with every applicant of a job (the owner, 8/9):
 * whoever was forwarded to the employer gets the "הגשנו אותך" email (with the
 * placement-fee note), and everyone else who was not finally approved gets the
 * regret email - subscribers with the extra family line. Each application is
 * stamped after a successful send, so re-clicking only reaches whoever is
 * still missing (a failed batch can simply be retried).
 */
export async function sendJobOutcomeEmails(
  jobId: string
): Promise<{ ok: boolean; submitted: number; regrets: number; skipped: number; failed: number; error?: string }> {
  await requireRole("admin");
  const admin = createAdminClient();

  const { data: job } = await admin.from("jobs").select("id, title, source").eq("id", jobId).maybeSingle();
  if (!job || job.source !== "ours") {
    return { ok: false, submitted: 0, regrets: 0, skipped: 0, failed: 0, error: "המשרה לא נמצאה." };
  }

  const { data: apps } = await admin
    .from("applications")
    .select("id, applicant_id, status, admin_mark, sent_to_client_at, outcome_email_sent_at")
    .eq("job_id", jobId);

  const FORWARDED = new Set(["sent", "interview", "exam", "hired"]);
  type Kind = "submitted" | "regret";
  const targets: { appId: string; applicantId: string; kind: Kind }[] = [];
  let skipped = 0;
  for (const a of apps ?? []) {
    if (a.outcome_email_sent_at) {
      skipped++;
      continue;
    }
    if (FORWARDED.has(a.status) || a.sent_to_client_at) {
      targets.push({ appId: a.id, applicantId: a.applicant_id, kind: "submitted" });
    } else if (a.admin_mark !== "approved" && a.status !== "draft" && a.status !== "declined") {
      // Finally-approved women are still in play and drafts never applied -
      // neither belongs in a regret email.
      targets.push({ appId: a.id, applicantId: a.applicant_id, kind: "regret" });
    }
  }
  if (targets.length === 0) return { ok: true, submitted: 0, regrets: 0, skipped, failed: 0 };

  const ids = [...new Set(targets.map((t) => t.applicantId))];
  const { data: profiles } = await admin
    .from("profiles")
    .select("id, first_name, full_name, member_tier, status")
    .in("id", ids);
  const profileOf = new Map((profiles ?? []).map((p) => [p.id, p]));

  // אהל אברהם (הרב וולף) graduates of תשפ"ה/תשפ"ו: the seminary covers the
  // placement fee per its agreement, and their "הגשנו אותך" email says so
  // instead of the fee paragraph (the owner, 8/9).
  const FUNDED_SEMINAR = "הרב וולף - אהל אברהם - בני ברק";
  const FUNDED_YEARS = new Set(["5785", "5786"]);
  const seminarFunded = new Set<string>();
  {
    const { data: qs } = await admin
      .from("config_questions")
      .select("id, key")
      .in("key", ["study_place", "graduation_year"]);
    const qIds = (qs ?? []).map((q) => q.id);
    if (qIds.length) {
      const { data: answers } = await admin
        .from("profile_answers")
        .select("profile_id, question_id, value")
        .in("question_id", qIds)
        .in("profile_id", ids);
      const keyOf = new Map((qs ?? []).map((q) => [q.id, q.key]));
      const byProfile = new Map<string, { study?: string; year?: string }>();
      for (const a of answers ?? []) {
        const cur = byProfile.get(a.profile_id) ?? {};
        const v = typeof a.value === "string" ? a.value : String(a.value ?? "");
        if (keyOf.get(a.question_id) === "study_place") cur.study = v;
        else cur.year = v;
        byProfile.set(a.profile_id, cur);
      }
      for (const [pid, v] of byProfile) {
        if (v.study === FUNDED_SEMINAR && v.year && FUNDED_YEARS.has(v.year)) seminarFunded.add(pid);
      }
    }
  }

  let submitted = 0;
  let regrets = 0;
  let failed = 0;
  for (const t of targets) {
    const p = profileOf.get(t.applicantId);
    const { data: authUser } = await admin.auth.admin.getUserById(t.applicantId);
    const email = authUser?.user?.email;
    if (!email) {
      failed++;
      continue;
    }
    const name = p?.first_name || p?.full_name?.split(" ")[0] || undefined;
    const built =
      t.kind === "submitted"
        ? jobSubmittedEmail(job.title, seminarFunded.has(t.applicantId))
        : jobRegretEmail(job.title, name, p?.member_tier === "paid" && p?.status === "active");
    const sent = await sendResendEmail({ to: email, subject: built.subject, html: built.html });
    if (sent.ok) {
      await admin
        .from("applications")
        .update({ outcome_email_sent_at: new Date().toISOString() })
        .eq("id", t.appId);
      if (t.kind === "submitted") submitted++;
      else regrets++;
    } else {
      failed++;
      console.error("[outcome email] send failed:", sent.error);
    }
  }

  revalidatePath(`/admin/jobs/${jobId}`);
  return { ok: true, submitted, regrets, skipped, failed };
}

/**
 * Cancel a member's course choice from her admin file (the owner, 18/9:
 * "לבטל בחירה של קורס למשתתפת כדי שתוכל לבחור אחד אחר"). The take goes back
 * to the library like a return, her Drive access to it is queued for revoke,
 * and the rolling month is NOT started - releasedByTeam() lets her pick a new
 * course right away.
 */
export async function releaseCourseChoice(profileId: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const { data: active } = await admin
    .from("enrollments")
    .select("id, course_id")
    .eq("profile_id", profileId)
    .eq("status", "active")
    .maybeSingle();
  if (!active) return;
  const { error } = await admin
    .from("enrollments")
    .update({ status: "returned", switched_at: new Date().toISOString(), last_switch_month: null })
    .eq("id", active.id);
  if (error) {
    console.error("[admin] release course failed:", error.message);
    return;
  }
  try {
    const { queueRevokes } = await import("@/lib/drive-shares");
    await queueRevokes(profileId, "course", [active.course_id]);
  } catch (e) {
    console.error("[drive] course revoke queue failed:", e);
  }
  revalidatePath(`/admin/members/${profileId}`);
  revalidatePath("/courses");
}
