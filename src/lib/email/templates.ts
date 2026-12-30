// Branded HTML email templates - Open Code colors, RTL Hebrew, warm microcopy.
// Used for every member-facing email (auth + app notifications).

const C = {
  bg: "#F7F5FB",
  card: "#FFFFFF",
  border: "#ECE8F5",
  ink: "#1F1E3F",
  body: "#4A4870",
  muted: "#8C89A6",
  gradient: "linear-gradient(135deg,#E0418D,#6B3D99)",
  pink: "#E0418D",
};

import { ARENA_ANSWER_POINTS, ARENA_HELPFUL_POINTS } from "@/lib/arena-shared";
import { getSiteUrl } from "@/lib/site";
import { toSiteAuthLink } from "./auth-links";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || getSiteUrl();
const LOGO = `${SITE}/logo-opencode.png`;
const BRAND = "קהילת קוד פתוח";
const TAGLINE = "פותחים לך דלת להייטק";

export interface EmailContent {
  /** Big heading inside the card. */
  heading: string;
  /** Body paragraphs (each becomes its own <p>). */
  lines: string[];
  /** Optional call-to-action button. */
  ctaText?: string;
  ctaUrl?: string;
  /** Small reassurance line under the button (microcopy). */
  footnote?: string;
}

/** Wrap content in the branded shell. Email-safe inline styles only. */
export function renderEmail(c: EmailContent): string {
  const paragraphs = c.lines
    .map(
      (t) =>
        `<p style="font-size:15px; line-height:1.7; color:${C.body}; margin:0 0 14px;">${t}</p>`
    )
    .join("");

  const cta =
    c.ctaText && c.ctaUrl
      ? `<a href="${c.ctaUrl}" style="display:inline-block; background:${C.gradient}; color:#ffffff; text-decoration:none; font-weight:700; font-size:15px; padding:13px 30px; border-radius:10px; margin:6px 0 4px;">${c.ctaText}</a>`
      : "";

  const footnote = c.footnote
    ? `<p style="font-size:13px; color:${C.muted}; margin:20px 0 0;">${c.footnote}</p>`
    : "";

  return `<div dir="rtl" style="font-family: Arial, 'Segoe UI', Helvetica, sans-serif; background:${C.bg}; padding:32px 16px; color:${C.ink};">
  <div style="max-width:480px; margin:0 auto; background:${C.card}; border-radius:18px; overflow:hidden; border:1px solid ${C.border};">
    <div style="padding:26px 24px 12px; text-align:center; background:#ffffff;">
      <img src="${LOGO}" alt="קוד פתוח" width="150" style="display:inline-block; width:150px; height:auto; border:0;" />
    </div>
    <div style="height:4px; background:${C.gradient};"></div>
    <div style="padding:28px 26px;">
      <h1 style="font-size:21px; margin:0 0 16px; color:${C.ink};">${c.heading}</h1>
      ${paragraphs}
      ${cta}
      ${footnote}
    </div>
  </div>
  <div style="text-align:center; color:${C.muted}; font-size:12px; margin-top:18px;">
    ${BRAND} · ${TAGLINE} 💜
    <div style="margin-top:10px;">אם את לא מעוניינת לקבל מאיתנו מיילים - את יכולה להסיר כאן: <a href="{{UNSUB_URL}}" style="color:${C.muted}; text-decoration:underline;">הסרה</a></div>
  </div>
</div>`;
}

export interface BuiltEmail {
  subject: string;
  html: string;
}

// The four auth emails below run their link through `toSiteAuthLink` so the
// member always clicks a link on OUR domain that verifies server-side - a
// Supabase verify link only works in the browser that started the flow.

export function confirmSignupEmail(actionUrl: string, name?: string): BuiltEmail {
  return {
    subject: "אישור ההרשמה לקוד פתוח 💜",
    html: renderEmail({
      heading: `${name ? `היי ${name}, ` : ""}ברוכה הבאה! 💜`,
      lines: [
        "כיף גדול שהצטרפת לקוד פתוח - קהילה של מפתחות שתומכות אחת בשנייה.",
        "נשאר רק לאשר את כתובת המייל שלך, ואנחנו ממשיכות מכאן:",
      ],
      ctaText: "אישור הכתובת",
      ctaUrl: toSiteAuthLink(actionUrl),
      footnote: "אם לא נרשמת לקוד פתוח, אפשר פשוט להתעלם מהמייל הזה.",
    }),
  };
}

export function resetPasswordEmail(actionUrl: string, name?: string): BuiltEmail {
  return {
    subject: "איפוס סיסמה · קוד פתוח",
    html: renderEmail({
      heading: "בחירת סיסמה חדשה 🔑",
      lines: [
        `${name ? `היי ${name}, ` : ""}אל דאגה - קורה לכולן.`,
        "קיבלנו בקשה לאיפוס הסיסמה שלך. לחצי על הכפתור כדי לבחור סיסמה חדשה. הקישור תקף ל-60 דקות.",
      ],
      ctaText: "בחירת סיסמה חדשה",
      ctaUrl: toSiteAuthLink(actionUrl),
      footnote: "לא ביקשת לאפס סיסמה? אפשר להתעלם - הסיסמה שלך לא תשתנה.",
    }),
  };
}

export function magicLinkEmail(actionUrl: string, name?: string): BuiltEmail {
  return {
    subject: "קישור הכניסה שלך · קוד פתוח",
    html: renderEmail({
      heading: "הכניסה שלך מחכה 💜",
      lines: [`${name ? `היי ${name}, ` : ""}לחצי על הכפתור כדי להיכנס לקוד פתוח:`],
      ctaText: "כניסה לקהילה",
      ctaUrl: toSiteAuthLink(actionUrl),
      footnote: "אם לא ביקשת את הקישור, אפשר להתעלם מהמייל.",
    }),
  };
}

/**
 * Notify a member that someone wrote to her in chat. Any member may write to
 * any member, so the copy names only the sender - never a role ("המנטורית שלך",
 * "מנטי") - and reads the same whoever is on the other side.
 */
export function newMessageEmail(fromName: string): BuiltEmail {
  return {
    subject: `הודעה חדשה מ־${fromName} · קוד פתוח`,
    html: renderEmail({
      heading: "יש לך הודעה חדשה 💬",
      lines: [
        `<b>${escapeHtml(fromName)}</b> כתבה לך בצ'אט של קוד פתוח.`,
        "אפשר להיכנס ולהשיב לה מתי שנוח לך 💜",
      ],
      ctaText: "לצ'אט",
      ctaUrl: `${SITE}/chat`,
      footnote: "מקבלת יותר מדי מיילים? תוכלי לשנות את זה בפרופיל ← העדפות מייל.",
    }),
  };
}

/** The team answered her request - the reply waits in her chat (30/8). */
export function teamRepliedEmail(requestSubject: string, name?: string): BuiltEmail {
  return {
    subject: "הצוות ענה לך · קוד פתוח",
    html: renderEmail({
      heading: "יש לך תשובה מהצוות 💜",
      lines: [
        name ? `היי ${escapeHtml(name)},` : "היי,",
        `ענינו על הפנייה שלך <b>"${escapeHtml(requestSubject)}"</b> - התשובה מחכה לך בצ'אט.`,
      ],
      ctaText: "לתשובה בצ'אט",
      ctaUrl: `${SITE}/chat`,
    }),
  };
}

export interface DigestData {
  name?: string;
  unreadCount: number;
  unreadFrom: string[];
  newForumPosts: number;
  newJobs: number;
  upcomingSessions: { title: string; when: string }[];
}

/** The daily digest: a warm roundup of what's waiting for a member. */
export function dailyDigestEmail(data: DigestData): BuiltEmail {
  // A table, not flexbox: Gmail and Outlook drop display:flex, which collapsed
  // the row and ran the text straight into the link with no space between them.
  const row = (emoji: string, text: string, href: string, cta: string) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-bottom:1px solid ${C.border};">
      <tr>
        <td width="28" style="font-size:20px; padding:12px 0 12px 8px; vertical-align:top;">${emoji}</td>
        <td style="font-size:14px; line-height:1.6; color:${C.body}; padding:12px 4px;">${text}</td>
        <td style="padding:12px 8px 12px 0; text-align:left; vertical-align:middle;">
          <a href="${SITE}${href}" style="font-size:13px; font-weight:700; color:${C.pink}; text-decoration:none; white-space:nowrap;">${cta} ←</a>
        </td>
      </tr>
    </table>`;

  const rows: string[] = [];
  if (data.unreadCount > 0) {
    const who = data.unreadFrom.slice(0, 3).join(", ");
    const count =
      data.unreadCount === 1 ? "הודעה חדשה אחת" : `${data.unreadCount} הודעות חדשות`;
    rows.push(row("💬", `<b>${count}</b> בצ'אט${who ? ` - מ־${who}` : ""}`, "/chat", "לצ'אט"));
  }
  if (data.newForumPosts > 0) {
    const count =
      data.newForumPosts === 1 ? "פוסט חדש אחד" : `${data.newForumPosts} פוסטים חדשים`;
    rows.push(row("📣", `<b>${count}</b> בפורום`, "/forum", "לפורום"));
  }
  if (data.newJobs > 0) {
    // The count is hers (16.12): jobs she can see and has not applied to or
    // hidden - a job she already applied to is no longer ״חדשה״ for her.
    const count = data.newJobs === 1 ? "משרה חדשה אחת" : `${data.newJobs} משרות חדשות`;
    rows.push(row("💼", `<b>${count}</b> בלוח המשרות`, "/jobs", "למשרות"));
  }
  if (data.upcomingSessions.length > 0) {
    const list = data.upcomingSessions
      .slice(0, 3)
      .map((s) => `${s.title} (${s.when})`)
      .join(" · ");
    rows.push(row("📅", `<b>סשנים קרובים:</b> ${list}`, "/events", "ליומן"));
  }

  const body = `<div dir="rtl" style="font-family: Arial, 'Segoe UI', Helvetica, sans-serif; background:${C.bg}; padding:32px 16px; color:${C.ink};">
  <div style="max-width:480px; margin:0 auto; background:${C.card}; border-radius:18px; overflow:hidden; border:1px solid ${C.border};">
    <div style="padding:26px 24px 12px; text-align:center; background:#ffffff;">
      <img src="${LOGO}" alt="קוד פתוח" width="150" style="display:inline-block; width:150px; height:auto; border:0;" />
    </div>
    <div style="height:4px; background:${C.gradient};"></div>
    <div style="padding:26px 26px;">
      <h1 style="font-size:20px; margin:0 0 6px; color:${C.ink};">${data.name ? `בוקר טוב ${data.name}! ` : "בוקר טוב! "}☀️</h1>
      <p style="font-size:14px; line-height:1.6; color:${C.body}; margin:0 0 12px;">הנה מה שמחכה לך היום בקהילה:</p>
      ${rows.join("")}
      <a href="${SITE}/forum" style="display:inline-block; background:${C.gradient}; color:#ffffff; text-decoration:none; font-weight:700; font-size:15px; padding:12px 28px; border-radius:10px; margin:18px 0 2px;">כניסה לקהילה</a>
      <p style="font-size:12.5px; line-height:1.7; color:${C.muted}; margin:18px 0 0;">
        אפשר לשנות את תדירות המיילים או להפסיק אותם לגמרי בכל רגע -
        <a href="${SITE}/profile" style="color:${C.pink}; text-decoration:underline;">בהגדרות שלך</a>.
      </p>
    </div>
  </div>
  <div style="text-align:center; color:${C.muted}; font-size:12px; margin-top:18px;">
    ${BRAND} · ${TAGLINE} 💜
  </div>
</div>`;

  return { subject: "מה חדש בקוד פתוח היום 💜", html: body };
}

