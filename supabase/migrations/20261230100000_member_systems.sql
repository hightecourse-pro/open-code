-- ============================================================================
-- המערכות שבניתי (the owner, 30/12): ״שכל אחת תוכל להוסיף לינק למערכות פרטיות
-- עם תאור קצר לכל מערכת ומי הלקוח (לא מוגבל כמות הפרויקטים)״.
--
-- A member's own list of systems she built - a link, a short description and
-- who the client was. Kept on her account (edited from /profile and from a
-- project's page) and copied into every application she sends in the projects
-- arena, so the team reads what she had at the time. No cap on the count.
-- ============================================================================

create table public.member_systems (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  url         text not null check (char_length(url) between 8 and 300),
  description text not null check (char_length(description) between 2 and 240),
  client      text not null default '' check (char_length(client) <= 120),
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index member_systems_profile_idx on public.member_systems (profile_id, sort_order, created_at);
create trigger member_systems_set_updated_at
  before update on public.member_systems
  for each row execute function public.set_updated_at();

alter table public.member_systems enable row level security;

-- Hers alone (and the team's): nobody else in the community reads the list.
create policy "member_systems_own" on public.member_systems
  for all to authenticated
  using (profile_id = (select auth.uid()) or public.is_admin())
  with check (profile_id = (select auth.uid()) or public.is_admin());

comment on table public.member_systems is 'systems a member built (link, short description, client) - attached to her applications in the projects arena';
