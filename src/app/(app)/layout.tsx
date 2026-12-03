import Link from "next/link";
import { Sparkles } from "lucide-react";
import { GradesNudge } from "@/components/patterns/grades-nudge";
import { AppShell } from "@/components/layout";
import { HiredBanner, type HiredMember } from "@/components/patterns/hired-banner";
import { MemberRequestWidget } from "@/components/patterns/member-request-widget";
import { ProfileOnboarding } from "@/components/patterns/profile-onboarding";
import { SessionFeedbackBanner } from "@/components/patterns/session-feedback-banner";
import { CoursePromoPopup } from "@/components/patterns/course-promo-popup";
import { HackathonTicketsPopup } from "@/components/patterns/hackathon-tickets-popup";
import { PresenceHeartbeat } from "@/components/patterns/presence-heartbeat";
import { ViewerMarker } from "@/components/patterns/stale-while-revalidate";
import { RouteFallback } from "@/components/patterns/route-fallback";
import { Suspense } from "react";
import { arenaClosure, arenaRoleFor, countOpenArenaQuestions } from "@/lib/arena";
import { judgeAccessFor } from "@/lib/judging";
import { COURSE_KEY } from "@/lib/course-registration";
import { isSubscriber, requireCommunityAccess } from "@/lib/auth";
import { mayOpenSessions } from "@/lib/content-access";
import { unitIsNew } from "@/lib/course-library";
import { claimExternalApplications } from "@/lib/claim-external";
import { getFeedbackAspects } from "@/lib/feedback-questions";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { unstable_cache } from "next/cache";

/**
 * Women who recently started a job - the whole community celebrates, on every
 * screen (the PM: floating, not buried in the forum). Two sources: members
 * (profiles) and off-community placements (manual_hires, admin-only RLS →
 * service role; banner names are public by design). Names only - a member's
 * workplace is never shown to other members.
 */

// Config flag, identical for everyone - one query a minute instead of one per
// page render (the Vercel cost round, 3/9).
const launchNudgeFlag = unstable_cache(
  async (): Promise<boolean> => {
    const admin = createAdminClient();
    const { data } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "launch_nudge")
      .maybeSingle();
    // Missing row = on; the admin turns it off in הגדרות.
    return (data?.value as { on?: boolean } | null)?.on !== false;
  },
  ["launch-nudge"],
  { revalidate: 60 }
);