/** Notify an applicant that her application status changed. */
export function applicationStatusEmail(
  jobTitle: string,
  company: string | null,
  status: "in_review" | "accepted" | "rejected",
  name?: string
): BuiltEmail {
  // Internal jobs keep the client confidential - pass company: null there.
  const at = company ? ` ב־${company}` : "";
  const per = {
    in_review: {
      subject: `המועמדות שלך בבדיקה · ${jobTitle}`,
      heading: "המועמדות שלך בבדיקה 👀",
      line: `המועמדות שלך למשרת <b>${jobTitle}</b>${at} נמצאת עכשיו בבדיקה. נעדכן אותך ברגע שיש חדש!`,
    },
    accepted: {
      subject: `חדשות טובות על המועמדות שלך 🎉 · ${jobTitle}`,
      heading: "מזל טוב! 🎉",
      line: `המועמדות שלך למשרת <b>${jobTitle}</b>${at} התקבלה! ניצור איתך קשר עם כל הפרטים.`,
    },
    rejected: {
      subject: `עדכון על המועמדות שלך · ${jobTitle}`,
      heading: "הפעם זה לא התקדם 💜",
      line: `המועמדות למשרת <b>${jobTitle}</b>${at} לא התקדמה הפעם. זה קורה לכולן - וזה לא אומר כלום עלייך. יש עוד משרות שמחכות לך, ואנחנו כאן בשבילך.`,
    },
  }[status];

  return {
    subject: per.subject,
    html: renderEmail({
      heading: per.heading,
      lines: [`${name ? `היי ${name}, ` : ""}${per.line}`],
      ctaText: "לכל המשרות",
      ctaUrl: `${SITE}/jobs`,
    }),
  };
}

/**
 * Ask a member for a Google address, because Drive can't share the community
 * material with the address she signed up with.
 */
export function driveEmailRequestEmail(name?: string): BuiltEmail {
  return {
    subject: "רגע אחד לפני שנשתף איתך את החומרים 💜",
    html: renderEmail({
      heading: "צריכות ממך כתובת Gmail 📩",
      lines: [
        `${name ? `היי ${name}, ` : ""}רצינו לשתף איתך את הקלטות הסשנים וחומרי הקורסים ב-Google Drive,`,
        "אבל הכתובת שאיתה נרשמת אינה חשבון Google - ודרייב יודע לשתף רק עם חשבון Google.",
        "אם יש לך כתובת Gmail (או כל כתובת שמחוברת לחשבון Google), הוסיפי אותה בפרופיל ואנחנו נשתף איתך הכול אוטומטית תוך דקות.",
      ],
      ctaText: "הוספת כתובת Gmail",
      ctaUrl: `${SITE}/profile`,
      footnote: "אין לך חשבון Google? אפשר לפתוח אחד בחינם ב-accounts.google.com, ואז להוסיף אותו כאן.",
    }),
  };
}

/** Tell the team a portal client just marked a candidate for an interview. */
/**
 * End-of-review regret email - the owner's exact wording (8/9). Sent to every
 * applicant who was not finally approved once the review round closes.
 */
export function jobRegretEmail(jobTitle: string, name: string | undefined, subscriber: boolean): BuiltEmail {
  const lines = [
    `תודה על הגשת המועמדות למשרה <b>${jobTitle}</b>`,
    `לאחר בחינת כלל המועמדות - התקדמנו בינתיים עם מועמדות אחרות שהיו מדויקות יותר לפרופיל המשרה.`,
    `חשוב לציין שעברנו אחת אחת וציינו לעצמינו את החוזקות שיכולות להתאים בעז"ה למשרה הבאה.`,
  ];
  if (subscriber) lines.push(`ראינו שאת מנויה לקהילה וזה בהחלט מכניס אותך למשפחה :)`);
  lines.push(
    `בעז"ה יהיו עוד הזדמנויות ואנחנו מתפללות להיות שליחות טובות`,
    `הרבה הצלחה,<br/>צוות קוד פתוח`
  );
  return {
    subject: `עדכון לגבי משרה - ${jobTitle}`,
    html: renderEmail({ heading: `שלום ${name ?? ""}`.trim() + ",", lines }),
  };
}

/**
 * "We submitted you" email - the owner's exact wording (8/9). Sent to every
 * applicant whose CV was forwarded to the employer, including the placement-fee
 * note.
 */
export function jobSubmittedEmail(jobTitle: string, seminarFunded = false): BuiltEmail {
  return {
    subject: `קוד פתוח מגישה אותך למשרה ${jobTitle}`,
    html: renderEmail({
      heading: "שלום לך,",
      lines: [
        `רק רצינו לספר לך שהגשנו את קורות החיים שלך למשרת <b>${jobTitle}</b> :)`,
        `עמותת קוד פתוח משקיעה משאבים רבים כדי לאתר משרות בתקופה כל כך מאתגרת.`,
        // אהל אברהם (הרב וולף) graduates of תשפ"ה-תשפ"ו: the seminary pays per
        // its agreement - the placement-fee paragraph is replaced (the owner, 8/9).
        seminarFunded
          ? `במידה ותתקבלי למשרה התשלום הוא מטעם הסמינר לפי ההסכם מולם.`
          : `העלות המינימלית שלנו לכל משרה כזו היא 2500 ש"ח, ולכן אנחנו גובים את הסכום הזה לאחר כל השמה מוצלחת בעז"ה (התשלום לאחר הודעת הקבלה לארגון)`,
        `נשמח לקבל עדכון כשיצרו איתך קשר לראיון או מבחן`,
        `מאחלות לך הצלחה וסייעתא דשמיא,<br/>צוות קוד פתוח`,
      ],
    }),
  };
}

/**
 * The job closed without a hire (the owner, 29/11: ״זה צריך להיות שקוף - צריך להיות כמו
 * משרה שגויסה״) - every woman who applied hears it from us. The members never read ״ללא
 * גיוס״ (the owner: ״גם כששולחים מייל למי שהוגשה לא צריך לכתוב שהיא נסגרה ללא גיוס״) -
 * one wording for all of them: the job closed, it says nothing about her, we keep looking
 * (her edits 29.11: no ״בשקיפות״, no sentence about the saved application).
 */
export function jobClosedNoHireEmail(name: string | undefined, jobTitle: string): BuiltEmail {
  const title = escapeHtml(jobTitle);
  return {
    subject: `המשרה נסגרה · ${jobTitle}`,
    html: renderEmail({
      heading: "עדכון על המשרה שהגשת אליה",
      lines: [
        ...(name ? [`היי ${escapeHtml(name)},`] : []),
        `רצינו לעדכן אותך: המשרה <b>${title}</b> נסגרה, והתהליך בה הסתיים.`,
        "זה לא אומר כלום עלייך או על ההגשה שלך.",
        "אנחנו ממשיכות לחפש בשבילך 💜",
      ],
      ctaText: "לכל המשרות",
      ctaUrl: `${SITE}/jobs`,
    }),
  };
}

export function clientInterviewEmail(
  companyName: string,
  candidateName: string,
  jobTitle: string,
  adminUrl: string
): BuiltEmail {
  return {
    subject: `🎯 ${companyName} מסמנת לראיון · ${jobTitle}`,
    html: renderEmail({
      heading: "יש התעניינות מלקוח 🎯",
      lines: [
        `<b>${escapeHtml(companyName)}</b> סימנה בפורטל שהיא רוצה לראיין את <b>${escapeHtml(candidateName)}</b> למשרת <b>${escapeHtml(jobTitle)}</b>.`,
        "שווה לעדכן את המועמדת ולקבוע סטטוס ראיון במרכז הסינון.",
      ],
      ctaText: "למרכז הסינון",
      ctaUrl: adminUrl,
    }),
  };
}

/** Member-supplied text goes into email HTML - neutralize markup first. */
function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Tell the team a member asked to be matched with a mentor. */
export function mentorRequestEmail(
  memberName: string,
  reasonLabel: string,
  note?: string | null,
  kind: "general" | "employment" = "general"
): BuiltEmail {
  const employment = kind === "employment";
  return {
    subject: employment
      ? `ליווי תעסוקתי · בקשה מ${memberName} · קוד פתוח`
      : `בקשה למנטורית מ${memberName} · קוד פתוח`,
    html: renderEmail({
      heading: employment ? "בקשה חדשה לליווי תעסוקתי 💼" : "בקשה חדשה למנטורית 👑",
      lines: [
        employment
          ? `<b>${escapeHtml(memberName)}</b> מתחילה עבודה חדשה וביקשה ליווי לחודשים הראשונים.`
          : `<b>${escapeHtml(memberName)}</b> ביקשה שנחבר אותה למנטורית.`,
        `<b>הסיבה:</b> ${escapeHtml(reasonLabel)}`,
        ...(note ? [`<b>מה שהיא כתבה:</b> ${escapeHtml(note)}`] : []),
      ],
      ctaText: "לבקשות למנטורית",
      ctaUrl: `${SITE}/admin/mentor-requests`,
      footnote: "אפשר לשייך מנטורית ולסמן את הבקשה כטופלה במסך הניהול.",
    }),
  };
}

/** Tell a member which mentor will accompany her, with a link to the chat. */
/**
 * To the MENTOR: a member was matched to her, for a stated purpose - she has
 * to ACCEPT before the member sees her (the owner's flow, 2026-08-27).
 */
