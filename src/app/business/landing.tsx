"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowDown, Bot, CreditCard, Globe, Handshake, MessageCircle, ShoppingBag, Users, Workflow, Zap } from "lucide-react";
import { Logo } from "@/components/ui";
import { LeadForm } from "./lead-form";

/*
  The business owners' page. One idea, told the way the mail tells it: once you
  bent yourself to other people's software - today you build your own. The hero
  is a door that opens on arrival (the brand's promise, ״פותחים לך דלת לחלום״),
  the dream behind it rises card by card; the ״פעם / היום״ contrast, the two
  ways to work with us, and the questionnaire. Everything below the hero rises
  into view as she scrolls (IntersectionObserver). No login anywhere.
*/
const STAGE = "bg-[linear-gradient(135deg,#3B3F93_0%,#2E2E6E_55%,#262457_100%)]";
const DREAM = [
  { icon: ShoppingBag, label: "הזמנות" },
  { icon: Users, label: "לקוחות" },
  { icon: CreditCard, label: "סליקה" },
  { icon: Bot, label: "בוטים" },
  { icon: Workflow, label: "אוטומציות" },
  { icon: Globe, label: "אתר ללקוחות" },
];
const PAST = [
  "השתמשת במערכות CRM, סליקה וניהול - והתאמת את עצמך אליהן.",
  "ניהלת נתונים בגוגל דרייב ובגוגל שיטס, ושיתפת בין כל חברות הצוות.",
  "חיברת אוטומציות עסקיות וניהלת בראש מתי קורה מה.",
  "חלום של מערכת ממוחשבת מקצה לקצה היה חלום יקר מדי.",
];
const BUILD = ["הזמנות", "לקוחות", "שיחות", "סליקה", "תוכן מקצועי", "בוטים", "אתר חיצוני ללקוחות", "תקשורת ממוחשבת"];

function useReveal(root: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.classList.add("oc-biz-js");
    const targets = el.querySelectorAll<HTMLElement>(".oc-biz-reveal");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting || e.boundingClientRect.bottom < 0) {
            e.target.classList.add("oc-biz-in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.1 }
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, [root]);
}

