"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProfile, isSubscriber } from "@/lib/auth";
import { htmlToPlainText, settleComposerBody } from "@/lib/rich-text";
import { attachmentIdsFrom, attachmentsFor, linkAttachments } from "@/lib/attachments";
import type { ThreadMessage } from "@/components/patterns/chat-thread";
import { MESSAGE_MAX_CHARS, MESSAGE_MAX_HTML, type SendVerdict } from "@/lib/chat-limits";

/** A page of history - mirrors the newest-first window the chat page opens with. */
const HISTORY_PAGE = 200;

/**
 * The messages BEFORE a point in the thread, oldest page first (the owner,
 * 23/11: "צריך אפשרות לראות בצ'אט את כל ההסטוריה" - the page opens on the
 * newest 200 and a years-long thread had no way back). Her own client reads
 * them: RLS lets her see only conversations she is in, so the select itself
 * is the participation check. `more` says whether anything older remains.
 */
export async function loadOlderMessages(
  conversationId: string,
  before: string
): Promise<{ messages: ThreadMessage[]; more: boolean }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { messages: [], more: false };
  const { data } = await supabase
    .from("messages")
    .select("id, sender_id, body, created_at, reactions, reply_to_id, edited_at")
    .eq("conversation_id", conversationId)
    .lt("created_at", before)
    .order("created_at", { ascending: false })
    .limit(HISTORY_PAGE + 1);
  const rows = data ?? [];
  const page = rows.slice(0, HISTORY_PAGE);
  // Files on these messages - signed URLs minted here, like the page does.
  const att = await attachmentsFor("message", page.map((m) => m.id));
  return {
    messages: page.reverse().map((m) => ({
      id: m.id,
      sender_id: m.sender_id,
      body: m.body,
      created_at: m.created_at,
      reactions: (m.reactions ?? null) as Record<string, string> | null,
      reply_to_id: m.reply_to_id ?? null,
      edited_at: m.edited_at ?? null,
      attachments: att.get(m.id),
    })),
    more: rows.length > HISTORY_PAGE,
  };
}

/** The reaction palette - WhatsApp-style, one emoji per person per message. */
const REACTION_EMOJIS = new Set(["💜", "👍", "😂", "🎉", "🙏", "😮"]);

/**
 * Toggle the caller's emoji reaction on a message (the owner, 1/9). Her own
 * client can only SELECT messages of conversations she is in - that read is
 * the participation check; the write itself runs with the service role
 * because members have no UPDATE policy on messages (by design).
 */
export async function toggleReaction(messageId: string, emoji: string): Promise<void> {
  if (!REACTION_EMOJIS.has(emoji)) return;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;
  const { data: msg } = await supabase
    .from("messages")
    .select("id, reactions")
    .eq("id", messageId)
    .maybeSingle();
  if (!msg) return;
  const current = { ...((msg.reactions ?? {}) as Record<string, string>) };
  if (current[user.id] === emoji) delete current[user.id];
  else current[user.id] = emoji;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  await createAdminClient()
    .from("messages")
    .update({ reactions: current as never })
    .eq("id", messageId);
}

/** Find or create a 1:1 conversation with another member, then open it. */
export async function startConversation(otherId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (otherId === user.id) redirect("/chat");

  // Talking to a mentor is part of the paid membership. Talking to the TEAM
  // never is (the owner, 27/12: ״לצוות אפשר לכתוב תמיד״) - a pending or
  // paused member opens that thread too.
  const me = await getProfile();
  if (!me) redirect("/login");
  const { data: otherProfile } = await supabase.from("profiles").select("role").eq("id", otherId).maybeSingle();
  const toTeam = otherProfile?.role === "admin";
  if (!isSubscriber(me) && !toTeam) redirect("/join?locked=chat");

  // Normalize the pair so (a,b) is stable regardless of who initiates.
  const [a_id, b_id] = [user.id, otherId].sort();

  const { data: existing } = await supabase
    .from("conversations")
    .select("id")
    .eq("a_id", a_id)
    .eq("b_id", b_id)
    .maybeSingle();

  let convId = existing?.id;
  if (!convId) {
    // RLS keeps conversations_insert to active members; the thread with the
    // team goes in with the service role for everyone else - both ids were
    // verified above (hers from the session, the other a real admin).
    const writer = isSubscriber(me) ? supabase : createAdminClient();
    const { data: created } = await writer
      .from("conversations")
      .insert({ a_id, b_id })
      .select("id")
      .single();
    convId = created?.id;
  }

  // A failed insert (RLS, race) must not produce /chat?c=undefined - land on
  // the list instead of an error page.
  if (!convId) redirect("/chat");

  redirect(`/chat?c=${convId}`);
}

