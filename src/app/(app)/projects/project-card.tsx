import Link from "next/link";
import { Building2, CalendarDays, Lock } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { APPLICATION_STATUS_MEMBER, PROJECT_STATUS_MEMBER, payView, publishedRecently } from "@/lib/freelance";
import type { FreelanceApplicationStatus, FreelanceProject } from "@/types/database";
import { EngagementLabel, PayStub } from "./shared";

/**
 * One project on the board, as a ticket: the brief on the white part, the
 * money on the dark stub beside it, torn along a perforation. The stub holds
 * the door - ״לפרטים ולהגשה״ for a subscriber, ״לפרטים״ for everyone else.
 */
export function ProjectCard({
  project,
  subscriber,
  myStatus,
}: {
  project: FreelanceProject;
  /** Free members read the arena; the apply door is marked, not hidden. */
  subscriber: boolean;
  /** Her application's status on this project, if she applied. */
  myStatus: FreelanceApplicationStatus | null;
}) {
  const pay = payView(project);
  const isNew = project.status === "open" && publishedRecently(project.published_at ?? project.created_at);
  const open = project.status === "open";
  const href = `/projects/${project.id}`;
  const mine = myStatus ? APPLICATION_STATUS_MEMBER[myStatus] : null;
  const hot = open && subscriber && !mine;

  return (
    <article
      className="relative grid md:grid-cols-[1fr_232px] bg-white border border-ink-200 rounded-[22px] shadow-sm overflow-hidden transition-shadow hover:shadow-md"
      data-testid="project-card"
      data-status={project.status}
    >
      {/* ── the brief ── */}
      <div className="p-5 md:p-6 flex flex-col gap-3 min-w-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <EngagementLabel engagement={project.engagement} percent={project.partner_percent} />
          {isNew && (
            <span className="px-2 py-px rounded-full text-[10.5px] font-bold bg-brand-gradient text-white" data-testid="project-new">
              חדש
            </span>
          )}
          <span className="ms-auto inline-flex items-center gap-1.5 text-[12.5px] text-ink-500 min-w-0">
            <Building2 size={13} className="shrink-0" />
            <span className="truncate">{project.business_name || "בעל עסק מהקהילה"}</span>
          </span>
        </div>

        <div>
          <Link href={href} className="font-display font-black text-[22px] leading-tight text-ink-1000 hover:text-brand-purple transition-colors">
            {project.title}
          </Link>
          {project.summary && <p className="text-[14px] text-ink-700 leading-relaxed mt-1.5 line-clamp-2">{project.summary}</p>}
        </div>

        {project.tech_tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {project.tech_tags.slice(0, 6).map((t) => (
              <Badge key={t} variant="tech" className="px-2 py-0.5 text-[11px]">
                {t}
              </Badge>
            ))}
            {project.tech_tags.length > 6 && <span className="text-[11.5px] text-ink-500 self-center">+{project.tech_tags.length - 6}</span>}
          </div>
        )}

        {(project.duration_note || mine || !open) && (
          <div className="flex items-center gap-x-3 gap-y-1.5 flex-wrap mt-auto pt-1 text-[12.5px]">
            {project.duration_note && (
              <span className="inline-flex items-center gap-1 text-ink-500">
                <CalendarDays size={13} /> {project.duration_note}
              </span>
            )}
            {mine ? (
              <span className={cn("font-bold", mine.cls)} data-testid="project-my-status">
                {mine.label}
              </span>
            ) : !open ? (
              <span className="font-semibold text-ink-500">{PROJECT_STATUS_MEMBER[project.status]}</span>
            ) : null}
          </div>
        )}
      </div>

      {/* ── the stub ── */}
      <PayStub pay={pay} size="card">
        {open && !subscriber && !mine && (
          <span className="inline-flex items-center gap-1 text-[12px] text-white/70">
            <Lock size={12} /> ההגשה למנויות
          </span>
        )}
        <Link
          href={href}
          className={cn(
            "inline-flex items-center justify-center rounded-full font-display font-bold text-[13.5px] py-2 px-4 transition-[filter,background-color]",
            hot ? "bg-white text-ink-1000 hover:brightness-95" : "bg-white/12 text-white border border-white/25 hover:bg-white/20"
          )}
          data-testid="project-open"
        >
          {mine ? "להגשה שלי" : hot ? "לפרטים ולהגשה" : "לפרטים"}
        </Link>
      </PayStub>
    </article>
  );
}