export function Landing() {
  const root = useRef<HTMLDivElement | null>(null);
  useReveal(root);

  return (
    <div ref={root} dir="rtl" className="oc-biz min-h-screen bg-[#FBF9FD] text-ink-1000">
      {/* ── top bar ── */}
      <header className="bg-white/90 backdrop-blur border-b border-ink-100">
        <div className="mx-auto max-w-[1080px] px-5 py-3 flex items-center justify-between gap-4">
          <Link href="/" aria-label="קהילת קוד פתוח - לדף הבית" className="shrink-0">
            <Logo width={104} priority />
          </Link>
          <nav className="flex items-center gap-3 text-[13.5px] font-semibold">
            <Link href="/" className="hidden sm:inline text-ink-700 hover:text-brand-purple">
              הקהילה
            </Link>
            <a href="#form" className="inline-flex items-center rounded-full bg-brand-gradient text-white px-4 py-2 shadow-glow-pink hover:brightness-105 transition">
              לפגישת היכרות
            </a>
          </nav>
        </div>
      </header>

      {/* ── the stage: the door ── */}
      <section className={`relative overflow-hidden text-white ${STAGE}`} data-testid="biz-hero">
        <span aria-hidden className="oc-arena-sheen absolute inset-x-0 top-0 h-[3px]" />
        <span aria-hidden className="oc-arena-drift pointer-events-none absolute -top-24 -start-20 h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(224,65,141,0.45)_0%,rgba(224,65,141,0)_70%)] blur-2xl" />
        <span aria-hidden className="oc-arena-drift pointer-events-none absolute -bottom-32 -end-24 h-[460px] w-[460px] rounded-full bg-[radial-gradient(circle,rgba(255,209,102,0.32)_0%,rgba(255,209,102,0)_70%)] blur-2xl [animation-delay:-4s]" />
        <div className="relative mx-auto max-w-[1080px] px-5 pt-12 pb-16 md:pt-16 md:pb-24 grid grid-cols-1 md:grid-cols-[1.15fr_0.85fr] gap-10 md:gap-8 items-center">
          <div>
            <span className="oc-arena-in inline-flex items-center rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[12.5px] font-semibold text-white/90">
              לבעלות עסקים
            </span>
            <h1 className="mt-4 font-display font-black leading-[0.98] tracking-[-0.02em] text-[46px] sm:text-[62px] md:text-[76px]">
              <span className="block oc-arena-in [animation-delay:120ms]">קוד פתוח</span>
              <span className="block oc-arena-in [animation-delay:260ms] text-[0.62em] leading-[1.1] mt-2 font-extrabold">
                פותחים לך דלת <span className="oc-biz-grad-text-warm">לחלום</span>
              </span>
            </h1>
            <p className="oc-arena-in [animation-delay:400ms] mt-6 text-[17px] md:text-[19px] text-white/85 leading-relaxed max-w-[44ch]">
              בעלת עסק? עדיין משתמשת במגוון תוכנות שמישהו אחר תכנן? יש לך אוטומציות - אבל אין מערכת אחת שמנהלת הכול?
              {" "}
              <br className="hidden sm:block" />
              בואי לבנות מערכת שמנהלת את העסק שלך מקצה לקצה - לפי איך שאת אוהבת לעבוד, ולא לפי איך שהחליטו בשבילך.
            </p>
            <div className="oc-arena-in [animation-delay:520ms] mt-7 flex flex-wrap items-center gap-3">
              <a href="#form" className="inline-flex items-center gap-2 rounded-full bg-white text-brand-indigo-deep font-display font-black text-[15.5px] px-6 py-3 shadow-md hover:-translate-y-0.5 transition" data-testid="biz-cta">
                לפגישת היכרות ללא התחייבות
              </a>
              <a href="#how" className="inline-flex items-center gap-1.5 rounded-full border border-white/40 text-white font-semibold text-[14.5px] px-5 py-3 hover:bg-white/10 transition">
                איך זה עובד <ArrowDown size={15} />
              </a>
            </div>
            <ul className="oc-arena-in [animation-delay:640ms] mt-7 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] font-semibold text-white/80">
              <li>בנייה חד-פעמית או שותפה טכנולוגית קבועה</li>
              <li aria-hidden className="text-white/35">·</li>
              <li>מפתחות מקהילת קוד פתוח</li>
              <li aria-hidden className="text-white/35">·</li>
              <li>בליווי העמותה</li>
            </ul>
          </div>

          {/* the door */}
          <div className="oc-door-scene relative mx-auto w-[250px] h-[370px] sm:w-[290px] sm:h-[420px]" aria-hidden data-testid="biz-door">
            <span className="oc-door-glow absolute -start-14 top-1/2 -translate-y-1/2 font-mono font-bold text-[150px] leading-none text-white/15 select-none">&lt;</span>
            <span className="oc-door-glow absolute -end-14 top-1/2 -translate-y-1/2 font-mono font-bold text-[150px] leading-none text-white/15 select-none">&gt;</span>
            <span className="oc-door-light absolute -bottom-24 inset-x-[-18%] h-32" />
            {/* the frame */}
            <div className="oc-door-frame absolute -inset-3 rounded-[28px] bg-brand-gradient shadow-[0_30px_80px_rgba(17,16,42,0.55)]">
              {/* the opening - the dream */}
              <div className="absolute inset-3 rounded-[20px] overflow-hidden bg-[linear-gradient(165deg,#FFF7EE_0%,#FDECF3_48%,#ECEEF8_100%)]">
                <span className="oc-door-glow absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_30%,rgba(255,209,102,0.55)_0%,rgba(255,255,255,0)_70%)]" />
                <div className="relative h-full grid grid-cols-2 content-center gap-3 p-5 text-ink-1000">
                  {DREAM.map((d, i) => (
                    <div
                      key={d.label}
                      className="oc-dream-item rounded-[14px] bg-white/85 border border-white shadow-sm px-3 py-3 flex flex-col items-center gap-1.5 text-center"
                      style={{ animationDelay: `${1900 + i * 140}ms` }}
                    >
                      <span className="oc-dream-bob inline-flex h-9 w-9 items-center justify-center rounded-full bg-tint-purple text-brand-purple" style={{ animationDelay: `${i * 0.6}s` }}>
                        <d.icon size={18} />
                      </span>
                      <span className="font-display font-bold text-[12.5px] leading-tight">{d.label}</span>
                    </div>
                  ))}
                </div>
                {/* the leaf, hinged on the start edge */}
                <div className="oc-door-leaf absolute inset-0 rounded-[20px] bg-[linear-gradient(180deg,#34367F_0%,#2A2A66_100%)] border border-white/10 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
                  <span className="absolute inset-x-6 top-6 h-[34%] rounded-[12px] border-2 border-white/12" />
                  <span className="absolute inset-x-6 bottom-6 h-[34%] rounded-[12px] border-2 border-white/12" />
                  <span className="absolute end-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-[#FFD166] shadow-[0_0_14px_rgba(255,209,102,0.9)]" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── once / today ── */}
      <section id="how" className="mx-auto max-w-[1080px] px-5 py-14 md:py-20 grid grid-cols-1 md:grid-cols-2 gap-8 md:gap-12 items-start scroll-mt-6">
        <div>
          <h2 className="oc-biz-reveal font-display font-black text-[30px] md:text-[38px] leading-tight text-ink-1000">
            העולם זז קדימה.
            <br />
            ואת לא צריכה להישאר מאחור.
          </h2>
          <ul className="mt-7 flex flex-col gap-4">
            {PAST.map((line, i) => (
              <li key={line} className="oc-biz-reveal flex items-start gap-3" style={{ transitionDelay: `${i * 90}ms` }}>
                <span className="mt-1 shrink-0 rounded-full bg-ink-100 text-ink-500 font-display font-black text-[12px] px-2.5 py-0.5">פעם</span>
                <span className="oc-biz-past text-[16px] text-ink-700 leading-relaxed">{line}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="oc-biz-reveal relative rounded-[28px] bg-white border border-[#DDC9EC] shadow-md px-7 py-8 md:px-9 md:py-10 overflow-hidden" style={{ transitionDelay: "160ms" }}>
          <span aria-hidden className="absolute inset-x-0 top-0 h-[4px] bg-brand-gradient" />
          <span className="inline-flex rounded-full bg-tint-pink text-brand-pink-deep font-display font-black text-[12.5px] px-3 py-1">היום</span>
          <h3 className="mt-3 font-display font-black text-[34px] md:text-[42px] leading-none oc-biz-grad-text">הכול השתנה</h3>
          <p className="mt-4 text-[16.5px] text-ink-900 leading-relaxed">
            מהפכת ה-Vibe Coding ועמותת קוד פתוח מאפשרות לך להגשים את החלום: מערכת מותאמת אישית שמנהלת את העסק שלך מקצה לקצה.
          </p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {BUILD.map((b) => (
              <li key={b} className="rounded-full border border-ink-200 bg-ink-50 px-3 py-1 text-[13.5px] font-semibold text-ink-900">
                {b}
              </li>
            ))}
            <li className="rounded-full bg-brand-gradient text-white px-3 py-1 text-[13.5px] font-semibold">וכל מה שתעלי בדעתך</li>
          </ul>
          <p className="mt-6 text-[16.5px] font-bold text-ink-1000 leading-relaxed">
            והכי חשוב - לפי איך שאת אוהבת לעבוד, ולא לפי איך שהחליטו בשבילך.
          </p>
        </div>
      </section>

      {/* ── the two ways ── */}
      <section className="bg-white border-y border-ink-100">
        <div className="mx-auto max-w-[1080px] px-5 py-14 md:py-20">
          <h2 className="oc-biz-reveal font-display font-black text-[28px] md:text-[36px] leading-tight text-ink-1000 text-center">
            מוזמנת לבחור את הדרך שמתאימה לך
          </h2>
          <div className="mt-9 grid grid-cols-1 md:grid-cols-2 gap-5">
            <article className="oc-biz-reveal rounded-[24px] border border-ink-200 bg-[linear-gradient(160deg,#FDECF3_0%,#F2EBF7_55%,#ECEEF8_100%)] p-7 flex flex-col gap-3" style={{ transitionDelay: "80ms" }}>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-indigo shadow-sm">
                <Zap size={20} />
              </span>
              <h3 className="font-display font-black text-[22px] text-ink-1000">בנייה חד-פעמית של מערכת</h3>
              <p className="text-[15.5px] text-ink-700 leading-relaxed">
                במחיר משתלם. מגדירות יחד מה העסק צריך, בונות - ומוסרות לך מערכת שעובדת בדיוק כמו שאת עובדת.
              </p>
            </article>
            <article className="oc-biz-reveal rounded-[24px] border border-ink-200 bg-[linear-gradient(160deg,#ECEEF8_0%,#F2EBF7_50%,#FDECF3_100%)] p-7 flex flex-col gap-3" style={{ transitionDelay: "180ms" }}>
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white text-brand-pink-deep shadow-sm">
                <Handshake size={20} />
              </span>
              <h3 className="font-display font-black text-[22px] text-ink-1000">שותפה טכנולוגית קבועה</h3>
              <p className="text-[15.5px] text-ink-700 leading-relaxed">
                יושבת בעסק שלך ומטפלת בכל התפעול הטכנולוגי - בתשלום חודשי קבוע. המערכת גדלה ומשתנה יחד עם העסק.
              </p>
            </article>
          </div>
          <div className="oc-biz-reveal mt-8 mx-auto max-w-[720px] text-center" style={{ transitionDelay: "260ms" }}>
            <p className="font-display font-black text-[22px] text-ink-1000">איזו דרך לבחור? בשביל זה אנחנו כאן.</p>
            <p className="mt-2 text-[16px] text-ink-700 leading-relaxed">
              נשב איתך ונבין מה העסק שלך דורש ועד כמה הוא דינמי ומשתנה. כי בסוף - רק את יודעת מה נכון לך באמת.
            </p>
            <p className="mt-4 inline-flex items-center gap-2 text-[13.5px] font-semibold text-ink-500">
              <MessageCircle size={15} /> הפרויקט מתבצע על ידי מפתחת מקהילת קוד פתוח, בליווי העמותה.
            </p>
          </div>
        </div>
      </section>

      {/* ── the questionnaire ── */}
      <section id="form" className="mx-auto max-w-[1080px] px-5 py-14 md:py-20 scroll-mt-6">
        <div className="oc-biz-reveal mx-auto max-w-[760px] rounded-[28px] bg-white border border-ink-200 shadow-md overflow-hidden">
          <div className={`${STAGE} text-white px-7 py-7 md:px-9`}>
            <h2 className="font-display font-black text-[28px] md:text-[34px] leading-tight">בואי נכיר את העסק שלך</h2>
            <p className="mt-2 text-[15.5px] text-white/85 leading-relaxed">
              כדי שנגיע לפגישה מוכנות ונוכל לחשוב יחד על הפתרון המתאים לך - נשמח לכמה פרטים קצרים. פגישת ההיכרות ללא התחייבות.
            </p>
          </div>
          <div className="px-6 py-7 md:px-9 md:py-8">
            <LeadForm />
          </div>
        </div>
      </section>

      <footer className="border-t border-ink-100 bg-white">
        <div className="mx-auto max-w-[1080px] px-5 py-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[13.5px] text-ink-500">
          <span className="font-semibold text-ink-700">עמותת קוד פתוח</span>
          <span aria-hidden>·</span>
          <a href="mailto:office@opencode.org.il" dir="ltr" className="hover:text-brand-purple hover:underline">
            office@opencode.org.il
          </a>
          <span aria-hidden>·</span>
          <Link href="/" className="hover:text-brand-purple hover:underline">
            הקהילה
          </Link>
          <span aria-hidden>·</span>
          <Link href="/privacy" className="hover:text-brand-purple hover:underline">
            פרטיות
          </Link>
        </div>
      </footer>
    </div>
  );
}
