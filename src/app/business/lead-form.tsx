"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { CHALLENGE_OPTIONS, DIRECTIONS, TEAM_SIZES, TOOL_OPTIONS, validateBusinessLead, type BusinessLeadInput } from "@/lib/business-leads";
import { submitBusinessLead } from "./actions";

/*
  שאלון ההיכרות לעסק - her Word file, as a form: the business and its size,
  today's tools, the main challenge, the direction she is drawn to, and how to
  reach her. Options are pills (several may be on), the two single choices are
  cards. Checked here, then again on the server.
*/
const input =
  "w-full rounded-[12px] border border-[#DADDE2] bg-white px-4 py-3 text-[15.5px] text-[#110E3A] outline-none transition-colors placeholder:text-[#9CA0A6] focus:border-[#C81E5D] focus:ring-2 focus:ring-[#C81E5D]/25";
const label = "block font-display font-bold text-[14.5px] text-[#110E3A] mb-1.5";
const qTitle = "font-display font-black text-[17px] text-[#110E3A]";
// what is on wears the film's pink marker with white type; what is off waits in white with a grey edge
const ON = "border-[#C81E5D] bg-[#C81E5D] text-white";
const OFF = "border-[#DADDE2] bg-white text-[#3A3D42] hover:border-[#110E3A]";

function Pill({ on, onClick, children, testId }: { on: boolean; onClick: () => void; children: React.ReactNode; testId: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      data-testid={testId}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[14px] font-semibold transition-colors cursor-pointer",
        on ? ON : OFF
      )}
    >
      {on && <Check size={14} />}
      {children}
    </button>
  );
}