export function mentorAssignmentInviteEmail(
  mentorName: string | undefined,
  memberName: string,
  purposeLabel: string,
  note: string | null
): BuiltEmail {
  return {
    subject: "צוותה לך מנטית - מחכה לאישור שלך 👑",
    html: renderEmail({
      heading: "צוותה לך מנטית 👑",
      lines: [
        `${mentorName ? `היי ${escapeHtml(mentorName)}, ` : ""}שמחות לספר ששיבצנו אלייך את <b>${escapeHtml(memberName)}</b>.`,
        `הצורך: <b>${escapeHtml(purposeLabel)}</b>.${note ? ` במילים שלה: "${escapeHtml(note)}"` : ""}`,
        "כדי שהליווי יתחיל צריך את האישור שלך - היא תראה אותך רק אחרי שתאשרי. אם זה לא מתאים כרגע, אפשר גם לוותר ונשבץ מישהי אחרת.",
      ],
      ctaText: "לאישור השיבוץ",
      ctaUrl: `${SITE}/mentor`,
      footnote: "תודה שאת חלק מזה 💜",
    }),
  };
}

export function assignedMentorEmail(
  memberName: string | undefined,
  mentorName: string
): BuiltEmail {
  return {
    subject: "צוותה לך מנטורית לליווי 👑",
    html: renderEmail({
      heading: "צוותה לך מנטורית לליווי 👑",
      lines: [
        `${memberName ? `היי ${escapeHtml(memberName)}, ` : ""}חדשות משמחות - <b>${escapeHtml(mentorName)}</b> תלווה אותך מעכשיו 💜`,
        "היא כבר יודעת עלייך - אפשר לכתוב לה בצ'אט מתי שנוח לך.",
      ],
      ctaText: "לצ'אט",
      ctaUrl: `${SITE}/chat`,
      footnote: "מאחלות לך המון הצלחה - ואנחנו כאן לכל דבר 💜",
    }),
  };
}

/**
 * Tell a hiring client that candidates were sent for one of their jobs, with a
 * link straight into that job in the portal. Addressed to a company, so the
 * copy is neutral/plural - not the members' feminine voice.
 */
export function jobCandidatesEmail(
  companyName: string,
  jobTitle: string,
  candidateNames: string[],
  portalUrl: string,
  opts?: {
    /** A personal word from the admin, shown highlighted (escaped here). */
    personalNote?: string | null;
    /** Portal access details, shown in a bordered mono block. */
    credentials?: { username: string; password: string } | null;
  }
): BuiltEmail {
  const names = candidateNames.slice(0, 12);
  const list = names.length
    ? `<ul style="margin:6px 0 14px; padding-inline-start:20px; color:${C.body}; font-size:14px;">${names
        .map((n) => `<li style="margin-bottom:4px;">${escapeHtml(n)}</li>`)
        .join("")}</ul>`
    : "";
  const more =
    candidateNames.length > names.length
      ? `<p style="font-size:13px; color:${C.muted}; margin:0 0 14px;">ועוד ${candidateNames.length - names.length} מועמדות בפורטל.</p>`
      : "";

  const personalNote = opts?.personalNote?.trim();
  const note = personalNote
    ? `<span style="display:block; background:${C.bg}; border-inline-start:3px solid ${C.pink}; border-radius:8px; padding:12px 16px; font-size:14.5px; line-height:1.7; color:${C.ink};">${escapeHtml(personalNote)}</span>`
    : null;

  // dir=ltr on the values so username/password never get bidi-scrambled.
  const credValue = (v: string) =>
    `<b dir="ltr" style="font-family:'Courier New',monospace; font-size:14px; color:${C.ink}; unicode-bidi:isolate;">${escapeHtml(v)}</b>`;
  const creds = opts?.credentials
    ? `<span style="display:block; border:1px solid ${C.border}; background:${C.bg}; border-radius:10px; padding:12px 16px;">
        <span style="display:block; font-size:13px; color:${C.muted}; margin-bottom:6px;">פרטי הגישה לפורטל:</span>
        <span style="display:block; font-size:14px; color:${C.body}; margin-bottom:4px;">שם משתמש: ${credValue(opts.credentials.username)}</span>
        <span style="display:block; font-size:14px; color:${C.body};">סיסמה: ${credValue(opts.credentials.password)}</span>
      </span>`
    : null;

  return {
    subject: `מועמדות למשרת ${jobTitle} · קוד פתוח`,
    html: renderEmail({
      heading: "בחרנו לכם מועמדות 👋",
      lines: [
        `שלום ${escapeHtml(companyName)},`,
        ...(note ? [note] : []),
        `ריכזנו עבורכם מועמדות רלוונטיות למשרת <b>${escapeHtml(jobTitle)}</b>. אפשר לצפות בפרופיל המלא של כל אחת - ולהוריד קורות חיים אם תרצו.`,
        `${list}${more}`,
        creds ?? "הכניסה לפורטל עם שם המשתמש והסיסמה שקיבלתם.",
      ],
      ctaText: "צפייה במועמדות למשרה",
      ctaUrl: portalUrl,
      footnote: "המידע מיועד לשימוש בתהליכי הגיוס שלכם בלבד.",
    }),
  };
}

/**
 * Tell a member we submitted her CV to a client. `applied` - she applied to
 * the job herself; false - the admin curated her for it without an application.
 */
export function candidateSubmittedEmail(
  name: string | undefined,
  jobTitle: string,
  applied: boolean
): BuiltEmail {
  const firstLine = applied
    ? "רק רצינו לספר לך שהגשנו את קורות החיים שלך למשרה שהגשת אליה מועמדות :)"
    : `רק רצינו לספר לך שהגשנו את קורות החיים שלך למשרת ${escapeHtml(jobTitle)} - אנחנו מאמינות שאת יכולה להתאים :)`;

  return {
    subject: "קוד פתוח מגישה אותך למשרה",
    html: renderEmail({
      heading: "הגשנו אותך למשרה 💜",
      lines: [
        ...(name ? [`היי ${escapeHtml(name)},`] : []),
        firstLine,
        "עמותת קוד פתוח משקיעה משאבים רבים כדי לאתר ולייצר משרות בתקופה כל כך מאתגרת.",
        `העלות המינימלית שלנו לכל משרה כזו היא 2500 ש"ח, ולכן אנחנו גובים את הסכום הזה לאחר כל השמה מוצלחת בעז"ה (התשלום לאחר הודעת הקבלה לארגון)`,
        "נשמח לקבל עדכון כשיצרו איתך קשר לראיון או מבחן",
        "מאחלות לך הצלחה וסייעתא דשמיא, צוות קוד פתוח",
      ],
    }),
  };
}

/** Warm update to an applicant when the admin moves her along the client pipeline. */
export function applicationPipelineEmail(
  name: string | undefined,
  jobTitle: string,
  status: "sent" | "interview" | "exam" | "hired" | "declined"
): BuiltEmail {
  const title = escapeHtml(jobTitle);
  const per = {
    sent: {
      subject: `המועמדות שלך הוגשה למעסיק 🤞 · ${jobTitle}`,
      heading: "המועמדות שלך אצל המעסיק 🤞",
      lines: [
        `עדכון טוב - הגשנו את המועמדות שלך למשרת <b>${title}</b> למעסיק.`,
        "ברגע שתהיה התקדמות נעדכן אותך מיד. בינתיים - מחזיקות אצבעות 💜",
      ],
      cta: true,
    },
    interview: {
      subject: `זומנת לראיון! 🎉 · ${jobTitle}`,
      heading: "זומנת לראיון! 🎉",
      lines: [
        `חדשות מצוינות - המועמדות שלך למשרת <b>${title}</b> מתקדמת, ואת מוזמנת לראיון!`,
        "זה הזמן לנשום עמוק, לעבור שוב על פרטי המשרה ולהגיע בדיוק כמו שאת. מחזיקות לך אצבעות 💜",
      ],
      cta: true,
    },
    exam: {
      subject: `יש מבחן בדרך 💪 · ${jobTitle}`,
      heading: "יש מבחן בדרך 💪",
      lines: [
        `בהמשך למועמדות שלך למשרת <b>${title}</b> - השלב הבא הוא מבחן.`,
        "קחי את הזמן להתכונן בנחת - את מסוגלת לזה לגמרי, ואנחנו כאן לכל שאלה 💜",
      ],
      cta: true,
    },
    hired: {
      subject: `מזל טוב! התקבלת 🎉 · ${jobTitle}`,
      heading: "מזל טוב! התקבלת 🎉",
      lines: [
        `איזו התרגשות - התקבלת למשרת <b>${title}</b>! 🎉`,
        "עבדת בשביל זה, וזה כולו שלך. מאחלות לך המון הצלחה בתפקיד החדש - ותמיד נשמח לשמוע איך הולך 💜",
      ],
      cta: false,
    },
    declined: {
      subject: `עדכון על המועמדות שלך · ${jobTitle}`,
      heading: "הפעם זה לא התקדם 💜",
      lines: [
        `המועמדות שלך למשרת <b>${title}</b> לא התקדמה הפעם. זה קורה לכולן - וזה לא אומר כלום עלייך.`,
        "יש עוד משרות שמחכות לך, ואנחנו ממשיכות לחפש בשבילך. אנחנו כאן 💜",
      ],
      cta: true,
    },
  }[status];

  return {
    subject: per.subject,
    html: renderEmail({
      heading: per.heading,
      lines: [...(name ? [`היי ${escapeHtml(name)},`] : []), ...per.lines],
      ...(per.cta ? { ctaText: "לכל המשרות", ctaUrl: `${SITE}/jobs` } : {}),
    }),
  };
}

/**
 * Tell a member a job was published specifically to her (targeted audience).
 * The description is a plain-text excerpt - never raw HTML from the editor.
 */
export function jobPublishedEmail(
  name: string | undefined,
  jobTitle: string,
  descriptionText: string,
  applyUrl: string
): BuiltEmail {
  return {
    // The title keeps subjects unique so Gmail never threads different jobs.
    subject: `משרה חדשה: ${jobTitle} 💼`,
    html: renderEmail({
      heading: "משרה חדשה בקוד פתוח 💼",
      lines: [
        `${name ? `היי ${escapeHtml(name)}, ` : "היי, "}פתחנו משרה חדשה בלוח המשרות:`,
        // The client's name is confidential - the role speaks for itself.
        `<b>${escapeHtml(jobTitle)}</b> · משרה בלעדית דרך קוד פתוח`,
        ...(descriptionText ? [escapeHtml(descriptionText)] : []),
        "מחכות לראות את המועמדות שלך 💜",
      ],
      ctaText: "לצפייה והגשה",
      ctaUrl: applyUrl,
      // Every job now goes to everyone, by the members' own request (the
      // owner's copy, 14/9) - the email says so instead of implying targeting.
      footnote:
        "לבקשת המשתתפות, כרגע אנחנו שולחות כל משרה לכולן - את מוזמנת להגיש מועמדות רק אם את מתאימה לדרישות המשרה ואת אכן מעוניינת בה 💜",
    }),
  };
}

