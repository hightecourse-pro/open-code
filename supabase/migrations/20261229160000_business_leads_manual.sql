-- ============================================================================
-- פנייה ידנית בפניות מעסקים (the owner, 29/12): ״תוסיף אפשרות להוסיף בפניות
-- מעסיקים גם פניה ידנית ושיהיה ברור שזה נוסף ידני (מטלפון או מייל) וכמובן ממי
-- זה הגיע (מאיזה פרסום - פינגולד או הבאות) שאפשר יהיה למלא את כל הפרטים״.
--
-- A lead the team types in after a phone call or a mail: the same row as one
-- from the public page, plus the channel it arrived on and who in the team
-- added it. 'web' is what the public form writes (every row so far); anything
-- else is a manual lead. A phone lead may have no mail and a mail lead no
-- phone, so each may be empty - but not both.
-- ============================================================================

alter table public.business_leads
  add column channel  text not null default 'web'
             check (channel in ('web', 'phone', 'email', 'whatsapp', 'other')),
  add column added_by uuid references public.profiles (id) on delete set null;

alter table public.business_leads drop constraint business_leads_email_check;
alter table public.business_leads drop constraint business_leads_phone_check;
alter table public.business_leads
  add constraint business_leads_email_check check (email = '' or char_length(email) between 5 and 160),
  add constraint business_leads_phone_check check (phone = '' or char_length(phone) between 9 and 20),
  add constraint business_leads_contact_check check (email <> '' or phone <> '');

comment on column public.business_leads.channel is 'web = the public form on /business; phone / email / whatsapp / other = typed in by the team (a manual lead)';
comment on column public.business_leads.added_by is 'the team member who typed in a manual lead (null for the public form)';
