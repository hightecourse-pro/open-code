import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, Phone, Store } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert, Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { DIRECTION_LABEL, LEAD_STATUSES, LEAD_STATUS_ADMIN, TEAM_SIZE_LABEL } from "@/lib/business-leads";
import type { BusinessLead, BusinessLeadStatus } from "@/types/database";

export const metadata: Metadata = { title: "פניות מעסקים - ניהול" };
// A lead that just arrived shows at once.
export const dynamic = "force-dynamic";

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

/**
 * פניות מעסקים (the owner, 18/12): every business owner who filled the public
 * questionnaire on /business - who she is, how to reach her, what she asked for,
 * and where the team stands with her. The row opens the lead's page.
 */
export default async function AdminBusinessLeadsPage({ searchParams }: { searchParams: Promise<{ status?: string; deleted?: string }> }) {
  await requireRole("admin");
  const { status: filterRaw, deleted } = await searchParams;
  const filter = LEAD_STATUSES.includes(filterRaw as BusinessLeadStatus) ? (filterRaw as BusinessLeadStatus) : null;
  const { data: rows } = await createAdminClient().from("business_leads").select("*").order("created_at", { ascending: false }).limit(500);
  const leads = (rows ?? []) as BusinessLead[];
  const counts = new Map<BusinessLeadStatus, number>();
  for (const l of leads) counts.set(l.status, (counts.get(l.status) ?? 0) + 1);
  const shown = filter ? leads.filter((l) => l.status === filter) : leads;
  const fresh = counts.get("new") ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-[28px] font-black text-ink-1000 inline-flex items-center gap-2">
            <Store size={24} className="text-brand-pink-deep" /> פניות מעסקים
          </h1>
          <p className="text-sm text-ink-500 mt-1">
            בעלות עסקים שמילאו את שאלון ההיכרות בדף <span dir="ltr">/business</span>. כל פנייה נפתחת לדף עם התשובות, פרטי הקשר, הטיפול - ובסגירה, פתיחת הפרויקט בזירה.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[13px] text-ink-700">
          <span>
            <b className="font-display text-[18px] text-ink-1000">{fresh}</b> חדשות
          </span>
          <span className="text-ink-300">·</span>
          <span>
            <b className="font-display text-[18px] text-ink-1000">{leads.length}</b> סה״כ
          </span>
        </div>
      </div>

      {deleted === "1" && <Alert variant="success">הפנייה נמחקה.</Alert>}

      {/* ── filter by status ── */}
      <div className="flex flex-wrap items-center gap-1.5" data-testid="leads-filter">
        <Link href="/admin/business-leads" className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", !filter ? "border-brand-purple bg-tint-purple text-brand-purple" : "border-ink-200 bg-white text-ink-700 hover:border-brand-purple")}>
          הכול ({leads.length})
        </Link>
        {LEAD_STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/business-leads?status=${s}`}
            className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", filter === s ? "border-brand-purple bg-tint-purple text-brand-purple" : "border-ink-200 bg-white text-ink-700 hover:border-brand-purple")}
          >
            {LEAD_STATUS_ADMIN[s].short} ({counts.get(s) ?? 0})
          </Link>
        ))}
      </div>

      <section className="bg-white border border-ink-200 rounded-[18px] shadow-sm overflow-hidden">
        {shown.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-500" data-testid="leads-empty">
            {filter ? "אין פניות במצב הזה." : "עוד אין פניות. כשבעלת עסק תמלא את השאלון בדף /business, היא תופיע כאן."}
          </p>
        ) : (
          <table className="w-full text-[13.5px]" data-testid="admin-leads-table">
            <thead className="bg-ink-50 text-ink-500 text-[12px]">
              <tr>
                <th className="text-start font-semibold px-4 py-2.5">מי</th>
                <th className="text-start font-semibold px-4 py-2.5">קשר</th>
                <th className="text-start font-semibold px-4 py-2.5">העסק</th>
                <th className="text-start font-semibold px-4 py-2.5">הכיוון</th>
                <th className="text-start font-semibold px-4 py-2.5">מצב</th>
                <th className="text-start font-semibold px-4 py-2.5">התקבלה</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {shown.map((l) => (
                <tr key={l.id} className="hover:bg-ink-50/60 align-top" data-lead-id={l.id}>
                  <td className="px-4 py-3">
                    <Link href={`/admin/business-leads/${l.id}`} className="font-semibold text-ink-1000 hover:text-brand-purple">
                      {l.full_name}
                    </Link>
                    {l.business_name && <div className="text-[12px] text-ink-500 mt-0.5">{l.business_name}</div>}
                  </td>
                  <td className="px-4 py-3 text-ink-700">
                    <a href={`mailto:${l.email}`} dir="ltr" className="inline-flex items-center gap-1 hover:text-brand-purple hover:underline">
                      <Mail size={12} /> {l.email}
                    </a>
                    <br />
                    <a href={`tel:${l.phone}`} dir="ltr" className="inline-flex items-center gap-1 hover:text-brand-purple hover:underline">
                      <Phone size={12} /> {l.phone}
                    </a>
                  </td>
                  <td className="px-4 py-3 text-ink-700">
                    {l.field || <span className="text-ink-400">-</span>}
                    {l.team_size && <div className="text-[12px] text-ink-500">{TEAM_SIZE_LABEL[l.team_size]}</div>}
                  </td>
                  <td className="px-4 py-3 text-ink-700">{DIRECTION_LABEL[l.direction] ?? <span className="text-ink-400">-</span>}</td>
                  <td className="px-4 py-3">
                    <Badge variant={LEAD_STATUS_ADMIN[l.status].variant} className="px-2.5 py-0.5 text-[11px]">
                      {LEAD_STATUS_ADMIN[l.status].short}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-ink-500 text-[12.5px] whitespace-nowrap">{WHEN.format(new Date(l.created_at))}</td>
                  <td className="px-4 py-3 text-end">
                    <Link href={`/admin/business-leads/${l.id}`} className="inline-flex items-center gap-1 font-semibold text-brand-purple hover:underline whitespace-nowrap">
                      לפנייה <ArrowLeft size={13} />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