/**
 * A chat message sent from a job's review center (the owner, 16/9) - the
 * email is a NUDGE with her exact copy; the message itself waits in the chat.
 */
export function jobChatNudgeEmail(
  name: string | undefined,
  jobTitle: string,
  chatUrl: string
): BuiltEmail {
  return {
    subject: "יש לך הודעה מקוד פתוח",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}יש לך הודעה מקוד פתוח 💜`,
      lines: [`בקשר למשרה - ${escapeHtml(jobTitle)}`, "המשך ההתכתבות בצ'אט"],
      ctaText: "לצ'אט",
      ctaUrl: chatUrl,
    }),
  };
}

/** The coordinator-portal OTP (the owner, 14/9: "כניסה ב-OTP בלבד"). */
export function coordinatorOtpEmail(code: string): BuiltEmail {
  return {
    subject: `${code} - קוד הכניסה שלך לאזור הרכזות`,
    html: renderEmail({
      heading: "קוד הכניסה שלך 🔑",
      lines: [
        "הקוד לכניסה לאזור האישי של רכזות המוסדות בקוד פתוח:",
        `<div style="font-size:28px;font-weight:800;letter-spacing:6px;direction:ltr;text-align:center">${escapeHtml(code)}</div>`,
        "הקוד תקף ל-10 דקות. אם לא ביקשת אותו - אפשר להתעלם מהמייל.",
      ],
    }),
  };
}

/** A personal email from the team to an institution contact. */
export function contactPersonalEmail(
  name: string | undefined,
  body: string,
  subject?: string
): BuiltEmail {
  return {
    subject: subject?.trim() || "הודעה מצוות קוד פתוח 💜",
    html: renderEmail({
      heading: subject?.trim() || "הודעה מצוות קוד פתוח 💜",
      lines: [
        `${name ? `שלום ${escapeHtml(name)}, ` : "שלום, "}`,
        escapeHtml(body).replace(/\n/g, "<br />"),
        `לשאלות אפשר לכתוב לנו ל-<b dir="ltr">office@opencode.org.il</b>`,
      ],
    }),
  };
}

/**
 * The invite for a woman who PAYS through Nedarim but never opened an account
 * (the owner, 14/9) - her subscription is live, everything waits behind a
 * signup. The one crucial instruction: register with the SAME email the keva
 * carries, so the payment attaches automatically.
 */
export function unregisteredPayerInviteEmail(name: string | undefined, payEmail: string): BuiltEmail {
  return {
    subject: "הקהילה של קוד פתוח מחכה לך 💜",
    html: renderEmail({
      heading: "הקהילה מחכה לך 💜",
      lines: [
        `${name ? `היי ${escapeHtml(name)}, ` : "היי, "}המקום שלך בקהילת קוד פתוח מוכן - נשאר רק לפתוח את החשבון.`,
        "בפנים מחכות לך: פורום הקהילה, קורסים והקלטות, לוח המשרות, ליווי אישי וכלי ה-AI - וקהילה שלמה של מפתחות שכבר בדרך.",
        `חשוב: הירשמי עם הכתובת <b dir="ltr">${escapeHtml(payEmail)}</b> - ככה החשבון שלך יזוהה וייפתח לך הכול אוטומטית.`,
        `יש שאלה או שמשהו לא מסתדר? כתבי לנו ל-<b dir="ltr">office@opencode.org.il</b> ונעזור 💜`,
      ],
      ctaText: "לפתיחת החשבון שלי",
      ctaUrl: `${SITE}/signup`,
    }),
  };
}

/** Short confirmation to a member right after she submits an application. */
export function applyConfirmationEmail(name: string | undefined, jobTitle: string): BuiltEmail {
  return {
    // The job title keeps every subject unique - identical subjects made
    // Gmail THREAD consecutive confirmations and trim the second one's
    // "repeated" body mid-card (the owner, 2/9: "המייל השני משובש").
    subject: `קיבלנו את המועמדות שלך למשרת ${jobTitle} 💜`,
    html: renderEmail({
      heading: "קיבלנו את המועמדות שלך 💜",
      lines: [
        `${name ? `היי ${escapeHtml(name)}, ` : ""}המועמדות שלך למשרת <b>${escapeHtml(jobTitle)}</b> הוגשה בהצלחה 🎉`,
        "אנחנו עוברות על כל הגשה באופן אישי - נעדכן אותך בכל התקדמות.",
      ],
      ctaText: "לכל המשרות",
      ctaUrl: `${SITE}/jobs`,
    }),
  };
}

/** Fallback for any other auth action (email change, reauth, invite, …). */
export function genericActionEmail(actionUrl: string): BuiltEmail {
  return {
    subject: "פעולה בחשבון · קוד פתוח",
    html: renderEmail({
      heading: "אישור פעולה",
      lines: ["כדי להשלים את הפעולה בחשבון שלך, לחצי על הכפתור:"],
      ctaText: "להמשך",
      ctaUrl: toSiteAuthLink(actionUrl),
      footnote: "אם לא ביקשת זאת, אפשר להתעלם מהמייל.",
    }),
  };
}

// ---------------------------------------------------------------- mentors

/** Sent when an admin approves a mentor application. */
/**
 * The questionnaire reminder (the owner, 18/9), two weeks after joining with
 * the profile still unfinished. Mentor wording explains why HER answers
 * matter; junior wording defuses the long-form fatigue. Both say that not
 * every question is mandatory and where to finish later.
 */
export function questionnaireReminderEmail(name: string | undefined, track: "mentor" | "junior"): BuiltEmail {
  const first = name?.trim().split(/\s+/)[0];
  const hello = first ? `${escapeHtml(first)}, ` : "";
  const notAllRequired =
    "ולא, לא הכול חובה. אפשר לענות על מה שנוח עכשיו, לדלג על השאר, ולהשלים מתי שתרצי דרך \"הפרופיל שלי\" בתפריט הראשי.";
  const footnote = "יש שאלה? אנחנו כאן. כפתור \"יש לך בקשה?\" מחכה לך בכל מסך 💜";
  if (track === "mentor") {
    return {
      subject: "השאלון למנטורית עוד פתוח אצלך 👑",
      html: renderEmail({
        heading: `${hello}אנחנו עדיין מחכות לך`,
        lines: [
          "ראינו שנרשמת אלינו כמנטורית - תודה, זה משמח אותנו מאוד. שמנו לב שהשאלון שלך נשאר באמצע, ורצינו רק להזכיר לך להמשיך.",
          "התשובות שלך עוזרות לנו להבין במה בדיוק את יכולה לעזור, ולחבר אותך לג'וניוריות שצריכות דווקא אותך.",
          notAllRequired,
        ],
        ctaText: "להמשך השאלון",
        ctaUrl: `${SITE}/profile`,
        footnote,
      }),
    };
  }
  return {
    subject: "השאלון שלך מחכה לך (וזה באמת פחות ארוך ממה שזה נראה)",
    html: renderEmail({
      heading: `${hello}אנחנו עדיין מחכות לך`,
      lines: [
        "ראינו שהתחלת למלא את השאלון ועצרת באמצע. אנחנו לגמרי מבינות - הוא ארוך, ואולי נראה מאיים קצת...",
        "רק כדי שתדעי למה הוא שם: כל שאלה בונה לך פרופיל מדויק, וזה מה שמאפשר לנו להגיש אותך למעסיקים הנכונים - ולא סתם לכולם.",
        notAllRequired,
      ],
      ctaText: "להמשך השאלון",
      ctaUrl: `${SITE}/profile`,
      footnote,
    }),
  };
}

/** The office mailbox hears about a new WhatsApp conversation (the owner, 25/9). */
export function waInboundEmail(from: string, preview: string, inboxUrl: string): BuiltEmail {
  return {
    subject: `הודעת וואטסאפ חדשה מ${from}`,
    html: renderEmail({
      heading: `הודעת וואטסאפ חדשה מ${escapeHtml(from)}`,
      lines: [escapeHtml(preview), "המענה נעשה ממסך הוואטסאפ בניהול - הודעה חופשית אפשרית עד 24 שעות מההודעה שלה."],
      ctaText: "למסך הוואטסאפ",
      ctaUrl: inboxUrl,
      footnote: "מייל אחד לכל שיחה חדשה; המשך התכתבות באותה שעה לא שולח שוב.",
    }),
  };
}

export function mentorApprovedEmail(name?: string): BuiltEmail {
  return {
    subject: "אושרת כמנטורית בקוד פתוח 👑",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}ברוכה הבאה למנטוריות שלנו 👑`,
      lines: [
        "עברנו על הבקשה שלך - ואנחנו שמחות לצרף אותך לצוות המנטוריות של הקהילה 💜",
        "מהרגע הזה הפרופיל שלך מסומן כמנטורית: תוכלי לענות בפורום, להתכתב עם חברות, להצטרף לסשנים - ולעשות בדיוק את ההבדל שבשבילו באת.",
      ],
      ctaText: "כניסה לקהילה",
      ctaUrl: `${SITE}/forum`,
      footnote: "תודה שאת בוחרת לתרום מהניסיון שלך. זה שווה המון 💜",
    }),
  };
}

/**
 * A free-form personal note from the team to one member (the owner, 1/9) -
 * e.g. explaining a past mentor decline to someone rejected before the
 * personal-note flow existed. The note IS the email.
 */
export function teamPersonalEmail(
  name: string | undefined,
  personalNote: string,
  chatUrl?: string
): BuiltEmail {
  const note = escapeHtml(personalNote).replace(/\r?\n/g, "<br/>");
  return {
    subject: "הודעה אישית מצוות קוד פתוח 💜",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}רצינו לכתוב לך אישית`,
      lines: [
        note,
        "ההודעה מחכה לך גם בצ'אט בקהילה - הכי נוח לענות לי שם, ישירות.",
      ],
      ctaText: "לתשובה בצ'אט",
      ctaUrl: chatUrl ?? `${SITE}/chat`,
      footnote: "מחכות לתשובה שלך בצ'אט 💜",
    }),
  };
}

/**
 * The team's own words to every candidate of a job that is already with the
 * client (the owner, 10/10): the subject and body are the admin's, verbatim;
 * a copy waits in her chat when the admin asked for one.
 */
export function jobCandidatesUpdateEmail(
  name: string | undefined,
  jobTitle: string,
  company: string | null,
  subject: string,
  bodyText: string,
  chatUrl: string | null
): BuiltEmail {
  const body = escapeHtml(bodyText).replace(/\r?\n/g, "<br/>");
  return {
    subject,
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}עדכון על משרת «${escapeHtml(jobTitle)}»${company ? ` · ${escapeHtml(company)}` : ""}`,
      lines: [body, ...(chatUrl ? ["ההודעה מחכה לך גם בצ'אט בקהילה - אם יש שאלה, הכי נוח לענות לנו שם."] : [])],
      ctaText: chatUrl ? "לתשובה בצ'אט" : undefined,
      ctaUrl: chatUrl ?? undefined,
      footnote: "צוות קוד פתוח 💜",
    }),
  };
}

