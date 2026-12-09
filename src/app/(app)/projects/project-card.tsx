import Link from "next/link";
import { ArrowLeft, Building2, CalendarDays, Lock } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import { APPLICATION_STATUS_MEMBER, PROJECT_STATUS_MEMBER, payView, publishedRecently } from "@/lib/freelance";
import type { FreelanceApplicationStatus, FreelanceProject } from "@/types/database";
import { EngagementBadge, PayBox } from "./shared";

/**
 * One project on the arena board: who needs it, what it is, the stack, the
 * money with its split, and where she stands with it. The whole card leads to
 * the project page - that is where she reads the brief and applies.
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

  return (
    <article
      className={cn(
        "relative bg-white border rounded-[20px] p-5 shadow-sm flex flex-col gap-3 transition-colors",
        mine ? "border-[#DDC9EC]" : "border-ink-200 hover:border-brand-purple"
      )}
      data-testid="project-card"
      data-status={project.status}
    >
      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-700 min-w-0">
          <Building2 size={14} className="text-brand-purple shrink-0" />
          <span className="truncate">{project.business_name || "בעל עסק מהקהילה"}</span>
        </span>
        <span className="ms-auto flex items-center gap-1.5">
          {isNew && (
            <span className="px-2 py-px rounded-full text-[10.5px] font-bold bg-brand-gradient text-white" data-testid="project-new">
              חדש
            </span>
          )}
          <EngagementBadge engagement={project.engagement} percent={project.partner_percent} />
        </span>
      </div>

      <div>
        <Link href={href} className="font-display font-black text-[18px] leading-tight text-ink-1000 hover:text-brand-purple transition-colors">
          {project.title}
        </Link>
        {project.summary && <p className="text-[13.5px] text-ink-700 leading-relaxed mt-1 line-clamp-2">{project.summary}</p>}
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

      <PayBox pay={pay} />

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
        ) : !subscriber ? (
          <span className="inline-flex items-center gap-1 text-ink-500">
            <Lock size={12} /> ההגשה למנויות
          </span>
        ) : null}
        <Link
          href={href}
          className={cn(
            "ms-auto inline-flex items-center gap-1.5 font-display font-bold text-[13px] rounded-full px-4 py-1.5 transition-[filter,background-color]",
            open && subscriber && !mine ? "bg-brand-gradient text-white shadow-glow-pink hover:brightness-105" : "bg-tint-purple text-brand-purple hover:bg-[#E9DDF3]"
          )}
          data-testid="project-open"
        >
          {mine ? "להגשה שלי" : open && subscriber ? "לפרטים ולהגשה" : "לפרטים"} <ArrowLeft size={14} />
        </Link>
      </div>
    </article>
  );
}
