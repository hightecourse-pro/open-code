"use client";

import { useActionState, useState } from "react";
import { ExternalLink, Pencil, Plus } from "lucide-react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import { NO_PM_PROPS } from "@/lib/pm-guard";
import { displaySystemUrl, SYSTEM_CLIENT_MAX, SYSTEM_DESCRIPTION_MAX, SYSTEM_URL_MAX } from "@/lib/member-systems";
import type { MemberSystem } from "@/types/database";
import { addMemberSystem, deleteMemberSystem, updateMemberSystem, type MemberSystemState } from "@/app/(app)/profile/member-systems-actions";

/**
 * המערכות שבניתי (the owner, 30/12): ״שכל אחת תוכל להוסיף לינק למערכות פרטיות
 * עם תאור קצר לכל מערכת ומי הלקוח (לא מוגבל כמות הפרויקטים)״. Her list, with
 * add / edit / remove - every change saves at once. Lives on /profile and on
 * a project's page; `path` tells the server which page to refresh.
 */
export function MemberSystemsEditor({ systems, path }: { systems: MemberSystem[]; path: string }) {
  return (
    <div className="flex flex-col gap-3" data-testid="member-systems">
      {systems.length === 0 ? (
        <p className="text-[13px] text-ink-500" data-testid="member-systems-empty">
          עוד אין כאן מערכות. כל מערכת שבנית באופן עצמאי - ללקוח או לעצמך - עם לינק למערכת החיה (לא לגיט), תיאור קצר ומי הלקוח.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-ink-100 border border-ink-200 rounded-[14px] bg-white px-4" data-testid="member-systems-list">
          {systems.map((s) => (
            <SystemRow key={s.id} system={s} path={path} />
          ))}
        </ul>
      )}
      <AddSystemForm path={path} />
    </div>
  );
}

const fields = (v: { url: string; description: string; client: string }, idPrefix: string) => (
  <div className="grid grid-cols-1 sm:grid-cols-[1.1fr_1.4fr_1fr] gap-2.5">
    <Field label="לינק למערכת החיה (לא גיט)" htmlFor={`${idPrefix}-url`}>
      <Input {...NO_PM_PROPS} id={`${idPrefix}-url`} name="url" type="text" dir="ltr" inputMode="url" maxLength={SYSTEM_URL_MAX} defaultValue={v.url} placeholder="https://… הכתובת שבה המערכת רצה" required />
    </Field>
    <Field label="תיאור קצר - מה המערכת עושה" htmlFor={`${idPrefix}-description`}>
      <Input {...NO_PM_PROPS} id={`${idPrefix}-description`} name="description" maxLength={SYSTEM_DESCRIPTION_MAX} defaultValue={v.description} placeholder="למשל: מערכת הזמנות עם יומן ותשלום" required />
    </Field>
    <Field label="מי הלקוח" htmlFor={`${idPrefix}-client`}>
      <Input {...NO_PM_PROPS} id={`${idPrefix}-client`} name="client" maxLength={SYSTEM_CLIENT_MAX} defaultValue={v.client} placeholder="שם העסק, או ״פרויקט אישי״" />
    </Field>
  </div>
);

function AddSystemForm({ path }: { path: string }) {
  const [state, action, pending] = useActionState<MemberSystemState, FormData>(addMemberSystem, {});
  const v = state.values ?? { url: "", description: "", client: "" };
  return (
    <form action={action} className="flex flex-col gap-2.5 rounded-[14px] border border-dashed border-ink-300 bg-ink-50/60 p-3.5" data-testid="member-system-add">
      <input type="hidden" name="path" value={path} />
      <input type="hidden" name="nonce" value="add" />
      <div className="text-[13px] font-semibold text-ink-900 flex items-center gap-1.5">
        <Plus size={14} className="text-brand-purple" /> הוספת מערכת
      </div>
      {fields(v, "sys-new")}
      {state.error && (
        <Alert variant="danger" data-testid="member-system-error">
          {state.error}
        </Alert>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending} data-testid="member-system-save">
          {pending ? "שומרת…" : "הוספה לרשימה"}
        </Button>
        {state.ok && !state.error && (
          <span className="text-[12.5px] font-semibold text-success" data-testid="member-system-added">
            נוספה. אפשר להוסיף עוד.
          </span>
        )}
      </div>
    </form>
  );
}

function SystemRow({ system, path }: { system: MemberSystem; path: string }) {
  // The nonce opens the edit; the server echoes it on success, and the echo closes it.
  const [nonce, setNonce] = useState<string | null>(null);
  const [state, action, pending] = useActionState<MemberSystemState, FormData>(updateMemberSystem.bind(null, system.id), {});
  const editing = nonce !== null && state.ok !== nonce;
  const v = state.values ?? system;

  return (
    <li className="py-3 flex flex-col gap-2" data-testid="member-system" data-id={system.id}>
      {editing ? (
        <form action={action} className="flex flex-col gap-2.5" data-testid="member-system-edit">
          <input type="hidden" name="path" value={path} />
          <input type="hidden" name="nonce" value={nonce} />
          {fields(v, `sys-${system.id.slice(0, 8)}`)}
          {state.error && <Alert variant="danger">{state.error}</Alert>}
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={pending} data-testid="member-system-update">
              {pending ? "שומרת…" : "שמירה"}
            </Button>
            <button type="button" onClick={() => setNonce(null)} className="text-[13px] font-semibold text-ink-500 hover:text-ink-900 px-2">
              ביטול
            </button>
          </div>
        </form>
      ) : (
        <div className="flex items-start gap-3 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <div className="font-semibold text-[14px] text-ink-1000" data-testid="member-system-description">
              {system.description}
            </div>
            <div className="text-[12.5px] text-ink-500 mt-0.5 flex items-center gap-2 flex-wrap">
              {system.client ? <span data-testid="member-system-client">לקוח: {system.client}</span> : <span className="text-ink-400">בלי שם לקוח</span>}
              <span className="text-ink-300">·</span>
              <a href={system.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex items-center gap-1 font-semibold text-brand-purple underline break-all" data-testid="member-system-link">
                {displaySystemUrl(system.url)} <ExternalLink size={11} />
              </a>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setNonce(String(Date.now()))} className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand-purple hover:underline px-2 py-1" data-testid="member-system-edit-open">
              <Pencil size={12} /> עריכה
            </button>
            <ConfirmActionButton
              action={() => deleteMemberSystem(system.id, path)}
              message={`להסיר את ״${system.description}״ מהרשימה? הגשות שכבר שלחת שומרות את העותק שלהן.`}
              className="text-[12.5px] font-semibold text-ink-500 hover:text-danger px-2 py-1"
            >
              הסרה
            </ConfirmActionButton>
          </div>
        </div>
      )}
    </li>
  );
}
