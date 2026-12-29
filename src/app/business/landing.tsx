"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/ui";
import { PARTNER_PARAM } from "@/lib/business-leads";
import { recordBusinessVisit } from "./actions";
import { LeadForm } from "./lead-form";

/*
  The business owners' page, in the language of the owner's mail film (20/12,
  ״תשלב את הגיף… ותישאר בשפה העיצובית שלו״; v11 on 23/12, ״תחליף את הצבעים״;
  v13 the same day, ״תעלה ותתאים״): white, heavy navy type, a pink marker with
  white type on the word that matters, a browser window with too many tabs,
  navy pills with the film's pink arrow, and the film's closing night-navy
  field (a pink glow, a dot grid) under the band and the thank-you card. The film (public/business/intro.gif,
  19.8s loop) carries the mail's message and is the animation; the page says
  only what the film does not - the name, one line that keeps typing what the
  solution runs and saves, and the door into the questionnaire. Two screens:
  the film, then the form. Our logo alone in the top bar, as in the film.
*/
// ״בואי נבנה לך פתרון מושלם ש…״ (the owner's opening, 20.12) - the marker interleaves what the solution runs with
// what it saves her (her words: כסף, זמן, כוח אדם). The ש prefix rides inside the marker, so the line never breaks after it.
const WORDS = [
  "שחוסך לך כסף", "שמנהל את ההזמנות",
  "שחוסך לך זמן", "שמנהל את הלקוחות",
  "שחוסך לך כוח אדם", "שמנהל את הסליקה",
  "שחוסך לך כסף", "שמנהל את האוטומציות",
  "שחוסך לך זמן", "שמנהל את השיחות",
  "שחוסך לך כוח אדם", "שמנהל את העסק",
];
const FILM_ALT =
  "בעלת עסק? עדיין משתמשת במגוון תוכנות שמישהו אחר תכנן? יש לך אוטומציות אבל אין לך מערכת אחת שמנהלת הכול? ה-AI עוד לא מנהל את העסק שלך מקצה לקצה? העולם זז קדימה - ואת לא יכולה להישאר מאחור. לפגישת היכרות ללא התחייבות";

/** One line that keeps typing what the solution runs and what it saves her - the phrase sits on the film's pink marker. */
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
        timer = window.setTimeout(step, 1600);
        return;
      }
      if (phase === "del") {
        len -= 1;
        setText(WORDS[wi].slice(0, len));
        if (len <= 0) {
          wi = (wi + 1) % WORDS.length;
          phase = "type";
        }
        timer = window.setTimeout(step, 35);
        return;
      }
      len += 1;
      setText(WORDS[wi].slice(0, len));
      if (len >= WORDS[wi].length) phase = "hold";
      timer = window.setTimeout(step, 70);
    };
    timer = window.setTimeout(step, 1200);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <span className="oc-mark oc-type" data-testid="biz-type">
      {text}
      <span className="oc-caret" aria-hidden>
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

const PILL = "inline-flex items-center gap-3 rounded-full bg-[#110E3A] text-white font-display font-black transition hover:-translate-y-0.5 hover:bg-[#2A2566]";

