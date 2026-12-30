import type { ReactNode } from "react";
import { Handshake, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { ENGAGEMENT_LABEL, formatNis, type PayView } from "@/lib/freelance";
import type { FreelanceEngagement } from "@/types/database";
import { CountNis } from "./count-nis";

/** The engagement kind as a small label - lightning for a one-off, a handshake for a standing partner. */
export function EngagementLabel({ engagement, percent, light, className }: { engagement: FreelanceEngagement; percent?: number | null; light?: boolean; className?: string }) {
  const Icon = engagement === "partner" ? Handshake : Zap;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12.5px] font-bold",
        light ? "text-white/85" : engagement === "partner" ? "text-brand-pink-deep" : "text-brand-indigo",
        className
      )}
    >
      <Icon size={13} />
      {ENGAGEMENT_LABEL[engagement]}
      {engagement === "partner" && percent ? ` · ${percent}% משרה` : ""}
    </span>
  );
}

/** The soft brand wash of the stub and the pay band - pink to indigo, light (the owner, 9/12: ״פחות שחור״). */
const WASH = "bg-[linear-gradient(160deg,#FDECF3_0%,#F2EBF7_55%,#ECEEF8_100%)]";

/**
 * The money, said once and plainly (the owner, 9/12: ״צריך להיות ברור ש-10%
 * מהתשלום הוא לעמותה על הליווי״): what the business owner pays, then her part
 * and the community's part. On the board it is the stub of the ticket, torn
 * off along a perforation; on the project page a wide band. The big figure
 * counts up on arrival.
 */
export function PayStub({ pay, size, children, className }: { pay: PayView | null; size: "card" | "full"; children?: ReactNode; className?: string }) {
  // The big figure is the amount alone; ״לחודש״ joins the caption so the figure never wraps.
  const caption = pay ? (pay.per === "לחודש" ? `${pay.per} · ${pay.caption}` : pay.caption) : "";
  if (size === "full") {
    return (
      <div className={cn("relative overflow-hidden rounded-[22px] border border-[#DDC9EC] px-6 py-5 flex flex-wrap items-center gap-x-8 gap-y-4 text-ink-1000", WASH, className)} data-testid="project-pay">
        {pay ? (
          <>
            <div>
              <CountNis value={pay.total} className="block font-display font-black text-[40px] leading-none tabular-nums" />
              <div className="text-[13px] text-ink-700 mt-1.5">{caption}</div>
            </div>
            <span aria-hidden className="hidden sm:block h-10 w-px bg-[#DDC9EC]" />
            <div>
              <div className="text-[12px] font-semibold text-ink-500">לך {pay.per}</div>
              <div className="font-display font-black text-[24px] leading-tight tabular-nums text-brand-purple" dir="ltr">
                {formatNis(pay.freelancer)}
              </div>
            </div>
            <div>
              <div className="text-[12px] font-semibold text-ink-500">לעמותה · {pay.sharePercent}% · תיאום, ייעוץ וליווי מקצועי מול הלקוח</div>
              <div className="font-display font-black text-[24px] leading-tight tabular-nums text-ink-900" dir="ltr">
                {formatNis(pay.community)}
              </div>
            </div>
          </>
        ) : (
          <div className="text-[14px]">
            <div className="font-display font-black text-[20px]">התשלום נקבע בשיחה עם בעל העסק</div>
            <div className="text-ink-700 mt-1">10% ממנו לעמותה, על תיאום, ייעוץ וליווי מקצועי מול הלקוח. השאר שלך.</div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative p-5 flex flex-col gap-3 text-ink-1000",
        WASH,
        // the perforation: on top when the stub sits under the brief, on the start edge beside it
        "border-t border-dashed border-ink-300 md:border-t-0 md:border-s",
        className
      )}
      data-testid="project-pay"
    >
      <Notch className="-top-3 -start-3" />
      <Notch className="-top-3 -end-3 md:top-auto md:end-auto md:-bottom-3 md:-start-3" />
      {pay ? (
        <>
          <div>
            <CountNis value={pay.total} className="block font-display font-black text-[30px] leading-none tabular-nums" />
            <div className="text-[12.5px] text-ink-700 mt-1">{caption}</div>
          </div>
          <div className="border-t border-[#DDC9EC] pt-2.5 flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[12px] text-ink-500">לך {pay.per}</span>
              <b className="font-display text-[18px] font-black tabular-nums text-brand-purple" dir="ltr">
                {formatNis(pay.freelancer)}
              </b>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[12px] text-ink-500">לעמותה · {pay.sharePercent}%</span>
              <b className="text-[14px] font-bold tabular-nums text-ink-900" dir="ltr">
                {formatNis(pay.community)}
              </b>
            </div>
            <div className="text-[11px] text-ink-500 leading-snug -mt-1">על תיאום, ייעוץ וליווי מקצועי מול הלקוח</div>
          </div>
        </>
      ) : (
        <div>
          <div className="font-display font-black text-[16px] leading-snug">התשלום נקבע בשיחה</div>
          <div className="text-[12px] text-ink-700 mt-1">10% ממנו לעמותה, על תיאום, ייעוץ וליווי מקצועי מול הלקוח</div>
        </div>
      )}
      {children && <div className="mt-auto pt-1 flex flex-col gap-2">{children}</div>}
    </div>
  );
}

/** The bite at each end of the perforation - the page's own ground, so the ticket looks torn. */
function Notch({ className }: { className: string }) {
  return <span aria-hidden className={cn("absolute w-6 h-6 rounded-full bg-ink-50 border border-ink-200", className)} />;
}

/** Two soft lights on the stage - pink and indigo, drifting slowly. */
export function Glow() {
  return (
    <>
      <span aria-hidden className="oc-arena-drift absolute -top-24 -end-16 w-80 h-80 rounded-full bg-[radial-gradient(closest-side,rgba(224,65,141,0.62),transparent_72%)] pointer-events-none" />
      <span aria-hidden className="oc-arena-drift absolute -bottom-36 start-1/4 w-[26rem] h-[26rem] rounded-full bg-[radial-gradient(closest-side,rgba(255,209,102,0.28),transparent_72%)] pointer-events-none [animation-delay:-5s]" />
    </>
  );
}