/**
 * The team's own words to the mentors the admin filtered (the owner, 14/10):
 * subject and body verbatim, her first name in the heading, a chat copy when
 * the admin asked for one.
 */
export function mentorsMailEmail(name: string | undefined, subject: string, bodyText: string, chatUrl: string | null): BuiltEmail {
  const body = escapeHtml(bodyText).replace(/\r?\n/g, "<br/>");
  return {
    subject,
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}${escapeHtml(subject)}`,
      lines: [body, ...(chatUrl ? ["ההודעה מחכה לך גם בצ'אט בקהילה - אם יש שאלה, הכי נוח לענות לנו שם."] : [])],
      ctaText: chatUrl ? "לתשובה בצ'אט" : undefined,
      ctaUrl: chatUrl ?? undefined,
      footnote: "צוות קוד פתוח 💜",
    }),
  };
}

// --------------------------------------------------------- hackathon judging

/** A mentor was appointed as a judge (the owner, 16/10). */
export function hackathonJudgeAppointedEmail(name: string | undefined, url: string): BuiltEmail {
  return {
    subject: "מונית לשופטת בהאקתון AI 🏆",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}תודה שאת שופטת איתנו`,
      lines: [
        "הצוות מינה אותך לשופטת בהאקתון AI קוד פתוח 2026. בלוח השיפוט תמצאי כל הגשה שהוגשה: המוצר החי, הקוד, הסרטון, דשבורד הבדיקה האוטומטית - והרובריקה שלך (100 נקודות, שישה קריטריונים).",
        "את רואה רק את הציונים שלך. אפשר לשמור ולחזור, ולעדכן ציון עד ערב הגמר.",
      ],
      ctaText: "ללוח השיפוט",
      ctaUrl: url,
      footnote: "ערב הגמר: יום רביעי 28/10, י״ז חשוון, היכל התרבות רמות, ירושלים 💜",
    }),
  };
}

// ------------------------------------------------------- hackathon submission

/** The whole team hears that the submission landed (the owner, 16/10). */
export function hackathonSubmissionReceivedEmail(name: string | undefined, challengeShort: string, teamNames: string, url: string): BuiltEmail {
  return {
    subject: "ההגשה שלכן להאקתון נקלטה 🏆",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}ההגשה על הבמה`,
      lines: [
        `קיבלנו את התוצרים של <b>${escapeHtml(teamNames)}</b> לאתגר <b>${escapeHtml(challengeShort)}</b>: המוצר, הקוד, הסרטון והתשובות.`,
        "אפשר לעדכן את ההגשה עד ערב הגמר - יום רביעי 28/10, י״ז חשוון, היכל התרבות רמות, ירושלים. נתראה שם 💜",
      ],
      ctaText: "להגשה שלכן",
      ctaUrl: url,
      footnote: "האקתון AI קוד פתוח 2026",
    }),
  };
}

/**
 * בקשת השלמה (the owner, 24/10): the team's project could not be reviewed -
 * a login wall, a product that is down, a video nobody can open, a private
 * repo. Warm, personal (her first name), and it starts with the excitement of
 * having received her project. One paragraph per kind explains why it matters.
 */
export function hackathonReviewRequestEmail(args: {
  firstName: string;
  isPair: boolean;
  challengeShort: string;
  items: { kind: "login" | "product" | "video" | "repo"; label: string; detail: string }[];
  dueText: string;
  url: string;
}): BuiltEmail {
  const WHY: Record<"login" | "product" | "video" | "repo", string> = {
    login:
      "בלי פרטי כניסה אנחנו לא יכולות להריץ את המערכת, ובלי להריץ אי אפשר לנקד ״עובד מקצה לקצה״ ו״נכונות ואמינות״ - והסרטון לבדו לא מספיק לזה. מתאים לנו משתמש הדגמה עם סיסמה קבועה, או קוד גישה קבוע, לכל סוג משתמשת שיש במערכת (עובדת, נציג, מנהלת).",
    product:
      "בלי מערכת שרצה בענן אי אפשר לנקד ״עובד מקצה לקצה״ ו״נכונות ואמינות״ - הסרטון לבדו לא מספיק. כשהמערכת עולה, כדאי לוודא שהיא זמינה בכל שעה (לא רק בשעות מסוימות), ואם היא דורשת כניסה - לצרף גם פרטי משתמש להדגמה.",
    video:
      "הסרטון הוא הדבר הראשון שהשופטות רואות. כדאי לוודא שהקישור בדרייב פתוח ל״כל מי שיש את הקישור״, שהוא מצביע לקובץ הסרטון עצמו (לא לתיקייה), ושרואים בו את המערכת עובדת מקצה לקצה - עד דקה.",
    repo: "בלי הקוד אי אפשר לנקד ״ארכיטקטורה של פיתוח AI״ לפי מה שבנוי בפועל. אפשר לפתוח את הריפו לציבורי, או לשלוח לנו קישור מתוקן.",
  };
  const kinds = [...new Set(args.items.map((i) => i.kind))];
  const list = args.items.map((i) => `• <b>${escapeHtml(i.label)}</b> - ${escapeHtml(i.detail)}`).join("<br />");
  return {
    subject: "התרגשנו לקבל את הפרויקט שלך להאקתון 💜 - חסר לנו פרט קטן",
    html: renderEmail({
      heading: `היי ${escapeHtml(args.firstName)}, התרגשנו לקבל את הפרויקט ${args.isPair ? "שלכן" : "שלך"} להאקתון! 🎉`,
      lines: [
        `הפרויקט ${args.isPair ? "שלכן" : "שלך"} לאתגר <b>${escapeHtml(args.challengeShort)}</b> כבר אצלנו, ואנחנו באמצע הבדיקה המעמיקה של כל ההגשות. כדי שנוכל לבדוק אותו כמו שצריך ולנקד אותו הוגן, חסר לנו משהו קטן:`,
        list,
        ...kinds.map((k) => WHY[k]),
        `נשמח שתעדכני עד <b>${escapeHtml(args.dueText)}</b>. בעמוד ההגשה שלך פתחנו מקום בדיוק בשביל זה - לחיצה אחת ואת שם:`,
      ],
      ctaText: "לעדכון הפרטים החסרים",
      ctaUrl: args.url,
      footnote: `יש שאלה או שמשהו לא מסתדר? כתבי לנו ל-<b dir="ltr">office@opencode.org.il</b>. מחכות לראות את הפרויקט ${args.isPair ? "שלכן" : "שלך"} רץ 💜`,
    }),
  };
}

// ------------------------------------------------------------ mentors' arena

/** The mentor a question was addressed to hears right away (the owner, 15/10). */
export function arenaQuestionEmail(name: string | undefined, questionTitle: string, askerName: string, url: string): BuiltEmail {
  return {
    subject: "שאלה חדשה בזירת המנטוריות 🏟️",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}${escapeHtml(askerName)} שאלה בזירה - מי שיכולה, עונה`,
      lines: [
        `<b>«${escapeHtml(questionTitle)}»</b>`,
        `התשובה הראשונה שלך לשאלה = <b>+${ARENA_ANSWER_POINTS} נקודות</b> לניקוד המנטוריות שלך. כל המנטוריות רואות את השאלה - מי שעונה ראשונה, זוכה.`,
      ],
      ctaText: "לזירה ולתשובה",
      ctaUrl: url,
      footnote: "תודה שאת שם בשביל הצוותים 💜",
    }),
  };
}

/** The asker hears that a mentor answered. */
export function arenaAnsweredEmail(name: string | undefined, questionTitle: string, mentorName: string, url: string): BuiltEmail {
  return {
    subject: "יש תשובה לשאלה שלך בזירה 💜",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}${escapeHtml(mentorName)} ענתה לך`,
      lines: [`<b>«${escapeHtml(questionTitle)}»</b>`, "התשובה מחכה לך בזירה. יש המשך? אפשר לשאול שוב, אותה או מנטורית אחרת."],
      ctaText: "לתשובה בזירה",
      ctaUrl: url,
      footnote: "בהצלחה בהאקתון 🏆",
    }),
  };
}

/** The asker continued the thread - the mentors who answered hear (16/10). */
export function arenaFollowUpEmail(name: string | undefined, questionTitle: string, askerName: string, url: string): BuiltEmail {
  return {
    subject: "שאלת המשך בזירה 🏟️",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}${escapeHtml(askerName)} המשיכה את השרשור`,
      lines: [`<b>«${escapeHtml(questionTitle)}»</b>`, "היא ענתה או שאלה עוד משהו מתחת לתשובה שלך. השאלה חזרה להיות פתוחה."],
      ctaText: "להמשך השיחה",
      ctaUrl: url,
      footnote: "תודה שאת שם בשביל הצוותים 💜",
    }),
  };
}

/** "עזר לי ✓" - the bonus landed (16/10). */
export function arenaHelpfulEmail(name: string | undefined, questionTitle: string, askerName: string, url: string): BuiltEmail {
  return {
    subject: `התשובה שלך עזרה - +${ARENA_HELPFUL_POINTS} נק' 🏆`,
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}${escapeHtml(askerName)} סימנה: עזר לי ✓`,
      lines: [`<b>«${escapeHtml(questionTitle)}»</b>`, `קיבלת <b>+${ARENA_HELPFUL_POINTS} נקודות</b> בונוס על התשובה, מעבר לנקודות על התשובה עצמה. השאלה נסגרה.`],
      ctaText: "לזירה",
      ctaUrl: url,
      footnote: "ככה נראית מנטורית טובה 💜",
    }),
  };
}

/** A question open for a day - the asker pushed it to every available mentor (16/10). */
export function arenaNudgeEmail(name: string | undefined, questionTitle: string, url: string): BuiltEmail {
  return {
    subject: "שאלה בזירה מחכה כבר יום - מישהי? 🏟️",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}שאלה שעוד אף אחת לא ענתה עליה`,
      lines: [`<b>«${escapeHtml(questionTitle)}»</b>`, `פתוחה כבר יותר מיממה. תשובה ראשונה = <b>+${ARENA_ANSWER_POINTS} נק'</b>, ואם היא תעזור - עוד ${ARENA_HELPFUL_POINTS}.`],
      ctaText: "לענות בזירה",
      ctaUrl: url,
      footnote: "השואלת דחפה את זה לכל המנטוריות הזמינות - מי שעונה ראשונה, זוכה 💜",
    }),
  };
}

