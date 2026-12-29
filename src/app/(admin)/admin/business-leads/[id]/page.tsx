import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, ExternalLink, Gem, Mail, MessageCircle, Phone } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert, Badge, Button, Textarea } from "@/components/ui";
import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import { cn } from "@/lib/utils";
import { CHALLENGE_LABEL, CHANNEL_LABEL, DIRECTION_LABEL, LEAD_STATUSES, LEAD_STATUS_ADMIN, TEAM_SIZE_LABEL, TOOL_LABEL, isManualLead } from "@/lib/business-leads";
import type { BusinessLead } from "@/types/database";
import { deleteBusinessLead, saveBusinessLeadNote, setBusinessLeadStatus } from "../actions";

export const metadata: Metadata = { title: "פנייה מעסק" };
export const dynamic = "force-dynamic";

const cardClass = "bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm";
const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
const btn = "inline-flex items-center justify-center rounded-full px-3.5 py-1.5 text-[13px] font-display font-semibold border transition-colors cursor-pointer";

/** 0521234567 → a wa.me link */
function waLink(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return `https://wa.me/${d.startsWith("0") ? "972" + d.slice(1) : d}`;
}

/**
 * One business owner's lead (the owner, 18/12): how to reach her, every answer
 * from the questionnaire, the handling status and the team's note - and the
 * door into the arena: open the project from here, or jump to it once opened.
 */
