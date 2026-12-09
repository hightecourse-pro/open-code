import { ConfirmActionButton } from "@/components/patterns/confirm-action-button";
import type { FreelanceProjectStatus } from "@/types/database";
import { deleteFreelanceProject, setFreelanceProjectStatus } from "../actions";

const btn = "inline-flex items-center justify-center rounded-sm px-3.5 py-2 text-[13px] font-display font-semibold border transition-colors cursor-pointer";
const btnPrimary = `${btn} bg-brand-gradient text-white border-transparent hover:brightness-105 shadow-glow-pink`;
const btnSecondary = `${btn} bg-white text-brand-purple border-brand-purple hover:bg-tint-purple`;
const btnQuiet = `${btn} bg-white text-ink-700 border-ink-200 hover:border-ink-400`;
const btnDanger = `${btn} bg-white text-danger border-ink-200 hover:border-danger`;

/**
 * The project's door, as buttons: publish, close the applications for the
 * interviews, reopen, close without a choice - and delete while nobody applied.
 */
export function ProjectStatusActions({ projectId, status, applications }: { projectId: string; status: FreelanceProjectStatus; applications: number }) {
  return (
    <div className="flex items-center gap-2 flex-wrap" data-testid="project-status-actions">
      {status === "draft" && (
        <>
          <form action={setFreelanceProjectStatus.bind(null, projectId, "open")}>
            <button type="submit" className={btnPrimary} data-testid="project-publish">
              לפרסם בזירה
            </button>
          </form>
          <ConfirmActionButton
            action={async () => {
              "use server";
              await deleteFreelanceProject(projectId);
            }}
            message="למחוק את הטיוטה? אי אפשר לשחזר."
            className={btnDanger}
          >
            מחיקת הטיוטה
          </ConfirmActionButton>
        </>
      )}
      {status === "open" && (
        <>
          <form action={setFreelanceProjectStatus.bind(null, projectId, "interviews")}>
            <button type="submit" className={btnSecondary} data-testid="project-to-interviews">
              לסגור את ההגשות - עוברים לראיונות
            </button>
          </form>
          <ConfirmActionButton
            action={async () => {
              "use server";
              await setFreelanceProjectStatus(projectId, "closed");
            }}
            message="לסגור את הפרויקט בלי לבחור? הוא יוצג לחברות כ״נסגר״. אפשר לפתוח מחדש."
            className={btnQuiet}
          >
            לסגור בלי בחירה
          </ConfirmActionButton>
          {applications === 0 && (
            <form action={setFreelanceProjectStatus.bind(null, projectId, "draft")}>
              <button type="submit" className={btnQuiet}>
                להוריד מהזירה (חזרה לטיוטה)
              </button>
            </form>
          )}
        </>
      )}
      {status === "interviews" && (
        <>
          <form action={setFreelanceProjectStatus.bind(null, projectId, "open")}>
            <button type="submit" className={btnSecondary}>
              לפתוח שוב להגשות
            </button>
          </form>
          <ConfirmActionButton
            action={async () => {
              "use server";
              await setFreelanceProjectStatus(projectId, "closed");
            }}
            message="לסגור את הפרויקט בלי לבחור? הוא יוצג לחברות כ״נסגר״. אפשר לפתוח מחדש."
            className={btnQuiet}
          >
            לסגור בלי בחירה
          </ConfirmActionButton>
        </>
      )}
      {status === "closed" && (
        <form action={setFreelanceProjectStatus.bind(null, projectId, "open")}>
          <button type="submit" className={btnSecondary}>
            לפתוח מחדש להגשות
          </button>
        </form>
      )}
      {status === "chosen" && <span className="text-[12.5px] text-ink-500">הפרויקט נסגר עם בחירה. לביטול הבחירה - בכרטיס ההגשה שנבחרה.</span>}
    </div>
  );
}
