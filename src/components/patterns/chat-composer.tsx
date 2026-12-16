"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui";
import { RichTextEditor, type RichEditorHandle } from "@/components/patterns/rich-text-editor";
import { AttachmentPicker } from "@/components/patterns/attachment-picker";
import { htmlToPlainText } from "@/lib/rich-text";
import { MESSAGE_COUNTER_FROM, MESSAGE_MAX_CHARS } from "@/lib/chat-limits";
import { cn } from "@/lib/utils";

/**
 * The chat message box - the same rich editor the rest of the product uses,
 * chat-sized: what she makes bold IS bold as she types, Enter sends,
 * Shift+Enter opens a new line.
 *
 * `editorRef` lets the thread reach the box: when a send fails it puts her
 * words back where she wrote them instead of losing them.
 *
 * The counter (16.12): the server refuses a message over MESSAGE_MAX_CHARS,
 * and until now the box never said so - a long first note to a mentor came
 * back as ״לא נשלחה, נסי שוב״ and failed again on every try. From
 * MESSAGE_COUNTER_FROM characters the box counts, over the limit it says why
 * and keeps her words instead of sending.
 */
export function ChatComposer({
  action,
  editorRef,
}: {
  action: (formData: FormData) => void | Promise<void>;
  editorRef?: RefObject<RichEditorHandle | null>;
}) {
  const localRef = useRef<RichEditorHandle | null>(null);
  const ref = editorRef ?? localRef;
  const formRef = useRef<HTMLFormElement>(null);
  const [attachEpoch, setAttachEpoch] = useState(0);
  const [chars, setChars] = useState(0);
  const tooLong = chars > MESSAGE_MAX_CHARS;
  const recount = () => setChars(htmlToPlainText(ref.current?.getHtml() ?? "").length);

  // Straight back to typing after every send (tester feedback). The editor is
  // NEVER remounted: the chips reset through the picker's resetEpoch, so
  // whatever she types while the send is still in flight stays put (the old
  // key-remount wiped her first letters a second later - 22/10).
  useEffect(() => {
    if (attachEpoch > 0) ref.current?.focus();
  }, [attachEpoch, ref]);

  return (
    <form
      ref={formRef}
      // Awaited, not fired and forgotten: the surrounding transition has to
      // stay pending for the whole send, or the optimistic bubble in the
      // thread would vanish the instant it appeared.
      action={async (fd) => {
        if (ref.current?.isEmpty() && !fd.get("attach_ids")) return;
        // Over the limit: her words stay in the box and the counter says why -
        // the server would only refuse them.
        if (htmlToPlainText(String(fd.get("body") ?? "")).length > MESSAGE_MAX_CHARS) {
          recount();
          ref.current?.focus();
          return;
        }
        const sending = action(fd);
        ref.current?.clear();
        ref.current?.focus();
        setAttachEpoch((n) => n + 1);
        setChars(0);
        await sending;
      }}
      // Restored words (a failed send) never fire onHtmlChange - recount on any
      // keystroke or focus so the counter always matches the box.
      onInput={recount}
      onFocus={recount}
      className="flex flex-col gap-1.5 p-3 border-t border-ink-100"
    >
      <AttachmentPicker resetEpoch={attachEpoch}>
        <div className="flex gap-2 items-end">
          <RichTextEditor
            name="body"
            compact
            submitOnEnter
            placeholder="כתבי הודעה…"
            tools={["bold", "italic", "strike", "link"]}
            editorRef={ref}
            onHtmlChange={(html) => setChars(htmlToPlainText(html).length)}
          />
          <Button type="submit" size="sm" className="mb-9">
            שליחה
          </Button>
        </div>
      </AttachmentPicker>
      {chars >= MESSAGE_COUNTER_FROM && (
        <p
          data-testid="chat-counter"
          data-too-long={tooLong ? "1" : undefined}
          className={cn("text-[11.5px] px-1 leading-snug", tooLong ? "text-[#A8254B]" : "text-ink-500")}
        >
          {tooLong
            ? `ההודעה ארוכה מדי - עד ${MESSAGE_MAX_CHARS.toLocaleString("he-IL")} תווים (עכשיו ${chars.toLocaleString("he-IL")}). אפשר לקצר או לפצל לשתי הודעות 💜`
            : `${chars.toLocaleString("he-IL")} / ${MESSAGE_MAX_CHARS.toLocaleString("he-IL")} תווים`}
        </p>
      )}
    </form>
  );
}
