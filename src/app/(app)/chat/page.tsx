import type { Metadata } from "next";
import Link from "next/link";
import { SquareArrowOutUpRight } from "lucide-react";
import { attachmentsFor } from "@/lib/attachments";
import { decodeHtmlEntities, isRichHtml } from "@/lib/rich-text-lite";
import { htmlToPlainText } from "@/lib/rich-text";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSubscriber, requireProfile } from "@/lib/auth";
import { Avatar } from "@/components/ui";
import { ChatSearch } from "@/components/patterns/chat-search";
import { ChatThread } from "@/components/patterns/chat-thread";
import { NewChatButton } from "@/components/patterns/new-chat-button";
import { cn, timeAgo } from "@/lib/utils";
import type { UserRole } from "@/types/database";
import { AutoRefresh } from "@/components/patterns/auto-refresh";
import { PresenceAvatar, PresenceText } from "@/components/patterns/presence-dot";
import { ChatStar } from "@/components/patterns/chat-star";
import { editMessage, loadOlderMessages, sendMessage, setChatStar, startConversation, toggleReaction } from "./actions";

export const metadata: Metadata = { title: "צ'אטים" };

/** How we name the woman on the other side, under her name in the header. */
function roleWord(role: UserRole): string {
  if (role === "mentor") return "מנטורית בקהילה";
  if (role === "admin") return "מהצוות שלנו";
  return "חברת קהילה";
}

/** One line of the last thing said in a thread - words only, shortened. */
function previewText(body: string, mine: boolean): string {
  // New messages are editor HTML; the preview wants only the words. Tagless
  // bodies can still carry entities (&nbsp;) - decode those too.
  const words = isRichHtml(body) ? htmlToPlainText(body) : decodeHtmlEntities(body);
  const flat = words.replace(/\s+/g, " ").trim();
  return `${mine ? "את: " : ""}${flat || "📎 קובץ מצורף"}`;
}

