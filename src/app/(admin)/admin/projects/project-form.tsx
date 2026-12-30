"use client";

import { useActionState, useState } from "react";
import { Handshake, HeartHandshake, Zap } from "lucide-react";
import { Alert, Button, Checkbox, Field, Input } from "@/components/ui";
import { RichTextEditor } from "@/components/patterns/rich-text-editor";
import { NO_PM_PROPS } from "@/lib/pm-guard";
import { cn } from "@/lib/utils";
import { COMMUNITY_SHARE_DEFAULT, ENGAGEMENT_LABEL, formatNis, splitPay } from "@/lib/freelance";
import type { FreelanceEngagement, FreelanceProject } from "@/types/database";
import { createFreelanceProject, updateFreelanceProject, type ProjectFormState } from "./actions";

/** The fields a lead from /admin/business-leads pre-fills when a project is opened from it (18/12). */
export interface ProjectInitial {
  leadId: string;
  leadName: string;
  title: string;
  business_name: string;
  summary: string;
  engagement: FreelanceEngagement;
  description_html: string;
}

type Props = { mode: "create"; initial?: ProjectInitial } | { mode: "edit"; project: FreelanceProject };

/**
 * The project form - one component for opening a project and for editing it:
 * the brief, the stack, the kind of engagement and its money, and the
 * community's share with a live preview of the split members will see.
 */
