-- ============================================================================
-- פניות מעסקים - שאלון ההיכרות לעסק (the owner, 18/12): ״דף חיצוני ללא הזדהות
-- עם שאלון הכרות לעסק (זה עבור זירת הפרויקטים שלנו)… התשובות (הלידים) מוצגים
-- בניהול של הקהילה עם פרטי התקשרות (מייל, טלפון, שם העסק, שם) וכל מה שיש
-- בטופס - עם סטאטוס טיפול כמובן ואחר כך קישור לניהול זירת הפרויקטים בסגירה״.
--
-- One table: a business owner's answers from the public page /business, with
-- the team's handling status, notes, and - once the deal is closed - the arena
-- project that was opened from it. Nobody is signed in on the public page, so
-- the insert runs with the service role from the server action (honeypot +
-- validation there); members have no policy at all, the team reads/writes
-- through is_admin().
-- ============================================================================

create table public.business_leads (
  id                 uuid primary key default gen_random_uuid(),
  -- contact
  full_name          text not null check (char_length(full_name) between 2 and 80),
  business_name      text not null default '' check (char_length(business_name) <= 120),
  email              text not null check (char_length(email) between 5 and 160),
  phone              text not null check (char_length(phone) between 9 and 20),
  -- 1. the business: its field and size
  field              text not null default '' check (char_length(field) <= 120),
  team_size          text not null default '' check (team_size in ('', 'solo', 'small', 'large')),
  -- 2. today's tools (multi) + a free line for ״כלים אחרים״
  tools              text[] not null default '{}',
  tools_other        text not null default '' check (char_length(tools_other) <= 200),
  -- 3. the main challenge (multi) + a free line for ״משהו אחר״
  challenges         text[] not null default '{}',
  challenge_other    text not null default '' check (char_length(challenge_other) <= 400),
  -- 4. the direction she is drawn to
  direction          text not null default '' check (direction in ('', 'build', 'partner', 'consult')),
  -- anything else she wrote
  note               text not null default '' check (char_length(note) <= 1500),
  -- where she came from (utm / the mail) - informational
  source             text not null default '',
  -- the team's handling
  status             text not null default 'new'
                     check (status in ('new', 'contacted', 'meeting', 'proposal', 'won', 'lost')),
  admin_note         text not null default '',
  status_changed_at  timestamptz,
  handled_by         uuid references public.profiles (id) on delete set null,
  -- the arena project opened from this lead at closing (the owner: ״קישור לניהול זירת הפרויקטים בסגירה״)
  project_id         uuid references public.freelance_projects (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index business_leads_status_idx on public.business_leads (status, created_at desc);
create index business_leads_email_idx on public.business_leads (lower(email));
create trigger business_leads_set_updated_at
  before update on public.business_leads
  for each row execute function public.set_updated_at();

alter table public.business_leads enable row level security;
-- The team alone. The public insert is the service role's (server action), not a policy.
create policy "business_leads_admin" on public.business_leads
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
