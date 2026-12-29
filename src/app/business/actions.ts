"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { raiseAlert } from "@/lib/alerts";
import { sendResendEmail } from "@/lib/email/resend";
import { businessLeadConfirmationEmail, businessLeadNotifyEmail } from "@/lib/email/templates";
import { getSiteUrl } from "@/lib/site";
import {
  CHALLENGE_OPTIONS,
  DIRECTIONS,
  EMAIL_RE,
  PHONE_DIGITS_RE,
  TEAM_SIZES,
  TOOL_OPTIONS,
  partnerSlugOf,
  validateBusinessLead,
  type BusinessLeadInput,
} from "@/lib/business-leads";

export type SubmitBusinessLeadResult = { ok: true } | { ok: false; error: string };

const clean = (s: unknown, max: number) => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const keysOf = (raw: unknown, allowed: readonly { key: string }[]) => {
  const ok = new Set(allowed.map((o) => o.key));
  return [...new Set((Array.isArray(raw) ? raw : []).map(String).filter((k) => ok.has(k)))];
};

/**
 * The public questionnaire's submit (the owner, 18/12: ״דף חיצוני ללא הזדהות עם
 * שאלון הכרות לעסק״). Nobody is signed in: the row is written with the service
 * role after the same checks the form ran. A bot that filled the honeypot gets
 * a quiet ״ok״ and nothing is stored. The same address again within a day
 * updates her row instead of opening a second lead - and does not shout twice.
 */
export async function submitBusinessLead(input: BusinessLeadInput): Promise<SubmitBusinessLeadResult> {
  if (input.website) return { ok: true };
  const i: BusinessLeadInput = {
    fullName: clean(input.fullName, 80),
    businessName: clean(input.businessName, 120),
    email: clean(input.email, 160).toLowerCase(),
    phone: String(input.phone ?? "").replace(/\D/g, ""),
    field: clean(input.field, 120),
    teamSize: TEAM_SIZES.some((t) => t.key === input.teamSize) ? String(input.teamSize) : "",
    tools: keysOf(input.tools, TOOL_OPTIONS),
    toolsOther: clean(input.toolsOther, 200),
    challenges: keysOf(input.challenges, CHALLENGE_OPTIONS),
    challengeOther: String(input.challengeOther ?? "").trim().slice(0, 400),
    direction: DIRECTIONS.some((d) => d.key === input.direction) ? String(input.direction) : "",
    note: String(input.note ?? "").trim().slice(0, 1500),
    source: clean(input.source, 120),
  };
  const problem = validateBusinessLead(i);
  if (problem) return { ok: false, error: problem };
  if (!EMAIL_RE.test(i.email) || !PHONE_DIGITS_RE.test(i.phone)) return { ok: false, error: "בדקי את המייל והטלפון." };

  const admin = createAdminClient();
  // Which link she came through (the owner, 29/12): the slug on the URL names
  // a partner; no parameter - or one we do not know - is credited to the
  // default partner (יעל פינגולד, whose mail carried the original page). The
  // raw parameter is kept in `source` either way, so an unknown one is not lost.
  const slug = partnerSlugOf(i.source);
  const { data: partner } = slug
    ? await admin.from("business_partners").select("id, name").eq("slug", slug).maybeSingle()
    : { data: null };
  const { data: fallback } = partner ? { data: null } : await admin.from("business_partners").select("id, name").eq("is_default", true).maybeSingle();
  const via = partner ?? fallback;
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: existing } = await admin
    .from("business_leads")
    .select("id")
    .ilike("email", i.email)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const row = {
    full_name: i.fullName,
    business_name: i.businessName,
    email: i.email,
    phone: i.phone,
    field: i.field,
    team_size: i.teamSize,
    tools: i.tools,
    tools_other: i.toolsOther,
    challenges: i.challenges,
    challenge_other: i.challengeOther,
    direction: i.direction,
    note: i.note,
    source: i.source ?? "",
    partner_id: via?.id ?? null,
  };
  let leadId: string | null = existing?.id ?? null;
  if (existing) {
    // A re-send fills in or corrects - it never blanks what she already told us.
    const patch = Object.fromEntries(Object.entries(row).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== null && String(v).length > 0))) as Partial<typeof row>;
    const { error } = await admin.from("business_leads").update(patch).eq("id", existing.id);
    if (error) return { ok: false, error: "לא הצלחנו לשמור את הפרטים. נסי שוב בעוד רגע, או כתבי לנו ל-office@opencode.org.il." };
  } else {
    const { data, error } = await admin.from("business_leads").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: "לא הצלחנו לשמור את הפרטים. נסי שוב בעוד רגע, או כתבי לנו ל-office@opencode.org.il." };
    leadId = data.id;
  }

  if (!existing && leadId) {
    const site = getSiteUrl();
    const adminUrl = `${site}/admin/business-leads/${leadId}`;
    const who = i.businessName ? `${i.fullName} · ${i.businessName}` : i.fullName;
    // what the team reads as the source: the partner's name, else the raw parameter
    const sourceLabel = via?.name ?? i.source;
    await raiseAlert({
      kind: "business_lead",
      severity: "info",
      title: `פנייה חדשה מעסק: ${who}`,
      body: `${i.email} · ${i.phone}${i.field ? ` · ${i.field}` : ""}${sourceLabel ? ` · דרך ${sourceLabel}` : ""}`,
      context: { lead_id: leadId },
      dedupeKey: `business_lead:${leadId}`,
    });
    try {
      const notify = businessLeadNotifyEmail({ ...i, source: sourceLabel, adminUrl });
      const to = process.env.BUSINESS_LEAD_NOTIFY_EMAIL?.trim() || "office@opencode.org.il";
      await sendResendEmail({ to, subject: notify.subject, html: notify.html, essential: true, replyTo: i.email });
    } catch {
      /* the lead is saved; the team's mail is best-effort */
    }
    try {
      const confirm = businessLeadConfirmationEmail(i.fullName.split(" ")[0]);
      await sendResendEmail({ to: i.email, subject: confirm.subject, html: confirm.html, essential: true });
    } catch {
      /* same - never block her on our mail */
    }
  }
  return { ok: true };
}

/**
 * The link was opened (the owner, 29/12): one visit per browser session on a
 * partner's link, counted on the partner. A slug we do not know counts
 * nothing - and nothing about the visitor is kept.
 */
export async function recordBusinessVisit(raw: string): Promise<void> {
  const slug = partnerSlugOf(raw);
  if (!slug) return;
  try {
    await createAdminClient().rpc("business_partner_visit", { p_slug: slug });
  } catch {
    /* a lost count is not worth a failed page */
  }
}