export function Landing() {
  const root = useRef<HTMLDivElement | null>(null);
  useReveal(root);
  // A partner's link (?src=<slug>) counts one visit per browser session; the
  // page itself stays static - the parameter is read here, on the client.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get(PARTNER_PARAM) ?? params.get("utm_source");
    if (!slug) return;
    const key = `oc-biz-visit:${slug}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      /* storage blocked - count anyway */
    }
    void recordBusinessVisit(slug);
  }, []);

  return (
    <div ref={root} dir="rtl" className="oc-biz min-h-screen bg-white text-[#110E3A]">
      {/* ── top bar ── */}
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-[#E5E7EA]">
        <div className="mx-auto max-w-[1280px] px-5 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center">
            <Link href="/" aria-label="קהילת קוד פתוח - לדף הבית" className="shrink-0">
              <Logo width={104} priority />
            </Link>
          </div>
          <div className="hidden md:block">
            <a href="#form" className={`${PILL} text-[13.5px] ps-4 pe-3 py-2`}>
              לפגישת היכרות
              <ArrowLeft size={15} className="oc-cta-arrow" />
            </a>
          </div>
        </div>
      </header>

      {/* ── the film and the name ── */}
      <section className="relative" data-testid="biz-hero">
        <div className="mx-auto max-w-[1280px] px-5 pt-8 pb-10 md:pt-10 md:pb-12 grid grid-cols-1 md:grid-cols-[0.86fr_1.14fr] md:grid-rows-[auto_auto] gap-x-12 gap-y-7 items-center">
          {/* the name */}
          <div className="md:col-start-1 md:row-start-1 md:self-end">
            <span className="oc-arena-in oc-mark inline-block font-bold text-[13px] leading-[1.6]">לבעלות עסקים</span>
            <h1 className="mt-3 font-display font-black leading-[0.95] tracking-[-0.02em]">
              <span className="block oc-arena-in [animation-delay:120ms] text-[62px] sm:text-[78px] md:text-[92px]">קוד פתוח</span>
              <span className="block oc-arena-in [animation-delay:260ms] mt-3 text-[25px] sm:text-[31px] md:text-[36px] font-extrabold leading-[1.2]">
                פותחים לך דלת <span className="oc-mark oc-mark-sweep">לחלום</span>
              </span>
            </h1>
            <p className="oc-arena-in [animation-delay:360ms] mt-5 max-w-[30rem] text-[17px] sm:text-[18px] md:text-[19px] font-bold leading-[1.55] text-[#110E3A]" data-testid="biz-statement">
              עמותת קוד פתוח תמצא עבורך את <span className="oc-mark whitespace-nowrap">המתכנתת המתאימה ביותר</span> מתוך קהילת המתכנתות, בליווי מקצועי של ארכיטקטיות מנוסות ובמחיר משתלם.
            </p>
          </div>

          {/* the film - the mail's message, as she animated it; a click anywhere leads to the form */}
          <div className="md:col-start-2 md:row-start-1 md:row-span-2 oc-arena-in [animation-delay:200ms]">
            <a
              href="#form"
              aria-label="לשאלון ההיכרות"
              data-testid="biz-film"
              className="block rounded-[18px] border border-[#E5E7EA] bg-white shadow-[0_24px_60px_rgba(12,13,16,0.14)] overflow-hidden"
            >
              <picture>
                <source media="(prefers-reduced-motion: reduce)" srcSet="/business/intro-poster.png" />
                {/* a plain <img>: an animated GIF is served as-is, and <picture> swaps in a still under reduced motion */}
                <img src="/business/intro.gif" width={960} height={540} alt={FILM_ALT} className="block w-full h-auto" fetchPriority="high" decoding="async" data-testid="biz-gif" />
              </picture>
            </a>
          </div>

          {/* the line, and the door into the form */}
          <div className="md:col-start-1 md:row-start-2 md:self-start">
            <p className="oc-arena-in [animation-delay:420ms] font-display font-black text-[22px] sm:text-[25px] md:text-[27px] leading-[1.35]" data-testid="biz-line">
              בואי נבנה לך פתרון מושלם
              {/* the marker phrase always has its own line: nothing jumps between short and long phrases */}
              <span className="block">
                <TypeWords />
              </span>
            </p>
            <div className="oc-arena-in [animation-delay:700ms] mt-6 flex flex-wrap items-center gap-4">
              <a href="#form" className={`${PILL} text-[16px] ps-7 pe-5 py-3.5 shadow-[0_12px_30px_rgba(200,30,93,0.28)]`} data-testid="biz-cta">
                לפגישת היכרות ללא התחייבות
                <ArrowLeft size={20} className="oc-cta-arrow" />
              </a>
              <span className="text-[13px] text-[#6F7378]">שתי דקות של שאלון, ואנחנו חוזרות אלייך</span>
            </div>
          </div>
        </div>

      </section>

      {/* ── the objection, answered right before the ask (the owner, 23/12, her words): why a programmer at all.
            The film's closing slide carries it - its night-navy field, white type, the question in the pink box like ״ואת״. ── */}
      <section className="oc-biz-night text-white" data-testid="biz-why">
        <div className="oc-biz-reveal mx-auto max-w-[1280px] px-5 py-9 md:py-11 grid grid-cols-1 md:grid-cols-[0.86fr_1.14fr] gap-x-12 gap-y-4 items-center">
          <h2 className="font-display font-black text-[30px] sm:text-[36px] md:text-[44px] leading-[1.1] tracking-[-0.01em]">
            למה דווקא <span className="oc-mark">מתכנתת?</span>
          </h2>
          {/* her words (23.12, second wording). Four single words in pink (״תדגיש רק מילים בודדות״); the lines break where her
              phrases end (״תסדר מעברי שורה נכונים״) once the column is wide enough for each line (lg+); narrower, the text flows.
              Each line stays one JSX line so no space is lost between text and spans. */}
          <p className="max-w-[36rem] text-[17px] sm:text-[18px] md:text-[20px] font-bold leading-[1.55]" data-testid="biz-why-answer">
            רק מתכנתת יודעת באמת איך מערכות גדולות עובדות,<br className="hidden lg:inline" />
            {" "}איך <span className="oc-pink">הארכיטקטורה</span> בנויה, איך עובד <span className="oc-pink">המנוע</span> מאחורה<br className="hidden lg:inline" />
            {" "}ואיך נכון להפוך הכל לתהליך <span className="oc-pink">אחד</span> משומן, <span className="oc-pink">מאובטח</span> ומאורגן<br className="hidden lg:inline" />
            {" "}שיזניק את העסק שלך קדימה.
          </p>
        </div>
      </section>

      {/* ── the questionnaire - one window, one tab: המערכת שלך ── */}
      <section id="form" className="bg-[#F1F3F4] border-t border-[#E5E7EA] scroll-mt-14">
        <div className="mx-auto max-w-[1080px] px-5 py-10 md:py-12">
          <div className="oc-biz-reveal mx-auto max-w-[760px] rounded-[18px] bg-white border border-[#E5E7EA] shadow-[0_24px_60px_rgba(12,13,16,0.10)] overflow-hidden">
            {/* the window chrome reads left-to-right like the one in the film: dots on the left, the tab on the right */}
            <div dir="ltr" className="flex items-end justify-between gap-3 bg-[#E9EBEE] px-4 pt-2.5" aria-hidden>
              <span className="flex items-center gap-1.5 pb-3">
                <i className="h-3 w-3 rounded-full bg-[#F15B4E]" />
                <i className="h-3 w-3 rounded-full bg-[#F6BC08]" />
                <i className="h-3 w-3 rounded-full bg-[#3BC14A]" />
              </span>
              <span dir="rtl" className="inline-flex items-center gap-2 rounded-t-[10px] bg-white px-4 py-2 text-[13px] font-bold">
                <i className="h-2.5 w-2.5 rounded-full bg-[#C81E5D] ring-2 ring-[#110E3A]" />
                המערכת שלך
              </span>
            </div>
            <div className="px-6 pt-7 md:px-9">
              <h2 className="font-display font-black text-[28px] md:text-[34px] leading-tight">בואי נכיר את העסק שלך</h2>
              <p className="mt-2 text-[15.5px] text-[#4A4E55] leading-relaxed">
                כדי שנגיע לפגישה מוכנות ונוכל לחשוב יחד על הפתרון המתאים לך - נשמח לכמה פרטים קצרים. פגישת ההיכרות <span className="oc-mark font-bold">ללא התחייבות</span>.
              </p>
            </div>
            <div className="px-6 py-7 md:px-9 md:py-8">
              <LeadForm />
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E5E7EA] bg-white">
        <div className="mx-auto max-w-[1080px] px-5 py-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[13.5px] text-[#6F7378]">
          <span className="font-bold text-[#110E3A]">עמותת קוד פתוח</span>
          <span aria-hidden>·</span>
          <a href="mailto:office@opencode.org.il" dir="ltr" className="hover:text-[#110E3A] hover:underline">
            office@opencode.org.il
          </a>
          <span aria-hidden>·</span>
          <Link href="/" className="hover:text-[#110E3A] hover:underline">
            הקהילה
          </Link>
          <span aria-hidden>·</span>
          <Link href="/privacy" className="hover:text-[#110E3A] hover:underline">
            פרטיות
          </Link>
        </div>
      </footer>
    </div>
  );
}
