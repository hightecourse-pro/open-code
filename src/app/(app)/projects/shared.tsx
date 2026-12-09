import { Handshake, HeartHandshake, Zap } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { ENGAGEMENT_LABEL, formatNis, type PayView } from "@/lib/freelance";
import type { FreelanceEngagement } from "@/types/database";

/** The engagement kind as a badge - lightning for a one-off, a handshake for a standing partner. */
export function EngagementBadge({ engagement, percent, className }: { engagement: FreelanceEngagement; percent?: number | null; className?: string }) {
  const Icon = engagement === "partner" ? Handshake : Zap;
  return (
    <Badge variant={engagement === "partner" ? "pink" : "indigo"} className={cn("px-2.5 py-1 text-[11.5px]", className)}>
      <Icon size={12} />
      {ENGAGEMENT_LABEL[engagement]}
      {engagement === "partner" && percent ? ` · ${percent}% משרה` : ""}
    </Badge>
  );
}

/**
 * The money, said plainly (the owner, 9/12: ״צריך להיות ברור ש-10% מהתשלום הוא
 * לעמותה על הליווי״): the headline amount, then her part and the community's
 * part side by side - on the card compact, on the project page in full.
 */
export function PayBox({ pay, size = "card", className }: { pay: PayView | null; size?: "card" | "full"; className?: string }) {
  if (!pay) {
    return (
      <div className={cn("rounded-[14px] bg-ink-50 border border-ink-200 px-4 py-3 text-[13px] text-ink-700", className)}>
        התשלום נקבע בשיחה עם בעל העסק - הפרטים בראיון.
      </div>
    );
  }
  const full = size === "full";
  return (
    <div
      className={cn(
        "rounded-[16px] border border-[#DDC9EC] bg-[linear-gradient(135deg,#FDECF3_0%,#F2EBF7_55%,#ECEEF8_100%)]",
        full ? "px-5 py-4" : "px-4 py-3",
        className
      )}
      data-testid="project-pay"
    >
      <div className="flex items-baseline gap-2 flex-wrap">
        <span className={cn("font-display font-black text-ink-1000 leading-none", full ? "text-[34px]" : "text-[24px]")} dir="ltr">
          {pay.headline}
        </span>
        <span className="text-[12.5px] font-semibold text-ink-700">{pay.caption}</span>
      </div>
      <div className={cn("mt-2 grid gap-2", full ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2")}>
        <div className="rounded-[10px] bg-white/80 px-3 py-1.5">
          <div className="text-[11px] font-semibold text-ink-500">לך {pay.per}</div>
          <div className="font-display font-black text-[16px] text-brand-purple" dir="ltr">
            {formatNis(pay.freelancer)}
          </div>
        </div>
        <div className="rounded-[10px] bg-white/80 px-3 py-1.5">
          <div className="text-[11px] font-semibold text-ink-500 inline-flex items-center gap-1">
            <HeartHandshake size={11} className="text-brand-pink-deep" /> לעמותה על הליווי ({pay.sharePercent}%)
          </div>
          <div className="font-display font-black text-[16px] text-ink-900" dir="ltr">
            {formatNis(pay.community)}
          </div>
        </div>
      </div>
      {full && (
        <p className="text-[12.5px] text-ink-700 mt-2.5 leading-relaxed">
          בעל העסק משלם <b dir="ltr">{formatNis(pay.total)}</b> {pay.per}. {pay.sharePercent}% מהסכום הולכים לעמותת קוד פתוח על הליווי - תיאום מול
          בעל העסק, גיבוי מקצועי לאורך הדרך ושיחת התנעה. השאר, <b dir="ltr">{formatNis(pay.freelancer)}</b>, שלך.
        </p>
      )}
    </div>
  );
}

/** The arena's one-sentence promise about the community's share - the same words everywhere. */
export function ShareNote({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-[16px] border border-[#F2BBC8] bg-tint-pink/60 px-4 py-3", className)} data-testid="share-note">
      <span className="w-9 h-9 rounded-full bg-white flex items-center justify-center shrink-0 text-brand-pink-deep shadow-sm">
        <HeartHandshake size={18} />
      </span>
      <div className="text-[13.5px] text-ink-900 leading-relaxed">
        <b className="font-display">10% מהתשלום לעמותה - על הליווי.</b> כל פרויקט בזירה מלווה על ידי צוות קוד פתוח: אנחנו מתאמות מול בעל העסק,
        מגבות אותך מקצועית ופותחות את הפרויקט יחד איתך. בכל כרטיס רואים מראש בדיוק מה הסכום שלך ומה חלק העמותה.
      </div>
    </div>
  );
}

const STEPS: { n: string; title: string; body: string }[] = [
  { n: "1", title: "בוחרת פרויקט", body: "קוראת מה בעל העסק צריך, מה הטכנולוגיות ומה התשלום." },
  { n: "2", title: "מגישה מועמדות", body: "כמה שאלות קצרות, ולמה דווקא את. לוקח כמה דקות." },
  { n: "3", title: "ראיון זום איתנו", body: "שיחה קצרה עם הצוות - על הפרויקט ועלייך." },
  { n: "4", title: "נבחרת ומתחילות", body: "שיחת התנעה עם בעל העסק, ואנחנו איתך לאורך כל הדרך." },
];

/** The four steps of the arena, as a strip. */
export function HowItWorks({ className }: { className?: string }) {
  return (
    <ol className={cn("grid grid-cols-2 lg:grid-cols-4 gap-2.5", className)} aria-label="איך זה עובד">
      {STEPS.map((s) => (
        <li key={s.n} className="relative bg-white border border-ink-200 rounded-[16px] px-4 pt-4 pb-3 shadow-sm overflow-hidden">
          <span className="absolute -top-3 -end-1 font-display font-black text-[64px] leading-none text-ink-100 select-none" aria-hidden>
            {s.n}
          </span>
          <div className="relative font-display font-black text-[14.5px] text-ink-1000">{s.title}</div>
          <p className="relative text-[12.5px] text-ink-700 leading-relaxed mt-1">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}