/** Once a day: open questions + her points, to the mentors who know AI; on the weekly day the leaders too, to everyone. */
export function arenaDigestEmail(
  name: string | undefined,
  d: { titles: string[]; open: number; stale?: number; arenaPoints: number; totalScore: number; url: string; leaders?: { name: string; points: number; helpful: number }[] }
): BuiltEmail {
  const list = d.titles.length ? `<ul style="margin:0;padding-inline-start:18px">${d.titles.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>` : "";
  const more = d.open > d.titles.length ? `<i>ועוד ${d.open - d.titles.length}…</i>` : "";
  const stale = d.stale ? `<b style="color:#B42318">${d.stale} מהן פתוחות כבר יותר מיממה.</b>` : "";
  const leaders = d.leaders?.length
    ? `<b>המובילות בזירה השבוע:</b><ol style="margin:4px 0 0;padding-inline-start:18px">${d.leaders.map((l) => `<li>${escapeHtml(l.name)} - ${l.points} נק'${l.helpful ? ` (${l.helpful} עזרו ✓)` : ""}</li>`).join("")}</ol>`
    : "";
  const weekly = !!d.leaders;
  return {
    subject: weekly
      ? "המובילות בזירת המנטוריות השבוע 🏆"
      : d.open === 1
        ? "שאלה פתוחה בזירת המנטוריות מחכה לך 🏟️"
        : `${d.open} שאלות פתוחות בזירת המנטוריות מחכות לך 🏟️`,
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}${d.open === 0 ? "הזירה השבוע" : `בזירה מחכות ${d.open === 1 ? "שאלה פתוחה" : `${d.open} שאלות פתוחות`}`}`,
      lines: [
        ...(list ? [list + more + (stale ? `<br/>${stale}` : "")] : []),
        ...(leaders ? [leaders] : []),
        `<b>הניקוד שלך:</b> ${d.arenaPoints} נק' מהזירה · ${d.totalScore} נק' סה"כ. תשובה ראשונה לשאלה = <b>+${ARENA_ANSWER_POINTS}</b>, "עזר לי" = <b>+${ARENA_HELPFUL_POINTS}</b>.`,
      ],
      ctaText: "לזירה",
      ctaUrl: d.url,
      footnote: weekly ? "המייל השבועי של הזירה - כל יום ראשון 💜" : "המייל הזה נשלח פעם ביום, רק כשיש שאלות שלא נענו 💜",
    }),
  };
}

/**
 * A mentor application was declined - with the admin's PERSONAL explanation
 * (the owner, 1/9). She stays a regular member and is invited to the paid
 * track; the personal note is the heart of the email.
 */
export function mentorDeclinedEmail(name: string | undefined, personalNote: string): BuiltEmail {
  const note = escapeHtml(personalNote).replace(/\r?\n/g, "<br/>");
  return {
    subject: "לגבי הבקשה שלך להצטרף כמנטורית 💜",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}תודה שביקשת להצטרף כמנטורית`,
      lines: [
        "עברנו על הבקשה שלך, והחלטנו שכרגע לא נצרף אותך לצוות המנטוריות. רצינו לכתוב לך את זה אישית:",
        `<i>${note}</i>`,
        "החשבון שלך נשאר איתנו כרגיל - את מוזמנת להצטרף לקהילה כחברה במסלול מנוי, עם הקורסים, הסשנים, המשרות וכל השאר.",
      ],
      ctaText: "להצטרפות לקהילה",
      ctaUrl: `${SITE}/join`,
      footnote: "אם משהו לא ברור - פשוט השיבי למייל הזה ונדבר 💜",
    }),
  };
}

// ---------------------------------------------------- subscription lifecycle

/** Right after she cancels auto-renewal in the app. */
export function subscriptionCanceledEmail(name: string | undefined, activeUntil: string): BuiltEmail {
  return {
    subject: "ביטלת את חידוש המנוי - את איתנו עד " + activeUntil,
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}קיבלנו את הביטול 💜`,
      lines: [
        `המנוי שלך יישאר פעיל עד <b>${activeUntil}</b> - עד אז הכול נשאר פתוח בדיוק כמו היום.`,
        "אחרי התאריך הזה הגישה לקורסים, להקלטות, לצ'אט ולכלי ה-AI תיסגר, אבל תמיד אפשר לחזור.",
        "התחרטת? אפשר להפעיל את החידוש מחדש בלחיצה אחת מעמוד הפרופיל.",
      ],
      ctaText: "לעמוד הפרופיל שלי",
      ctaUrl: `${SITE}/profile`,
      footnote: "אם הביטול לא היה מכוון - כתבי לנו ונסדר הכול יחד.",
    }),
  };
}

/**
 * Two days before a subscription that is NOT renewing ends (the owner, 10/9).
 * Carries the explicit end date, so when Shabbat/chag shifts the send day
 * earlier the wording stays exactly true.
 */
export function subscriptionEndingSoonEmail(name: string | undefined, endDateLine: string): BuiltEmail {
  return {
    subject: `המנוי שלך מסתיים ב${endDateLine} - עוד אפשר להישאר 💜`,
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}תזכורת קטנה 💜`,
      lines: [
        `המנוי שלך בקוד פתוח מסתיים ב<b>${endDateLine}</b>.`,
        "עד אז הכול פתוח כרגיל. אם תרצי להמשיך איתנו - חידוש בלחיצה אחת, והכול נשאר בדיוק כמו שהוא.",
        "אם לא - הגישה לקורסים, להקלטות, לצ'אט ולכלי ה-AI תיסגר עם סיום המנוי, ואת תמיד מוזמנת לחזור.",
      ],
      ctaText: "להמשך המנוי",
      ctaUrl: `${SITE}/subscription`,
      footnote: "יש שאלה על המנוי או על החיוב? כתבי לנו ונעזור.",
    }),
  };
}

/** The day the subscription actually ends (sent by the daily cron). */
export function subscriptionEndedEmail(name: string | undefined): BuiltEmail {
  return {
    subject: "המנוי שלך בקוד פתוח הסתיים - נשמח לראות אותך חוזרת 💜",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}המנוי שלך הסתיים`,
      lines: [
        "תקופת המנוי שלך הגיעה לסיומה, והגישה לקורסים, להקלטות, לצ'אט ולכלי ה-AI הושהתה.",
        "את עדיין חלק מהקהילה - אפשר להמשיך לקרוא ולהתעדכן, ולחדש מתי שמתאים לך.",
      ],
      ctaText: "לחידוש המנוי",
      ctaUrl: `${SITE}/join`,
      footnote: "יש שאלה על החיוב או על המנוי? כתבי לנו ונעזור.",
    }),
  };
}

/**
 * The subscription lapsed because the monthly keva charge was REFUSED (the
 * owner, 12/10, after זהבה הררי: the plain "הסתיים" mail told her it was
 * over, the standing order kept retrying in Nedarim, and six days later the
 * charge went through). This one says what is actually true: the keva is
 * still live, a successful retry revives the subscription by itself, and
 * here is how to replace the card or stop the charges.
 */
export function subscriptionLapsedAfterFailedChargeEmail(name: string | undefined): BuiltEmail {
  return {
    subject: "החיוב החודשי של המנוי לא עבר - המנוי הושהה בינתיים",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}החיוב של המנוי לא עבר`,
      lines: [
        "ניסינו לחייב את הכרטיס שלך דרך הוראת הקבע בנדרים, והחיוב סורב (לרוב: מסגרת מלאה או תוקף שגוי). לכן הגישה לקורסים, להקלטות, לצ'אט ולכלי ה-AI הושהתה בינתיים.",
        "<b>חשוב לדעת:</b> הוראת הקבע שלך עדיין פעילה, ונדרים ינסו לחייב שוב בימים הקרובים. אם החיוב יצליח - המנוי יחזור לפעול מעצמו, ואת לא צריכה לעשות דבר.",
        "רוצה להמשיך איתנו עם כרטיס אחר? אפשר להחליף אותו בלחיצה, דרך אותו דף תשלום מאובטח.",
        `לא רוצה להמשיך? כתבי לנו ל-<a href="mailto:office@opencode.org.il?subject=${encodeURIComponent("ביטול הוראת הקבע של המנוי")}" style="color:${C.pink}; font-weight:700;">office@opencode.org.il</a> ונבטל את הוראת הקבע - בלי חיובים נוספים.`,
      ],
      ctaText: "להחלפת הכרטיס",
      ctaUrl: `${SITE}/subscription/replace-card`,
      footnote: "יש שאלה על החיוב? השיבי למייל הזה או כתבי לנו ונעזור.",
    }),
  };
}

/**
 * To the NEW address after the team changed it for her (the owner, 14/10:
 * "למה בלי אימות?"): the switch takes effect only once she clicks here, so
 * a typo in the address can never lock her out.
 */
export function emailChangeConfirmEmail(name: string | undefined, confirmUrl: string, newEmail: string): BuiltEmail {
  return {
    subject: "אישור הכתובת החדשה בחשבון קוד פתוח 💜",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}עוד לחיצה והכתובת החדשה פעילה`,
      lines: [
        `לפי בקשתך, צוות קוד פתוח מחליף את כתובת המייל של החשבון שלך ל-<b dir="ltr">${escapeHtml(newEmail)}</b>.`,
        "ההחלפה תיכנס לתוקף רק אחרי הלחיצה על הכפתור - עד אז הכניסה ממשיכה עם הכתובת הקודמת.",
      ],
      ctaText: "אישור הכתובת החדשה",
      ctaUrl: confirmUrl,
      footnote: "לא ביקשת? פשוט אל תלחצי, וכתבי לנו ל-office@opencode.org.il.",
    }),
  };
}

