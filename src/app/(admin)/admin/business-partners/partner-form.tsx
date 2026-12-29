"use client";

import { useActionState } from "react";
import { Link2 } from "lucide-react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { CopyTextButton } from "@/components/patterns/copy-text-button";
import { createBusinessPartner, type PartnerFormState } from "./actions";

/**
 * ״לינק חדש״ - a name, the code that rides on the link, a note. The answer
 * stays on the screen with the link itself and a copy button, so the team
 * hands it over without opening anything else.
 */
export function PartnerForm() {
  const [state, action, pending] = useActionState<PartnerFormState, FormData>(createBusinessPartner, {});
  return (
    <form action={action} className="flex flex-col gap-3" data-testid="partner-form">
      {state.error && (
        <Alert variant="danger" data-testid="partner-form-error">
          {state.error}
        </Alert>
      )}
      {state.ok && (
        <Alert variant="success" data-testid="partner-form-ok">
          <span className="flex flex-wrap items-center gap-2">
            {state.ok}
            {state.link && (
              <>
                <span dir="ltr" className="font-mono text-[12.5px] break-all" data-testid="partner-form-link">
                  {state.link}
                </span>
                <CopyTextButton text={state.link} label="העתקת הלינק" />
              </>
            )}
          </span>
        </Alert>
      )}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_1.4fr] gap-3">
        <Field label="שם השת״פ / מקום הפרסום" htmlFor="partner-name">
          <Input id="partner-name" name="name" required minLength={2} maxLength={80} placeholder="למשל: קבוצת ווטסאפ נשות עסקים" defaultValue={state.values?.name ?? ""} />
        </Field>
        <Field label="הקוד שבלינק (אנגלית)" htmlFor="partner-slug">
          <Input id="partner-slug" name="slug" required dir="ltr" pattern="[a-z0-9][a-z0-9\\-]{1,39}" maxLength={40} placeholder="whatsapp-nashim" autoCapitalize="off" autoCorrect="off" spellCheck={false} defaultValue={state.values?.slug ?? ""} />
        </Field>
        <Field label="הערה (רשות)" htmlFor="partner-note">
          <Input id="partner-note" name="note" maxLength={400} placeholder="איפה פורסם, מתי, דרך מי" defaultValue={state.values?.note ?? ""} />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending} data-testid="partner-create">
          <Link2 size={15} /> {pending ? "יוצרת…" : "יצירת לינק"}
        </Button>
        <span className="text-[12.5px] text-ink-500">הקוד נקבע פעם אחת - לינק שכבר פורסם לא משתנה.</span>
      </div>
    </form>
  );
}
