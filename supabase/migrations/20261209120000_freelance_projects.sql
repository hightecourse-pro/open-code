-- ============================================================================
-- זירת הפרויקטים (the owner, 9/12): ״זירה חדשה - מנויות בלבד יכולות להשתתף,
-- השאר לראות. זירת פרויקטים עצמאיים מבעלי עסקים. בניהול אני יכולה לפתוח
-- פרויקט חדש, לכתוב מה נדרש; כל מנויה יכולה להגיש מועמדות (כמו משרה, עם
-- שאלות רלוונטיות שאני מוסיפה בניהול). ניתן להגדיר שכר חד-פעמי פר הפרויקט
-- או שותפה טכנולוגית קבועה באחוז משרה (X לחודש). אנחנו נזמן אותה לראיון
-- זום ואז נבחר. צריך להיות ברור ש-10% מהתשלום הוא לעמותה על הליווי.״
--
-- Three tables, modelled on jobs / job_questions / applications:
--   freelance_projects            - a business owner's project (the team opens it)
--   freelance_project_questions   - the per-project application questions
--   freelance_applications        - a subscriber's application + its status
-- Members read the arena (every signed-in member - ״השאר לראות״); only a
-- paying member may INSERT an application (has_active_sub, enforced here as
-- well as in the server action). Status changes are the team's - members have
-- no update/delete policy; withdraw runs with the service role after the
-- ownership check, like job applications.
-- ============================================================================

create table public.freelance_projects (
  id                       uuid primary key default gen_random_uuid(),
  title                    text not null check (char_length(title) between 2 and 140),
  -- The business owner as shown to members (the team may write ״עסק בתחום הביטוח״).
  business_name            text not null default '',
  -- One line for the card; the full brief is description_html.
  summary                  text not null default '' check (char_length(summary) <= 240),
  description_html         text,
  description              text not null default '',
  tech_tags                text[] not null default '{}',
  -- one_time: a fixed fee per project; partner: a fixed % position with a monthly amount.
  engagement               text not null default 'one_time' check (engagement in ('one_time', 'partner')),
  fee_amount               numeric(10,2) check (fee_amount is null or fee_amount >= 0),
  partner_percent          int check (partner_percent is null or partner_percent between 1 and 100),
  monthly_amount           numeric(10,2) check (monthly_amount is null or monthly_amount >= 0),
  -- The community's share for the accompaniment (״10% מהתשלום לעמותה על הליווי״).
  community_share_percent  int not null default 10 check (community_share_percent between 0 and 100),
  duration_note            text,
  status                   text not null default 'draft'
                           check (status in ('draft', 'open', 'interviews', 'chosen', 'closed')),
  is_visible               boolean not null default true,
  published_at             timestamptz,
  closed_at                timestamptz,
  chosen_application_id    uuid,
  created_by               uuid references public.profiles (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index freelance_projects_board_idx on public.freelance_projects (status, is_visible, published_at desc);
create trigger freelance_projects_set_updated_at
  before update on public.freelance_projects
  for each row execute function public.set_updated_at();

create table public.freelance_project_questions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.freelance_projects (id) on delete cascade,
  question    text not null,
  answer_type text not null default 'paragraph'
              check (answer_type in ('paragraph', 'number', 'select', 'multiselect')),
  options     jsonb,
  required    boolean not null default true,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create index freelance_project_questions_project_idx on public.freelance_project_questions (project_id, sort_order);

create table public.freelance_applications (
  id                    uuid primary key default gen_random_uuid(),
  project_id            uuid not null references public.freelance_projects (id) on delete cascade,
  applicant_id          uuid not null references public.profiles (id) on delete cascade,
  -- {question_id: answer, pitch: "...", portfolio_url: "...", ack_share: true}
  answers               jsonb not null default '{}'::jsonb,
  status                text not null default 'submitted'
                        check (status in ('submitted', 'interview', 'chosen', 'declined')),
  admin_note            text,
  status_changed_at     timestamptz,
  status_email_sent_at  timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (project_id, applicant_id)
);
create index freelance_applications_project_idx on public.freelance_applications (project_id, created_at);
create index freelance_applications_applicant_idx on public.freelance_applications (applicant_id);
create trigger freelance_applications_set_updated_at
  before update on public.freelance_applications
  for each row execute function public.set_updated_at();

alter table public.freelance_projects
  add constraint freelance_projects_chosen_fk
  foreign key (chosen_application_id) references public.freelance_applications (id) on delete set null;

-- ---------------------------------------------------------------- RLS
alter table public.freelance_projects enable row level security;
alter table public.freelance_project_questions enable row level security;
alter table public.freelance_applications enable row level security;

-- Every member looks; a draft or a hidden project is the team's alone.
create policy "freelance_projects_select" on public.freelance_projects
  for select to authenticated
  using (public.is_member() and ((is_visible and status <> 'draft') or public.is_admin()));
create policy "freelance_projects_admin" on public.freelance_projects
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "freelance_project_questions_select" on public.freelance_project_questions
  for select to authenticated using (public.is_member());
create policy "freelance_project_questions_admin" on public.freelance_project_questions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Her own applications; the team sees all.
create policy "freelance_applications_select" on public.freelance_applications
  for select to authenticated
  using (applicant_id = (select auth.uid()) or public.is_admin());
-- Only a paying member applies, only as herself, only to an open project.
create policy "freelance_applications_insert_own" on public.freelance_applications
  for insert to authenticated
  with check (
    applicant_id = (select auth.uid())
    and public.has_active_sub()
    and status = 'submitted'
    and exists (
      select 1 from public.freelance_projects p
      where p.id = project_id and p.status = 'open' and p.is_visible
    )
  );
create policy "freelance_applications_admin" on public.freelance_applications
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- A task rule for the new event (seeded DISABLED like the others - the owner
-- enables and routes it from /admin/tasks).
insert into public.task_rules (key, label)
values ('new_project_application', 'הגשה חדשה בזירת הפרויקטים')
on conflict (key) do nothing;
