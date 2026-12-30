import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { Avatar, Badge } from "@/components/ui";
import { ProfileForm } from "@/components/patterns/profile-form";
import { EmploymentCard } from "@/components/patterns/employment-card";
import { DigestPreferences } from "@/components/patterns/digest-preferences";
import { LeaveCommunity } from "./leave-community";
import { DriveEmailForm } from "@/components/patterns/drive-email-form";
import { PortalVisibility } from "@/components/patterns/portal-visibility";
import { requestMentorRole } from "./actions";
import { switchMentorToMemberTrack } from "@/app/join/actions";
import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import { MENTOR_REQUEST_SUBJECT } from "@/lib/mentor-request";
import Link from "next/link";
import { Eye, Layers, Pencil } from "lucide-react";
import { MemberSystemsEditor } from "@/components/patterns/member-systems";
import type { MemberSystem } from "@/types/database";
import { getTaxonomyOptions } from "@/lib/taxonomies";
import { mentorScores } from "@/lib/mentor-score";
import type { QuestionScope } from "@/types/database";

export const metadata: Metadata = { title: "הפרופיל שלי" };

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const { saved } = await searchParams;
  const profile = await requireProfile();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const scope: QuestionScope[] =
    profile.role === "mentor" ? ["all", "mentor"] : ["all", "junior"];

  const [
    { data: questions },
    { data: answers },
    { data: priv },
    { data: employmentReq },
    taxonomyOptions,
  ] = await Promise.all([
    supabase
      .from("config_questions")
      .select("*")
      .in("scope", scope)
      // Active questions, plus the structural experience gate even if toggled off.
      .or("active.eq.true,key.eq.has_experience")
      .order("sort_order", { ascending: true }),
    supabase.from("profile_answers").select("question_id, value").eq("profile_id", profile.id),
    // Owner-only row - her Drive address isn't on the shared profiles table.
    supabase
      .from("member_private")
      .select("drive_email, drive_email_requested_at, workplace")
      .eq("profile_id", profile.id)
      .maybeSingle(),
    // Her latest employment accompaniment assignment (admin-assigned) - the
    // card shows the mentor's name with a link to chat.
    supabase
      .from("mentor_requests")
      .select("assigned_mentor_id")
      .eq("profile_id", profile.id)
      .eq("kind", "employment")
      .not("assigned_mentor_id", "is", null)
      // Only an assignment the mentor ACCEPTED is presented to the member.
      .not("mentor_accepted_at", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    getTaxonomyOptions(),
  ]);

  // A mentor's own score - with what the points are worth (400 = course gift).
  const myScore =
    profile.role === "mentor"
      ? (await mentorScores([profile.id])).get(profile.id) ?? null
      : null;

  // Is her mentor request already sitting with the team?
  const { data: mentorReq } =
    profile.role === "junior" && profile.is_experienced
      ? await supabase
          .from("member_requests")
          .select("id")
          .eq("profile_id", profile.id)
          .eq("subject", MENTOR_REQUEST_SUBJECT)
          .eq("status", "open")
          .maybeSingle()
      : { data: null };
  const mentorRequestOpen = !!mentorReq;

  const answerMap: Record<string, unknown> = {};
  for (const a of answers ?? []) answerMap[a.question_id] = a.value;

  // At least one CV is part of a complete junior profile (PM rule) - the
  // wizard collects one when she has none.
  const { count: cvCount } = await supabase
    .from("cv_documents")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profile.id);
  // At least one CV for every member INCLUDING mentors (the owner, 30/8) -
  // only staff accounts are exempt (the server enforces the same rule).
  // A junior must leave a CV; a mentor is warmly encouraged, never blocked
  // (the owner, 10/9).
  const requireCv = profile.role === "junior" && (cvCount ?? 0) === 0;
  const { count: gradeCount } = await supabase
    .from("grade_sheets")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profile.id);
  const cvOptional = profile.role === "mentor" && (cvCount ?? 0) === 0;
  // המערכות שבניתי (the owner, 30/12): her systems, attached to every application in the projects arena
  const { data: systemsRaw } = await supabase.from("member_systems").select("*").eq("profile_id", profile.id).order("sort_order", { ascending: true }).order("created_at", { ascending: true });
  const systems = (systemsRaw ?? []) as MemberSystem[];

  // Resolve the assigned mentor's name for the employment card.
  let employmentMentorName: string | null = null;
  if (employmentReq?.assigned_mentor_id) {
    const { data: mentor } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", employmentReq.assigned_mentor_id)
      .maybeSingle();
    employmentMentorName = mentor?.full_name ?? null;
  }

  return (
    <div className="flex flex-col gap-5">
      {saved === "1" && (
        <div className="flex items-center gap-2.5 bg-tint-mint border border-[#BFE4D1] rounded-[14px] p-3.5 px-4 text-[14px] font-semibold text-[#0F6E4A]">
          ✓ השינויים נשמרו - הפרופיל שלך מעודכן.
        </div>
      )}
      <div className="flex items-center gap-4">
        <Avatar
          size="xl"
          tone={profile.role === "mentor" ? "gold" : "pink"}
          crown={profile.role === "mentor"}
          initials={profile.avatar_initials || profile.full_name.slice(0, 1) || "ק"}
        />
        <div>
          <h1 className="font-display text-[26px] font-black text-ink-1000">{profile.full_name}</h1>
          <div className="flex gap-2 mt-1">
            {profile.role === "mentor" && <Badge variant="mentor">👑 מנטורית</Badge>}
            {profile.role === "admin" && (
              <span className="bg-ink-1000 text-white px-2.5 py-0.5 rounded-full text-[11px] font-bold">
                צוות
              </span>
            )}
            {profile.specialization && <Badge variant="purple">{profile.specialization}</Badge>}
          </div>
        </div>
        {/* The mirror sits at the TOP (the owner, 31/8) - it's the reason to
            polish everything below. */}
        <Link
          href="/profile/preview"
          className="ms-auto inline-flex items-center gap-1.5 font-display font-semibold text-[13px] px-4 py-2 rounded-full bg-white text-brand-purple border-[1.5px] border-brand-purple shadow-sm hover:bg-tint-purple transition-colors whitespace-nowrap"
        >
          <Eye size={15} /> לצפיה בפרופיל
        </Link>
      </div>

      <div className="bg-white border-2 border-[#DDC9EC] rounded-[18px] p-6 shadow-sm">
        {/* An explicit frame + how-to line: the wizard mid-page read as
            "where do I actually edit?" (PM feedback). */}
        <h2 className="font-display text-lg font-bold text-ink-1000 mb-1 flex items-center gap-2">
          <Pencil size={17} className="text-brand-purple" /> כאן מעדכנים את הפרופיל
        </h2>
        <p className="t-body-sm text-ink-500 mb-4">
          עוברים שלב-שלב עם &quot;הבא&quot;, משנים מה שרוצים, ולוחצות{" "}
          <b>&quot;שמירת השינויים&quot;</b> - הכפתור נמצא בכל שלב, ואפשר לשמור מכל מקום.
          המידע עוזר לנו להתאים לך משרות, קורסים ומנטוריות.
        </p>
        <ProfileForm
          firstName={profile.first_name ?? profile.full_name?.split(" ")[0] ?? ""}
          lastName={profile.last_name ?? profile.full_name?.split(" ").slice(1).join(" ") ?? ""}
          questions={questions ?? []}
          answers={answerMap}
          taxonomyOptions={taxonomyOptions}
          requireCv={requireCv}
          cvOptional={cvOptional}
          mentorTrack={profile.role === "mentor"}
          draftStaleAfter={profile.updated_at ?? null}
          saveEveryStep={profile.profile_completed === true}
          hasGradeSheet={(gradeCount ?? 0) > 0}
          // A completed profile is never asked the experience gate afresh -
          // profiles.is_experienced stands in when no answer row exists.
          initialExperienced={profile.profile_completed ? profile.is_experienced === true : null}
        />
      </div>

      {/* המערכות שבניתי (the owner, 30/12): ״שכל אחת תוכל להוסיף לינק למערכות פרטיות עם תאור קצר לכל מערכת ומי הלקוח (לא מוגבל כמות הפרויקטים)״ */}
      <div id="systems" className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex flex-col gap-3 scroll-mt-4" data-testid="profile-systems">
        <h2 className="font-display text-lg font-bold text-ink-1000 flex items-center gap-2">
          <Layers size={17} className="text-brand-purple" /> פיתוח מערכות עצמאיות ({systems.length})
        </h2>
        <p className="t-body-sm text-ink-500 -mt-1">
          המערכות שבנית באופן עצמאי - ללקוח פרטי או לעצמך: לינק למערכת החיה (לא לגיט), תיאור קצר ומי הלקוח. ממלאים פעם אחת - הרשימה מופיעה בכרטיס הפרופיל שלך ומצורפת לכל הגשה בזירת הפרויקטים. בלי הגבלה על הכמות.
        </p>
        <MemberSystemsEditor systems={systems} path="/profile" />
      </div>

      {/* Mentors contribute - they don't report job-hunting status (30/8). */}
      {profile.role !== "mentor" && (
        <EmploymentCard
          foundJob={profile.found_job}
          workplace={priv?.workplace ?? null}
          hiredViaUs={profile.hired_via_us}
          mentorName={employmentMentorName}
        />
      )}

      {/* "המנוי שלי" moved to its own page (PM) - /subscription in the menu. */}

      <PortalVisibility listed={profile.portal_listed !== false} />

      {/* A mentor's points - and what they're worth (the owner, 2026-08-26:
          400 points = a course from the library, as a gift). */}
      {profile.role === "mentor" && (
        <div className="border border-[#EAD9A8] bg-tint-warm/60 rounded-[16px] p-4 flex items-center gap-4 flex-wrap">
          <div className="font-display font-black text-[26px] text-[#8C5E0E] shrink-0">
            ⭐ {myScore?.score ?? 0} נק&#39;
          </div>
          <div className="flex-1 min-w-[220px] text-[13px] text-ink-700 leading-relaxed">
            <b className="text-ink-1000">הנקודות שלך שוות קורס 🎁</b> - ב-400 נקודות מגיע לך קורס
            מתנה מספריית הקורסים של הייטקורס. צוברים על כל תשובה בפורום ועל כל ליווי אישי
            {myScore
              ? ` (עד עכשיו: ${myScore.answers} תשובות ו-${myScore.assignments} ליוויים).`
              : "."}
            {(myScore?.score ?? 0) >= 400 && " הגעת! כתבי לנו ונפתח לך את הקורס שבחרת 💜"}
          </div>
        </div>
      )}

      {/* Experienced members may ask to become mentors right here (the
          owner's ask 2026-08-26) - a request to the team, not a self-serve
          switch: she keeps her paid membership until someone approves. */}
      {profile.role === "junior" && profile.is_experienced && (
        <div className="border border-[#EAD9A8] bg-tint-warm/60 rounded-[16px] p-4 flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <div className="font-display font-bold text-[14.5px] text-ink-1000">
              רוצה להצטרף כמנטורית? 👑
            </div>
            <p className="text-[13px] text-ink-700 mt-0.5">
              בתור בעלת ניסיון את מוזמנת לתרום לקהילה - מענה לשאלות, ליווי אישי והאקתונים. נעבור
              על הבקשה ונחזור אלייך.
            </p>
          </div>
          {mentorRequestOpen ? (
            <span className="text-[13px] font-semibold text-[#8C5E0E]">
              הבקשה שלך אצלנו - נעדכן אותך ממש בקרוב 💜
            </span>
          ) : (
            <form action={requestMentorRole}>
              <button
                type="submit"
                className="font-display font-semibold text-[13px] px-4 py-2 rounded-md bg-white text-[#8C5E0E] border-[1.5px] border-[#E5A93C] hover:bg-tint-warm transition-colors"
              >
                הגשת בקשה למנטורית
              </button>
            </form>
          )}
        </div>
      )}

      {profile.role === "mentor" && (
        /* The way back (the owner, 1/9): a mentor may choose the regular
           member track - the questionnaire reopens, a payer re-activates. */
        <div className="border border-ink-200 bg-white rounded-[16px] p-4 flex items-center gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px] text-[13px] text-ink-700">
            <b className="text-ink-1000">מעדיפה להיות משתתפת רגילה?</b> אפשר לעבור למסלול הרגיל -
            שאלון החברות ייפתח לך (מה שכבר מילאת יישמר), ואם כבר שילמת המנוי יחובר אוטומטית.
          </div>
          <ConfirmActionButton
            action={switchMentorToMemberTrack}
            message="לעבור למסלול הרגיל? הכתר יוסר ושאלון החברות ייפתח."
            className="font-display font-semibold text-[13px] px-4 py-2 rounded-md border-[1.5px] border-ink-300 text-ink-700 hover:border-brand-purple hover:text-brand-purple transition-colors"
          >
            מעבר למסלול הרגיל
          </ConfirmActionButton>
        </div>
      )}

      <DriveEmailForm
        current={priv?.drive_email ?? null}
        loginEmail={user?.email ?? null}
        wasRequested={!!priv?.drive_email_requested_at}
      />

      <DigestPreferences current={profile.digest_frequency ?? "daily"} />

      {profile.role !== "admin" && <LeaveCommunity hasSubscription={profile.status === "active" && profile.role !== "mentor"} />}
    </div>
  );
}
