"use client";

import { useActionState, useState } from "react";
import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Checkbox, Input, Select } from "@/components/ui";
import { NO_PM_PROPS } from "@/lib/pm-guard";
import type { FreelanceAnswerType } from "@/types/database";
import { addProjectQuestion, deleteProjectQuestion, moveProjectQuestion, updateProjectQuestion, type ProjectFormState } from "../actions";

const TYPE_LABEL: Record<FreelanceAnswerType, string> = {
  paragraph: "פסקה",
  number: "מספר",
  select: "בחירת תשובה אחת",
  multiselect: "סימון כמה תשובות",
};
const TYPE_BADGE: Record<FreelanceAnswerType, "tech" | "indigo" | "purple" | "pink"> = {
  paragraph: "tech",
  number: "indigo",
  select: "purple",
  multiselect: "pink",
};
const TYPE_OPTIONS = (Object.keys(TYPE_LABEL) as FreelanceAnswerType[]).map((value) => ({ value, label: TYPE_LABEL[value] }));

export interface ProjectQuestionItem {
  id: string;
  question: string;
  answer_type: FreelanceAnswerType;
  options: string[];
  required: boolean;
  sort_order: number;
}

/** The chips editor for choice options - shared by the add and edit forms (same as the jobs one). */
function OptionsEditor({ options, setOptions }: { options: string[]; setOptions: (updater: (prev: string[]) => string[]) => void }) {
  const [draft, setDraft] = useState("");
  function addOption() {
    const o = draft.trim();
    if (!o || options.includes(o) || options.length >= 20) return;
    setOptions((prev) => [...prev, o]);
    setDraft("");
  }
  return (
    <div className="rounded-sm border border-ink-200 bg-white p-2.5 flex flex-col gap-2">
      {options.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {options.map((o) => (
            <span key={o} className="inline-flex items-center gap-1.5 rounded-full bg-tint-purple text-brand-purple text-xs font-semibold px-3 py-1">
              {o}
              <button type="button" onClick={() => setOptions((prev) => prev.filter((x) => x !== o))} aria-label={`הסרת האפשרות ${o}`} className="hover:text-danger cursor-pointer">
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Input
          {...NO_PM_PROPS}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="הקלידי אפשרות ולחצי Enter…"
          aria-label="הוספת אפשרות לבחירה"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addOption();
            }
          }}
        />
        <Button type="button" size="sm" variant="ghost" onClick={addOption} disabled={!draft.trim()}>
          אפשרות +
        </Button>
      </div>
      <p className="text-[12px] text-ink-500 -mt-0.5">{options.length < 2 ? `עוד ${2 - options.length} אפשרויות לפחות` : `${options.length} אפשרויות`}</p>
      <input type="hidden" name="options" value={options.join(", ")} />
    </div>
  );
}

function QuestionEditForm({ projectId, question, onClose }: { projectId: string; question: ProjectQuestionItem; onClose: () => void }) {
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(async (prev, formData) => {
    try {
      const result = await updateProjectQuestion(question.id, projectId, prev, formData);
      if (result.ok) onClose();
      return result;
    } catch {
      return { error: "השמירה לא הגיעה לשרת - רענני את הדף ונסי שוב." };
    }
  }, {});
  const [type, setType] = useState<FreelanceAnswerType>(question.answer_type);
  const [options, setOptionsState] = useState<string[]>(question.options);
  const isChoice = type === "select" || type === "multiselect";
  return (
    <form action={action} className="flex-1 flex flex-col gap-2 py-0.5">
      {state.error && <Alert variant="danger">{state.error}</Alert>}
      <div className="flex items-center gap-2 flex-wrap">
        <Input {...NO_PM_PROPS} name="question" defaultValue={question.question} required className="flex-1 min-w-52" aria-label="נוסח השאלה" />
        <Select name="answer_type" value={type} onChange={(e) => setType(e.target.value as FreelanceAnswerType)} className="w-auto shrink-0" aria-label="סוג התשובה">
          {TYPE_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
        <Checkbox name="required" label="שאלת חובה" defaultChecked={question.required} className="shrink-0" />
      </div>
      {isChoice && <OptionsEditor options={options} setOptions={setOptionsState} />}
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={pending || (isChoice && options.length < 2)}>
          {pending ? "שומר…" : "שמירה"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose} disabled={pending}>
          ביטול
        </Button>
      </div>
    </form>
  );
}

/**
 * The project's application questions (the owner, 9/12: ״עם שאלות רלוונטיות
 * שאני מוסיפה בניהול״): add, edit, delete and reorder - saved at once.
 */
export function ProjectQuestionsManager({ projectId, questions }: { projectId: string; questions: ProjectQuestionItem[] }) {
  const [seq, setSeq] = useState(0);
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(async (prev, formData) => {
    try {
      const r = await addProjectQuestion(projectId, prev, formData);
      if (r.ok) setSeq((n) => n + 1);
      return r;
    } catch {
      return { error: "השמירה לא הגיעה לשרת - רענני את הדף ונסי שוב." };
    }
  }, {});
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3" data-testid="project-questions">
      <p className="text-[12px] text-ink-700 bg-tint-mint/60 border border-[#B7E3B0] rounded-md px-3 py-2">
        ✓ הכל כאן נשמר מיד. בנוסף לשאלות שלך, כל הגשה כוללת תמיד ״למה דווקא את לפרויקט הזה״, המערכות שבנתה (מהפרופיל) ואישור חלק העמותה.
      </p>
      {questions.length > 0 ? (
        <ol className="flex flex-col">
          {questions.map((q, i) => (
            <li key={q.id} className="flex items-center gap-2 py-2.5 border-b border-ink-100 last:border-b-0">
              <span className="font-mono text-xs text-ink-400 w-5 text-center shrink-0">{i + 1}</span>
              {editingId === q.id ? (
                <QuestionEditForm key={q.id} projectId={projectId} question={q} onClose={() => setEditingId(null)} />
              ) : (
                <>
                  <span className="flex-1 min-w-0 text-sm text-ink-900">
                    {q.question}
                    {q.options.length > 0 && <span className="block text-xs text-ink-500 mt-0.5 truncate">{q.options.join(" · ")}</span>}
                  </span>
                  {!q.required && (
                    <Badge variant="tech" className="shrink-0 px-2 py-0.5 text-[10.5px]">
                      רשות
                    </Badge>
                  )}
                  <Badge variant={TYPE_BADGE[q.answer_type]} className="shrink-0 px-2 py-0.5 text-[10.5px]">
                    {TYPE_LABEL[q.answer_type]}
                  </Badge>
                  <button type="button" onClick={() => setEditingId(q.id)} className="text-ink-400 hover:text-brand-purple p-1.5 cursor-pointer" title="עריכת השאלה">
                    <Pencil size={15} />
                  </button>
                  <form action={moveProjectQuestion.bind(null, q.id, projectId, "up")}>
                    <button type="submit" disabled={i === 0} className="text-ink-400 hover:text-brand-purple disabled:opacity-30 p-1.5 cursor-pointer disabled:cursor-not-allowed" title="העברה למעלה">
                      <ChevronUp size={15} />
                    </button>
                  </form>
                  <form action={moveProjectQuestion.bind(null, q.id, projectId, "down")}>
                    <button type="submit" disabled={i === questions.length - 1} className="text-ink-400 hover:text-brand-purple disabled:opacity-30 p-1.5 cursor-pointer disabled:cursor-not-allowed" title="העברה למטה">
                      <ChevronDown size={15} />
                    </button>
                  </form>
                  <form action={deleteProjectQuestion.bind(null, q.id, projectId)}>
                    <button type="submit" className="text-ink-400 hover:text-danger p-1.5 cursor-pointer" title="מחיקת השאלה">
                      <Trash2 size={15} />
                    </button>
                  </form>
                </>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-ink-500 text-sm py-1">אין עדיין שאלות משלך לפרויקט הזה.</p>
      )}

      <form action={action} className="flex flex-col gap-2">
        {state.error && <Alert variant="danger">{state.error}</Alert>}
        {seq > 0 && !state.error && !pending && <p className="text-[12.5px] font-semibold text-success">השאלה נוספה ונשמרה ✓</p>}
        <AddQuestionFields key={seq} pending={pending} />
      </form>
    </div>
  );
}

function AddQuestionFields({ pending }: { pending: boolean }) {
  const [newType, setNewType] = useState<FreelanceAnswerType>("paragraph");
  const [draftOptions, setDraftOptions] = useState<string[]>([]);
  const isChoice = newType === "select" || newType === "multiselect";
  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        <Input {...NO_PM_PROPS} name="question" placeholder="למשל: ספרי על פרויקט דומה שבנית…" required className="flex-1 min-w-52" data-testid="project-question-input" />
        <Select name="answer_type" value={newType} onChange={(e) => setNewType(e.target.value as FreelanceAnswerType)} className="w-auto shrink-0" aria-label="סוג התשובה">
          {TYPE_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </Select>
        <Checkbox name="required" label="שאלת חובה" defaultChecked className="shrink-0" />
        <Button type="submit" size="sm" disabled={pending || (isChoice && draftOptions.length < 2)} className="shrink-0" data-testid="project-question-add">
          {pending ? "מוסיף…" : "הוספת שאלה"}
        </Button>
      </div>
      {isChoice && <OptionsEditor options={draftOptions} setOptions={setDraftOptions} />}
    </>
  );
}
