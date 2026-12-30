"use client";

import { useActionState } from "react";
import { PencilLine } from "lucide-react";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";
import { CHALLENGE_OPTIONS, DIRECTIONS, LEAD_STATUSES, LEAD_STATUS_ADMIN, MANUAL_CHANNELS, TEAM_SIZES, TOOL_OPTIONS } from "@/lib/business-leads";
import { createManualBusinessLead, type ManualLeadFormState } from "../actions";

export interface PartnerOption {
  id: string;
  name: string;
  is_default: boolean;
  is_active: boolean;
}

const card = "bg-white border border-ink-200 rounded-[18px] p-5 shadow-sm flex flex-col gap-4";
const h2 = "font-display text-[16px] font-black text-ink-1000";

/**
 * The manual lead's form: how she reached us, which publication brought her,
 * how to reach her (one way is enough), the four questions of the
 * questionnaire, what she told us, and where the team already stands with her.
 * On an error the action hands the values back, because the fields reset -
 * and the selects get a key from their value, since React applies a select's
 * defaultValue only when it mounts (an input's, it updates).
 */
export function ManualLeadForm({ partners, today }: { partners: PartnerOption[]; today: string }) {
  const [state, action, pending] = useActionState<ManualLeadFormState, FormData>(createManualBusinessLead, {});
  const v = state.values;
  return (
    <form action={action} className="flex flex-col gap-5" data-testid="manual-lead-form">
      {state.error && (
        <Alert variant="danger" data-testid="manual-lead-error">
          {state.error}
        </Alert>
      )}

      {/* ── how she reached us, and through whom ── */}
      <section className={card} data-testid="manual-lead-origin">
        <h2 className={h2}>איך הגיעה אלינו</h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="הערוץ">
          {MANUAL_CHANNELS.map((c) => (
            <label key={c.key} className="cursor-pointer">
              <input type="radio" name="channel" value={c.key} className="peer sr-only" defaultChecked={(v?.channel ?? "phone") === c.key} data-testid={`manual-channel-${c.key}`} />
              <span className={cn("inline-flex items-center rounded-full border px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors", "border-ink-200 bg-white text-ink-700 hover:border-brand-pink-deep", "peer-checked:border-brand-pink-deep peer-checked:bg-brand-pink-deep peer-checked:text-white", "peer-focus-visible:shadow-[0_0_0_3px_rgba(224,65,141,0.15)]")}>
                {c.label}
              </span>
            </label>
          ))}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="מאיזה פרסום הגיעה (שת״פ)" htmlFor="ml-partner">
            <Select key={v?.partner_id ?? ""} id="ml-partner" name="partner_id" required defaultValue={v?.partner_id ?? ""} data-testid="manual-partner">
              <option value="" disabled>
                בחרי…
              </option>
              {partners.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.is_default ? " (ברירת המחדל של הדף)" : ""}
                  {!p.is_active ? " (מושהה)" : ""}
                </option>
              ))}
              <option value="none">לא ידוע / לא מפרסום</option>
            </Select>
          </Field>
          <Field label="מתי הגיעה" htmlFor="ml-received">
            <Input id="ml-received" name="received_at" type="date" dir="ltr" max={today} defaultValue={v?.received_at ?? today} data-testid="manual-received" />
          </Field>
        </div>
      </section>

      {/* ── who she is ── */}
      <section className={card} data-testid="manual-lead-contact">
        <h2 className={h2}>מי היא</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <Field label="שם מלא" htmlFor="ml-name">
            <Input id="ml-name" name="full_name" required minLength={2} maxLength={80} autoComplete="off" defaultValue={v?.full_name ?? ""} />
          </Field>
          <Field label="שם העסק" htmlFor="ml-business">
            <Input id="ml-business" name="business_name" maxLength={120} autoComplete="off" defaultValue={v?.business_name ?? ""} />
          </Field>
          <Field label="טלפון" htmlFor="ml-phone">
            <Input id="ml-phone" name="phone" type="tel" dir="ltr" inputMode="tel" placeholder="052-1234567" autoComplete="off" defaultValue={v?.phone ?? ""} />
          </Field>
          <Field label="מייל" htmlFor="ml-email">
            <Input id="ml-email" name="email" type="email" dir="ltr" inputMode="email" placeholder="name@example.com" autoComplete="off" defaultValue={v?.email ?? ""} />
          </Field>
        </div>
        <p className="text-[12.5px] text-ink-500 -mt-1">מספיקה דרך קשר אחת - טלפון או מייל.</p>
      </section>

      {/* ── the questionnaire ── */}
      <section className={card} data-testid="manual-lead-answers">
        <h2 className={h2}>מה שהיא סיפרה - שאלות השאלון</h2>
        <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr] gap-3">
          <Field label="1. באיזה תחום העסק?" htmlFor="ml-field">
            <Input id="ml-field" name="field" maxLength={120} placeholder="למשל: סטודיו לצילום, חנות אונליין, קליניקה" defaultValue={v?.field ?? ""} />
          </Field>
          <Field label="ומה גודלו?" htmlFor="ml-size">
            <Select key={v?.team_size ?? ""} id="ml-size" name="team_size" defaultValue={v?.team_size ?? ""}>
              <option value="">לא נאמר</option>
              {TEAM_SIZES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-ink-700">2. באילו מערכות וכלים היא משתמשת היום?</span>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {TOOL_OPTIONS.map((o) => (
              <Checkbox key={o.key} name="tools" value={o.key} label={o.label} defaultChecked={v?.tools.includes(o.key) ?? false} data-testid={`manual-tool-${o.key}`} />
            ))}
          </div>
          <Input name="tools_other" maxLength={200} placeholder="כלים אחרים - אילו?" aria-label="כלים אחרים" defaultValue={v?.tools_other ?? ""} />
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-ink-700">3. מה האתגר המרכזי?</span>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {CHALLENGE_OPTIONS.map((o) => (
              <Checkbox key={o.key} name="challenges" value={o.key} label={o.label} defaultChecked={v?.challenges.includes(o.key) ?? false} data-testid={`manual-challenge-${o.key}`} />
            ))}
          </div>
          <Textarea name="challenge_other" maxLength={400} rows={2} className="min-h-0" placeholder="משהו אחר - במילים שלה" aria-label="משהו אחר" defaultValue={v?.challenge_other ?? ""} />
        </div>
        <Field label="4. מה הכיוון שמעניין אותה?" htmlFor="ml-direction">
          <Select key={v?.direction ?? ""} id="ml-direction" name="direction" defaultValue={v?.direction ?? ""} data-testid="manual-direction">
            <option value="">עוד לא דובר</option>
            {DIRECTIONS.map((d) => (
              <option key={d.key} value={d.key}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="עוד דברים שסיפרה" htmlFor="ml-note">
          <Textarea id="ml-note" name="note" maxLength={1500} rows={3} placeholder="מה קיים היום, מה דחוף, מתי נוח לדבר…" defaultValue={v?.note ?? ""} />
        </Field>
      </section>

      {/* ── where the team stands ── */}
      <section className={card} data-testid="manual-lead-handling">
        <h2 className={h2}>הטיפול</h2>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr] gap-3">
          <Field label="המצב" htmlFor="ml-status">
            <Select key={v?.status ?? "new"} id="ml-status" name="status" defaultValue={v?.status ?? "new"} data-testid="manual-status">
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {LEAD_STATUS_ADMIN[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="הערות הצוות - מה סוכם, מה הובטח, מתי חוזרים" htmlFor="ml-admin-note">
            <Textarea id="ml-admin-note" name="admin_note" maxLength={4000} rows={3} placeholder="למשל: התקשרה 29.12, רוצה הצעה לבנייה חד-פעמית" defaultValue={v?.admin_note ?? ""} />
          </Field>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} data-testid="manual-lead-create">
          <PencilLine size={15} /> {pending ? "שומרת…" : "הוספת הפנייה"}
        </Button>
        <span className="text-[12.5px] text-ink-500">אחרי השמירה נפתח דף הפנייה - משם ממשיכים לטפל כרגיל.</span>
      </div>
    </form>
  );
}
