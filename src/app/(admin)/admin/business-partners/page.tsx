import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Link2, Star } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/site";
import { Alert, Badge, Button, Input } from "@/components/ui";
import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import { CopyTextButton } from "@/components/patterns/copy-text-button";
import { cn } from "@/lib/utils";
import { partnerLink } from "@/lib/business-leads";
import type { BusinessPartner } from "@/types/database";
import { PartnerForm } from "./partner-form";
import { deleteBusinessPartner, setBusinessPartnerActive, setDefaultBusinessPartner, updateBusinessPartner } from "./actions";

export const metadata: Metadata = { title: "שת״פים ולינקים - ניהול" };
export const dynamic = "force-dynamic";

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", year: "2-digit", timeZone: "Asia/Jerusalem" });
const btn = "inline-flex items-center justify-center rounded-full px-3 py-1 text-[12.5px] font-display font-semibold border transition-colors cursor-pointer";
const ERRORS: Record<string, string> = {
  default: "זו ברירת המחדל - קודם קבעי שת״פ אחר כברירת מחדל.",
  has_leads: "דרך הלינק הזה כבר הגיעו פניות - הוא נשאר, כדי שהן ישמרו את המקור. אפשר להשהות אותו.",
  name: "השם צריך שתי אותיות לפחות.",
};

/**
 * שת״פים ולינקים לדף הביזנס (the owner, 29/12): one link per place the page is
 * published. The team makes a link here, hands it over, and reads how many
 * opened it and how many leads came through. The default row collects every
 * lead that arrives without a parameter.
 */
