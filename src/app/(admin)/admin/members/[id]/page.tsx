import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, BookOpen, Briefcase, Download, FileText, Mail, PlayCircle, StickyNote } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { netfreeSafeUrl } from "@/lib/netfree";
import { requireRole } from "@/lib/auth";
import { Avatar, Badge, Button } from "@/components/ui";
import { PresenceAvatar, PresenceText } from "@/components/patterns/presence-dot";
import { StatusPill, RoleTag } from "@/components/patterns/member-tags";
import { MessageBody } from "@/components/patterns/rich-text";
import { isRichHtml } from "@/lib/rich-text-lite";
import { nameWithPrevSurname } from "@/lib/names";
import { dependencyMet } from "@/lib/question-deps";
import { MemberCrm } from "@/components/patterns/member-crm";
import { MemberActions } from "@/components/patterns/member-actions";
import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import {
  demoteMentorToMember,
  releaseCourseChoice,
  sendPersonalEmail,
  setMemberHidden,
  setMemberJunk,
} from "@/app/(admin)/admin/actions";
import { SaveButton } from "@/components/patterns/save-button";
import { ManualPaymentForm, RenewalDateForm } from "@/components/patterns/manual-payment-form";
import { MemberEmailForm } from "./member-email-form";
import { MemberSubscriptionPanel } from "@/components/patterns/member-subscription-panel";
import { kevaIdsFor } from "@/lib/payments/subscription";
import {
  EmploymentMentorAssign,
  MemberEmploymentForm,
} from "@/components/patterns/member-employment-admin";
import { getTaxonomyOptions } from "@/lib/taxonomies";
import { LANGUAGE_SKILLS_KEY, langLevelLabel, parseLangSkills } from "@/lib/language-skills";
import {
  EXPERIENCE_KEYS,
  PRACTICUM_PERIOD_KEY,
  experienceKindLabel,
  experienceRangeLabel,
  parseExperienceEntries,
  practicumPeriodLabel,
} from "@/lib/experience-entries";
import { groupBySection } from "@/lib/profile-sections";
import { releasedByTeam, swapEligibleAt } from "@/lib/course-library";
import type { ConfigQuestion, QuestionScope } from "@/types/database";
import { CvPreviewButton } from "@/components/patterns/cv-preview";
import { loadMemberApplications, loadMemberCoordinatorReviews, loadMemberHackathon } from "@/lib/member-overview";
import { MemberApplications, MemberCoordinatorOpinion, MemberHackathonCard, MemberSystemsCard } from "./member-trail";
import type { MemberSystem } from "@/types/database";
import { loadFeedbackNotesFor } from "@/lib/hackathon-feedback-notes";
import { HackathonFeedbackNotesFold } from "@/components/patterns/hackathon-feedback-notes";
import { MemberMailbox } from "./member-mailbox";
import { getOfficeMailSync, loadOfficeMailFor } from "@/lib/office-mail";

export const metadata: Metadata = { title: "פרופיל חברה" };

const DIGEST_LABEL: Record<string, string> = {
  daily: "מייל יומי",
  unread: "רק כשיש הודעות שלא נקראו",
  off: "בלי המייל היומי",
  none: "בלי מיילים בכלל (גם לא משרות)",
};

const CV_LANG: Record<string, string> = {
  he: "עברית",
  en: "אנגלית",
  job: "מותאם למשרה",
};

// An answer counts as "edited later" only when updated_at is well past
// created_at - the initial insert itself may touch updated_at within seconds.
const ANSWER_EDIT_GRACE_MS = 60_000;

// DD.MM.YYYY, admin-facing (updated-at markers).
const DMY = new Intl.DateTimeFormat("he-IL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "Asia/Jerusalem",
});

