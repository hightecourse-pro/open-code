-- ============================================================================
-- שת״פים ולינקים לדף הביזנס (the owner, 29/12): ״מי שהגיע מדף הביזנס המקורי בלי
-- פרמטרים תסמן שהגיע מיעל פינגולד, תכין תשתית של פרמטרים כדי שנוכל לפרסם בעוד
-- מקומות. תעשה מסך ניהול לפרמטרים - שנייצר לינק לכל שת״פ״.
--
-- One row per place the page is published (a partner, a mailing, a WhatsApp
-- group): a slug that rides on the link (/business?src=<slug>), a name the
-- team reads, how many times the link was opened and - through
-- business_leads.partner_id - which leads came through it. Exactly one row is
-- the default: a lead that arrives with no parameter is credited to it (the
-- original page went out with יעל פינגולד's mail, so she is the first default,
-- and the leads already in the table are hers).
-- ============================================================================

create table public.business_partners (
  id          uuid primary key default gen_random_uuid(),
  -- rides on the link: lower-case latin letters, digits and dashes
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name        text not null check (char_length(name) between 2 and 80),
  note        text not null default '' check (char_length(note) <= 400),
  -- the one a lead without a parameter is credited to (one at a time, below)
  is_default  boolean not null default false,
  -- a partnership that ended keeps its history, greyed; the link still works
  is_active   boolean not null default true,
  -- how many times the link was opened (once per browser session)
  visits      integer not null default 0,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index business_partners_default_idx on public.business_partners (is_default) where is_default;
create trigger business_partners_set_updated_at
  before update on public.business_partners
  for each row execute function public.set_updated_at();

alter table public.business_partners enable row level security;
-- The team alone; the public page never reads this table (the server action
-- resolves the slug with the service role).
create policy "business_partners_admin" on public.business_partners
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- which link the lead came through (null = arrived before the links existed
-- and was never credited; the backfill below leaves none)
alter table public.business_leads
  add column partner_id uuid references public.business_partners (id) on delete set null;
create index business_leads_partner_idx on public.business_leads (partner_id, created_at desc);

-- One link opened = one visit. Service role only (the public page calls it
-- through a server action); nobody signed in may call it by hand.
create or replace function public.business_partner_visit(p_slug text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.business_partners set visits = visits + 1 where slug = p_slug;
$$;
revoke all on function public.business_partner_visit(text) from public, anon, authenticated;
grant execute on function public.business_partner_visit(text) to service_role;

-- The first partner and the default: the original page, mailed by יעל פינגולד.
insert into public.business_partners (slug, name, note, is_default)
values ('faingold', 'יעל פינגולד', 'דף הביזנס המקורי - המייל שיצא דרך יעל פינגולד (פנייה בלי פרמטר נרשמת כאן)', true);

-- Every lead that arrived before the links existed came through that mail.
update public.business_leads
   set partner_id = (select id from public.business_partners where slug = 'faingold')
 where partner_id is null and source = '';