/**
 * Returns an explicit verdict: {ok:true} means the row is in the database.
 * The client once inferred delivery only from the revalidated thread coming
 * back in time - on a cold serverless start that raced a 6s timer and branded
 * DELIVERED messages "לא נשלחה" (the owner, 31/8). The verdict ends the guess.
 */
export async function sendMessage(
  conversationId: string,
  formData: FormData
): Promise<SendVerdict> {
  // The composer sends editor HTML; older clients (and tests) may still send
  // plain text. HTML passes the same sanitizing allowlist job descriptions
  // use, and every limit is measured on the words, not the markup.
  const raw = String(formData.get("body") ?? "").trim();
  // A TAGLESS editor body can still carry entities ("&nbsp;") - store it
  // decoded so the plain path never shows entity codes in a bubble.
  const settled = settleComposerBody(raw);
  const body = settled.body;
  const plain = settled.rich ? htmlToPlainText(body) : body;
  const attachIds = attachmentIdsFrom(formData);
  // Named reasons (16.12): a too-long message used to come back as a bare
  // ״לא נשלחה״ and fail the same way on every retry - the composer now counts
  // and the banner says why.
  if (!plain.trim() && attachIds.length === 0) return { ok: false, reason: "empty" };
  if (plain.length > MESSAGE_MAX_CHARS || body.length > MESSAGE_MAX_HTML) return { ok: false, reason: "too_long" };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Members write to each other. The gates are membership (free members read
  // their history but don't send) and that the other side is still here.
  const { data: conv } = await supabase
    .from("conversations")
    .select("a_id, b_id")
    .eq("id", conversationId)
    .maybeSingle();
  if (!conv) return { ok: false, reason: "not_allowed" };
  const otherId = conv.a_id === user.id ? conv.b_id : conv.a_id;
  const [{ data: me }, otherRes] = await Promise.all([
    supabase.from("profiles").select("role, status, first_name, full_name").eq("id", user.id).single(),
    supabase.from("profiles").select("role, status, digest_frequency").eq("id", otherId).single(),
  ]);
  // digest_frequency arrived in a later migration. If it isn't in the database
  // yet the whole select fails, the recipient reads as "not active" and members
  // stop being able to write to each other - a mail preference must never cost
  // us the chat. Fall back to the columns that were always there.
  const otherFallback = otherRes.error
    ? (await supabase.from("profiles").select("role, status").eq("id", otherId).single()).data
    : null;
  const other = otherRes.data ?? (otherFallback && { ...otherFallback, digest_frequency: "daily" });
  if (!me || !other) return { ok: false, reason: "not_allowed" };
  // The team writes to anyone, always, and anyone writes to the team, always
  // (the owner, 27/12) - whatever her status, a paused member included (RLS
  // lets a message through when the other side is an admin). Between
  // members: she must be a מנויה and the other side still here.
  const writingToTeam = other.role === "admin";
  const teamThread = me.role === "admin" || writingToTeam;
  if (!teamThread) {
    if (other.status !== "active" && other.status !== "pending") return { ok: false, reason: "not_allowed" };
    if (me.status !== "active") return { ok: false, reason: "not_allowed" };
  }
  // Who may be WRITTEN to (the owner, 1/9): a member writes only to מנויות
  // (real payers - pending included), approved mentors, and the team. The
  // directory view is the single source of that truth (masked role +
  // is_subscriber).
  if (!teamThread) {
    const { data: dir } = await supabase
      .from("members_directory")
      .select("role, is_subscriber")
      .eq("id", otherId)
      .maybeSingle();
    if (!dir || !(dir.role === "admin" || dir.role === "mentor" || dir.is_subscriber))
      return { ok: false, reason: "not_allowed" };
  }

  // Quoting (the owner, 1/9): a reply carries the quoted message's id - only
  // if that message really lives in THIS conversation (her client can only
  // read it if she's a participant, so the select is the check).
  let replyToId: string | null = null;
  const replyTo = String(formData.get("reply_to") ?? "").trim();
  if (replyTo) {
    const { data: quoted } = await supabase
      .from("messages")
      .select("id, conversation_id")
      .eq("id", replyTo)
      .maybeSingle();
    if (quoted?.conversation_id === conversationId) replyToId = quoted.id;
  }

  const { data: sent } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: user.id,
      body,
      reply_to_id: replyToId,
    })
    .select("id")
    .single();
  if (!sent) return { ok: false, reason: "failed" };
  await linkAttachments(user.id, "message", sent.id, attachIds);
  // Service role: conversations has no RLS UPDATE policy, so the ordering
  // timestamp silently never moved. The sender was already validated above.
  await createAdminClient()
    .from("conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", conversationId);

  // NO immediate email (the owner, 1/9): the "מישהי כתבה לך" mail goes out
  // from the 10-minute cron ONLY for messages that are ≥5 minutes old, still
  // unread, and unanswered - an answered-in-time chat never emails at all.
  // (See drainChatEmailGrace in the session-reminders cron route.)

  revalidatePath("/chat");
  return { ok: true };
}

