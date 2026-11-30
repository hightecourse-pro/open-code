import { courseLockUntil } from "@/lib/payments/course-lock";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireCommunityAccess } from "@/lib/auth";
import { currentSubscription } from "@/lib/payments/subscription";
import { createAdminClient } from "@/lib/supabase/admin";
import { renderStamp } from "@/lib/request-stamp";
import { getPricing } from "@/lib/payments/pricing";
import { SubscriptionCard } from "@/components/patterns/subscription-card";

export const metadata: Metadata = { title: "המנוי שלי" };
export const dynamic = "force-dynamic";

/**
 * The subscription's own screen (PM: out of the profile, into the menu).
 * Mentors and staff never pay - the sidebar hides the item for mentors and
 * this covers a typed-in URL.
 */
export default async function SubscriptionPage() {
  const profile = await requireCommunityAccess();
  if (profile.role === "mentor") redirect("/profile");

  // Staff don't pay (the owner, 30/8: "אם אני צוות למה המנוי פעיל בתשלום?") -
  // an admin sees a staff notice, never billing details.
  if (profile.role === "admin") {
    return (
      <div className="flex flex-col gap-5 max-w-2xl">
        <div>
          <span className="font-mono text-xs text-brand-pink-deep">&lt;מנוי/&gt;</span>
          <h1 className="font-display text-[28px] font-black text-ink-1000 mt-1">המנוי שלי</h1>
        </div>
        <div className="bg-white border border-ink-200 rounded-[18px] p-6 shadow-sm text-[14.5px] text-ink-700">
          חשבון צוות 💜 הכול פתוח לך בלי מנוי ובלי תשלום - אין כאן מה לנהל.
        </div>
      </div>
    );
  }

  // Her current row (live first) - never maybeSingle(): a member with the
  // duplicate keva-grace rows beside her paid month has three rows, and the
  // page used to tell her "אין לך מנוי" (חנה הופמן, 21/10).
  const [subscription, pricing] = await Promise.all([currentSubscription(profile.id), getPricing()]);
  // The annual course locks the cancel for a year from its payment (the owner, 30/11).
  const lockedUntil = subscription?.status === "active" ? ((await courseLockUntil(profile.id))?.toISOString() ?? null) : null;

  // Renewal-off that came from a LIMITED KEVA (charge-limited in Nedarim) is
  // not something SHE did - the card must not say "ביטלת" (the owner, 16/9,
  // after נחמה וולפא was alarmed by exactly that wording).
  let limitedKeva = false;
  if (subscription?.canceled_at) {
    const { renewalOffFromLimitedKeva } = await import("@/lib/payments/subscription");
    limitedKeva = await renewalOffFromLimitedKeva(subscription);
  }

  // The minutes between the standing order's setup and Nedarim's first charge:
  // the row holds the 3-day safety window, and ״מתחדש אוטומטית ב-<בעוד 3 ימים>״
  // read as a mistake (ברכה ה., 16.11: ״אם היום עשיתי מנוי איך החיוב הבא יהיה
  // ב-19.11?״). Nothing was charged yet → the card says the charge is on its way.
  let awaitingFirstCharge = false;
  if (subscription && subscription.status === "active" && !subscription.canceled_at) {
    const setupAgeMs = renderStamp() - new Date(subscription.created_at).getTime();
    if (setupAgeMs < 4 * 24 * 3600 * 1000) {
      const { data: charged } = await createAdminClient().from("payments").select("id").eq("subscription_id", subscription.id).eq("status", "succeeded").gt("amount_agorot", 0).limit(1);
      awaitingFirstCharge = (charged ?? []).length === 0;
    }
  }

  return (
    <div className="flex flex-col gap-5 max-w-2xl">
      <div>
        <span className="font-mono text-xs text-brand-pink-deep">&lt;מנוי/&gt;</span>
        <h1 className="font-display text-[28px] font-black text-ink-1000 mt-1">המנוי שלי</h1>
        <p className="t-body-sm text-ink-700">
          כל מה שקשור לתשלום והחידוש - במקום אחד, בשליטה שלך.
        </p>
      </div>

      {subscription ? (
        <SubscriptionCard
          status={subscription.status}
          periodEnd={subscription.current_period_end}
          canceledAt={subscription.canceled_at}
          limitedKeva={limitedKeva}
          awaitingFirstCharge={awaitingFirstCharge}
          lockedUntil={lockedUntil}
          priceShekels={Math.round(pricing.monthlyAgorot / 100)}
        />
      ) : (
        <div className="bg-white border border-ink-200 rounded-[18px] p-6 shadow-sm text-[14.5px] text-ink-700">
          עדיין אין לך מנוי פעיל - עם מנוי נפתחים הקורסים, ההקלטות, הצ&apos;אט וכלי ה-AI 💜{" "}
          <a href="/join" className="text-brand-purple font-semibold">
            להצטרפות ←
          </a>
        </div>
      )}
    </div>
  );
}