export function ProjectForm(props: Props) {
  const project = props.mode === "edit" ? props.project : null;
  const initial = props.mode === "create" ? (props.initial ?? null) : null;
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(
    props.mode === "edit" ? updateFreelanceProject.bind(null, props.project.id) : createFreelanceProject,
    {}
  );
  const [engagement, setEngagement] = useState<FreelanceEngagement>(project?.engagement ?? initial?.engagement ?? "one_time");
  const [fee, setFee] = useState(project?.fee_amount != null ? String(project.fee_amount) : "");
  const [monthly, setMonthly] = useState(project?.monthly_amount != null ? String(project.monthly_amount) : "");
  const [percent, setPercent] = useState(project?.partner_percent != null ? String(project.partner_percent) : "");
  const [share, setShare] = useState(String(project?.community_share_percent ?? COMMUNITY_SHARE_DEFAULT));

  const total = Number((engagement === "partner" ? monthly : fee).replace(/,/g, ""));
  const shareN = Number(share);
  const preview = Number.isFinite(total) && total > 0 && Number.isFinite(shareN) ? splitPay(total, shareN) : null;

  const radio = (active: boolean) =>
    cn("flex items-start gap-3 border rounded-md p-3 cursor-pointer transition-colors", active ? "border-brand-purple bg-tint-purple" : "border-ink-200 bg-white hover:border-brand-purple");

  return (
    <form action={action} className="flex flex-col gap-3" data-testid="project-form">
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      {state.ok && <Alert variant="success">נשמר ✓</Alert>}
      {initial && (
        <div className="rounded-md border border-[#DDC9EC] bg-tint-purple/60 px-4 py-2.5 text-[13.5px] text-ink-900" data-testid="project-from-lead">
          הפרויקט נפתח מהפנייה של <b>{initial.leadName}</b> - בסיום הפתיחה הפנייה תסומן ״נסגר״ ותקושר לפרויקט.
          <input type="hidden" name="lead_id" value={initial.leadId} />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field label="שם הפרויקט" htmlFor="title">
          <Input {...NO_PM_PROPS} id="title" name="title" defaultValue={project?.title ?? initial?.title ?? ""} required placeholder="למשל: אתר הזמנות לסטודיו לצילום" />
        </Field>
        <Field label="בעל העסק (כמו שהחברות יראו)" htmlFor="business_name">
          <Input {...NO_PM_PROPS} id="business_name" name="business_name" defaultValue={project?.business_name ?? initial?.business_name ?? ""} placeholder="שם העסק, או ״עסק בתחום הביטוח״" />
        </Field>
      </div>
      <Field label="תקציר לכרטיס (שורה אחת, עד 240 תווים)" htmlFor="summary">
        <Input {...NO_PM_PROPS} id="summary" name="summary" defaultValue={project?.summary ?? initial?.summary ?? ""} maxLength={240} placeholder="מה בונים, בשביל מי, ומה הופך את זה למעניין" />
      </Field>

      {/* ── the engagement + its money ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label className={radio(engagement === "one_time")}>
          <input type="radio" name="engagement" value="one_time" checked={engagement === "one_time"} onChange={() => setEngagement("one_time")} className="mt-1 accent-[#E0418D]" />
          <span className="flex-1">
            <span className="flex items-center gap-1.5 font-semibold text-sm text-ink-900">
              <Zap size={14} className="text-brand-indigo" /> {ENGAGEMENT_LABEL.one_time}
            </span>
            <span className="block text-xs text-ink-500 mt-0.5">סכום קבוע על הפרויקט כולו</span>
            {engagement === "one_time" && (
              <span className="block mt-2">
                <Input {...NO_PM_PROPS} name="fee_amount" type="number" step="any" min={0} inputMode="decimal" dir="ltr" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="₪ לפרויקט" className="max-w-44" aria-label="הסכום לפרויקט בשקלים" />
              </span>
            )}
          </span>
        </label>
        <label className={radio(engagement === "partner")}>
          <input type="radio" name="engagement" value="partner" checked={engagement === "partner"} onChange={() => setEngagement("partner")} className="mt-1 accent-[#E0418D]" />
          <span className="flex-1">
            <span className="flex items-center gap-1.5 font-semibold text-sm text-ink-900">
              <Handshake size={14} className="text-brand-pink-deep" /> {ENGAGEMENT_LABEL.partner}
            </span>
            <span className="block text-xs text-ink-500 mt-0.5">אחוז משרה קבוע, תשלום חודשי</span>
            {engagement === "partner" && (
              <span className="flex items-center gap-2 mt-2 flex-wrap">
                <Input {...NO_PM_PROPS} name="partner_percent" type="number" min={1} max={100} inputMode="numeric" dir="ltr" value={percent} onChange={(e) => setPercent(e.target.value)} placeholder="% משרה" className="max-w-28" aria-label="אחוז משרה" />
                <Input {...NO_PM_PROPS} name="monthly_amount" type="number" step="any" min={0} inputMode="decimal" dir="ltr" value={monthly} onChange={(e) => setMonthly(e.target.value)} placeholder="₪ לחודש" className="max-w-40" aria-label="הסכום החודשי בשקלים" />
              </span>
            )}
          </span>
        </label>
      </div>

      {/* ── the community's share, previewed as the member will read it ── */}
      <div className="rounded-md border border-[#F2BBC8] bg-tint-pink/50 px-4 py-3 flex items-start gap-3 flex-wrap" data-testid="project-share">
        <HeartHandshake size={18} className="text-brand-pink-deep shrink-0 mt-1" />
        <div className="flex items-center gap-2 flex-wrap text-[13.5px] text-ink-900">
          <span className="font-semibold">חלק העמותה (תיאום, ייעוץ וליווי מקצועי מול הלקוח):</span>
          <Input {...NO_PM_PROPS} name="community_share_percent" type="number" min={0} max={100} inputMode="numeric" dir="ltr" value={share} onChange={(e) => setShare(e.target.value)} className="max-w-20 h-8 py-1" aria-label="חלק העמותה באחוזים" />
          <span>%</span>
          {preview ? (
            <span className="text-ink-700" data-testid="project-share-preview">
              · החברות יראו: <b dir="ltr">{formatNis(preview.freelancer)}</b> לה, <b dir="ltr">{formatNis(preview.community)}</b> לעמותה{engagement === "partner" ? " (לחודש)" : ""}
            </span>
          ) : (
            <span className="text-ink-500">· כשתכתבי סכום, תראי כאן את החלוקה כפי שהחברות יראו אותה</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Field label="משך / תזמון (רשות)" htmlFor="duration_note">
          <Input {...NO_PM_PROPS} id="duration_note" name="duration_note" defaultValue={project?.duration_note ?? ""} placeholder="למשל: כ-6 שבועות, התחלה בינואר" />
        </Field>
        <Field label="טכנולוגיות (מופרדות בפסיק)" htmlFor="tech">
          <Input {...NO_PM_PROPS} id="tech" name="tech" dir="ltr" defaultValue={project?.tech_tags.join(", ") ?? ""} placeholder="React, Node, Supabase" />
        </Field>
      </div>

      <Field label="מה נדרש בפרויקט - התיאור המלא שהחברות קוראות">
        <RichTextEditor name="description_html" defaultValue={project?.description_html ?? initial?.description_html ?? ""} placeholder="מה בעל העסק צריך, מה כבר קיים, מה ההיקף, מה חשוב לו…" />
      </Field>

      {props.mode === "create" && (
        <Checkbox name="publish_now" label="לפרסם בזירה מיד (אפשר גם אחר כך, מדף הפרויקט)" />
      )}

      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending} data-testid="project-save">
          {pending ? "שומר…" : props.mode === "create" ? "פתיחת הפרויקט" : "שמירה"}
        </Button>
        {props.mode === "create" && <span className="text-[12.5px] text-ink-500">אחרי הפתיחה: שאלות להגשה, פרסום, ובהמשך ההגשות והראיונות - בדף הפרויקט.</span>}
      </div>
    </form>
  );
}
