import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Link2, Mail, PencilLine, Phone, Store } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { Alert, Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { CHANNEL_LABEL, DIRECTION_LABEL, LEAD_STATUSES, LEAD_STATUS_ADMIN, TEAM_SIZE_LABEL, isManualLead } from "@/lib/business-leads";
import type { BusinessLead, BusinessLeadStatus, BusinessPartner } from "@/types/database";

export const metadata: Metadata = { title: "פניות מעסקים - ניהול" };
// A lead that just arrived shows at once.
export const dynamic = "force-dynamic";

const WHEN = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });

/**
 * פניות מעסקים (the owner, 18/12): every business owner who filled the public
 * questionnaire on /business - who she is, how to reach her, what she asked for,
 * and where the team stands with her. The row opens the lead's page.
 */
export default async function AdminBusinessLeadsPage({ searchParams }: { searchParams: Promise<{ status?: string; partner?: string; how?: string; deleted?: string }> }) {
  await requireRole("admin");
  const { status: filterRaw, partner: partnerRaw, how: howRaw, deleted } = await searchParams;
  const filter = LEAD_STATUSES.includes(filterRaw as BusinessLeadStatus) ? (filterRaw as BusinessLeadStatus) : null;
  const admin = createAdminClient();
  const [{ data: rows }, { data: partnerRows }] = await Promise.all([
    admin.from("business_leads").select("*").order("created_at", { ascending: false }).limit(500),
    admin.from("business_partners").select("*").order("is_default", { ascending: false }).order("created_at", { ascending: true }),
  ]);
  const leads = (rows ?? []) as BusinessLead[];
  const partners = (partnerRows ?? []) as BusinessPartner[];
  const partnerOf = new Map(partners.map((p) => [p.id, p]));
  // which link she came through (the owner, 29/12) - a filter beside the status one
  const partnerFilter = partnerRaw && partnerOf.has(partnerRaw) ? partnerRaw : null;
  const byPartner = partnerFilter ? leads.filter((l) => l.partner_id === partnerFilter) : leads;
  // from the page, or typed in by the team after a call or a mail (the owner, 29/12)
  const howFilter = howRaw === "web" || howRaw === "manual" ? howRaw : null;
  const pool = howFilter ? byPartner.filter((l) => isManualLead(l) === (howFilter === "manual")) : byPartner;
  const manualCount = byPartner.filter(isManualLead).length;
  const counts = new Map<BusinessLeadStatus, number>();
  for (const l of pool) counts.set(l.status, (counts.get(l.status) ?? 0) + 1);
  const partnerCounts = new Map<string, number>();
  for (const l of leads) if (l.partner_id) partnerCounts.set(l.partner_id, (partnerCounts.get(l.partner_id) ?? 0) + 1);
  const shown = filter ? pool.filter((l) => l.status === filter) : pool;
  const fresh = counts.get("new") ?? 0;
  const hrefFor = (status: BusinessLeadStatus | null, partner: string | null, how: string | null) => {
    const q = new URLSearchParams();
    if (status) q.set("status", status);
    if (partner) q.set("partner", partner);
    if (how) q.set("how", how);
    const s = q.toString();
    return `/admin/business-leads${s ? `?${s}` : ""}`;
  };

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
            <b className="font-display text-[18px] text-ink-1000">{pool.length}</b> סה״כ
          </span>
          <span className="text-ink-300">·</span>
          <Link href="/admin/business-leads/new" className="inline-flex items-center gap-1.5 rounded-full bg-brand-gradient text-white font-display font-semibold text-[13px] px-3.5 py-1.5 hover:opacity-90" data-testid="leads-add-manual">
            <PencilLine size={13} /> פנייה ידנית
          </Link>
          <span className="text-ink-300">·</span>
          <Link href="/admin/business-partners" className="inline-flex items-center gap-1 font-semibold text-brand-purple hover:underline">
            <Link2 size={13} /> שת״פים ולינקים
          </Link>
        </div>
      </div>

      {deleted === "1" && <Alert variant="success">הפנייה נמחקה.</Alert>}

      {/* ── filter by status ── */}
      <div className="flex flex-wrap items-center gap-1.5" data-testid="leads-filter">
        <Link href={hrefFor(null, partnerFilter, howFilter)} className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", !filter ? "border-brand-purple bg-tint-purple text-brand-purple" : "border-ink-200 bg-white text-ink-700 hover:border-brand-purple")}>
          הכול ({pool.length})
        </Link>
        {LEAD_STATUSES.map((s) => (
          <Link
            key={s}
            href={hrefFor(s, partnerFilter, howFilter)}
            className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", filter === s ? "border-brand-purple bg-tint-purple text-brand-purple" : "border-ink-200 bg-white text-ink-700 hover:border-brand-purple")}
          >
            {LEAD_STATUS_ADMIN[s].short} ({counts.get(s) ?? 0})
          </Link>
        ))}
      </div>
      {partners.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 -mt-3" data-testid="leads-partner-filter">
          <span className="text-[12px] text-ink-500 me-1">הגיעו דרך:</span>
          <Link href={hrefFor(filter, null, howFilter)} className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", !partnerFilter ? "border-brand-pink-deep bg-tint-pink text-brand-pink-deep" : "border-ink-200 bg-white text-ink-700 hover:border-brand-pink-deep")}>
            כל הלינקים
          </Link>
          {partners.map((p) => (
            <Link
              key={p.id}
              href={hrefFor(filter, p.id, howFilter)}
              className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", partnerFilter === p.id ? "border-brand-pink-deep bg-tint-pink text-brand-pink-deep" : "border-ink-200 bg-white text-ink-700 hover:border-brand-pink-deep", !p.is_active && "opacity-60")}
            >
              {p.name} ({partnerCounts.get(p.id) ?? 0})
            </Link>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 -mt-3" data-testid="leads-how-filter">
        <span className="text-[12px] text-ink-500 me-1">איך הגיעו:</span>
        {(
          [
            [null, "הכול", byPartner.length],
            ["web", "מהדף", byPartner.length - manualCount],
            ["manual", "נוספו ידנית", manualCount],
          ] as const
        ).map(([k, label, n]) => (
          <Link
            key={label}
            href={hrefFor(filter, partnerFilter, k)}
            className={cn("rounded-full border px-3 py-1 text-[12.5px] font-semibold", howFilter === k ? "border-crown-gold bg-tint-warm text-crown-gold" : "border-ink-200 bg-white text-ink-700 hover:border-crown-gold")}
          >
            {label} ({n})
          </Link>
        ))}
      </div>

      <section className="bg-white border border-ink-200 rounded-[18px] shadow-sm overflow-hidden">
        {shown.length === 0 ? (
          <p className="px-5 py-6 text-sm text-ink-500" data-testid="leads-empty">
            {filter || partnerFilter || howFilter ? "אין פניות כאלה." : "עוד אין פניות. כשבעלת עסק תמלא את השאלון בדף /business, היא תופיע כאן."}
          </p>
        ) : (
          <table className="w-full text-[13.5px]" data-testid="admin-leads-table">
            <thead className="bg-ink-50 text-ink-500 text-[12px]">
              <tr>
                <th className="text-start font-semibold px-4 py-2.5">מי</th>
                <th className="text-start font-semibold px-4 py-2.5">קשר</th>
                <th className="text-start font-semibold px-4 py-2.5">העסק</th>
                <th className="text-start font-semibold px-4 py-2.5">הכיוון</th>
                <th className="text-start font-semibold px-4 py-2.5">הגיעה דרך</th>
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
                    {isManualLead(l) && (
                      <Badge variant="warm" className="mt-1 px-2 py-0.5 text-[10.5px] whitespace-nowrap" data-testid="lead-manual">
                        נוספה ידנית · {CHANNEL_LABEL[l.channel] ?? l.channel}
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-ink-700">
                    {l.email && (
                      <a href={`mailto:${l.email}`} dir="ltr" className="inline-flex items-center gap-1 hover:text-brand-purple hover:underline">
                        <Mail size={12} /> {l.email}
                      </a>
                    )}
                    {l.email && l.phone && <br />}
                    {l.phone && (
                      <a href={`tel:${l.phone}`} dir="ltr" className="inline-flex items-center gap-1 hover:text-brand-purple hover:underline">
                        <Phone size={12} /> {l.phone}
                      </a>
                    )}
                    {!l.email && !l.phone && <span className="text-ink-400">-</span>}
                  </td>
                  <td className="px-4 py-3 text-ink-700">
                    {l.field || <span className="text-ink-400">-</span>}
                    {l.team_size && <div className="text-[12px] text-ink-500">{TEAM_SIZE_LABEL[l.team_size]}</div>}
                  </td>
                  <td className="px-4 py-3 text-ink-700">{DIRECTION_LABEL[l.direction] ?? <span className="text-ink-400">-</span>}</td>
                  <td className="px-4 py-3 text-ink-700 text-[12.5px]" data-testid="lead-via">
                    {l.partner_id && partnerOf.get(l.partner_id) ? partnerOf.get(l.partner_id)!.name : l.source || <span className="text-ink-400">{isManualLead(l) ? "לא ידוע" : "-"}</span>}
                  </td>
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