// The newest finished session - the version behind the ״חדש״ pill on
// ״הקלטות סשנים״ (the owner, 17/11): the pill shows until she opens the page
// after each new recording, and comes back with the next one. One query a
// minute for the whole community.
const latestRecording = unstable_cache(
  async (): Promise<{ id: string; open_to_all: boolean } | null> => {
    const admin = createAdminClient();
    const { data } = await admin
      .from("sessions")
      .select("id, open_to_all")
      .eq("status", "done")
      .eq("is_published", true)
      .is("canceled_at", null)
      .order("scheduled_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ? { id: data.id, open_to_all: data.open_to_all } : null;
  },
  ["latest-recording"],
  { revalidate: 60 }
);

// The newest course unit (קוביה) - the version behind the ״חדש״ pill on
// ״ספריית קורסים״ (the owner, 2/12): while it is still fresh (unitIsNew) the
// pill shows until she opens the library, and returns with the next cycle.
const latestCourseUnit = unstable_cache(
  async (): Promise<{ id: string; created_at: string } | null> => {
    const admin = createAdminClient();
    const { data } = await admin
      .from("course_units")
      .select("id, created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return data ? { id: data.id, created_at: data.created_at } : null;
  },
  ["latest-course-unit"],
  { revalidate: 60 }
);

// The same list for every member - cached for a minute so the auto-refresh
// polls of the whole community share ONE query instead of one each (the
// Vercel cost round, 3/9). Email→profile linking happens on /admin/hires.
const recentlyHired = unstable_cache(
  async (): Promise<HiredMember[]> => {
    const hiredSince = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
    const admin = createAdminClient();
    // The hires registry (3/9) is the single source: community rows are
    // inserted the moment a member is marked placed-by-us, external ones from
    // /admin/hires. No cap (the owner, 3/9) - the banner rotates.
    const { data: hires } = await admin
      .from("hires")
      .select("id, full_name, profile_id")
      .eq("show_in_banner", true)
      .gte("hired_at", hiredSince)
      .order("hired_at", { ascending: false });
    return (hires ?? []).map((h) => ({ id: h.id, full_name: h.full_name, profileId: h.profile_id ?? null }));
  },
  ["recently-hired"],
  // The tag lets the hires screen bust this shared cache the moment a name
  // is pulled from the banner - no stale minute.
  { revalidate: 60, tags: ["recently-hired"] }
);

/**
 * Messages waiting for her - the same rule the daily digest counts by: in one
 * of her conversations, written by the other side, never read.
 *
 * One head-only count, no explicit conversation filter: messages RLS
 * (messages_select) already scopes every row to a conversation she is part
 * of, so the old two-hop version (fetch her conversation ids, then count
 * inside them) counted exactly the same set one round trip later. Verified
 * against the live DB: both formulas agree for every profile (2026-08-19).
 */
/** Chats with at least one unread message - the sidebar badge counts WHO, not messages (the owner, 23/10). */
async function unreadConversationCount(profileId: string): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("messages")
    .select("conversation_id")
    .neq("sender_id", profileId)
    .is("read_at", null)
    .limit(2000);
  return new Set((data ?? []).map((m) => m.conversation_id)).size;
}

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Anyone signed in may look around; paying unlocks taking part. Only a
  // rejected member is turned away here.
  const profile = await requireCommunityAccess();

  // First-login gate: members must complete their profile before entering.
  // (Admins/staff skip - they manage, they don't onboard.)
  if (!profile.profile_completed && profile.role !== "admin") {
    return <ProfileOnboarding profile={profile} />;
  }

  const meta = [profile.specialization, profile.region].filter(Boolean).join(" · ");
  const subscriber = isSubscriber(profile);
  // A free member reads the history she already has, so the count is hers too.
  const unreadCount = await unreadConversationCount(profile.id);

  // זירת המנטוריות (the owner, 15/10): the item shows only to those who may
  // enter; mentors and the team see how many questions are open.
  const arenaRole = await arenaRoleFor(profile);
  // Once the submissions are closed the arena is read-only (22.11) - no badge.
  const arenaOpen = arenaRole && arenaRole !== "participant" && !(await arenaClosure()).closed ? await countOpenArenaQuestions() : 0;
  // שיפוט ההאקתון (16/10, 23/10): the team, and the judges it appointed per challenge.
  const judge = (await judgeAccessFor(profile)).judge;
  // The course popup (the floating card 15/10, the round popup 17/11): job-seeking members who have not
  // registered - and the team, so the owner sees what members see.
  let showCoursePromo = profile.role === "admin";
  if (profile.role === "junior") {
    const { count } = await createAdminClient()
      .from("course_registrations")
      .select("id", { count: "exact", head: true })
      .eq("course_key", COURSE_KEY)
      .eq("profile_id", profile.id)
      .neq("status", "canceled");
    showCoursePromo = (count ?? 0) === 0;
  }
  // Closed for registration (the owner, 3/12) - nothing to promote.
  if (showCoursePromo) {
    const { isCourseRegistrationClosed } = await import("@/lib/course-settings");
    if (await isCourseRegistrationClosed()) showCoursePromo = false;
  }

  // "היית איתנו בסשן?" - for a week after a session ends, until she answers.
  // Only women who may actually ATTEND sessions are asked (the owner, 30/8:
  // "מנויות רשומות ומנטוריות, השאר לא מקבלות משוב") - same crowd as the
  // session gate itself.
  let feedbackSession: { id: string; title: string; scheduled_at: string } | null = null;
  const mayAttendSessions =
    profile.status === "active" &&
    (profile.member_tier === "paid" || profile.role === "mentor" || profile.role === "admin");
  if (mayAttendSessions) {
    const supabase = await createClient();
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000).toISOString();
    // Two hours of grace: a session that STARTED but hasn't ended is live,
    // and "היית איתנו?" while she's still inside it would be absurd.
    const endedEdge = new Date(now.getTime() - 2 * 3600 * 1000).toISOString();
    const [{ data: ended }, { data: answered }] = await Promise.all([
      supabase
        .from("sessions")
        .select("id, title, scheduled_at")
        .eq("is_published", true)
        .is("canceled_at", null)
        // An admin-marked live session is still running - never ask about it.
        .neq("status", "live")
        // A session the team marked ״בלי משוב״ (a Q&A, the owner 17/11) never asks.
        .eq("feedback_enabled", true)
        .gte("scheduled_at", weekAgo)
        .lt("scheduled_at", endedEdge)
        .order("scheduled_at", { ascending: false })
        .limit(5),
      supabase.from("session_feedback").select("session_id").eq("profile_id", profile.id),
    ]);
    const done = new Set((answered ?? []).map((a) => a.session_id));
    // ONLY the newest ended session may ask (the owner, 30/8: answering one
    // then being asked about an OLDER one read as "מופיע שוב") - once it is
    // answered or dismissed, the banner goes quiet.
    const newest = (ended ?? [])[0] ?? null;
    feedbackSession = newest && !done.has(newest.id) ? newest : null;
  }
  // The admin-worded rating questions + the celebration names + whether the
  // launch nudge is on - only fetched when someone will actually see them.
  // The external-applications claim rides in the same wave: an application
  // the team recorded by her email becomes hers on the first navigation.
  const [feedbackAspects, hired, launchNudgeOn, latestRec, latestUnit, hiresSeen, gradesCount] = await Promise.all([
    feedbackSession ? getFeedbackAspects() : Promise.resolve([]),
    recentlyHired(),
    launchNudgeFlag(),
    latestRecording(),
    latestCourseUnit(),
    // Which celebrations SHE already saw (the owner, 18/9) - per member.
    createAdminClient()
      .from("hire_banner_seen")
      .select("seen_hire_ids")
      .eq("profile_id", profile.id)
      .maybeSingle()
      .then((r) => r.data?.seen_hire_ids ?? []),
    // Does she have a grade sheet yet (the owner, 19/9)? Juniors only.
    profile.role === "junior" && profile.profile_completed && profile.is_experienced !== true
      ? createAdminClient()
          .from("grade_sheets")
          .select("id", { count: "exact", head: true })
          .eq("profile_id", profile.id)
          .then((r) => r.count ?? 0)
      : Promise.resolve(-1),
    // Position matters: the claim's undefined must stay OUT of the
    // destructured slots above.
    (async () => {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      await claimExternalApplications(profile.id, user?.email);
    })(),
  ]);

  // Her recent team requests - the widget shows their status and WHO answered.
  const myRequests = await (async () => {
    const supabase = await createClient();
    const { data: reqs } = await supabase
      .from("member_requests")
      .select("id, subject, status, created_at, handled_at, handled_by")
      .eq("profile_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(5);
    if (!reqs?.length) return [];
    const adminIds = [...new Set(reqs.map((r) => r.handled_by).filter((v): v is string => !!v))];
    const { data: admins } = adminIds.length
      ? await supabase.from("profiles").select("id, first_name, full_name").in("id", adminIds)
      : { data: [] };
    const nameOf = new Map(
      (admins ?? []).map((a) => [a.id, a.first_name || a.full_name?.split(" ")[0] || "הצוות"])
    );
    return reqs.map((r) => ({
      id: r.id,
      subject: r.subject,
      status: r.status,
      created_at: r.created_at,
      handled_at: r.handled_at,
      handledByName: r.handled_by ? (nameOf.get(r.handled_by) ?? null) : null,
    }));
  })();

  // She turned auto-renewal off but is still inside the paid period - a quiet
  // standing reminder of the end date, with the way back one click away.
  // A charge-limited keva gets its own neutral wording ("ביטלת" alarmed
  // נחמה וולפא, 15/9 - she never canceled anything).
  let cancelNotice: string | null = null;
  let cancelNoticeLimitedKeva = false;
  if (subscriber && profile.role === "junior") {
    const { currentSubscription } = await import("@/lib/payments/subscription");
    const sub = await currentSubscription(profile.id);
    if (sub?.status === "active" && sub.canceled_at && sub.current_period_end) {
      cancelNotice = new Intl.DateTimeFormat("he-IL", {
        day: "numeric",
        month: "long",
        timeZone: "Asia/Jerusalem",
      }).format(new Date(sub.current_period_end));
      const { renewalOffFromLimitedKeva } = await import("@/lib/payments/subscription");
      cancelNoticeLimitedKeva = await renewalOffFromLimitedKeva(sub);
    }
  }

  return (
    <AppShell
      user={{
        name: profile.full_name || "חברה",
        meta: meta || "חברת קהילה",
        initials: profile.avatar_initials || profile.full_name.slice(0, 1) || "ק",
        isAdmin: profile.role === "admin",
        isMentor: profile.role === "mentor",
        isSubscriber: subscriber,
        unreadCount,
        arena: !!arenaRole,
        arenaOpen,
        judge,
        // ״חדש״ on ״הקלטות סשנים״ only for a woman who can actually watch it
        // (or when the newest session is open to the whole community).
        recordingsVersion:
          latestRec && (mayOpenSessions(profile) || latestRec.open_to_all) ? latestRec.id : null,
        // ״חדש״ on ״ספריית קורסים״ while the newest unit is fresh; mentors have
        // no library item, so nothing to mark for them.
        coursesVersion:
          latestUnit && profile.role !== "mentor" && unitIsNew(latestUnit.created_at) ? latestUnit.id : null,
      }}
    >
      {feedbackSession && (
        <SessionFeedbackBanner
          sessionId={feedbackSession.id}
          sessionTitle={feedbackSession.title}
          sessionDate={new Intl.DateTimeFormat("he-IL", {
            day: "numeric",
            month: "numeric",
            timeZone: "Asia/Jerusalem",
          }).format(new Date(feedbackSession.scheduled_at))}
          aspects={feedbackAspects}
        />
      )}
      {cancelNotice && cancelNoticeLimitedKeva && (
        <Link
          href="/subscription"
          className="flex items-center gap-2.5 bg-tint-purple/50 border border-[#DDC9EC] rounded-md p-3 px-4 mb-5 text-[13.5px] text-brand-purple hover:border-brand-purple transition-colors"
        >
          <span className="flex-1">
            המנוי שלך משולם עד <b>{cancelNotice}</b> לפי הוראת הקבע שלך - אפשר להמשיך אותו
            בלחיצה 💜
          </span>
          <span className="font-display font-semibold whitespace-nowrap">למנוי שלי ←</span>
        </Link>
      )}
      {cancelNotice && !cancelNoticeLimitedKeva && (
        <Link
          href="/subscription"
          className="flex items-center gap-2.5 bg-tint-warm border border-[#F8D98C] rounded-md p-3 px-4 mb-5 text-[13.5px] text-[#8C5E0E] hover:border-[#E5A93C] transition-colors"
        >
          <span className="flex-1">
            ביטלת את חידוש המנוי - הוא פעיל עד <b>{cancelNotice}</b>. התחרטת? אפשר להפעיל מחדש
            בלחיצה.
          </span>
          {/* Straight to the resume button (the owner, 22/9), not the profile. */}
          <span className="font-display font-semibold whitespace-nowrap">לחידוש המנוי ←</span>
        </Link>
      )}
      {/* The course popup (the owner, 17/11): round like the finals popup, every load, until registration closes. */}
      <ViewerMarker id={profile.id} />
      <PresenceHeartbeat />
      <CoursePromoPopup show={showCoursePromo} />
      {/* The finals-tickets popup (the owner, 27/10): after sign-in, on every load, until the finals. */}
      <HackathonTicketsPopup subscriber={subscriber} />
      {gradesCount === 0 && <GradesNudge />}
      {!subscriber && (
        <Link
          href="/join"
          className="flex items-center gap-2.5 bg-brand-gradient-soft border border-[#DDC9EC] rounded-md p-3 px-4 mb-5 text-[13.5px] text-ink-900 hover:border-brand-purple transition-colors"
        >
          <Sparkles size={17} className="text-brand-pink-deep shrink-0" />
          <span className="flex-1">
            {profile.role === "mentor"
              ? "הבקשה שלך כמנטורית אצל הצוות 👑 ברגע שתאושרי - הכול נפתח מעצמו, בלי תשלום."
              : "את מסתכלת מסביב 👋 עם מנוי נפתחות גם הקלטות הסשנים, הקורסים, כלי ה-AI והשיחות בפורום."}
          </span>
          <span className="font-display font-semibold text-brand-purple whitespace-nowrap">
            {profile.role === "mentor" ? "למצב הבקשה ←" : "למנוי ←"}
          </span>
        </Link>
      )}
      {/* The loading boundary lives HERE, not in a loading.tsx (8/11): a loading.tsx is re-created with every
          sibling segment and replaced the live page the moment she clicked; this boundary already shows
          content, so a navigation keeps the old page live until the new one is ready, and only a cold load
          shows the fallback. */}
      <Suspense fallback={<RouteFallback />}>{children}</Suspense>
      {/* The floating message-to-the-team widget (PM ask) - the reply lands
          back in her chat. */}
      <MemberRequestWidget requests={myRequests} launchNudge={launchNudgeOn} />
      {/* The hired celebration - floating, minimizable, on every screen. */}
      <HiredBanner members={hired} seenIds={hiresSeen} />
    </AppShell>
  );
}
