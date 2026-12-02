-- ״איפה אני אוחזת בקורס״ (a member's idea in ״פניות לצוות״, 28/11, forwarded by the owner 2/12: ״לראות
-- איכשהו איפה את אוחזת בקורס שלך… חזרתי אליו אחרי הפסקה ואין לי מושג מה ראיתי״). Her own ״סיימתי״ tick per
-- lesson; the last lesson she opened already lives in content_views. Together: ״N מתוך M שיעורים״, ״בפעם
-- האחרונה פתחת: …״ and ״לשיעור הבא״.
create table if not exists public.content_progress (
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  link_id     uuid not null references public.content_links (id) on delete cascade,
  done_at     timestamptz not null default now(),
  primary key (profile_id, link_id)
);

alter table public.content_progress enable row level security;
drop policy if exists content_progress_own on public.content_progress;
create policy content_progress_own on public.content_progress
  for all to authenticated
  using (profile_id = (select auth.uid()) or public.is_admin())
  with check (profile_id = (select auth.uid()));
