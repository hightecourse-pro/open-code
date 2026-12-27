import { withPrevSurnames } from "@/lib/prev-surname";
import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { pageAll } from "@/lib/supabase/page-all";
import { Avatar } from "@/components/ui";
import { ANSWER_POINTS, ARENA_ANSWER_POINTS, ASSIGNMENT_POINTS, mentorScores } from "@/lib/mentor-score";
import { createAdminClient } from "@/lib/supabase/admin";
import { inChunks } from "@/lib/chunk";
import { netfreeSafeUrl } from "@/lib/netfree";
import { mentorReasonLabel } from "@/lib/mentor-requests";
import { MentorsList, type MentorRowData } from "./mentor-admin-row";
import { PendingMentorApplications } from "./pending-applications";
import { AppointMentorPicker } from "./appoint-mentor";
import { JobTabs } from "../jobs/[id]/job-tabs";

export const metadata: Metadata = { title: "ניהול מנטוריות" };
export const dynamic = "force-dynamic";

export default async function AdminMentorsPage() {
  const supabase = await createClient();
  // Past declines (mentor_declined_at) - the registry the owner asked for.
  // Errors (pre-migration column) fold to an empty list.
  const declinedPromise = supabase
    .from("profiles")
    .select("id, full_name, avatar_initials, mentor_declined_at")
    .not("mentor_declined_at", "is", null)
    .order("mentor_declined_at", { ascending: false })
    .then((r) => r.data ?? []);

  const [{ data: mentorsRaw }, candidates] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, avatar_initials, specialization, created_at, mentor_available, last_seen_at")
      .eq("role", "mentor")
      .eq("status", "active")
      .order("full_name"),
    // ALL juniors, active AND pending - a paid member whose account is still
    // pending (Esti Affen, 15/9) must be appointable; appointing activates.
    // In pages - the list used to stop at the 1000-row cap, and a member
    // whose name sorts late could not be appointed at all (27/12).
    pageAll((from, to) =>
      supabase
        .from("profiles")
        .select("id, full_name, status")
        .eq("role", "junior")
        .in("status", ["active", "pending"])
        .order("full_name")
        .order("id")
        .range(from, to)
    ),
  ]);

  const mentors = await withPrevSurnames(mentorsRaw);
  const mentorIds = mentors.map((m) => m.id);
  const scores = await mentorScores(mentorIds);

  // Per-mentor accompaniment history + bonus ledger + admin log + CV links.
  const admin = createAdminClient();
  const declined = await withPrevSurnames(await declinedPromise);
  const cvOwnerIds = mentorIds;
  const [{ data: historyRows }, { data: bonusRows }, { data: logRows }, { data: cvDocs }] =
    await Promise.all([
      mentorIds.length
        ? admin
            .from("mentor_requests")
            .select("id, profile_id, assigned_mentor_id, reason, kind, created_at, mentor_accepted_at, status")
            .in("assigned_mentor_id", mentorIds)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
      mentorIds.length
        ? admin
            .from("mentor_bonus_points")
            .select("mentor_id, points, reason, created_at")
            .in("mentor_id", mentorIds)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
      mentorIds.length
        ? admin
            .from("mentor_admin_log")
            .select("mentor_id, action, reason, created_at")
            .in("mentor_id", mentorIds)
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
      cvOwnerIds.length
        ? admin
            .from("cv_documents")
            .select("profile_id, file_path, is_default, created_at")
            .in("profile_id", cvOwnerIds)
            .order("is_default", { ascending: false })
            .order("created_at", { ascending: false })
        : Promise.resolve({ data: [] }),
    ]);

  const memberIds = [...new Set((historyRows ?? []).map((h) => h.profile_id))];
  const { data: memberNames } = memberIds.length
    ? await admin.from("profiles").select("id, full_name").in("id", memberIds)
    : { data: [] as { id: string; full_name: string }[] };
  const memberNameOf = new Map((await withPrevSurnames(memberNames)).map((m) => [m.id, m.full_name]));

  // One CV per owner (default first), resolved to short-lived signed links.
  const cvPathOf = new Map<string, string>();
  for (const d of cvDocs ?? []) {
    if (!cvPathOf.has(d.profile_id)) cvPathOf.set(d.profile_id, d.file_path);
  }
  const cvPaths = [...new Set(cvPathOf.values())];
  const { data: cvSigned } = cvPaths.length
    ? await admin.storage.from("cvs").createSignedUrls(cvPaths, 3600)
    : { data: [] };
  const cvUrlOfPath = new Map((cvSigned ?? []).map((s) => [s.path, netfreeSafeUrl(s.signedUrl)]));
  const cvUrlOf = (pid: string) => {
    const p = cvPathOf.get(pid);
    return p ? (cvUrlOfPath.get(p) ?? null) : null;
  };

  // City on the row (the owner, 10/9: "עיר מגורים למנטורית כמו לשאר") -
  // the select answer resolved to its label.
  const cityOf = new Map<string, string>();
  {
    const { data: cityQ } = await admin
      .from("config_questions")
      .select("id, options")
      .eq("key", "city")
      .maybeSingle();
    if (cityQ && (mentors ?? []).length) {
      const labelOf = new Map(
        (Array.isArray(cityQ.options) ? (cityQ.options as unknown as { value: string; label: string }[]) : []).map(
          (o) => [o.value, o.label]
        )
      );
      const { data: cityAns } = await admin
        .from("profile_answers")
        .select("profile_id, value")
        .eq("question_id", cityQ.id)
        .in("profile_id", (mentors ?? []).map((m) => m.id));
      for (const a of cityAns ?? []) {
        if (typeof a.value === "string" && a.value) cityOf.set(a.profile_id, labelOf.get(a.value) ?? a.value);
      }
    }
  }

  // Criteria for the list filters (the owner, 14/10): what she can help with,
  // techs, AI experience, years, region, languages - from her questionnaire.
  const FILTER_KEYS = ["mentor_contribution", "mentor_tech", "mentor_ai_experience", "mentor_years", "region", "language_skills"];
  const [{ data: filterQs }, { data: techTax }] = await Promise.all([
    admin.from("config_questions").select("id, key, options").in("key", FILTER_KEYS),
    admin.from("config_taxonomies").select("value, label_he").eq("kind", "tech").order("label_he"),
  ]);
  type Opt = { value: string; label: string };
  const optLabel = (key: string) =>
    new Map(
      ((filterQs ?? []).find((q) => q.key === key)?.options as unknown as Opt[] | null ?? []).map((o) => [o.value, o.label])
    );
  const helpLabel = optLabel("mentor_contribution");
  const aiLabel = optLabel("mentor_ai_experience");
  const regionLabel = optLabel("region");
  const techLabel = new Map((techTax ?? []).map((t) => [t.value, t.label_he]));
  const keyOfQ = new Map((filterQs ?? []).map((q) => [q.id, q.key]));
  const answersOf = new Map<string, Map<string, unknown>>();
  if ((mentors ?? []).length && keyOfQ.size) {
    const rowsA = await inChunks<{ profile_id: string; question_id: string; value: unknown }>(
      (mentors ?? []).map((m) => m.id),
      (part) =>
        admin.from("profile_answers").select("profile_id, question_id, value").in("question_id", [...keyOfQ.keys()]).in("profile_id", part)
    );
    for (const a of rowsA) {
      const k = keyOfQ.get(a.question_id);
      if (!k) continue;
      const mine = answersOf.get(a.profile_id) ?? new Map<string, unknown>();
      mine.set(k, a.value);
      answersOf.set(a.profile_id, mine);
    }
  }
  const strList = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" && v ? [v] : [];
  const oneOpt = (v: unknown, labels: Map<string, string>): Opt | null =>
    typeof v === "string" && v ? { value: v, label: labels.get(v) ?? v } : null;

  const rows: MentorRowData[] = (mentors ?? []).map((m) => {
    const ans = answersOf.get(m.id) ?? new Map<string, unknown>();
    const yearsRaw = ans.get("mentor_years");
    const yearsNum = typeof yearsRaw === "number" ? yearsRaw : typeof yearsRaw === "string" ? Number(yearsRaw) : NaN;
    const history = (historyRows ?? [])
      .filter((h) => h.assigned_mentor_id === m.id)
      .map((h) => ({
        id: h.id,
        profileId: h.profile_id,
        memberName: memberNameOf.get(h.profile_id) ?? "חברת קהילה",
        purpose: h.kind === "employment" ? "ליווי בחודשי עבודה ראשונים" : mentorReasonLabel(h.reason),
        assignedAt: h.created_at,
        acceptedAt: h.mentor_accepted_at,
      }));
    const activeLoad = (historyRows ?? []).filter(
      (h) => h.assigned_mentor_id === m.id && h.status === "handled" && h.mentor_accepted_at
    ).length;
    return {
      id: m.id,
      full_name: m.full_name,
      avatar_initials: m.avatar_initials,
      last_seen_at: m.last_seen_at,
      specialization: m.specialization,
      city: cityOf.get(m.id) ?? null,
      created_at: m.created_at,
      mentor_available: m.mentor_available !== false,
      activeLoad,
      cvUrl: cvUrlOf(m.id),
      help: strList(ans.get("mentor_contribution")).map((v) => ({ value: v, label: helpLabel.get(v) ?? v })),
      techs: strList(ans.get("mentor_tech")).map((v) => ({ value: v, label: techLabel.get(v) ?? v })),
      aiExperience: oneOpt(ans.get("mentor_ai_experience"), aiLabel),
      years: Number.isFinite(yearsNum) && yearsNum >= 0 ? yearsNum : null,
      region: oneOpt(ans.get("region"), regionLabel),
      languages: (Array.isArray(ans.get("language_skills")) ? (ans.get("language_skills") as { lang?: unknown }[]) : [])
        .map((l) => (l && typeof l.lang === "string" ? l.lang.trim() : ""))
        .filter(Boolean),
      score: scores.get(m.id) ?? { score: 0, answers: 0, assignments: 0, bonus: 0, arena: 0, helpful: 0 },
      history,
      bonuses: (bonusRows ?? [])
        .filter((b) => b.mentor_id === m.id)
        .map((b) => ({ points: b.points, reason: b.reason, at: b.created_at })),
      log: (logRows ?? [])
        .filter((l) => l.mentor_id === m.id)
        .map((l) => ({ action: l.action, reason: l.reason, at: l.created_at })),
    };
  });

  const catalogue = {
    help: [...helpLabel].map(([value, label]) => ({ value, label })),
    ai: [...aiLabel].map(([value, label]) => ({ value, label })),
    regions: [...regionLabel].map(([value, label]) => ({ value, label })),
    techs: [...new Set(rows.flatMap((r) => r.techs.map((t) => t.value)))]
      .map((v) => ({ value: v, label: techLabel.get(v) ?? v }))
      .sort((a, b) => a.label.localeCompare(b.label, "he")),
    languages: [...new Set(rows.flatMap((r) => r.languages))].sort((a, b) => a.localeCompare(b, "he")),
  };

  // Pending-applications count for the tab label (the section itself loads
  // its own data; the count keeps the menu honest).
  const { count: pendingCount } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role", "mentor")
    .eq("status", "pending");

  // One internal menu instead of section-after-section scrolling (the owner,
  // 15/9: "המסך הזה לא מאורגן טוב… היה צריך תפריט פנימי").
  const tabs = [
    { key: "active", label: "מנטוריות פעילות", count: mentors?.length ?? 0 },
    { key: "applications", label: "בקשות הצטרפות", count: pendingCount ?? 0 },
    { key: "appoint", label: "מינוי מנטורית" },
    ...(declined.length > 0 ? [{ key: "declined", label: "נדחו", count: declined.length }] : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div>
        <span className="font-mono text-xs text-brand-pink-deep">&lt;מנטוריות/&gt;</span>
        <h1 className="font-display text-[28px] font-black text-ink-1000 mt-1">ניהול מנטוריות</h1>
      </div>

      <JobTabs
        tabs={tabs}
        initialTab={(pendingCount ?? 0) > 0 ? "applications" : "active"}
        panels={{
          applications: (
            <PendingMentorApplications
              heading="בקשות הצטרפות כמנטורית"
              sub="אישור שולח לה מייל ופותח לה את הקהילה - בלי מנוי ובלי תשלום."
            />
          ),
          active: (
            <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm">
              <h3 className="font-display text-base font-bold mb-1">מנטוריות פעילות ({mentors?.length ?? 0})</h3>
              <p className="text-[12.5px] text-ink-500 mb-3">
                הניקוד גלוי לכל הקהילה: {ANSWER_POINTS} נק&#39; על תשובה בפורום · {ARENA_ANSWER_POINTS} נק&#39; על תשובה בזירת המנטוריות · {ASSIGNMENT_POINTS} נק&#39; על
                ליווי שאושר · ובונוסים ידניים על תרומה (סשנים, האקתונים…).
              </p>
              {rows.length > 0 ? (
                <MentorsList mentors={rows} catalogue={catalogue} />
              ) : (
                <p className="text-ink-500 text-sm">עדיין אין מנטוריות. מנים בלשונית &quot;מינוי מנטורית&quot;.</p>
              )}
            </div>
          ),
          appoint: (
            <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm">
              <h3 className="font-display text-base font-bold mb-1">מינוי חברה כמנטורית</h3>
              <p className="text-[12.5px] text-ink-500 mb-3">
                חברה שאת רוצה להכתיר בעצמך - בלי שהיא הגישה בקשה. גם חברה שחשבונה עדיין ממתין
                מופיעה כאן; המינוי מאשר ומפעיל אותה.
              </p>
              <AppointMentorPicker
                candidates={(await withPrevSurnames(candidates)).map((c) => ({
                  id: c.id,
                  name: c.full_name,
                  pending: c.status === "pending",
                }))}
              />
            </div>
          ),
          declined: (
            <div className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm">
              <h3 className="font-display text-base font-bold mb-1">נדחו כמנטוריות ({declined.length})</h3>
              <p className="text-[12.5px] text-ink-500 mb-3">
                נשארו בקהילה כמשתתפות רגילות. הודעה אישית נוספת אפשר לשלוח מכרטיס &quot;מייל אישי&quot; בתיק
                החברה.
              </p>
              <div className="flex flex-col">
                {declined.map((d) => (
                  <div key={d.id} className="flex items-center gap-3 py-2 border-b border-ink-100 last:border-b-0">
                    <Avatar size="sm" tone="pink" initials={d.avatar_initials || d.full_name.slice(0, 1)} />
                    <Link
                      href={`/admin/members/${d.id}`} target="_blank" rel="noopener"
                      className="flex-1 font-medium text-ink-900 hover:text-brand-purple hover:underline"
                    >
                      {d.full_name}
                    </Link>
                    <span className="text-[12px] text-ink-500 whitespace-nowrap">
                      נדחתה ב־{d.mentor_declined_at ? new Date(d.mentor_declined_at).toLocaleDateString("he-IL") : "-"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ),
        }}
      />
    </div>
  );
}
