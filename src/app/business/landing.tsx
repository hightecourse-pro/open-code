"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, Bot, CreditCard, Globe, ShoppingBag, Users, Workflow } from "lucide-react";
import { Logo } from "@/components/ui";
import { LeadForm } from "./lead-form";

/*
  The business owners' page (the owner, 18/12, second round: ״יותר מידי מלל עד
  שמגיעים לטופס… התכוונתי שתיקח את ההתחלה רק… לא רואה אנימציות… הדף לא מושך״).
  Two screens only: the stage, then the questionnaire. The stage never stands
  still - the door keeps opening on the dream and closing again, code glyphs
  float up through the lights, the brand name carries a moving shine, one line
  types what the system will run. The copy is the mail's opening alone.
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
// ״…שמנהלת את ה<מילה>״ - every word takes the ה prefix.
const WORDS = ["הזמנות", "לקוחות", "סליקה", "שיחות", "בוטים", "אוטומציות", "אתר", "תוכן", "עסק"];
// Code glyphs rising through the stage - fixed so server and client agree; negative delays = mid-flight at load.
const GLYPHS = [
  { t: "</>", x: 5, size: 34, dur: 22, delay: -3 },
  { t: "<", x: 13, size: 54, dur: 26, delay: -11 },
  { t: "{ }", x: 22, size: 26, dur: 19, delay: -7 },
  { t: ">", x: 30, size: 44, dur: 24, delay: -15 },
  { t: "</>", x: 40, size: 22, dur: 18, delay: -1 },
  { t: ";", x: 47, size: 40, dur: 21, delay: -9 },
  { t: "<", x: 56, size: 30, dur: 25, delay: -13 },
  { t: "( )", x: 63, size: 24, dur: 20, delay: -5 },
  { t: "</>", x: 72, size: 48, dur: 27, delay: -17 },
  { t: ">", x: 80, size: 28, dur: 19, delay: -2 },
  { t: "=>", x: 88, size: 32, dur: 23, delay: -12 },
  { t: "{ }", x: 95, size: 20, dur: 17, delay: -6 },
];

/** One line that keeps typing what the system will run - the words from the mail. */
function TypeWords() {
  const [text, setText] = useState(WORDS[0]);
  useEffect(() => {
    let wi = 0;
    let len = WORDS[0].length;
    let phase: "hold" | "del" | "type" = "hold";
    let timer = 0;
    const step = () => {
      if (phase === "hold") {
        phase = "del";
        timer = window.setTimeout(step, 1500);
        return;
      }
      if (phase === "del") {
        len -= 1;
        setText(WORDS[wi].slice(0, len));
        if (len <= 0) {
          wi = (wi + 1) % WORDS.length;
          phase = "type";
        }
        timer = window.setTimeout(step, 45);
        return;
      }
      len += 1;
      setText(WORDS[wi].slice(0, len));
      if (len >= WORDS[wi].length) phase = "hold";
      timer = window.setTimeout(step, 85);
    };
    timer = window.setTimeout(step, 1200);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <span className="oc-type oc-biz-grad-text-warm" data-testid="biz-type">
      {text}
      <span className="oc-caret text-white" aria-hidden>
        |
      </span>
    </span>
  );
}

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
      // threshold 0: the questionnaire card is taller than a phone screen, so a ratio
      // threshold would leave it invisible until much of it had scrolled in.
      { rootMargin: "0px 0px -40px 0px", threshold: 0 }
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
        <div className="mx-auto max-w-[1120px] px-5 py-3 flex items-center justify-between gap-4">
          <Link href="/" aria-label="קהילת קוד פתוח - לדף הבית" className="shrink-0">
            <Logo width={104} priority />
          </Link>
          <a href="#form" className="inline-flex items-center rounded-full bg-brand-gradient text-white text-[13.5px] font-semibold px-4 py-2 shadow-glow-pink hover:brightness-105 transition">
            לפגישת היכרות
          </a>
        </div>
      </header>

      {/* ── the stage ── */}
      <section className={`relative overflow-hidden text-white ${STAGE}`} data-testid="biz-hero">
        <span aria-hidden className="oc-arena-sheen absolute inset-x-0 top-0 h-[3px]" />
        <span aria-hidden className="oc-aurora oc-aurora-a" />
        <span aria-hidden className="oc-aurora oc-aurora-b" />
        <span aria-hidden className="oc-aurora oc-aurora-c" />
        <div aria-hidden className="absolute inset-0 overflow-hidden pointer-events-none" data-testid="biz-glyphs">
          {GLYPHS.map((g, i) => (
            <span
              key={i}
              className="oc-glyph"
              style={{ insetInlineStart: `${g.x}%`, fontSize: g.size, animationDuration: `${g.dur}s`, animationDelay: `${g.delay}s` }}
            >
              {g.t}
            </span>
          ))}
        </div>

        <div className="relative mx-auto max-w-[1120px] px-5 pt-9 pb-20 md:pt-12 md:pb-16 md:min-h-[calc(100svh-66px)] grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr] md:grid-rows-[auto_auto] gap-x-8 gap-y-7 items-center content-center">
          {/* the name */}
          <div className="md:col-start-1 md:row-start-1 md:self-end">
            <span className="oc-arena-in inline-flex items-center rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[12.5px] font-semibold text-white/90">
              לבעלות עסקים
            </span>
            <h1 className="mt-3 font-display font-black leading-[0.95] tracking-[-0.02em]">
              <span className="block oc-arena-in [animation-delay:120ms] oc-biz-shine text-[66px] sm:text-[84px] md:text-[104px]">קוד פתוח</span>
              <span className="block oc-arena-in [animation-delay:260ms] mt-3 text-[26px] sm:text-[32px] md:text-[40px] font-extrabold leading-[1.1]">
                פותחים לך דלת <span className="oc-biz-grad-text-warm">לחלום</span>
              </span>
            </h1>
          </div>

          {/* the door */}
          <div className="md:col-start-2 md:row-start-1 md:row-span-2 justify-self-center">
            <div className="oc-door-scene relative w-[240px] h-[350px] sm:w-[280px] sm:h-[400px] md:w-[320px] md:h-[460px]" aria-hidden data-testid="biz-door">
              <span className="oc-door-bracket absolute -start-16 top-1/2 -translate-y-1/2 font-mono font-bold text-[170px] leading-none select-none">&lt;</span>
              <span className="oc-door-bracket absolute -end-16 top-1/2 -translate-y-1/2 font-mono font-bold text-[170px] leading-none select-none">&gt;</span>
              <span className="oc-door-light absolute -bottom-24 inset-x-[-18%] h-32" />
              <div className="oc-door-frame absolute -inset-3 rounded-[28px] bg-brand-gradient shadow-[0_30px_80px_rgba(17,16,42,0.55)]">
                <div className="absolute inset-3 rounded-[20px] overflow-hidden bg-[linear-gradient(165deg,#FFF7EE_0%,#FDECF3_48%,#ECEEF8_100%)]">
                  <span className="oc-door-glow absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_30%,rgba(255,209,102,0.55)_0%,rgba(255,255,255,0)_70%)]" />
                  <div className="relative h-full grid grid-cols-2 content-center gap-3 p-5 text-ink-1000">
                    {DREAM.map((d, i) => (
                      <div
                        key={d.label}
                        className="oc-dream-item rounded-[14px] bg-white/85 border border-white shadow-sm px-3 py-3 flex flex-col items-center gap-1.5 text-center"
                        style={{ animationDelay: `${i * 0.12}s` }}
                      >
                        <span className="oc-dream-bob inline-flex h-9 w-9 items-center justify-center rounded-full bg-tint-purple text-brand-purple" style={{ animationDelay: `${i * 0.6}s` }}>
                          <d.icon size={18} />
                        </span>
                        <span className="font-display font-bold text-[12.5px] leading-tight">{d.label}</span>
                      </div>
                    ))}
                  </div>
                  <div className="oc-door-leaf absolute inset-0 rounded-[20px] bg-[linear-gradient(180deg,#34367F_0%,#2A2A66_100%)] border border-white/10 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]">
                    <span className="absolute inset-x-6 top-6 h-[34%] rounded-[12px] border-2 border-white/12" />
                    <span className="absolute inset-x-6 bottom-6 h-[34%] rounded-[12px] border-2 border-white/12" />
                    <span className="absolute end-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 rounded-full bg-[#FFD166] shadow-[0_0_14px_rgba(255,209,102,0.9)]" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* the opening of the mail, and the door into the form */}
          <div className="md:col-start-1 md:row-start-2 md:self-start">
            <div className="space-y-1 text-[18px] sm:text-[20px] md:text-[22px] font-semibold text-white/90 leading-snug">
              <p className="oc-arena-in [animation-delay:380ms]">בעלת עסק?</p>
              <p className="oc-arena-in [animation-delay:520ms]">עדיין משתמשת בתוכנות שמישהו אחר תכנן?</p>
              <p className="oc-arena-in [animation-delay:660ms]">יש לך אוטומציות - אבל אין מערכת אחת שמנהלת הכול?</p>
            </div>
            <p className="oc-arena-in [animation-delay:820ms] mt-5 font-display font-black text-[22px] sm:text-[26px] md:text-[30px] leading-tight">
              בואי נבנה לך מערכת אחת שמנהלת את ה<TypeWords />
            </p>
            <p className="oc-arena-in [animation-delay:960ms] mt-2 text-[15px] md:text-[16px] text-white/70">העולם זז קדימה. ואת לא נשארת מאחור.</p>
            <div className="oc-arena-in [animation-delay:1100ms] mt-7 flex flex-wrap items-center gap-4">
              <a href="#form" className="oc-cta-pulse inline-flex items-center gap-2 rounded-full bg-white text-brand-indigo-deep font-display font-black text-[16px] px-7 py-3.5 shadow-md hover:-translate-y-0.5 transition" data-testid="biz-cta">
                לפגישת היכרות ללא התחייבות
              </a>
              <span className="text-[13px] text-white/70">שתי דקות של שאלון, ואנחנו חוזרות אלייך</span>
            </div>
          </div>
        </div>

        <a href="#form" className="oc-cue absolute bottom-4 inset-x-0 mx-auto w-fit inline-flex flex-col items-center gap-0.5 text-[12.5px] font-semibold text-white/70 hover:text-white">
          לשאלון
          <ArrowDown size={16} />
        </a>
      </section>

      {/* ── the questionnaire ── */}
      <section id="form" className="mx-auto max-w-[1080px] px-5 py-12 md:py-16 scroll-mt-4">
        <div className="oc-biz-reveal mx-auto max-w-[760px] rounded-[28px] bg-white border border-ink-200 shadow-md overflow-hidden">
          <div className={`${STAGE} text-white px-7 py-6 md:px-9`}>
            <h2 className="font-display font-black text-[28px] md:text-[34px] leading-tight">בואי נכיר את העסק שלך</h2>
            <p className="mt-2 text-[15.5px] text-white/85 leading-relaxed">
              כדי שנגיע לפגישה מוכנות ונוכל לחשוב יחד על הפתרון המתאים לך - נשמח לכמה פרטים קצרים. פגישת ההיכרות ללא התחייבות.
            </p>
            <p className="mt-2 text-[13.5px] text-white/65">בנייה חד-פעמית במחיר משתלם, או שותפה טכנולוגית קבועה בתשלום חודשי - נבין יחד מה מתאים לך.</p>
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
