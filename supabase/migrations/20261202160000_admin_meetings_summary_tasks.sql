-- יומן, round 2 (the owner, 2/12: ״לכל פגישה צריך להוסיף סיכום, ו-Action items - משימות״): a summary per
-- meeting, and the meeting's action items as rows of the team's task list, linked to the meeting - so they
-- appear in ״משימות״ with an assignee and a done tick like every other task.
alter table public.admin_meetings add column if not exists summary text;

alter table public.admin_tasks add column if not exists meeting_id uuid references public.admin_meetings (id) on delete set null;
create index if not exists admin_tasks_meeting_idx on public.admin_tasks (meeting_id);
alter table public.admin_tasks drop constraint if exists admin_tasks_source_check;
alter table public.admin_tasks add constraint admin_tasks_source_check check (source in ('manual', 'trigger', 'meeting'));