export function LeadForm() {
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [field, setField] = useState("");
  const [teamSize, setTeamSize] = useState("");
  const [tools, setTools] = useState<string[]>([]);
  const [toolsOther, setToolsOther] = useState("");
  const [challenges, setChallenges] = useState<string[]>([]);
  const [challengeOther, setChallengeOther] = useState("");
  const [direction, setDirection] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  const toggle = (list: string[], set: (v: string[]) => void, key: string) => set(list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload: BusinessLeadInput = {
      fullName,
      businessName,
      email,
      phone,
      field,
      teamSize,
      tools,
      toolsOther,
      challenges,
      challengeOther,
      direction,
      note,
      website,
      source: typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("src") ?? new URLSearchParams(window.location.search).get("utm_source") ?? "" : "",
    };
    const problem = validateBusinessLead(payload);
    if (problem) {
      setError(problem);
      return;
    }
    start(async () => {
      const r = await submitBusinessLead(payload);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setDone(true);
    });
  }

  if (done) {
    return (
      <div className="rounded-[18px] oc-biz-night px-6 py-8 text-center text-white" data-testid="biz-success">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#C81E5D]">
          <Check size={24} />
        </span>
        <h3 className="mt-4 font-display font-black text-[26px]">קיבלנו, תודה</h3>
        <p className="mt-2 text-[16px] leading-relaxed">
          נחזור אלייך בימים הקרובים לתיאום פגישת היכרות ללא התחייבות.
          <br />
          שלחנו לך גם אישור למייל.
        </p>
        {/* the film's closing button: a white pill with pink type and a pink arrow */}
        <Link href="/" className="mt-5 inline-flex items-center gap-2 rounded-full bg-white text-[#C81E5D] font-bold text-[14px] ps-5 pe-4 py-2.5 hover:bg-[#FFF1F6] transition">
          להכיר את קהילת קוד פתוח
          <ArrowLeft size={15} />
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-8" data-testid="biz-form">
      {/* 1 */}
      <fieldset className="flex flex-col gap-3">
        <legend className={qTitle}>1. באיזה תחום העסק שלך ומה גודלו?</legend>
        <div>
          <label htmlFor="biz-field" className={label}>
            תחום העיסוק
          </label>
          <input id="biz-field" name="field" className={input} value={field} onChange={(e) => setField(e.target.value)} placeholder="למשל: סטודיו לצילום, חנות אונליין, קליניקה, הפקות" maxLength={120} />
        </div>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="גודל העסק">
          {TEAM_SIZES.map((t) => (
            <button
              key={t.key}
              type="button"
              role="radio"
              aria-checked={teamSize === t.key}
              data-testid={`biz-size-${t.key}`}
              onClick={() => setTeamSize(t.key)}
              className={cn(
                "rounded-[12px] border px-3 py-3 text-[14.5px] font-semibold transition-colors cursor-pointer",
                teamSize === t.key ? ON : OFF
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>

      {/* 2 */}
      <fieldset className="flex flex-col gap-3">
        <legend className={qTitle}>2. באילו מערכות וכלים את משתמשת היום?</legend>
        <div className="flex flex-wrap gap-2">
          {TOOL_OPTIONS.map((o) => (
            <Pill key={o.key} on={tools.includes(o.key)} onClick={() => toggle(tools, setTools, o.key)} testId={`biz-tool-${o.key}`}>
              {o.label}
            </Pill>
          ))}
        </div>
        {tools.includes("other") && (
          <input name="toolsOther" className={input} value={toolsOther} onChange={(e) => setToolsOther(e.target.value)} placeholder="אילו כלים אחרים?" maxLength={200} aria-label="כלים אחרים" />
        )}
      </fieldset>

      {/* 3 */}
      <fieldset className="flex flex-col gap-3">
        <legend className={qTitle}>3. מה האתגר המרכזי שהיית רוצה לפתור בעסק באמצעות טכנולוגיה?</legend>
        <div className="flex flex-wrap gap-2">
          {CHALLENGE_OPTIONS.map((o) => (
            <Pill key={o.key} on={challenges.includes(o.key)} onClick={() => toggle(challenges, setChallenges, o.key)} testId={`biz-challenge-${o.key}`}>
              {o.label}
            </Pill>
          ))}
        </div>
        {challenges.includes("other") && (
          <textarea name="challengeOther" className={`${input} min-h-[88px]`} value={challengeOther} onChange={(e) => setChallengeOther(e.target.value)} placeholder="ספרי לנו בכמה מילים" maxLength={400} aria-label="משהו אחר" />
        )}
      </fieldset>

      {/* 4 */}
      <fieldset className="flex flex-col gap-3">
        <legend className={qTitle}>4. מה הכיוון שמעניין אותך כרגע?</legend>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="הכיוון">
          {DIRECTIONS.map((d) => (
            <button
              key={d.key}
              type="button"
              role="radio"
              aria-checked={direction === d.key}
              data-testid={`biz-direction-${d.key}`}
              onClick={() => setDirection(d.key)}
              className={cn(
                "text-start rounded-[12px] border px-4 py-3.5 transition-colors cursor-pointer flex flex-col gap-1",
                direction === d.key ? ON : OFF
              )}
            >
              <span className={cn("font-display font-bold text-[14.5px]", direction === d.key ? "text-white" : "text-[#110E3A]")}>{d.label}</span>
              <span className={cn("text-[12.5px] leading-snug", direction === d.key ? "text-white/85" : "text-[#6F7378]")}>{d.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      {/* contact */}
      <fieldset className="flex flex-col gap-3">
        <legend className={qTitle}>פרטי קשר</legend>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="biz-name" className={label}>
              שם מלא
            </label>
            <input id="biz-name" name="fullName" className={input} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required maxLength={80} />
          </div>
          <div>
            <label htmlFor="biz-business" className={label}>
              שם העסק
            </label>
            <input id="biz-business" name="businessName" className={input} value={businessName} onChange={(e) => setBusinessName(e.target.value)} autoComplete="organization" maxLength={120} />
          </div>
          <div>
            <label htmlFor="biz-phone" className={label}>
              טלפון
            </label>
            <input id="biz-phone" name="phone" type="tel" dir="ltr" className={input} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" inputMode="tel" required placeholder="052-1234567" />
          </div>
          <div>
            <label htmlFor="biz-email" className={label}>
              מייל
            </label>
            <input id="biz-email" name="email" type="email" dir="ltr" className={input} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required placeholder="name@example.com" />
          </div>
        </div>
        <div>
          <label htmlFor="biz-note" className={label}>
            עוד משהו שחשוב לך שנדע? (רשות)
          </label>
          <textarea id="biz-note" name="note" className={`${input} min-h-[96px]`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1500} placeholder="מה קיים היום, מה דחוף, מתי נוח לדבר…" />
        </div>
        {/* honeypot - hidden from real people */}
        <div className="absolute -start-[9999px] h-0 w-0 overflow-hidden" aria-hidden>
          <label>
            אתר
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>
        </div>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-[12px] bg-danger-bg text-danger px-4 py-3 text-[14.5px] font-semibold" data-testid="biz-error">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          data-testid="biz-submit"
          className="inline-flex items-center justify-center gap-3 rounded-full bg-[#110E3A] text-white font-display font-black text-[16px] ps-8 pe-6 py-3.5 shadow-[0_12px_30px_rgba(200,30,93,0.28)] hover:bg-[#2A2566] hover:-translate-y-0.5 transition disabled:opacity-60 cursor-pointer"
        >
          {pending ? "שולח…" : "לתיאום פגישת היכרות"}
          {!pending && <ArrowLeft size={19} className="oc-cta-arrow" />}
        </button>
        <span className="text-[13px] text-[#6F7378]">הפרטים נשמרים אצל צוות קוד פתוח בלבד, לצורך החזרה אלייך.</span>
      </div>
    </form>
  );
}