/** To the OLD address at the same moment - so a change she did not ask for never goes unnoticed. */
export function emailChangeNoticeEmail(name: string | undefined, newEmail: string): BuiltEmail {
  return {
    subject: "כתובת המייל בחשבון קוד פתוח שלך מוחלפת",
    html: renderEmail({
      heading: `${name ? `${escapeHtml(name)}, ` : ""}שינוי בכתובת המייל של החשבון`,
      lines: [
        `לפי בקשה שקיבלנו, כתובת המייל של החשבון שלך מוחלפת ל-<b dir="ltr">${escapeHtml(newEmail)}</b>. שלחנו לכתובת החדשה מייל אישור; ההחלפה תיכנס לתוקף אחרי הלחיצה שם.`,
        "אם לא ביקשת את זה - כתבי לנו מיד ל-office@opencode.org.il ונעצור.",
      ],
      footnote: "המייל הזה נשלח לכתובת הקודמת בלבד, ליידוע.",
    }),
  };
}

// ------------------------------------------------------- session reminders

const REMINDER_COPY: Record<string, (title: string, time: string) => { subject: string; heading: string; line: string }> = {
  morning: (title, time) => ({
    subject: `היום ב-${time}: ${title}`,
    heading: "יש לנו סשן היום 🎉",
    line: `<b>${title}</b> מתחיל היום בשעה <b>${time}</b> (שעון ישראל). שמרי לך את הזמן - נשמח לראות אותך.`,
  }),
  t30: (title, time) => ({
    subject: `בעוד חצי שעה: ${title}`,
    heading: "עוד חצי שעה מתחילים ⏰",
    line: `<b>${title}</b> מתחיל ב-<b>${time}</b>. כדאי להכין קפה ולהתארגן 🙂`,
  }),
  start: (title) => ({
    subject: `עכשיו מתחילים 💜 ${title}`,
    heading: "אנחנו מתחילות ממש עכשיו 💜",
    line: `<b>${title}</b> מתחיל ברגעים אלה - מחכות לך בפנים.`,
  }),
};

/** One of the three session reminder emails (stage: morning / t30 / start). */
export function sessionReminderEmail(
  stage: "morning" | "t30" | "start",
  title: string,
  timeIL: string,
  zoomUrl: string | null
): BuiltEmail {
  const c = REMINDER_COPY[stage](escapeHtml(title), timeIL);
  return {
    subject: c.subject,
    html: renderEmail({
      heading: c.heading,
      lines: [c.line],
      ctaText: zoomUrl ? "הצטרפות לזום" : "לפרטי הסשן",
      ctaUrl: zoomUrl || `${SITE}/events`,
      footnote: "התזכורות נשלחות למנויות הקהילה. נתראה שם 💜",
    }),
  };
}

/**
 * A woman registered for the annual course on /masters-course (the owner,
 * 25/9: "אני רק צריכה להתעדכן על כל אחת שנרשמה"). Goes to the office mailbox.
 */
export function courseRegistrationEmail(r: {
  fullName: string;
  email: string;
  phone: string;
  isSubscriber: boolean;
  membershipNote: string;
}): BuiltEmail {
  return {
    subject: `התעניינה בקורס מאסטרית בהייטק: ${r.fullName}${r.isSubscriber ? " (מנויה)" : ""}`,
    html: renderEmail({
      heading: "התעניינות חדשה בקורס 🎓",
      lines: [
        `<b>${r.fullName}</b> השאירה פרטים לקורס השנתי "מאסטרית בהייטק" והופנתה לדף התשלום של שופרא בנדרים. ההרשמה נחשבת מלאה רק אחרי תשלום.`,
        `מייל: ${r.email} · טלפון: ${r.phone}`,
        r.isSubscriber
          ? "היא מנויה פעילה בקוד פתוח - זכאית למלגת המנויות (4,500 ₪) כל עוד המנוי נשאר פעיל לאורך שנת הקורס."
          : "אין לה מנוי פעיל בקוד פתוח - המלגה למנויות לא חלה עליה כרגע.",
        r.membershipNote,
        "התשלום נסלק אצל שופרא; כשהוא יגיע, הקולבק יסמן אותה \"שולם ✓\" אוטומטית ותצא התראה.",
      ],
      ctaText: "לרשימת הנרשמות לקורס",
      ctaUrl: `${SITE}/admin/course-registrations`,
    }),
  };
}

/** A member invited her to submit a hackathon challenge as a pair (the owner, 5/10). */
export function hackathonPairInviteEmail(inviteeFirstName: string | undefined, inviterName: string, challengeShort: string): BuiltEmail {
  return {
    subject: `${inviterName} מזמינה אותך להאקתון כזוג 👯‍♀️`,
    html: renderEmail({
      heading: `${inviteeFirstName ? `${inviteeFirstName}, ` : ""}יש לך הזמנה להאקתון`,
      lines: [
        `${inviterName} ביקשה להגיש איתך כזוג את האתגר ״${challengeShort}״ בהאקתון AI של קוד פתוח.`,
        "ההרשמה שלכן כזוג תיכנס לתוקף רק אחרי שתאשרי - היכנסי לעמוד ההאקתון בקהילה ולחצי ״כן, נרשמות יחד״.",
        "לא מתאים? אפשר לבחור ״לא הפעם״ - היא תישאר רשומה לבד, ואת תוכלי להירשם בנפרד לכל אתגר.",
      ],
      ctaText: "לאישור ההזמנה",
      ctaUrl: `${SITE}/hackathon`,
      footnote: "ההאקתון למנויות הקהילה. ערב הגמר: יום רביעי 28/10, היכל התרבות רמות, ירושלים.",
    }),
  };
}

/** She came back from Shufra's payment page - a warm confirmation (the owner, 6/10). */
export function coursePaymentThanksEmail(firstName: string | undefined, regCode: string): BuiltEmail {
  return {
    subject: "קיבלנו! ההרשמה שלך לקורס מאסטרית בהייטק 🎓",
    html: renderEmail({
      heading: `${firstName ? `${firstName}, ` : ""}נרשמת לקורס מאסטרית בהייטק 🎉`,
      lines: [
        "התשלום נקלט בדף התשלום של שופרא, וההרשמה שלך אצלנו.",
        "בקרוב נשלח לך את כל הפרטים: מועדי המפגשים והקבוצה.",
        `קוד ההרשמה שלך: <b>${regCode}</b> - כדאי לשמור, הוא מזהה את התשלום שלך.`,
        "תזכורת: מלגת המנויות מותנית במנוי פעיל בקוד פתוח לאורך כל שנת הקורס.",
      ],
      footnote: "שאלות על ההרשמה? שופרא: info@shufra.org.il · קוד פתוח: office@opencode.org.il",
    }),
  };
}

const nis = (agorot: number) => new Intl.NumberFormat("he-IL").format(agorot / 100);

/** Shufra hears about every course payment that landed through their CallBack (the owner, 9/10: name + amount). */
export function courseShufraPaymentEmail(r: {
  fullName: string;
  email: string;
  phone: string;
  amountAgorot: number;
  installments: number;
  regCode: string;
  isSubscriber: boolean;
  transactionId: string;
}): BuiltEmail {
  return {
    subject: `נרשמה ושילמה לקורס מאסטרית בהייטק: ${r.fullName} - ${nis(r.amountAgorot)} ₪`,
    html: renderEmail({
      heading: "תשלום חדש לקורס מאסטרית בהייטק 🎓",
      lines: [
        `<b>${r.fullName}</b> נרשמה לקורס דרך קוד פתוח, והתשלום שלה נקלט בנדרים.`,
        `סכום: <b>${nis(r.amountAgorot)} ₪</b>${r.installments > 1 ? ` ב-${r.installments} תשלומים` : " בתשלום אחד"} · אסמכתא נדרים: ${r.transactionId}`,
        `מייל: ${r.email}${r.phone ? ` · טלפון: ${r.phone}` : ""}`,
        `${r.isSubscriber ? "מנויה בקוד פתוח - מחיר המלגה." : "לא מנויה בקוד פתוח - מחיר ללא מלגת המנויות."} קוד ההרשמה ${r.regCode} מופיע בהערת התשלום.`,
      ],
      footnote: "נשלח אוטומטית מהמערכת של קוד פתוח. שאלות: office@opencode.org.il",
    }),
  };
}

/** The office hears the same, plus what the system already did. */
export function coursePaidTeamEmail(r: {
  fullName: string;
  email: string;
  phone: string;
  amountAgorot: number;
  installments: number;
  regCode: string;
  isSubscriber: boolean;
  transactionId: string;
  shufraEmail: string;
  matchedBy: string;
  /** A test payment (test amount / under 100 ₪): Shufra was NOT mailed. */
  isTest?: boolean;
}): BuiltEmail {
  return {
    subject: `${r.isTest ? "[בדיקה] " : ""}שולם לקורס: ${r.fullName} · ${nis(r.amountAgorot)} ₪`,
    html: renderEmail({
      heading: r.isTest ? "תשלום בדיקה לקורס נקלט (לא נשלח לשופרא)" : "תשלום לקורס נקלט ✓",
      lines: [
        `<b>${r.fullName}</b> שילמה <b>${nis(r.amountAgorot)} ₪</b>${r.installments > 1 ? ` ב-${r.installments} תשלומים` : ""} בנדרים של שופרא. זוהתה לפי ${r.matchedBy}.`,
        `מייל: ${r.email}${r.phone ? ` · טלפון: ${r.phone}` : ""} · ${r.isSubscriber ? "מנויה (מחיר מלגה)" : "לא מנויה"} · קוד ${r.regCode} · אסמכתא ${r.transactionId}`,
        r.isTest
          ? `זה תשלום בדיקה (סכום בדיקה או פחות מ-100 ₪), לכן לא נשלח מייל לשופרא. ההרשמה סומנה ״שולם ✓״ ונשלח מייל אישור לנרשמת.`
          : `ההרשמה סומנה ״שולם ✓״ אוטומטית, נשלח מייל לשופרא (${r.shufraEmail}) ומייל אישור לנרשמת.`,
      ],
      ctaText: "לרשימת הנרשמות לקורס",
      ctaUrl: `${SITE}/admin/course-registrations`,
    }),
  };
}

/** A course-looking payment arrived with no registration to hang it on. */
export function courseUnmatchedPaymentEmail(r: {
  name: string | null;
  email: string | null;
  phone: string | null;
  amountAgorot: number;
  installments: number;
  groupe: string | null;
  transactionId: string;
}): BuiltEmail {
  return {
    subject: `תשלום לקורס בלי הרשמה תואמת: ${r.name ?? r.email ?? "ללא שם"} · ${nis(r.amountAgorot)} ₪`,
    html: renderEmail({
      heading: "תשלום לקורס - לשיוך ידני",
      lines: [
        `הגיע דיווח תשלום מנדרים של שופרא שנראה כמו תשלום לקורס${r.groupe ? ` (קבוצה ״${r.groupe}״)` : ""}, אבל לא נמצאה הרשמה עם הקוד או המייל.`,
        `${r.name ?? "ללא שם"}${r.email ? ` · ${r.email}` : ""}${r.phone ? ` · ${r.phone}` : ""} · <b>${nis(r.amountAgorot)} ₪</b>${r.installments > 1 ? ` ב-${r.installments} תשלומים` : ""} · אסמכתא ${r.transactionId}`,
        "במסך הנרשמות, בקטע ״תשלומים לשיוך״, אפשר לשייך אותו להרשמה - ואז יישלחו המיילים לשופרא ולנרשמת.",
      ],
      ctaText: "לרשימת הנרשמות לקורס",
      ctaUrl: `${SITE}/admin/course-registrations`,
    }),
  };
}

