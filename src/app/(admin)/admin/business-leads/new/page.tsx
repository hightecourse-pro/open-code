import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, PencilLine } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import type { BusinessPartner } from "@/types/database";
import { ManualLeadForm } from "./manual-lead-form";

export const metadata: Metadata = { title: "פנייה ידנית - פניות מעסקים" };
export const dynamic = "force-dynamic";

/**
 * פנייה ידנית (the owner, 29/12): a business owner who phoned or wrote, typed
 * in by the team. Every field of the questionnaire is here, plus the channel
 * she came on and the publication that brought her - and the lead wears
 * ״נוספה ידנית״ wherever it shows.
 */
export default async function NewBusinessLeadPage() {
  await requireRole("admin");
  const { data } = await createAdminClient().from("business_partners").select("*").order("is_default", { ascending: false }).order("created_at", { ascending: true });
  const partners = ((data ?? []) as BusinessPartner[]).map((p) => ({ id: p.id, name: p.name, is_default: p.is_default, is_active: p.is_active }));
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

  return (
    <div className="flex flex-col gap-5">
      <Link href="/admin/business-leads" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-purple hover:underline self-start">
        <ArrowRight size={15} /> לכל הפניות
      </Link>
      <div>
        <h1 className="font-display text-[28px] font-black text-ink-1000 inline-flex items-center gap-2">
          <PencilLine size={24} className="text-brand-pink-deep" /> פנייה ידנית
        </h1>
        <p className="text-sm text-ink-500 mt-1 max-w-[720px]">
          בעלת עסק שהתקשרה או כתבה, במקום למלא את השאלון בדף. הפנייה תסומן ״נוספה ידנית״ עם הערוץ שבו הגיעה והפרסום שהביא אותה, ותופיע ברשימה כמו כל פנייה. לא נשלח לה מייל ולא יוצאת התראה לצוות - הצוות כבר מדבר איתה.
        </p>
      </div>
      <ManualLeadForm partners={partners} today={today} />
    </div>
  );
}
