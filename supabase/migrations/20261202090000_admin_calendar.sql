-- יומן (the owner, 2/12: ״במערכת ניהול צריך יומן נח עם תמיכה בתאריכים עבריים וחגי ישראל לקביעת
-- פגישות״). admin_meetings holds the team's meetings - a title, when, where (free-text address), with
-- whom, notes and a link. The Hebrew dates and the holidays are computed (hebcal), never stored.
create table if not exists public.admin_meetings (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  all_day     boolean not null default false,
  address     text,                 -- where she has to be; two different addresses in one day → the travel check
  with_whom   text,
  notes       text,
  link        text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint admin_meetings_order check (ends_at >= starts_at)
);

create index if not exists admin_meetings_starts_idx on public.admin_meetings (starts_at);

alter table public.admin_meetings enable row level security;
drop policy if exists admin_meetings_admin on public.admin_meetings;
create policy admin_meetings_admin on public.admin_meetings
  for all using (public.is_admin()) with check (public.is_admin());

drop trigger if exists admin_meetings_set_updated_at on public.admin_meetings;
create trigger admin_meetings_set_updated_at before update on public.admin_meetings
  for each row execute function public.set_updated_at();

-- Geocoding and driving-time answers from the map provider, keyed by address / address pair. Read and
-- written by the service role only (RLS on, no policy), so a browser never sees the provider's raw answers.
create table if not exists public.calendar_travel_cache (
  key         text primary key,
  value       jsonb not null,
  fetched_at  timestamptz not null default now()
);

alter table public.calendar_travel_cache enable row level security;