export default async function AdminMemberProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  // Defense-in-depth beyond the (admin) layout - this page uses the service
  // role for the member's email and CV files.
  await requireRole("admin");
  const { id } = await params;
  const supabase = await createClient();

  const [
    { data: profile },
    { data: questions },
    { data: answers },
    { data: crm },
    { data: mentors },
    { data: employmentReq },
    taxonomyOptions,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("config_questions")
      .select("*")
      .order("sort_order", { ascending: true }),
    supabase
      .from("profile_answers")
      // Timestamps power the internal "עודכן" markers - admin eyes only.
      .select("question_id, value, created_at, updated_at")
      .eq("profile_id", id),
    // VIP + notes live in the admin-only member_crm table (null pre-migration).
    supabase.from("member_crm").select("*").eq("profile_id", id).maybeSingle(),
    // Active mentors for the employment-accompaniment assignment control.
    supabase
      .from("profiles")
      .select("id, full_name")
      .eq("role", "mentor")
      .eq("status", "active")
      .order("full_name", { ascending: true }),
    // Her latest mentor assignment of any kind (if any).
    supabase
      .from("mentor_requests")
      .select("assigned_mentor_id")
      .eq("profile_id", id)
      .not("assigned_mentor_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    getTaxonomyOptions(),
  ]);

  if (!profile) notFound();

  // Resolve the assigned mentor's name (she may no longer be in the active list).
  let assignedMentorName: string | null = null;
  if (employmentReq?.assigned_mentor_id) {
    assignedMentorName =
      (mentors ?? []).find((m) => m.id === employmentReq.assigned_mentor_id)?.full_name ?? null;
    if (!assignedMentorName) {
      const { data: assigned } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", employmentReq.assigned_mentor_id)
        .maybeSingle();
      assignedMentorName = assigned?.full_name ?? null;
    }
  }
  const hiredAtDate = (profile.hired_at ? new Date(profile.hired_at) : new Date())
    .toISOString()
    .slice(0, 10);
  // Where she works is team-only, so it lives in member_private - never on the
  // profile row every member can read.
  const { data: privateRow } = await supabase
    .from("member_private")
    .select("workplace")
    .eq("profile_id", id)
    .maybeSingle();
  const workplace = privateRow?.workplace ?? null;
  // Personal-email history (the owner, 1/9): what was already sent, by whom,
  // shown above the compose box with a double-send warning. Errors (the table
  // is pre-migration) fold to an empty list.
  const { data: personalRows } = await supabase
    .from("personal_emails")
    .select("id, body, kind, created_at, sender_id")
    .eq("profile_id", id)
    .order("created_at", { ascending: false });
  const senderIds = [...new Set((personalRows ?? []).map((r) => r.sender_id).filter((s): s is string => !!s))];
  const { data: senders } = senderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", senderIds)
    : { data: [] };
  const senderNameOf = new Map((senders ?? []).map((s) => [s.id, s.full_name]));
  const sentEmails = (personalRows ?? []).map((r) => ({
    ...r,
    senderName: r.sender_id ? senderNameOf.get(r.sender_id) ?? null : null,
  }));

  const isVip = crm?.is_vip ?? profile.is_vip ?? false;
  const vipReason = crm?.vip_reason ?? null;
  const internalNotes = crm?.internal_notes ?? profile.internal_notes ?? null;
  // Her trail for the team (the owner, 25/10): applications + answers + sent-to-employer, the coordinator's opinion, the hackathon links.
  const [memberApplications, coordinatorReviews, memberHackathon, feedbackNotes, officeMail, mailSync, { data: memberSystemsRaw }] = await Promise.all([loadMemberApplications(id), loadMemberCoordinatorReviews(id), loadMemberHackathon(id), loadFeedbackNotesFor([id]), loadOfficeMailFor(id), getOfficeMailSync(), createAdminClient().from("member_systems").select("*").eq("profile_id", id).order("sort_order", { ascending: true }).order("created_at", { ascending: true })]);
  const memberSystems = (memberSystemsRaw ?? []) as MemberSystem[];

  // Contact email lives in auth, not in profiles.
  const adminClient = createAdminClient();
  let email: string | null = null;
  try {
    const { data: authUser } = await adminClient.auth.admin.getUserById(id);
    email = authUser?.user?.email ?? null;
  } catch {
    // best-effort
  }

  // Her CV files (owner-only under RLS → service role), with download links.
  const { data: cvDocs } = await adminClient
    .from("cv_documents")
    .select("id, label, language, file_path, file_name, created_at")
    .eq("profile_id", id)
    .order("created_at", { ascending: false });
  // Grade sheets (the owner, 19/9) - listed under her CVs.
  const { data: gradeRows } = await adminClient
    .from("grade_sheets")
    .select("id, label, file_path, file_name, created_at")
    .eq("profile_id", id)
    .order("created_at", { ascending: false });
  const { data: gradeSigned } = (gradeRows ?? []).length
    ? await adminClient.storage.from("cvs").createSignedUrls((gradeRows ?? []).map((g) => g.file_path), 3600)
    : { data: [] };
  const gradeUrl = new Map((gradeSigned ?? []).map((s) => [s.path, netfreeSafeUrl(s.signedUrl)]));
  const { data: cvSigned } = (cvDocs ?? []).length
    ? await adminClient.storage
        .from("cvs")
        .createSignedUrls((cvDocs ?? []).map((d) => d.file_path), 3600)
    : { data: [] };
  const cvUrlOf = new Map((cvSigned ?? []).map((s) => [s.path, netfreeSafeUrl(s.signedUrl)]));

  // ---- What she actually watched ------------------------------------------
  // Since access opens on attempt, this is also the answer to "why does she
  // have this share?". Falls back to the link-level view count until
  // supabase/_content_access_log.sql has run.
  const { data: openRows, error: openErr } = await supabase
    .from("content_open_stats")
    .select("owner_type, owner_id, opens, first_open, last_open")
    .eq("profile_id", id);
  const openLogReady = !openErr;

  type Watched = {
    ownerType: "course" | "session";
    ownerId: string;
    opens: number;
    firstOpen: string;
    lastOpen: string;
  };
  let watched: Watched[] = (openRows ?? []).map((r) => ({
    ownerType: r.owner_type,
    ownerId: r.owner_id,
    opens: r.opens,
    firstOpen: r.first_open,
    lastOpen: r.last_open,
  }));

  if (!openLogReady) {
    const { data: rawViews } = await adminClient
      .from("content_views")
      .select("link_id, created_at")
      .eq("profile_id", id);
    const linkIds = [...new Set((rawViews ?? []).map((v) => v.link_id).filter(Boolean))];
    const { data: viewedLinks } = linkIds.length
      ? await adminClient
          .from("content_links")
          .select("id, owner_type, owner_id")
          .in("id", linkIds as string[])
      : { data: [] };
    const ownerOf = new Map((viewedLinks ?? []).map((l) => [l.id, l]));
    const acc = new Map<string, Watched>();
    for (const v of rawViews ?? []) {
      const owner = v.link_id ? ownerOf.get(v.link_id) : null;
      if (!owner) continue;
      const key = `${owner.owner_type}:${owner.owner_id}`;
      const row = acc.get(key);
      if (row) {
        row.opens += 1;
        if (v.created_at < row.firstOpen) row.firstOpen = v.created_at;
        if (v.created_at > row.lastOpen) row.lastOpen = v.created_at;
      } else {
        acc.set(key, {
          ownerType: owner.owner_type,
          ownerId: owner.owner_id,
          opens: 1,
          firstOpen: v.created_at,
          lastOpen: v.created_at,
        });
      }
    }
    watched = [...acc.values()];
  }
  watched.sort((a, b) => b.lastOpen.localeCompare(a.lastOpen));

  // Names for the content, and whether the Drive share is still live.
  const watchedCourseIds = watched.filter((w) => w.ownerType === "course").map((w) => w.ownerId);
  const watchedSessionIds = watched.filter((w) => w.ownerType === "session").map((w) => w.ownerId);
  const [{ data: watchedCourses }, { data: watchedSessions }, { data: herShares }] =
    await Promise.all([
      watchedCourseIds.length
        ? supabase.from("courses").select("id, title").in("id", watchedCourseIds)
        : Promise.resolve({ data: [] }),
      watchedSessionIds.length
        ? supabase.from("sessions").select("id, title").in("id", watchedSessionIds)
        : Promise.resolve({ data: [] }),
      supabase
        .from("content_shares")
        .select("owner_type, owner_id, status, granted_manually")
        .eq("profile_id", id),
    ]);
  const contentTitleOf = new Map<string, string>([
    ...(watchedCourses ?? []).map((c) => [`course:${c.id}`, c.title] as [string, string]),
    ...(watchedSessions ?? []).map((s) => [`session:${s.id}`, s.title] as [string, string]),
  ]);
  const shareStatusOf = new Map(
    (herShares ?? []).map((s) => [`${s.owner_type}:${s.owner_id}`, s.status])
  );

  // ---- Her courses ---------------------------------------------------------
  // Enrollments are owner-only under RLS → service role. The active take is
  // the one thing the admin looks for first, so it renders apart and loud.
  const { data: enrollRows } = await adminClient
    .from("enrollments")
    .select("course_id, status, last_switch_month, progress_pct, studied, started_at, created_at, switched_at, rating")
    .eq("profile_id", id)
    .order("started_at", { ascending: false, nullsFirst: false });
  const enrollments = enrollRows ?? [];
  const activeEnrollment = enrollments.find((e) => e.status === "active") ?? null;
  const pastEnrollments = enrollments.filter((e) => e.status !== "active");
  const courseEligibleAt = activeEnrollment
    ? swapEligibleAt(activeEnrollment.started_at ?? activeEnrollment.created_at)
    : null;

  // Courses the team opened for her personally - on top of the library swap.
  const giftedCourseShares = (herShares ?? []).filter(
    (s) => s.owner_type === "course" && s.granted_manually && s.status !== "revoked"
  );

  const courseIdsNeedingTitle = [
    ...new Set([
      ...enrollments.map((e) => e.course_id),
      ...giftedCourseShares.map((s) => s.owner_id),
    ]),
  ].filter((cid) => !contentTitleOf.has(`course:${cid}`));
  const { data: extraCourses } = courseIdsNeedingTitle.length
    ? await supabase.from("courses").select("id, title").in("id", courseIdsNeedingTitle)
    : { data: [] };
  for (const c of extraCourses ?? []) contentTitleOf.set(`course:${c.id}`, c.title);

  const answerMap = new Map((answers ?? []).map((a) => [a.question_id, a.value]));
  // Her maiden name, when she gave one - the header carries it in parentheses
  // (the owner, 9/9: the team knows her seminary records by it).
  const prevSurnameQ = (questions ?? []).find((q) => q.key === "prev_surname");
  const prevSurnameRaw = prevSurnameQ ? answerMap.get(prevSurnameQ.id) : null;
  const prevSurname = typeof prevSurnameRaw === "string" ? prevSurnameRaw : null;

  // Answers she changed after first filling them in (internal admin info -
  // must never surface in the employer portal or member views).
  const answerEditedAt = new Map<string, Date>();
  for (const a of answers ?? []) {
    const created = Date.parse(a.created_at);
    const updated = Date.parse(a.updated_at);
    if (
      Number.isFinite(created) &&
      Number.isFinite(updated) &&
      updated - created > ANSWER_EDIT_GRACE_MS
    ) {
      answerEditedAt.set(a.question_id, new Date(updated));
    }
  }
  let lastEditedAt: Date | null = null;
  for (const d of answerEditedAt.values()) {
    if (!lastEditedAt || d > lastEditedAt) lastEditedAt = d;
  }

  // Experience entries store tech taxonomy VALUES - resolve to labels here.
  const techLabels = new Map((taxonomyOptions.tech ?? []).map((o) => [o.value, o.label]));

  // Turn stored machine values back into the human labels the member picked.
  function labelsFor(q: ConfigQuestion): Map<string, string> {
    const opts = q.taxonomy_kind
      ? taxonomyOptions[q.taxonomy_kind] ?? []
      : Array.isArray(q.options)
        ? (q.options as unknown as { value: string; label: string }[])
        : [];
    return new Map(opts.map((o) => [o.value, o.label]));
  }
  function display(q: ConfigQuestion): React.ReactNode {
    const v = answerMap.get(q.id);
    if (v === undefined || v === null || v === "") return "-";
    if (q.key === LANGUAGE_SKILLS_KEY) {
      const skills = parseLangSkills(v);
      return skills.length ? (
        <div className="flex flex-col gap-0.5">
          {skills.map((s) => (
            <div key={s.lang}>
              {s.lang} - {langLevelLabel(s.level)}
            </div>
          ))}
        </div>
      ) : (
        "-"
      );
    }
    // Experience lists (practical_experience / work_history) → readable
    // entries instead of raw JSON.
    if (EXPERIENCE_KEYS.has(q.key)) {
      const entries = parseExperienceEntries(v);
      if (!entries.length) return "-";
      return (
        <ul className="flex flex-col gap-2.5">
          {entries.map((e, i) => {
            const meta = [
              e.current ? "מקום נוכחי/אחרון" : experienceKindLabel(e.kind),
              experienceRangeLabel(e),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li key={i} className="border-r-2 border-ink-200 pr-2.5">
                <div>
                  {e.place || "-"}
                  {meta && <span className="text-ink-500 font-normal"> · {meta}</span>}
                </div>
                {e.tech.length > 0 && (
                  <div className="text-[12.5px] text-ink-500 font-normal mt-0.5">
                    {e.tech.map((t) => techLabels.get(t) ?? t).join(" · ")}
                  </div>
                )}
                {e.description && (
                  <MessageBody
                    body={e.description}
                    className="text-[13px] text-ink-700 font-normal mt-0.5 whitespace-pre-line"
                  />
                )}
              </li>
            );
          })}
        </ul>
      );
    }
    // {"start":"YYYY-MM","end":"YYYY-MM"|"current"} → "MM.YYYY–MM.YYYY" / "MM.YYYY–היום".
    if (q.key === PRACTICUM_PERIOD_KEY) {
      return practicumPeriodLabel(v) || "-";
    }
    const labels = labelsFor(q);
    if (Array.isArray(v)) {
      const items = (v as unknown[])
        .filter((x): x is string => typeof x === "string")
        .map((x) => labels.get(x) ?? x);
      return items.length ? items.join(" · ") : "-";
    }
    if (typeof v === "boolean") return v ? "כן" : "לא";
    if (typeof v === "number") return String(v);
    if (typeof v === "string") {
      // Rich-editor answers store HTML - render it, never show the tags
      // (the owner, 9/9: the span-soup screenshot).
      if (isRichHtml(v)) {
        return <MessageBody body={v} className="whitespace-pre-line font-normal" />;
      }
      return labels.get(v) ?? v;
    }
    return "-";
  }

  function hasAnswer(q: ConfigQuestion): boolean {
    const v = answerMap.get(q.id);
    return !(v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0));
  }

  // Which questions does HER wizard actually show? Same rules as the member
  // form: scope by role, the experience track, and the parents (depends_on
  // holds a parent bool's key, or a parent select's "key=value|value" - see
  // lib/question-deps). Rendering only answered questions hid every newly
  // activated question - staff had no way to see it on any member.
  const scope: QuestionScope[] =
    profile.role === "mentor" ? ["all", "mentor"] : ["all", "junior"];
  const boolAnswerByKey = new Map<string, boolean>();
  const selectAnswerByKey = new Map<string, string>();
  for (const q of questions ?? []) {
    const v = answerMap.get(q.id);
    if (q.field_type === "bool" && typeof v === "boolean") boolAnswerByKey.set(q.key, v);
    if (q.field_type === "select" && typeof v === "string") selectAnswerByKey.set(q.key, v);
  }
  const gateAnswer = boolAnswerByKey.get("has_experience");
  function inHerWizard(q: ConfigQuestion): boolean {
    // The experience gate is structural - the wizard keeps it even when off.
    if (!q.active && q.key !== "has_experience") return false;
    if (!scope.includes(q.scope)) return false;
    // Until she answers the gate, neither track is ruled out.
    if (gateAnswer === true && q.intake_track === "junior") return false;
    if (gateAnswer === false && q.intake_track === "experienced") return false;
    if (!dependencyMet(q.depends_on, (k) => boolAnswerByKey.get(k), (k) => selectAnswerByKey.get(k))) return false;
    return true;
  }

  // The full questionnaire in the wizard's steps and order: every active
  // question in her scope (answered or not), plus inactive ones that still
  // hold a stored answer - historical data stays visible.
  const profileSections = groupBySection(questions ?? [], (q) => inHerWizard(q) || hasAnswer(q));
  const totalShown = profileSections.reduce((n, s) => n + s.questions.length, 0);
  const answeredCount = (questions ?? []).filter(hasAnswer).length;

  return (
    <div className="flex flex-col gap-5">
      <Link
        href="/admin/members"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple hover:underline self-start"
      >
        <ArrowRight size={15} /> חזרה לניהול חברות
      </Link>

      {/* Header card */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex items-start gap-4 flex-wrap">
        <PresenceAvatar lastSeen={profile.last_seen_at} size="xl" role={profile.role}>
          <Avatar
            size="xl"
            tone={profile.role === "mentor" ? "gold" : "pink"}
            crown={profile.role === "mentor"}
            initials={profile.avatar_initials || profile.full_name.slice(0, 1) || "ק"}
          />
        </PresenceAvatar>
        <div className="flex-1 min-w-[200px]">
          <h1 className="font-display text-[24px] font-black text-ink-1000">{nameWithPrevSurname(profile.full_name, prevSurname)}</h1>
          {profile.role !== "admin" && (
            <div className="text-[12.5px] mt-0.5">
              <PresenceText lastSeen={profile.last_seen_at} role={profile.role} />
            </div>
          )}
          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
            <Link
              href={`/admin/members/${profile.id}/profile`} target="_blank" rel="noopener"
              className="inline-flex items-center gap-1 text-[12px] font-bold text-white bg-brand-gradient px-2.5 py-0.5 rounded-full hover:opacity-95"
            >
              הפרופיל המלא ↗
            </Link>
            <RoleTag role={profile.role} experienced={profile.is_experienced === true} />
            <StatusPill status={profile.status} />
            {isVip && (
              <span
                title={vipReason ? `VIP: ${vipReason}` : "VIP"}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-[#8C5E0E] bg-tint-warm border border-[#F8D98C] px-2 py-0.5 rounded-full"
              >
                ⭐ VIP{vipReason ? ` · ${vipReason}` : ""}
              </span>
            )}
            {profile.is_experienced && <Badge variant="purple">עם ניסיון</Badge>}
            {profile.specialization && <Badge variant="tech">{profile.specialization}</Badge>}
            {profile.hired_via_us && (
              <span className="inline-flex items-center gap-1 text-[12px] font-bold text-[#8C5E0E] bg-tint-warm border border-[#F8D98C] px-2 py-0.5 rounded-full">
                🎉 גויסה דרך קוד פתוח 💜
              </span>
            )}
            {profile.is_hidden && (
              <span
                title="חשבון בדיקה של הצוות - פעיל לעצמו, לא מופיע לחברות ולא בפורטל"
                className="inline-flex items-center gap-1 text-[12px] font-bold text-ink-700 bg-ink-100 border border-ink-300 px-2 py-0.5 rounded-full"
              >
                🙈 מוסתרת מחברות
              </span>
            )}
          </div>
          <div className="text-[13px] text-ink-500 mt-2 flex flex-col gap-0.5">
            {email && (
              <span className="inline-flex items-center gap-1.5" dir="ltr">
                <Mail size={13} /> {email}
              </span>
            )}
            <span>הצטרפה: {new Date(profile.created_at).toLocaleDateString("he-IL")}</span>
            <span>העדפת מייל: {DIGEST_LABEL[profile.digest_frequency] ?? profile.digest_frequency}</span>
            {profile.found_job && (
              <span>
                💼 מצאה עבודה{workplace ? ` · ${workplace}` : ""}
                {profile.hired_at
                  ? ` · מ־${new Date(profile.hired_at).toLocaleDateString("he-IL")}`
                  : ""}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <MemberActions profileId={profile.id} status={profile.status} />
          {/* Team preview accounts: fully active, invisible to other members. */}
          {/* An approved mentor can step back to a regular member. */}
          {profile.role === "mentor" && (
            <ConfirmActionButton
              action={demoteMentorToMember.bind(null, profile.id)}
              message="להפוך אותה למשתתפת רגילה ללא מנוי? הכתר יוסר, היא תחזור למסלול מנוי (ממתינה) ושאלון החברות ייפתח לה. אם יש לה ליוויים פעילים - כדאי להעביר אותם קודם."
              className="text-[12px] font-semibold text-ink-500 hover:text-brand-purple"
            >
              הפיכה למשתתפת רגילה (הסרת מנטורית)
            </ConfirmActionButton>
          )}
          {/* Junk block: ban + reject + hide, one reversible action. */}
          <ConfirmActionButton
            action={setMemberJunk.bind(null, profile.id, profile.status !== "rejected")}
            message={
              profile.status === "rejected"
                ? "לשחרר את החסימה? החשבון יחזור לממתינה רגילה ויוכל להתחבר."
                : "לסמן את החשבון כזבל ולחסום? הכניסה תיחסם, הוא יוסתר מהחברות ויסומן כנדחה. אפשר לבטל מאותו כפתור."
            }
            className="text-[12px] font-semibold text-ink-500 hover:text-danger"
          >
            {profile.status === "rejected" ? "שחרור חסימה" : "🚫 סימון כזבל וחסימה"}
          </ConfirmActionButton>
          <ConfirmActionButton
            action={setMemberHidden.bind(null, profile.id, !profile.is_hidden)}
            message={
              profile.is_hidden
                ? "להחזיר את החשבון לתצוגה? הוא יופיע שוב בספריית המשתתפות, בחיפוש הצ'אט ובפורטל."
                : "להסתיר את החשבון מהחברות? הוא יישאר פעיל לעצמו, אבל ייעלם מספריית המשתתפות, מחיפוש הצ'אט ומפורטל המעסיקים."
            }
            className="text-[12px] font-semibold text-ink-500 hover:text-brand-purple"
          >
            {profile.is_hidden ? "ביטול הסתרה מחברות" : "🙈 הסתרה מחברות (חשבון בדיקה)"}
          </ConfirmActionButton>
        </div>
      </div>

      {/* Personal email - a branded note carrying exactly the admin's words
          (the owner, 1/9: for explaining past mentor declines and anything
          else that deserves a personal touch). */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex flex-col gap-3">
        <h3 className="font-display text-base font-bold flex items-center gap-1.5">
          💌 מייל אישי ממך
        </h3>
        {sentEmails.length > 0 && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#8C5E0E] bg-tint-warm border border-[#F8D98C] rounded-md px-3 py-2">
              ⚠️ כבר נשלח לה מייל אישי{sentEmails.length > 1 ? ` (${sentEmails.length} פעמים)` : ""} -
              האחרון ב־{new Date(sentEmails[0].created_at).toLocaleDateString("he-IL")}. בדקי לפני
              שליחה נוספת.
            </div>
            {sentEmails.map((e) => (
              <div key={e.id} className="border border-ink-200 rounded-md p-3 bg-ink-50">
                <div className="text-[11.5px] text-ink-500 mb-1">
                  {e.kind === "mentor_decline" ? "הודעת דחייה כמנטורית" : "מייל אישי"} ·{" "}
                  {new Date(e.created_at).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" })}
                  {e.senderName ? ` · נשלח על ידי ${e.senderName}` : ""}
                </div>
                <div className="text-[13px] text-ink-900 whitespace-pre-wrap">{e.body}</div>
              </div>
            ))}
          </div>
        )}
        <form action={sendPersonalEmail.bind(null, profile.id)} className="flex flex-col gap-2">
          <textarea
            name="note"
            required
            rows={3}
            maxLength={4000}
            className="w-full rounded-md border border-ink-200 bg-white p-2.5 text-[13.5px] focus:outline-none focus:border-brand-purple"
            placeholder="ההודעה נשלחת אליה במייל מעוצב, מילה במילה - למשל הסבר אישי על החלטה, עידוד, או עדכון."
          />
          <div className="flex items-center gap-2">
            {/* SaveButton disables while sending - the double-send that hit
                הדסה (two identical chat messages, 6s apart) came from a
                feedback-less button. */}
            <SaveButton label="שליחת המייל" />
            <span className="text-[11.5px] text-ink-500">
              נשלח לכתובת המייל שאיתה נרשמה{email ? ` (${email})` : ""} וגם לצ&apos;אט שלה איתך.
            </span>
          </div>
        </form>
      </div>

      {/* Manual payment - the webhook-failed fallback. Kept next to the status
          actions so "flip her to active by hand" has a correct alternative in
          sight: this one creates the subscription and payment rows too. */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex flex-col gap-3">
        <h3 className="font-display text-base font-bold flex items-center gap-1.5">
          💳 רישום תשלום ידני
        </h3>
        <ManualPaymentForm profileId={profile.id} />
        <div className="border-t border-ink-100 pt-3">
          <h4 className="font-display text-[14px] font-bold text-ink-1000 mb-2">✉️ שינוי כתובת המייל של החשבון</h4>
          <MemberEmailForm
            profileId={profile.id}
            currentEmail={await (async () => {
              const { data } = await createAdminClient().auth.admin.getUserById(profile.id);
              return data?.user?.email ?? null;
            })()}
          />
        </div>
        <div className="border-t border-ink-100 pt-3">
          <h4 className="font-display text-[14px] font-bold text-ink-1000 mb-2">📅 תיקון תאריך החידוש</h4>
          <RenewalDateForm
            profileId={profile.id}
            currentPeriodEnd={await (async () => {
              const { currentSubscription } = await import("@/lib/payments/subscription");
              return (await currentSubscription(profile.id))?.current_period_end ?? null;
            })()}
          />
        </div>
      </div>

      {/* Subscription + Nedarim standing order (the owner, 3/9) */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex flex-col gap-3">
        <h3 className="font-display text-base font-bold flex items-center gap-1.5">
          🧾 מנוי והוראת קבע
        </h3>
        <MemberSubscriptionPanel
          profileId={profile.id}
          memberTier={profile.member_tier ?? null}
          subStatus={await (async () => {
            const { currentSubscription } = await import("@/lib/payments/subscription");
            return (await currentSubscription(profile.id))?.status ?? null;
          })()}
          {...(await (async () => {
            const ids = await kevaIdsFor(profile.id);
            const { kevaStates } = await import("@/lib/payments/keva-freeze");
            return { kevaIds: ids, kevaStates: await kevaStates(ids) };
          })())}
        />
      </div>

      {/* Employment - admin-editable, incl. retroactive hired-via-us marking */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex flex-col gap-4">
        <h3 className="font-display text-base font-bold flex items-center gap-1.5">
          <Briefcase size={16} className="text-brand-purple" /> תעסוקה
        </h3>
        <MemberEmploymentForm
          profileId={profile.id}
          foundJob={profile.found_job}
          hiredViaUs={profile.hired_via_us}
          workplace={workplace}
          hiredAtDate={hiredAtDate}
        />
        {/* Assignment for EVERY member (the owner, 23/9) - not only after a hire. */}
        <div className="border-t border-ink-100 pt-4 flex flex-col gap-2">
          <h4 className="font-display text-[14.5px] font-bold text-ink-1000">
            {profile.found_job ? "ליווי תעסוקתי" : "ליווי מנטורית"}
          </h4>
          {!profile.found_job && (
            <p className="text-[12px] text-ink-500 -mt-1">
              שיוך יזום של מנטורית - המנטורית מקבלת הזמנה, וכשהיא מאשרת החברה רואה אותה בפרופיל.
            </p>
          )}
          <EmploymentMentorAssign
            profileId={profile.id}
            mentors={mentors ?? []}
            assignedMentorName={assignedMentorName}
            kind={profile.found_job ? "employment" : "general"}
          />
        </div>
      </div>

      {/* Internal notes / CRM - the one note that follows her into every application (the owner, 25/10) */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm">
        <h3 className="font-display text-base font-bold mb-1 flex items-center gap-1.5">
          <StickyNote size={16} className="text-brand-purple" /> הערה פנימית על החברה
        </h3>
        <p className="text-[12.5px] text-ink-500 mb-3">מה שכתוב כאן מוצג לצוות בכל ההגשות שלה - במרכז הבדיקה של כל משרה וברשימת ההגשות. לא למעסיקים ולא לה.</p>
        <MemberCrm id={profile.id} isVip={isVip} vipReason={vipReason} notes={internalNotes} />
      </div>

      <MemberCoordinatorOpinion reviews={coordinatorReviews} />
      <MemberApplications rows={memberApplications} note={internalNotes} />
      <MemberSystemsCard rows={memberSystems} />
      <MemberHackathonCard h={memberHackathon} />
      {/* משובים להאקתון (the owner, 6.11): what she said about the hackathon, with the source - a click opens it */}
      <HackathonFeedbackNotesFold notes={feedbackNotes.get(id) ?? []} />
      {/* תיבת המיילים ממנה (the owner, 6.11): everything she sent to office@, read live from the mailbox on a click */}
      <MemberMailbox profileId={profile.id} rows={officeMail} syncedAt={mailSync.lastAt} />

      {/* CV files */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm">
        <h3 className="font-display text-base font-bold mb-3 flex items-center gap-1.5">
          <FileText size={16} className="text-brand-pink-deep" /> קורות חיים ({(cvDocs ?? []).length})
        </h3>
        {(cvDocs ?? []).length > 0 ? (
          <div className="flex flex-col">
            {(cvDocs ?? []).map((d) => {
              const url = cvUrlOf.get(d.file_path);
              return (
                <div key={d.id} className="flex items-center gap-3 py-2.5 border-b border-ink-100 last:border-b-0 flex-wrap">
                  <div className="flex-1 min-w-[160px]">
                    <div className="font-medium text-ink-900">{d.label}</div>
                    <div className="text-xs text-ink-500">
                      {CV_LANG[d.language] ?? d.language} · הועלה{" "}
                      {new Date(d.created_at).toLocaleDateString("he-IL")}
                    </div>
                  </div>
                  {url ? (
                    <>
                      <CvPreviewButton url={url} fileName={d.file_name} title={`${profile.full_name} · ${d.label}`} />
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-white bg-brand-gradient rounded-md px-3 py-1.5"
                      >
                        <Download size={13} /> הורדה
                      </a>
                    </>
                  ) : (
                    <span className="text-[12px] text-ink-400">הקישור לא זמין</span>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-ink-500 text-sm">היא עדיין לא העלתה קורות חיים.</p>
        )}
        {(gradeRows ?? []).length > 0 && (
          <div className="mt-4 pt-3 border-t border-ink-100">
            <div className="text-[12px] font-semibold text-ink-500 mb-1.5">🎓 גליונות ציונים ({(gradeRows ?? []).length})</div>
            {(gradeRows ?? []).map((g) => {
              const url = g.file_path ? gradeUrl.get(g.file_path) : null;
              return (
                <div key={g.id} className="flex items-center gap-3 py-2 border-b border-ink-100 last:border-b-0 flex-wrap">
                  <div className="flex-1 min-w-[160px]">
                    <div className="font-medium text-ink-900">{g.label}</div>
                    <div className="text-xs text-ink-500">הועלה {new Date(g.created_at).toLocaleDateString("he-IL")}</div>
                  </div>
                  {url && (
                    <>
                      <CvPreviewButton url={url} fileName={g.file_name} title={g.label} />
                      <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-white bg-brand-gradient rounded-md px-3 py-1.5">
                        <Download size={13} /> הורדה
                      </a>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Her courses - the active one stands apart from everything else */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm">
        <h3 className="font-display text-base font-bold mb-1 flex items-center gap-1.5">
          <BookOpen size={16} className="text-brand-purple" /> הקורסים שלה
        </h3>
        <p className="text-[12.5px] text-ink-500 mb-3">
          קורס פעיל אחד בכל פעם, כמו ספרייה - ההחלפה נפתחת חודש אחרי הבחירה. ביטול הבחירה מכאן
          מחזיר את הקורס לספרייה ופותח לה בחירה חדשה מיד.
        </p>

        {activeEnrollment ? (
          <div className="bg-brand-gradient rounded-[14px] p-[1.5px] mb-3">
            <div className="bg-white rounded-[12.5px] p-4 flex items-center gap-4 flex-wrap">
              <div className="flex-1 min-w-[220px]">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="mint">הקורס הפעיל שלה</Badge>
                  <span className="font-display text-[17px] font-black text-ink-1000">
                    {contentTitleOf.get(`course:${activeEnrollment.course_id}`) ?? "-"}
                  </span>
                </div>
                <div className="text-[12.5px] text-ink-500 mt-1.5">
                  בחרה אותו ב-
                  {DMY.format(new Date(activeEnrollment.started_at ?? activeEnrollment.created_at))}
                  {" · "}
                  {courseEligibleAt && courseEligibleAt <= new Date()
                    ? "זכאות ההחלפה שלה פתוחה"
                    : `זכאות החלפה מ-${DMY.format(courseEligibleAt!)}`}
                </div>
                <div className="h-1.5 bg-ink-100 rounded-full overflow-hidden max-w-[260px] mt-2">
                  <div
                    className="h-full bg-brand-gradient rounded-full"
                    style={{ width: `${activeEnrollment.studied ? 100 : (activeEnrollment.progress_pct ?? 0)}%` }}
                  />
                </div>
                <div className="text-[11.5px] text-ink-500 mt-1">
                  {activeEnrollment.studied ? "סימנה שסיימה את הקורס ✓" : "עדיין לא סימנה שסיימה את הקורס"}
                </div>
              </div>
              <div className="shrink-0 flex flex-col items-end gap-2">
                {(() => {
                  const st = shareStatusOf.get(`course:${activeEnrollment.course_id}`);
                  return st === "shared" ? (
                    <Badge variant="mint">הדרייב פתוח לה</Badge>
                  ) : st === "pending" ? (
                    <Badge variant="gray">שיתוף הדרייב ממתין</Badge>
                  ) : (
                    <Badge variant="gray">עוד לא נכנסה לקורס</Badge>
                  );
                })()}
                {/* The owner, 18/9: cancel her choice so she can pick another course */}
                <ConfirmActionButton
                  action={releaseCourseChoice.bind(null, id)}
                  message={`לבטל את הבחירה בקורס «${contentTitleOf.get(`course:${activeEnrollment.course_id}`) ?? ""}»? הקורס יחזור לספרייה, הגישה שלה לחומרים שלו תיסגר, והיא תוכל לבחור קורס אחר מיד (בלי להמתין חודש).`}
                  className="inline-flex items-center rounded-full border border-ink-300 text-ink-700 text-[12.5px] font-semibold px-3.5 py-1.5 hover:border-brand-purple hover:text-brand-purple transition-colors"
                >
                  ביטול הבחירה בקורס
                </ConfirmActionButton>
              </div>
            </div>
          </div>
        ) : pastEnrollments.length > 0 || giftedCourseShares.length > 0 ? (
          <p className="text-ink-500 text-sm mb-3">אין לה קורס פעיל כרגע.</p>
        ) : null}

        {pastEnrollments.length > 0 && (
          <div className="mb-1">
            <div className="text-[12px] font-semibold text-ink-500 mb-1.5">קורסים קודמים</div>
            <div className="flex flex-col">
              {pastEnrollments.map((e, i) => (
                <div
                  key={`${e.course_id}-${i}`}
                  className="flex items-center gap-3 py-2 border-b border-ink-100 last:border-b-0 flex-wrap"
                >
                  <span className="font-medium text-ink-900">
                    {contentTitleOf.get(`course:${e.course_id}`) ?? "-"}
                  </span>
                  <span className="text-[12px] text-ink-500">
                    {DMY.format(new Date(e.started_at ?? e.created_at))}
                    {e.switched_at ? ` – ${DMY.format(new Date(e.switched_at))}` : ""}
                  </span>
                  {e.rating != null && (
                    <span className="text-[12px] text-ink-500">דירגה {e.rating}/5</span>
                  )}
                  <Badge variant="gray">
                    {releasedByTeam(e) ? "הבחירה בוטלה ע״י הצוות" : "הוחזר לספרייה"}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {giftedCourseShares.length > 0 && (
          <div>
            <div className="text-[12px] font-semibold text-ink-500 mb-1.5">
              נפתחו עבורה אישית (מעבר לספרייה)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {giftedCourseShares.map((s) => (
                <Badge key={s.owner_id} variant="pink">
                  {contentTitleOf.get(`course:${s.owner_id}`) ?? "-"}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {!activeEnrollment && pastEnrollments.length === 0 && giftedCourseShares.length === 0 && (
          <p className="text-ink-500 text-sm">היא עדיין לא בחרה קורס מהספרייה.</p>
        )}
      </div>

      {/* What she watched - courses and session recordings alike */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm overflow-x-auto">
        <h3 className="font-display text-base font-bold mb-1 flex items-center gap-1.5">
          <PlayCircle size={16} className="text-brand-pink-deep" /> מה היא צפתה
        </h3>
        <p className="text-[12.5px] text-ink-500 mb-3">
          כל כניסה לתוכן - קורסים והקלטות סשנים. הגישה בדרייב נפתחת בכניסה הראשונה, אז זו גם
          התשובה ל&quot;למה יש לה את זה&quot;.
        </p>
        {!openLogReady && (
          <p className="text-[12.5px] text-[#8C5E0E] bg-tint-warm border border-[#F0DCA8] rounded-md px-3 py-2 mb-3">
            עוד לא הרצנו את{" "}
            <span className="font-mono text-[11.5px]" dir="ltr">
              supabase/_content_access_log.sql
            </span>{" "}
            - בינתיים רואים כאן רק צפיות בסרטוני קורסים.
          </p>
        )}
        {watched.length > 0 ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-ink-500 text-xs text-right border-b border-ink-100">
                <th className="py-2 font-semibold">סוג</th>
                <th className="py-2 font-semibold">שם התוכן</th>
                <th className="py-2 font-semibold">נכנסה לראשונה</th>
                <th className="py-2 font-semibold">כניסה אחרונה</th>
                <th className="py-2 font-semibold">כמה פעמים</th>
                <th className="py-2 font-semibold">עדיין יש גישה</th>
              </tr>
            </thead>
            <tbody>
              {watched.map((w) => {
                const key = `${w.ownerType}:${w.ownerId}`;
                const status = shareStatusOf.get(key);
                return (
                  <tr key={key} className="border-b border-ink-100 last:border-b-0">
                    <td className="py-2.5">
                      <Badge variant={w.ownerType === "course" ? "pink" : "purple"}>
                        {w.ownerType === "course" ? "קורס" : "סשן"}
                      </Badge>
                    </td>
                    <td className="py-2.5 font-medium text-ink-900">
                      {contentTitleOf.get(key) ?? "-"}
                    </td>
                    <td className="py-2.5 text-ink-500">{DMY.format(new Date(w.firstOpen))}</td>
                    <td className="py-2.5 text-ink-500">{DMY.format(new Date(w.lastOpen))}</td>
                    <td className="py-2.5">{w.opens}</td>
                    <td className="py-2.5 text-ink-700">
                      {status === "shared"
                        ? "כן"
                        : status === "pending"
                          ? "ממתין לשיתוף"
                          : status === "revoked"
                            ? "בהסרה"
                            : "לא"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="text-ink-500 text-sm py-2">היא עדיין לא נכנסה לתוכן.</p>
        )}
      </div>

      {/* The full intake profile */}
      <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          <h3 className="font-display text-base font-bold">תשובות הפרופיל</h3>
          {lastEditedAt && (
            <span className="text-[11px] font-semibold text-ink-500 bg-ink-50 border border-ink-200 rounded-full px-2 py-0.5">
              עודכן לאחרונה: {DMY.format(lastEditedAt)}
            </span>
          )}
        </div>
        <p className="text-[12.5px] text-ink-500 mb-3">
          כל השאלון שלה, לפי סדר הטופס - ענתה על {answeredCount} מתוך {totalShown} שדות.
        </p>
        {profileSections.length > 0 ? (
          <div className="flex flex-col gap-5">
            {profileSections.map((s) => (
              <div key={s.title}>
                <h4 className="font-display text-[13.5px] font-bold text-ink-1000 border-b border-ink-200 pb-1.5">
                  {s.title}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                  {s.questions.map((q) => {
                    const edited = answerEditedAt.get(q.id);
                    return (
                      <div key={q.id} className="py-2.5 border-b border-ink-100">
                        <div className="text-[11.5px] text-ink-500">
                          {q.label_he}
                          {!q.active && (
                            <span className="text-[10.5px] text-ink-400"> · שאלה לא פעילה</span>
                          )}
                          {edited && (
                            <span className="text-[10.5px] text-ink-400">
                              {" "}
                              · עודכן {DMY.format(edited)}
                            </span>
                          )}
                        </div>
                        {hasAnswer(q) ? (
                          <div className="text-[14px] text-ink-900 font-medium mt-0.5 break-words">
                            {display(q)}
                          </div>
                        ) : (
                          <div className="text-[13px] text-ink-400 mt-0.5">עדיין לא ענתה</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-ink-500 text-sm py-2">עוד אין שאלות בשאלון.</p>
        )}
      </div>
    </div>
  );
}