/** The team hears that a registrant returned from the payment page. */
export function coursePaymentReportedEmail(r: { fullName: string; email: string; phone: string; regCode: string; isSubscriber: boolean }): BuiltEmail {
  return {
    subject: `חזרה מדף התשלום: ${r.fullName} (${r.regCode})`,
    html: renderEmail({
      heading: "תשלום לקורס - לאימות 💳",
      lines: [
        `<b>${r.fullName}</b> חזרה עכשיו מדף התשלום של שופרא בנדרים אחרי חיוב מוצלח.`,
        `מייל: ${r.email} · טלפון: ${r.phone} · ${r.isSubscriber ? "מנויה (מחיר מלגה 1,500 ₪)" : "לא מנויה"}`,
        `קוד ההרשמה <b>${r.regCode}</b> מופיע בהערת התשלום בדוח נדרים של שופרא - לפיו מאמתים.`,
        "אחרי האימות מול שופרא סמני ״שולם ✓״ במסך הנרשמות.",
      ],
      ctaText: "לרשימת הנרשמות לקורס",
      ctaUrl: `${SITE}/admin/course-registrations`,
    }),
  };
}

/** Typed her address on the unsubscribe page and chose to leave: only the inbox owner may confirm. */
export function leaveConfirmEmail(confirmUrl: string, reason: string): BuiltEmail {
  return {
    subject: "אישור היציאה מקהילת קוד פתוח",
    html: renderEmail({
      heading: "לאשר את היציאה מהקהילה?",
      lines: [
        "מישהי ביקשה לסגור את החשבון שלך בקוד פתוח. אם זו את - לחצי על הכפתור ונסגור הכל בעדינות.",
        reason ? `הסיבה שנכתבה: «${escapeHtml(reason)}»` : "",
        "אם לא את ביקשת, פשוט התעלמי מהמייל הזה - שום דבר לא ישתנה.",
      ].filter(Boolean),
      ctaText: "כן, לצאת מהקהילה",
      ctaUrl: confirmUrl,
      footnote: "הקישור מוביל לדף שבו מאשרים את היציאה - אפשר גם לבחור שם רק להפסיק מיילים ולהישאר.",
    }),
  };
}

// ---------------------------------------------------------------- זירת הפרויקטים (9/12)

/** Right after a subscriber applies to a project in the projects arena. */
export function projectApplyConfirmationEmail(name: string | undefined, projectTitle: string, url: string): BuiltEmail {
  return {
    subject: `קיבלנו את ההגשה שלך לפרויקט ${projectTitle} 💜`,
    html: renderEmail({
      heading: "ההגשה שלך בזירת הפרויקטים נכנסה 💜",
      lines: [
        `${name ? `היי ${escapeHtml(name)}, ` : ""}ההגשה שלך לפרויקט <b>${escapeHtml(projectTitle)}</b> הוגשה בהצלחה 🎉`,
        "אנחנו עוברות על כל הגשה באופן אישי. השלב הבא הוא ראיון זום קצר איתנו - נעדכן אותך כאן ובמייל.",
      ],
      ctaText: "לפרטי ההגשה שלי",
      ctaUrl: url,
    }),
  };
}

/** The team invited her to the Zoom interview on a project. */
export function projectInterviewEmail(name: string | undefined, projectTitle: string, url: string, note?: string | null): BuiltEmail {
  const lines = [
    `${name ? `היי ${escapeHtml(name)}, ` : ""}ההגשה שלך לפרויקט <b>${escapeHtml(projectTitle)}</b> עברה לשלב הראיון 🎯`,
    "ניפגש בזום לשיחה קצרה על הפרויקט ועלייך - נתאם איתך את המועד בימים הקרובים.",
  ];
  if (note?.trim()) lines.push(`מהצוות: ${escapeHtml(note.trim())}`);
  return {
    subject: `מזמינות אותך לראיון זום על הפרויקט ${projectTitle} 🎯`,
    html: renderEmail({ heading: "מזמינות אותך לראיון זום 🎯", lines, ctaText: "לפרטי הפרויקט", ctaUrl: url }),
  };
}

/** She was chosen for the project. */
export function projectChosenEmail(name: string | undefined, projectTitle: string, url: string, sharePercent: number): BuiltEmail {
  return {
    subject: `נבחרת לפרויקט ${projectTitle}! 🎉`,
    html: renderEmail({
      heading: "מזל טוב - נבחרת לפרויקט! 🎉",
      lines: [
        `${name ? `${escapeHtml(name)}, ` : ""}מכל ההגשות לפרויקט <b>${escapeHtml(projectTitle)}</b> - נבחרת את.`,
        "הצוות ייצור איתך קשר להתנעה: היכרות עם בעל העסק, הסכם ולוח זמנים. אנחנו איתך לאורך כל הפרויקט.",
      ],
      ctaText: "לפרטי הפרויקט",
      ctaUrl: url,
      footnote: `תזכורת: ${sharePercent}% מהתשלום על הפרויקט הם לעמותה על תיאום, ייעוץ וליווי מקצועי מול הלקוח - כפי שאישרת בהגשה.`,
    }),
  };
}

/** The project went to another applicant. */
export function projectNotChosenEmail(name: string | undefined, projectTitle: string, arenaUrl: string): BuiltEmail {
  return {
    subject: `עדכון על הפרויקט ${projectTitle}`,
    html: renderEmail({
      heading: "עדכון מזירת הפרויקטים",
      lines: [
        `${name ? `היי ${escapeHtml(name)}, ` : ""}הפעם הפרויקט <b>${escapeHtml(projectTitle)}</b> הלך למועמדת אחרת.`,
        "תודה שהגשת - ההגשה שלך נראתה, והזירה ממשיכה. הפרויקט הבא כבר בדרך 💜",
      ],
      ctaText: "לזירת הפרויקטים",
      ctaUrl: arenaUrl,
    }),
  };
}

// ---------------------------------------------------------------- פניות מעסקים (18/12)

/** A business owner filled the public questionnaire on /business - the team's copy, with every answer. */
export function businessLeadNotifyEmail(lead: {
  fullName: string;
  businessName: string;
  email: string;
  phone: string;
  field: string;
  teamSize: string;
  tools: string[];
  toolsOther: string;
  challenges: string[];
  challengeOther: string;
  direction: string;
  note: string;
  source?: string;
  adminUrl: string;
}): BuiltEmail {
  const teamSize: Record<string, string> = { solo: "עצמאית", small: "צוות קטן", large: "צוות גדול" };
  const tools: Record<string, string> = { crm: "CRM / ניהול לקוחות", sheets: "Google Sheets / Excel", payments: "מערכות סליקה והזמנות", automations: "אוטומציות", whatsapp: "WhatsApp", other: "כלים אחרים" };
  const challenges: Record<string, string> = {
    manual: "יותר מדי עבודה ידנית וחזרתית",
    scattered: "המידע מפוזר בין מערכות שונות",
    ops: "קשה לנהל לקוחות, הזמנות ותשלומים",
    automation: "חסרות אוטומציות ותהליכים חכמים",
    one_system: "מערכת אחת שתנהל את כל העסק",
    other: "משהו אחר",
  };
  const direction: Record<string, string> = { build: "בניית מערכת מותאמת אישית", partner: "שותפה טכנולוגית קבועה", consult: "עדיין לא יודעת - רוצה להתייעץ" };
  const who = lead.businessName ? `${escapeHtml(lead.fullName)} · <b>${escapeHtml(lead.businessName)}</b>` : `<b>${escapeHtml(lead.fullName)}</b>`;
  const lines = [
    `${who} מילאה את שאלון ההיכרות לעסק.`,
    `מייל: <span dir="ltr">${escapeHtml(lead.email)}</span> · טלפון: <span dir="ltr">${escapeHtml(lead.phone)}</span>`,
    `<b>העסק:</b> ${escapeHtml(lead.field || "לא כתבה")}${lead.teamSize ? ` · ${teamSize[lead.teamSize] ?? escapeHtml(lead.teamSize)}` : ""}`,
    `<b>כלים היום:</b> ${lead.tools.length ? lead.tools.map((t) => tools[t] ?? t).join(", ") : "לא סימנה"}${lead.toolsOther ? ` (${escapeHtml(lead.toolsOther)})` : ""}`,
    `<b>האתגר:</b> ${lead.challenges.length ? lead.challenges.map((c) => challenges[c] ?? c).join("; ") : "לא סימנה"}${lead.challengeOther ? ` - ${escapeHtml(lead.challengeOther)}` : ""}`,
    `<b>הכיוון:</b> ${direction[lead.direction] ?? "לא בחרה"}`,
  ];
  if (lead.note) lines.push(`<b>עוד כתבה:</b> ${escapeHtml(lead.note)}`);
  if (lead.source) lines.push(`<b>הגיעה דרך:</b> ${escapeHtml(lead.source)}`);
  return {
    subject: `פנייה חדשה מעסק: ${lead.businessName || lead.fullName}`,
    html: renderEmail({ heading: "פנייה חדשה מעסק", lines, ctaText: "לפנייה בניהול", ctaUrl: lead.adminUrl }),
  };
}

/** Right after she sent the questionnaire - we have it, we will call. */
export function businessLeadConfirmationEmail(firstName: string): BuiltEmail {
  return {
    subject: "קיבלנו את הפרטים על העסק שלך - קוד פתוח",
    html: renderEmail({
      heading: "תודה, קיבלנו",
      lines: [
        `${firstName ? `היי ${escapeHtml(firstName)}, ` : ""}הפרטים על העסק שלך הגיעו אלינו.`,
        "נחזור אלייך בימים הקרובים לתיאום פגישת היכרות ללא התחייבות - נשב יחד, נבין מה העסק שלך דורש ועד כמה הוא דינמי ומשתנה, ונחשוב על הדרך שמתאימה לך.",
        "אם יש משהו שחשוב לך שנדע לפני השיחה - פשוט השיבי למייל הזה.",
      ],
    }),
  };
}