export default async function AdminBusinessPartnersPage({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string; deleted?: string; error?: string }> }) {
  await requireRole("admin");
  const { edit, saved, deleted, error } = await searchParams;
  const admin = createAdminClient();
  const [{ data: rows }, { data: leadRows }] = await Promise.all([
    admin.from("business_partners").select("*").order("is_default", { ascending: false }).order("created_at", { ascending: true }),
    admin.from("business_leads").select("partner_id, status").limit(5000),
  ]);
  const partners = (rows ?? []) as BusinessPartner[];
  const leadsOf = new Map<string, { total: number; fresh: number }>();
  let uncredited = 0;
  for (const l of leadRows ?? []) {
    if (!l.partner_id) {
      uncredited++;
      continue;
    }
    const c = leadsOf.get(l.partner_id) ?? { total: 0, fresh: 0 };
    c.total++;
    if (l.status === "new") c.fresh++;
    leadsOf.set(l.partner_id, c);
  }
  const site = getSiteUrl();
  const editing = edit ? partners.find((p) => p.id === edit) ?? null : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-[28px] font-black text-ink-1000 inline-flex items-center gap-2">
            <Link2 size={24} className="text-brand-pink-deep" /> שת״פים ולינקים לדף הביזנס
          </h1>
          <p className="text-sm text-ink-500 mt-1 max-w-[62rem]">
            לכל שיתוף פעולה או מקום פרסום - לינק משלו לדף <span dir="ltr">/business</span>. פנייה שמגיעה דרך הלינק נרשמת על שמו, וכאן רואים כמה פתחו אותו וכמה פניות הגיעו. פנייה בלי פרמטר נרשמת על ברירת המחדל.
          </p>
        </div>
        <Link href="/admin/business-leads" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple hover:underline">
          <ArrowRight size={15} /> לפניות מעסקים
        </Link>
      </div>

      {saved === "1" && <Alert variant="success">נשמר.</Alert>}
      {deleted === "1" && <Alert variant="success">הלינק נמחק.</Alert>}
      {error && ERRORS[error] && <Alert variant="danger">{ERRORS[error]}</Alert>}

      {/* ── a new link, or the one being edited ── */}
      <section className="bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex flex-col gap-3">
        {editing ? (
          <>
            <h2 className="font-display text-[16px] font-black text-ink-1000">עריכה: {editing.name}</h2>
            <form action={updateBusinessPartner.bind(null, editing.id)} className="flex flex-col gap-3" data-testid="partner-edit-form">
              <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1.4fr] gap-3">
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink-700">
                  שם
                  <Input name="name" defaultValue={editing.name} required minLength={2} maxLength={80} />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink-700">
                  הקוד שבלינק (קבוע)
                  <Input value={editing.slug} dir="ltr" readOnly className="bg-ink-50 text-ink-500" />
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-ink-700">
                  הערה
                  <Input name="note" defaultValue={editing.note} maxLength={400} />
                </label>
              </div>
              <div className="flex items-center gap-3">
                <Button type="submit" data-testid="partner-save">
                  שמירה
                </Button>
                <Link href="/admin/business-partners" className="text-[13px] font-semibold text-ink-500 hover:text-brand-purple">
                  ביטול
                </Link>
              </div>
            </form>
          </>
        ) : (
          <>
            <h2 className="font-display text-[16px] font-black text-ink-1000">לינק חדש</h2>
            <PartnerForm />
          </>
        )}
      </section>

      {/* ── the links ── */}
      <section className="bg-white border border-ink-200 rounded-[18px] shadow-sm overflow-hidden">
        <table className="w-full text-[13.5px]" data-testid="partners-table">
          <thead className="bg-ink-50 text-ink-500 text-[12px]">
            <tr>
              <th className="text-start font-semibold px-4 py-2.5">שת״פ</th>
              <th className="text-start font-semibold px-4 py-2.5">הלינק</th>
              <th className="text-start font-semibold px-4 py-2.5">כניסות</th>
              <th className="text-start font-semibold px-4 py-2.5">פניות</th>
              <th className="text-start font-semibold px-4 py-2.5">מצב</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {partners.map((p) => {
              const link = partnerLink(site, p.slug);
              const c = leadsOf.get(p.id) ?? { total: 0, fresh: 0 };
              return (
                <tr key={p.id} className={cn("align-top hover:bg-ink-50/60", !p.is_active && "text-ink-400")} data-partner-slug={p.slug}>
                  <td className="px-4 py-3">
                    <div className={cn("font-semibold", p.is_active ? "text-ink-1000" : "text-ink-400")}>{p.name}</div>
                    {p.note && <div className="text-[12px] text-ink-500 mt-0.5 max-w-[22rem]">{p.note}</div>}
                    <div className="text-[11.5px] text-ink-400 mt-0.5">נוצר {WHEN.format(new Date(p.created_at))}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span dir="ltr" className="font-mono text-[12px] text-ink-700 break-all" data-testid="partner-link">
                        {link}
                      </span>
                      <CopyTextButton text={link} label="העתקה" />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <b className="font-display text-[16px] text-ink-1000">{p.visits}</b>
                  </td>
                  <td className="px-4 py-3">
                    {c.total > 0 ? (
                      <Link href={`/admin/business-leads?partner=${p.id}`} className="font-semibold text-brand-purple hover:underline" data-testid="partner-leads">
                        <b className="font-display text-[16px]">{c.total}</b>
                        {c.fresh > 0 && <span className="text-[12px]"> · {c.fresh} חדשות</span>}
                      </Link>
                    ) : (
                      <span className="text-ink-400">0</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1 items-start">
                      {p.is_default && (
                        <Badge variant="grad" className="px-2.5 py-0.5 text-[11px] inline-flex items-center gap-1 whitespace-nowrap" data-testid="partner-default">
                          <Star size={11} /> ברירת מחדל - בלי פרמטר
                        </Badge>
                      )}
                      <Badge variant={p.is_active ? "mint" : "gray"} className="px-2.5 py-0.5 text-[11px]">
                        {p.is_active ? "פעיל" : "מושהה"}
                      </Badge>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5 justify-end">
                      <Link href={`/admin/business-partners?edit=${p.id}`} className={cn(btn, "bg-white text-ink-700 border-ink-200 hover:border-brand-purple hover:text-brand-purple")}>
                        עריכה
                      </Link>
                      {!p.is_default && (
                        <form action={setDefaultBusinessPartner.bind(null, p.id)}>
                          <button type="submit" className={cn(btn, "bg-white text-ink-700 border-ink-200 hover:border-brand-purple hover:text-brand-purple")} data-testid="partner-make-default">
                            לקבוע כברירת מחדל
                          </button>
                        </form>
                      )}
                      {!p.is_default && (
                        <form action={setBusinessPartnerActive.bind(null, p.id, !p.is_active)}>
                          <button type="submit" className={cn(btn, "bg-white text-ink-700 border-ink-200 hover:border-brand-purple hover:text-brand-purple")}>
                            {p.is_active ? "השהיה" : "הפעלה"}
                          </button>
                        </form>
                      )}
                      {!p.is_default && c.total === 0 && (
                        <ConfirmActionButton
                          action={async () => {
                            "use server";
                            await deleteBusinessPartner(p.id);
                          }}
                          message={`למחוק את הלינק של ${p.name}? מי שכבר קיבלה אותו תגיע לדף, אבל הפנייה תירשם על ברירת המחדל.`}
                          className={cn(btn, "bg-white text-danger border-ink-200 hover:border-danger")}
                        >
                          מחיקה
                        </ConfirmActionButton>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {uncredited > 0 && (
          <p className="px-4 py-2.5 text-[12.5px] text-ink-500 border-t border-ink-100">
            {uncredited} פניות בלי שיוך (הגיעו עם פרמטר שלא מוכר ולפני שהייתה ברירת מחדל).
          </p>
        )}
      </section>
    </div>
  );
}