export default async function ChatPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; with?: string; filter?: string }>;
}) {
  const me = await requireProfile();
  const { c: activeId, with: withId, filter } = await searchParams;
  const onlyUnread = filter === "unread";
  // ⭐ ״לחזור אליה״ (the owner, 30/10): admins star a thread to come back to and
  // can list only the starred ones. A member never sees a star.
  const isAdmin = me.role === "admin";
  const onlyStarred = isAdmin && filter === "starred";
  // ?with={profileId}: a deep link that opens (or starts) the 1:1 with that
  // member - lets other screens link INTO a conversation with a plain <a>
  // (e.g. "שאלה על המשרה?" on the apply page, opened in a new tab so her
  // half-filled form survives). startConversation redirects to ?c=….
  if (withId && /^[0-9a-f-]{36}$/.test(withId) && withId !== me.id) {
    await startConversation(withId);
  }
  const supabase = await createClient();

  const { data: conversations } = await supabase
    .from("conversations")
    .select("id, a_id, b_id, last_message_at, created_at, starred_at")
    .order("last_message_at", { ascending: false });

  const active = (conversations ?? []).find((c) => c.id === activeId) ?? null;
  const otherIds = [...new Set((conversations ?? []).map((c) => (c.a_id === me.id ? c.b_id : c.a_id)))];
  const conversationIds = (conversations ?? []).map((c) => c.id);

  // Everything that only needs the conversation list runs as ONE parallel
  // wave - this used to be 5 sequential round trips before first paint.
  //
  // The mark-read UPDATE used to ride in this wave; it now runs right after
  // it (one short write), so the unread query below is a reliable "was it
  // unread when she opened it" signal.
  const [
    { data: others },
    { data: assignments },
    { data: newestMessages },
    ,
    { data: recentMessages },
    { data: unreadRows },
    { count: activeCount },
  ] = await Promise.all([
    // Resolve the "other" participant for each conversation.
    otherIds.length
      ? supabase
          .from("profiles")
          .select("id, full_name, avatar_initials, role, status, specialization, member_tier, last_seen_at")
          .in("id", otherIds)
      : Promise.resolve({ data: [] }),
    // Which of these women is the mentor an admin actually matched her with -
    // otherwise her mentor looks like any other thread in the list. kind='general'
    // only: an employment accompaniment is a placement companion, not the mentor
    // this crown and the interview hint below are talking about.
    supabase
      .from("mentor_requests")
      .select("assigned_mentor_id")
      .eq("profile_id", me.id)
      .eq("kind", "general")
      .not("assigned_mentor_id", "is", null),
    // The newest 200 only - a years-long thread must not decide how long the
    // page blocks. Fetched newest-first so the LIMIT keeps the right end,
    // reversed back to chronological below.
    active
      ? supabase
          .from("messages")
          .select("id, sender_id, body, created_at, reactions, reply_to_id, edited_at")
          .eq("conversation_id", active.id)
          .order("created_at", { ascending: false })
          .limit(200)
      : Promise.resolve({ data: [] }),
    // (the mark-read write runs right AFTER this wave - see below)
    Promise.resolve(null),
    // The list needs to say what happened, not just when: the TRUE last
    // message of every thread (one row per conversation, DISTINCT ON in the
    // database) - a preview per row and an exact "waiting for me" (22/10: a
    // window of the newest 150 messages missed most of a team member's ~190
    // threads and made the count unfindable).
    conversationIds.length
      ? supabase.rpc("conversation_last_messages", { p_ids: conversationIds })
      : Promise.resolve({ data: [] }),
    conversationIds.length
      ? supabase
          .from("messages")
          .select("conversation_id")
          .in("conversation_id", conversationIds)
          .neq("sender_id", me.id)
          .is("read_at", null)
      : Promise.resolve({ data: [] }),
    // How much history the 200-window hides - the thread offers it on demand
    // (the owner, 23/11: "צריך אפשרות לראות בצ'אט את כל ההסטוריה").
    active
      ? supabase.from("messages").select("id", { count: "exact", head: true }).eq("conversation_id", active.id)
      : Promise.resolve({ count: 0 }),
  ]);

  // Mark the opened thread read AFTER the reads above, not inside the wave:
  // the reads then still see it unread, which is exactly what tells the page
  // to refresh once so the sidebar badge drops (the owner, 22/10: "ברגע שאני
  // פותחת צ'אט הסימון שלא נקראה צריך לרדת"). Service role, because RLS does not
  // let a recipient update a sender's rows - safe here since `active` came
  // from the member's own conversation list. read_at also drives the mentor
  // "first new message" email and the digest's unread count.
  if (active) {
    await createAdminClient()
      .from("messages")
      .update({ read_at: new Date().toISOString() })
      .eq("conversation_id", active.id)
      .neq("sender_id", me.id)
      .is("read_at", null);
  }

  const otherMap = new Map((others ?? []).map((o) => [o.id, o]));
  // An unapproved mentor carries no mentor indication (the owner, 1/9) - she
  // reads as a regular member everywhere until the team approves her.
  for (const o of otherMap.values()) {
    if (o.role === "mentor" && o.status !== "active") o.role = "junior";
  }
  const myMentorIds = new Set(
    (assignments ?? []).map((a) => a.assigned_mentor_id).filter((id): id is string => !!id)
  );
  const activeOther = active ? otherMap.get(active.a_id === me.id ? active.b_id : active.a_id) : null;

  // Who may be WRITTEN to (the owner, 1/9): the team writes to anyone still
  // here; a member writes only to מנויות (real payers - pending included),
  // approved mentors and the team. The directory view carries that truth.
  const subscriber = isSubscriber(me);
  const activeOtherId = activeOther?.id ?? null;
  // מנויה indication for the admin viewer only (the owner, 2/9) - a real paid
  // member: junior + active + paid tier. Members never see each other's tier.
  const isPaidMember = (o?: { role: string; status: string; member_tier?: string | null }) =>
    me.role === "admin" && !!o && o.role === "junior" && o.status === "active" && o.member_tier === "paid";
  let otherWritable = false;
  if (activeOtherId) {
    if (me.role === "admin" || activeOther?.role === "admin") {
      // The team writes to anyone, always, and anyone writes to the team,
      // always (the owner, 27/12) - a thank-you from a member the day after
      // her subscription ended gets its answer in the thread.
      otherWritable = true;
    } else {
      const { data: dir } = await supabase
        .from("members_directory")
        .select("role, is_subscriber")
        .eq("id", activeOtherId)
        .maybeSingle();
      otherWritable = !!dir && (dir.role === "admin" || dir.role === "mentor" || dir.is_subscriber);
    }
  }
  // True when the thread is locked because SHE isn't a subscriber - the one
  // case that gets a clear explanation (the owner: "הודעה ברורה").
  const otherNotSubscribed =
    !!activeOther &&
    !otherWritable &&
    me.role !== "admin" &&
    (activeOther.status === "active" || activeOther.status === "pending");
  // Writing to the TEAM is never behind a paywall - a member must be able to
  // answer the team's personal note even before she subscribes.
  const canSend = (subscriber || activeOther?.role === "admin") && otherWritable;

  // Chronological again for display (fetched newest-first for the LIMIT).
  const messages = [...(newestMessages ?? [])].reverse();
  const olderCount = Math.max(0, (activeCount ?? 0) - messages.length);

  // One row per conversation from the rpc - the preview under each name.
  const lastMessage = new Map<string, { body: string; mine: boolean }>();
  for (const m of recentMessages ?? []) {
    if (!lastMessage.has(m.conversation_id)) {
      lastMessage.set(m.conversation_id, { body: m.body, mine: m.sender_id === me.id });
    }
  }
  const unreadCount = new Map<string, number>();
  for (const m of unreadRows ?? []) {
    unreadCount.set(m.conversation_id, (unreadCount.get(m.conversation_id) ?? 0) + 1);
  }
  // The thread she just opened was marked read in this same wave (the update
  // above runs concurrently with the unread query) - it must not keep its dot
  // for one render (the owner, 22/10: "ברגע שאני פותחת צ'אט הסימון צריך לרדת").
  const openedUnread = active ? (unreadCount.get(active.id) ?? 0) : 0;
  if (active) unreadCount.delete(active.id);

  // A conversation nobody wrote in yet is clutter, not a chat (the owner,
  // 31/8: "למה יש צ'אטים שהם ריקים?") - the row is created the moment a
  // member picks someone, so an abandoned pick leaves an empty thread behind.
  // Hide those from the list. "Has traffic" without querying every message:
  // a preview in the recent window, an unread message, or last_message_at
  // that moved away from created_at (sendMessage bumps it). The one she just
  // opened stays visible so she can write the first message.
  const listedConversations = (conversations ?? []).filter((c) => {
    if (c.id === activeId) return true;
    if (lastMessage.has(c.id)) return true;
    if ((unreadCount.get(c.id) ?? 0) > 0) return true;
    return (
      new Date(c.last_message_at).getTime() - new Date(c.created_at).getTime() > 1500
    );
  });
  // "Not answered" = not opened yet, like any chat (the owner, 23/10: "כמו
  // בכל צ'אט רגיל כשנכנסים זה הופך לנקרא ולא נשאר ממתין למענה"). A thread with
  // unread messages counts; opening it clears it, reply or not.
  const isUnread = (id: string) => (unreadCount.get(id) ?? 0) > 0;
  const unreadConvCount = listedConversations.filter((c) => isUnread(c.id)).length;
  const allCount = listedConversations.length;
  const isStarred = (c: { starred_at: string | null }) => isAdmin && !!c.starred_at;
  const starredCount = listedConversations.filter(isStarred).length;
  // "?filter=unread": only the threads she has not opened yet; "?filter=starred"
  // (admins): only the starred ones. The open one stays visible either way.
  const shownConversations = onlyStarred
    ? listedConversations.filter((c) => c.id === activeId || isStarred(c))
    : onlyUnread
      ? listedConversations.filter((c) => c.id === activeId || isUnread(c.id))
      : listedConversations;
  const filterOn = onlyUnread || onlyStarred;

  const activeIsMyMentor = !!activeOther && myMentorIds.has(activeOther.id);
  const activeSubtitle = activeOther
    ? [roleWord(activeOther.role), activeOther.specialization].filter(Boolean).join(" · ")
    : "";

  // Files hanging on the visible messages - signed URLs minted here, so the
  // client never holds a permanent address.
  const messageAtt = await attachmentsFor("message", (messages ?? []).map((m) => m.id));
  const messagesWithFiles = (messages ?? []).map((m) => ({
    ...m,
    reactions: (m as { reactions?: Record<string, string> | null }).reactions ?? null,
    reply_to_id: (m as { reply_to_id?: string | null }).reply_to_id ?? null,
    edited_at: (m as { edited_at?: string | null }).edited_at ?? null,
    attachments: messageAtt.get(m.id),
  }));

  return (
    <div className="flex flex-col gap-5">
      {/* A conversation, not a page: her side is optimistic already; the other
          side arrives on its own now. Also clears the unread badge shortly
          after a thread is opened (the refresh re-renders the layout count). */}
      <AutoRefresh seconds={40} />
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h1 className="font-display text-[28px] font-black text-ink-1000">צ&apos;אטים</h1>
        {subscriber && <NewChatButton />}
      </div>

      {/* A free member with no conversations used to see a bare empty page -
          the upgrade offer must exist here like everywhere gated (the owner,
          2026-08-30: "הצעה לשדרוג בכל מקום בו אין הרשאה"). */}
      {!subscriber && (
        <Link
          href="/join"
          className="flex items-center gap-2.5 bg-tint-purple border border-[#DDC9EC] rounded-md p-3.5 px-4 text-[13.5px] text-ink-700 hover:border-brand-purple transition-colors"
        >
          <span className="flex-1">
            {me.role === "mentor"
              ? "ההתכתבות תיפתח ברגע שהצוות יאשר את הבקשה שלך כמנטורית - בלי תשלום 💜"
              : "ההתכתבות עם חברות ומנטוריות נפתחת עם מנוי - ההיסטוריה שלך נשמרת ומחכה לך 💜"}
          </span>
          <span className="font-semibold text-brand-purple whitespace-nowrap">
            {me.role === "mentor" ? "למצב הבקשה ←" : "לשדרוג ←"}
          </span>
        </Link>
      )}

      {/* Bounded to the viewport so the thread scrolls inside its own pane and
          the composer stays on screen - the page itself never scrolls to chat.
          On mobile the panes stack: the list keeps its natural height (capped),
          the thread takes whatever is left. The constants are the measured
          space above the grid (page padding + title) plus the bottom padding;
          a free member also has the join banner overhead, taller where it
          wraps on a narrow screen. */}
      <div
        className={cn(
          "grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)] md:grid-cols-[260px_1fr] gap-4 min-h-[420px]",
          subscriber
            ? "h-[calc(100dvh-120px)]"
            : "h-[calc(100dvh-228px)] md:h-[calc(100dvh-186px)]"
        )}
      >
        {/* conversation list */}
        <div className="bg-white border border-ink-200 rounded-[18px] p-2 shadow-sm min-h-0 max-h-[35dvh] md:max-h-none overflow-y-auto">
          {/* how many people, how many not opened yet (the owner, 21/10 + 23/10); sticky, and a filter (22/10) */}
          {allCount > 0 && (
            <div className="sticky top-0 z-10 -mx-2 -mt-2 px-4 pt-2.5 pb-2 bg-white border-b border-ink-100 text-[12px] text-ink-500 flex items-center gap-1.5 flex-wrap" data-testid="chat-counts">
              <span>
                <b className="text-ink-900">{allCount}</b> {allCount === 1 ? "שיחה" : "שיחות"}
              </span>
              <span className="text-ink-300">·</span>
              {unreadConvCount > 0 ? (
                <span className="font-bold text-brand-pink-deep" data-testid="chat-unread-count">
                  {unreadConvCount} {unreadConvCount === 1 ? "שלא נקראה" : "שלא נקראו"}
                </span>
              ) : (
                <span data-testid="chat-unread-count">הכול נקרא 💜</span>
              )}
              {isAdmin && starredCount > 0 && (
                <>
                  <span className="text-ink-300">·</span>
                  <span className="font-bold text-[#B98700]" data-testid="chat-star-count">
                    ⭐ {starredCount} {starredCount === 1 ? "לחזור אליה" : "לחזור אליהן"}
                  </span>
                </>
              )}
              {/* the filters are visible buttons, not links hiding in the text (the owner, 22/10) */}
              <span className="ms-auto flex items-center gap-1">
                {filterOn ? (
                  <Link
                    href={activeId ? `/chat?c=${activeId}` : "/chat"}
                    className="text-[11px] font-bold border border-ink-200 text-ink-600 hover:border-brand-purple hover:text-brand-purple rounded-full px-2 py-0.5 whitespace-nowrap"
                    data-testid="chat-filter-all"
                  >
                    לכל השיחות
                  </Link>
                ) : (
                  <>
                    {unreadConvCount > 0 && (
                      <Link
                        href={`/chat?filter=unread${activeId ? `&c=${activeId}` : ""}`}
                        className="text-[11px] font-bold bg-brand-pink-deep text-white hover:bg-brand-purple rounded-full px-2 py-0.5 whitespace-nowrap"
                        title="להציג רק את השיחות שעוד לא פתחת"
                        data-testid="chat-filter-unread"
                      >
                        רק שלא נקראו
                      </Link>
                    )}
                    {isAdmin && starredCount > 0 && (
                      <Link
                        href={`/chat?filter=starred${activeId ? `&c=${activeId}` : ""}`}
                        className="text-[11px] font-bold bg-[#FFF2C2] text-[#8A6400] border border-[#F0D27A] hover:bg-[#FFE89A] rounded-full px-2 py-0.5 whitespace-nowrap"
                        title="להציג רק את השיחות שסימנת בכוכב"
                        data-testid="chat-filter-starred"
                      >
                        ⭐ רק לחזור אליהן
                      </Link>
                    )}
                  </>
                )}
              </span>
            </div>
          )}
          {shownConversations.length > 3 && (
            <ChatSearch
              items={shownConversations.map((c) => ({
                id: c.id,
                name: otherMap.get(c.a_id === me.id ? c.b_id : c.a_id)?.full_name ?? "חברה",
              }))}
            />
          )}
          {shownConversations.length > 0 ? (
            shownConversations.map((c) => {
              const other = otherMap.get(c.a_id === me.id ? c.b_id : c.a_id);
              const preview = lastMessage.get(c.id);
              const unread = unreadCount.get(c.id) ?? 0;
              return (
                <div key={c.id} className="relative">
                {/* admins: ⭐ ״לחזור אליה״ - a sibling of the row link, never nested in it (30/10) */}
                {isAdmin && (
                  <ChatStar
                    conversationId={c.id}
                    starred={!!c.starred_at}
                    action={setChatStar}
                    className="absolute bottom-1 end-7 z-10"
                  />
                )}
                {/* admins: her file, one click away - a sibling of the row link, never nested in it */}
                {me.role === "admin" && other && (
                  <Link
                    href={`/admin/members/${other.id}`}
                    target="_blank"
                    rel="noopener"
                    title="לתיק החברה (טאב חדש)"
                    aria-label={`לתיק של ${other.full_name}`}
                    className="absolute bottom-2 end-2 z-10 text-ink-400 hover:text-brand-purple"
                    data-testid="chat-list-member-link"
                  >
                    <SquareArrowOutUpRight size={13} />
                  </Link>
                )}
                <Link
                  href={`/chat?c=${c.id}`}
                  className={cn(
                    "flex items-center gap-2.5 p-2.5 rounded-md transition-colors border",
                    // room at the end of the preview line for the star + the file icon
                    isAdmin && "pe-14",
                    c.id === activeId
                      ? "bg-tint-pink border-brand-pink"
                      : "border-transparent hover:bg-ink-100"
                  )}
                  data-starred={isStarred(c) ? "1" : "0"}
                >
                  <PresenceAvatar lastSeen={other?.last_seen_at} role={other?.role}>
                    <Avatar
                      size="sm"
                      tone={other?.role === "mentor" ? "gold" : "pink"}
                      crown={other?.role === "mentor"}
                      initials={other?.avatar_initials || other?.full_name?.slice(0, 1) || "ק"}
                    />
                  </PresenceAvatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="font-medium text-sm text-ink-900 truncate">
                        {other?.full_name ?? "חברה"}
                      </span>
                      {other && myMentorIds.has(other.id) && <span className="text-[10px]">👑</span>}
                      {isPaidMember(other) && (
                        <span className="text-[9.5px] font-bold bg-tint-pink text-brand-pink-deep px-1.5 py-px rounded-full shrink-0">
                          מנויה
                        </span>
                      )}
                      <span className="ms-auto text-[10.5px] text-ink-400 shrink-0">
                        {timeAgo(c.last_message_at)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "text-[11.5px] truncate flex-1",
                          unread > 0 ? "text-ink-900 font-medium" : "text-ink-500"
                        )}
                      >
                        {/* Outside the 150-message window we simply don't know
                            what was said last - the timestamp above already
                            tells the truth, and claiming nothing was written
                            would be a lie about a full thread. */}
                        {preview ? previewText(preview.body, preview.mine) : " "}
                      </span>
                      {unread > 0 && (
                        <span
                          aria-label={unread === 1 ? "הודעה אחת שלא נקראה" : `${unread} הודעות שלא נקראו`}
                          className="w-2 h-2 rounded-full bg-brand-pink-deep shrink-0"
                        />
                      )}
                    </div>
                  </div>
                </Link>
                </div>
              );
            })
          ) : (
            <p className="text-sm text-ink-500 p-4 text-center leading-relaxed">
              אין עדיין שיחות - אפשר להתחיל אחת מ
              <Link href="/mentor" className="font-semibold text-brand-purple hover:underline">
                עמוד המנטוריות
              </Link>{" "}
              או מ
              <Link href="/members" className="font-semibold text-brand-purple hover:underline">
                המשתתפות שלנו
              </Link>{" "}
              💬
            </p>
          )}
        </div>

        {/* thread */}
        <div className="bg-white border border-ink-200 rounded-[18px] shadow-sm flex flex-col min-h-0 overflow-hidden">
          {active && activeOther ? (
            <>
              <div className="flex items-center gap-2.5 p-3.5 border-b border-ink-100">
                <PresenceAvatar lastSeen={activeOther.last_seen_at} role={activeOther.role}>
                  <Avatar
                    size="sm"
                    tone={activeOther.role === "mentor" ? "gold" : "pink"}
                    crown={activeOther.role === "mentor"}
                    initials={activeOther.avatar_initials || activeOther.full_name.slice(0, 1)}
                  />
                </PresenceAvatar>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {me.role === "admin" ? (
                      <Link
                        href={`/admin/members/${activeOther.id}`}
                        target="_blank"
                        rel="noopener"
                        title="לתיק החברה (טאב חדש)"
                        className="font-display font-bold text-ink-1000 hover:text-brand-purple hover:underline"
                        data-testid="chat-member-link"
                      >
                        {activeOther.full_name}
                      </Link>
                    ) : (
                      <span className="font-display font-bold text-ink-1000">{activeOther.full_name}</span>
                    )}
                    {activeIsMyMentor ? (
                      <span className="text-[10.5px] font-bold bg-tint-warm text-[#8C5E0E] px-2 py-0.5 rounded-full">
                        👑 המנטורית שלך
                      </span>
                    ) : (
                      activeOther.role === "mentor" && (
                        <span className="text-[10.5px] font-bold bg-tint-warm text-[#8C5E0E] px-2 py-0.5 rounded-full">
                          👑 מנטורית
                        </span>
                      )
                    )}
                    {isPaidMember(activeOther) && (
                      <span className="text-[10.5px] font-bold bg-tint-pink text-brand-pink-deep px-2 py-0.5 rounded-full">
                        מנויה 💜
                      </span>
                    )}
                    {/* The team sees where she stands - a paused member's
                        thread stays open to the team (27/12). */}
                    {isAdmin && activeOther.status === "paused" && (
                      <span className="text-[10.5px] font-bold bg-ink-100 text-ink-700 px-2 py-0.5 rounded-full">
                        מושהית
                      </span>
                    )}
                    {/* ⭐ the same star, on the open thread too (admins, 30/10) */}
                    {isAdmin && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-ink-500" data-testid="chat-star-header">
                        <ChatStar conversationId={active.id} starred={!!active.starred_at} action={setChatStar} size={17} />
                        {active.starred_at ? "לחזור אליה" : ""}
                      </span>
                    )}
                  </div>
                  <div className="text-[12.5px] text-ink-500 truncate">
                    {activeSubtitle}
                    {activeOther.role !== "admin" && (
                      <>
                        {" "}
                        <span className="text-ink-300">·</span> <PresenceText lastSeen={activeOther.last_seen_at} role={activeOther.role} />
                      </>
                    )}
                  </div>
                </div>
              </div>

              <ChatThread
                key={active.id}
                refreshOnMount={openedUnread > 0}
                messages={messagesWithFiles}
                olderCount={olderCount}
                loadOlder={loadOlderMessages.bind(null, active.id)}
                reactAction={canSend ? toggleReaction : undefined}
                editAction={canSend ? editMessage : undefined}
                meId={me.id}
                otherName={activeOther?.full_name ?? undefined}
                action={canSend ? sendMessage.bind(null, active.id) : undefined}
                hint={
                  activeIsMyMentor
                    ? "כאן אפשר לשאול על ראיונות, על החודשים הראשונים בעבודה או פשוט להתייעץ 💜"
                    : undefined
                }
                footer={
                  !subscriber ? (
                    <Link
                      href="/join"
                      className="p-3.5 border-t border-ink-100 text-[13px] text-ink-700 text-center bg-tint-purple hover:text-brand-purple transition-colors"
                    >
                      {me.role === "mentor"
                        ? "ההתכתבות תיפתח עם אישור הבקשה שלך כמנטורית 💜"
                        : "ההתכתבות נפתחת עם מנוי - ההיסטוריה שלך נשמרת ומחכה לך 💜"}
                    </Link>
                  ) : otherNotSubscribed ? (
                    // A clear reason (the owner, 1/9): chat is a subscriber
                    // benefit, so a thread with a member who isn't a מנויה
                    // waits until she joins.
                    <div className="p-3.5 border-t border-ink-100 text-[13px] text-ink-500 text-center bg-ink-50">
                      התכתבות אפשרית רק עם מנויות הקהילה - היא עדיין לא מנויה, וברגע שתצטרף השיחה
                      תיפתח 💜
                    </div>
                  ) : (
                    // Deliberately vague for anyone who LEFT (paused/rejected):
                    // why she can't write here is nobody else's business.
                    <div className="p-3.5 border-t border-ink-100 text-[13px] text-ink-500 text-center bg-ink-50">
                      אי אפשר לשלוח הודעות חדשות בשיחה הזו כרגע - היא נשמרת כאן במלואה 💜
                    </div>
                  )
                }
              />
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-ink-500 text-sm">
              בחרי שיחה כדי להתחיל
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