export default async function AdminBusinessLeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; created?: string }> }) {
  await requireRole("admin");
  const [{ id }, { saved, created }] = await Promise.all([params, searchParams]);
  const admin = createAdminClient();
  const { data: raw } = await admin.from("business_leads").select("*").eq("id", id).maybeSingle();
  if (!raw) notFound();
  const lead = raw as BusinessLead;
  const [{ data: project }, { data: partner }, { data: adder }] = await Promise.all([
    lead.project_id ? admin.from("freelance_projects").select("id, title, status").eq("id", lead.project_id).maybeSingle() : Promise.resolve({ data: null }),
    lead.partner_id ? admin.from("business_partners").select("id, name, slug").eq("id", lead.partner_id).maybeSingle() : Promise.resolve({ data: null }),
    lead.added_by ? admin.from("profiles").select("full_name").eq("id", lead.added_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const st = LEAD_STATUS_ADMIN[lead.status];
  // typed in by the team after a call or a mail (the owner, 29/12) - said plainly wherever the lead shows
  const manual = isManualLead(lead);
  const none = (s: string) => <span className="text-ink-400">{manual ? "לא נרשם" : s}</span>;

  const answers: Array<{ q: string; a: React.ReactNode }> = [
    {
      q: "1. באיזה תחום העסק ומה גודלו?",
      a: [lead.field, TEAM_SIZE_LABEL[lead.team_size]].filter(Boolean).join(" · ") || none("לא ענתה"),
    },
    {
      q: "2. באילו מערכות וכלים היא משתמשת היום?",
      a: lead.tools.length ? `${lead.tools.map((t) => TOOL_LABEL[t] ?? t).join(", ")}${lead.tools_other ? ` (${lead.tools_other})` : ""}` : none("לא סימנה"),
    },
    {
      q: "3. מה האתגר המרכזי?",
      a: lead.challenges.length ? (
        <>
          {lead.challenges.map((c) => CHALLENGE_LABEL[c] ?? c).join("; ")}
          {lead.challenge_other && <div className="mt-1 text-ink-700 whitespace-pre-wrap">{lead.challenge_other}</div>}
        </>
      ) : (
        none("לא סימנה")
      ),
    },
    { q: "4. מה הכיוון שמעניין אותה?", a: DIRECTION_LABEL[lead.direction] ?? none("לא בחרה") },
  ];

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/business-leads" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple hover:underline self-start">
        <ArrowRight size={15} /> לכל הפניות
      </Link>

      {created === "1" && (
        <Alert variant="success" data-testid="lead-created">
          הפנייה נוספה.
        </Alert>
      )}

      {/* ── who ── */}
      <div className={`${cardClass} flex flex-col gap-3`} data-testid="lead-head">
        <div className="flex items-start gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[26px] font-black text-ink-1000 leading-tight">{lead.full_name}</h1>
            <p className="text-[14px] text-ink-700 mt-0.5">{lead.business_name || <span className="text-ink-400">בלי שם עסק</span>}</p>
            <p className="text-[12.5px] text-ink-500 mt-1">
              {manual && (
                <>
                  נוספה ידנית{adder?.full_name ? ` על ידי ${adder.full_name}` : ""} ·{" "}
                </>
              )}
              התקבלה {WHEN.format(new Date(lead.created_at))}
              {partner ? (
                <>
                  {" "}· הגיעה דרך{" "}
                  <Link href={`/admin/business-leads?partner=${partner.id}`} className="font-semibold text-brand-purple hover:underline" data-testid="lead-partner">
                    {partner.name}
                  </Link>
                  {lead.source && lead.source !== partner.slug && <> ({lead.source})</>}
                </>
              ) : lead.source ? (
                <> · מקור: {lead.source}</>
              ) : (
                manual && (
                  <>
                    {" "}· הגיעה דרך: <span data-testid="lead-partner-unknown">לא ידוע</span>
                  </>
                )
              )}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <Badge variant={st.variant} className="px-3 py-1 text-[12px]" data-testid="lead-status-badge">
              {st.label}
            </Badge>
            {manual && (
              <Badge variant="warm" className="px-3 py-1 text-[12px] whitespace-nowrap" data-testid="lead-manual">
                נוספה ידנית · {CHANNEL_LABEL[lead.channel] ?? lead.channel}
              </Badge>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]" data-testid="lead-contact">
          {lead.email && (
            <a href={`mailto:${lead.email}`} dir="ltr" className="inline-flex items-center gap-1.5 font-semibold text-brand-purple hover:underline">
              <Mail size={14} /> {lead.email}
            </a>
          )}
          {lead.phone && (
            <>
              <a href={`tel:${lead.phone}`} dir="ltr" className="inline-flex items-center gap-1.5 font-semibold text-brand-purple hover:underline">
                <Phone size={14} /> {lead.phone}
              </a>
              <a href={waLink(lead.phone)} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-semibold text-success hover:underline">
                <MessageCircle size={14} /> וואטסאפ
              </a>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-5 items-start">
        {/* ── the answers ── */}
        <section className={`${cardClass} flex flex-col gap-4`} data-testid="lead-answers">
          <h2 className="font-display text-[16px] font-black text-ink-1000">{manual ? "מה שסיפרה - כפי שנרשם ידנית" : "התשובות מהשאלון"}</h2>
          <dl className="flex flex-col gap-3.5">
            {answers.map((x) => (
              <div key={x.q}>
                <dt className="text-[12.5px] font-semibold text-ink-500">{x.q}</dt>
                <dd className="text-[14.5px] text-ink-1000 mt-0.5">{x.a}</dd>
              </div>
            ))}
            {lead.note && (
              <div>
                <dt className="text-[12.5px] font-semibold text-ink-500">{manual ? "עוד סיפרה" : "עוד כתבה"}</dt>
                <dd className="text-[14.5px] text-ink-1000 mt-0.5 whitespace-pre-wrap">{lead.note}</dd>
              </div>
            )}
          </dl>
        </section>

        {/* ── the handling ── */}
        <div className="flex flex-col gap-5">
          <section className={`${cardClass} flex flex-col gap-3`} data-testid="lead-handling">
            <h2 className="font-display text-[16px] font-black text-ink-1000">הטיפול</h2>
            <div className="flex flex-wrap gap-1.5" data-testid="lead-status-actions">
              {LEAD_STATUSES.map((s) => {
                const active = s === lead.status;
                return (
                  <form key={s} action={setBusinessLeadStatus.bind(null, id, s)}>
                    <button
                      type="submit"
                      disabled={active}
                      data-testid={`lead-status-${s}`}
                      className={cn(btn, active ? "bg-brand-gradient text-white border-transparent cursor-default" : "bg-white text-ink-700 border-ink-200 hover:border-brand-purple hover:text-brand-purple")}
                    >
                      {LEAD_STATUS_ADMIN[s].short}
                    </button>
                  </form>
                );
              })}
            </div>
            {lead.status_changed_at && <p className="text-[12px] text-ink-500">המצב עודכן {WHEN.format(new Date(lead.status_changed_at))}</p>}

            <form action={saveBusinessLeadNote.bind(null, id)} className="flex flex-col gap-2 mt-1">
              <label htmlFor="admin_note" className="text-[12.5px] font-semibold text-ink-500">
                הערות הצוות - מה סוכם, מה הובטח, מתי חוזרים
              </label>
              <Textarea id="admin_note" name="admin_note" defaultValue={lead.admin_note} rows={4} placeholder="למשל: דיברנו 19.12, רוצה הצעה לבנייה חד-פעמית עד סוף החודש" />
              <div className="flex items-center gap-3">
                <Button type="submit" variant="secondary" size="sm" data-testid="lead-note-save">
                  שמירת ההערה
                </Button>
                {saved === "1" && <span className="text-[12.5px] font-semibold text-success">נשמר</span>}
              </div>
            </form>
          </section>

          {/* ── the arena ── */}
          <section className={`${cardClass} flex flex-col gap-3`} data-testid="lead-arena">
            <h2 className="font-display text-[16px] font-black text-ink-1000 inline-flex items-center gap-2">
              <Gem size={16} className="text-brand-pink-deep" /> זירת הפרויקטים
            </h2>
            {project ? (
              <>
                <p className="text-[13.5px] text-ink-700">
                  מהפנייה הזו נפתח הפרויקט <b className="text-ink-1000">{project.title}</b>.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/projects/${project.id}`} className={cn(btn, "bg-brand-gradient text-white border-transparent")} data-testid="lead-project-link">
                    לניהול הפרויקט בזירה
                  </Link>
                  {project.status !== "draft" && (
                    <Link href={`/projects/${project.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-purple hover:underline">
                      כמו שהחברות רואות <ExternalLink size={12} />
                    </Link>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="text-[13.5px] text-ink-700">כשסוגרים איתה - פותחים מכאן את הפרויקט בזירה. הטופס נפתח עם פרטי העסק והתשובות, והפנייה תסומן ״נסגר״ ותקושר לפרויקט.</p>
                <Link href={`/admin/projects?new=1&lead=${lead.id}`} className={cn(btn, "bg-brand-gradient text-white border-transparent self-start")} data-testid="lead-open-project">
                  פתיחת פרויקט בזירה מהפנייה
                </Link>
              </>
            )}
          </section>

          {saved === "1" && <Alert variant="success">ההערה נשמרה.</Alert>}

          <div className="flex justify-end">
            <ConfirmActionButton
              action={async () => {
                "use server";
                await deleteBusinessLead(id);
              }}
              message="למחוק את הפנייה? אי אפשר לשחזר. פרויקט שנפתח ממנה בזירה נשאר."
              className={cn(btn, "bg-white text-danger border-ink-200 hover:border-danger")}
            >
              מחיקת הפנייה
            </ConfirmActionButton>
          </div>
        </div>
      </div>
    </div>
  );
}