/** How long a sent message stays editable - WhatsApp's convention. */
const EDIT_WINDOW_MS = 15 * 60 * 1000;

/**
 * Rewrite the caller's OWN message (the owner, 1/9: "אפשרות לערוך בצ'אט") -
 * within 15 minutes of sending. Same sanitation as sendMessage; edited_at
 * marks the bubble. Members have no UPDATE policy on messages, so the write
 * runs with the service role after the sender+window checks.
 */
export async function editMessage(messageId: string, formData: FormData): Promise<void> {
  const raw = String(formData.get("body") ?? "").trim();
  const settled = settleComposerBody(raw);
  const body = settled.body;
  const plain = settled.rich ? htmlToPlainText(body) : body;
  if (!plain.trim() || plain.length > MESSAGE_MAX_CHARS || body.length > MESSAGE_MAX_HTML) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // Her client can only read messages of her own conversations - and only
  // her OWN message may change.
  const { data: msg } = await supabase
    .from("messages")
    .select("id, sender_id, created_at")
    .eq("id", messageId)
    .maybeSingle();
  if (!msg || msg.sender_id !== user.id) return;
  if (Date.now() - new Date(msg.created_at).getTime() > EDIT_WINDOW_MS) return;

  await createAdminClient()
    .from("messages")
    .update({ body, edited_at: new Date().toISOString() })
    .eq("id", messageId);
  revalidatePath("/chat");
}

export interface ChatMemberHit {
  id: string;
  full_name: string;
  specialization: string | null;
  avatar_initials: string | null;
}

/**
 * The new-chat picker's search - a bounded server lookup instead of shipping
 * the whole community directory into the client (it grows with every member).
 */
export async function searchChatMembers(q: string): Promise<ChatMemberHit[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];
  const needle = q.trim().slice(0, 60);
  // The directory view is the searchable population (hidden/paused/rejected
  // never appear). A regular member gets only who she may WRITE to - מנויות,
  // approved mentors and the team; an admin reaches everyone listed.
  const { data: meRow } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (meRow?.role === "admin") {
    // The team reaches everyone still around - a paused member included (the
    // owner, 27/12); the directory view would hide her.
    let teamQuery = createAdminClient()
      .from("profiles")
      .select("id, full_name, specialization, avatar_initials")
      .neq("id", user.id)
      .in("status", ["active", "pending", "paused"])
      .order("full_name", { ascending: true })
      .limit(8);
    if (needle) {
      teamQuery = teamQuery.or(`full_name.ilike.%${needle}%,specialization.ilike.%${needle}%`);
    }
    const { data } = await teamQuery;
    return (data ?? []).map(({ id, full_name, specialization, avatar_initials }) => ({
      id, full_name, specialization, avatar_initials,
    }));
  }
  let query = supabase
    .from("members_directory")
    .select("id, full_name, specialization, avatar_initials, role, is_subscriber")
    .neq("id", user.id)
    .order("full_name", { ascending: true })
    .limit(24);
  if (needle) {
    query = query.or(`full_name.ilike.%${needle}%,specialization.ilike.%${needle}%`);
  }
  const { data } = await query;
  const rows = (data ?? []).filter((m) => m.role === "admin" || m.role === "mentor" || m.is_subscriber);
  return rows.slice(0, 8).map(({ id, full_name, specialization, avatar_initials }) => ({
    id, full_name, specialization, avatar_initials,
  }));
}

/**
 * ⭐ ״לחזור אליה״ (the owner, 30/10): an admin flags one of her own threads to
 * come back to it, or clears the flag. Admins only - the RPC checks the role
 * and the participation again on the database side.
 */
export async function setChatStar(conversationId: string, starred: boolean): Promise<void> {
  const me = await getProfile();
  if (!me || me.role !== "admin") return;
  if (!/^[0-9a-f-]{36}$/.test(conversationId)) return;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_chat_star", { p_conversation: conversationId, p_starred: starred });
  if (error) throw new Error("הסימון לא נשמר - נסי שוב");
  revalidatePath("/chat");
}
