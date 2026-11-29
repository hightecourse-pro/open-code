-- ״סגירה ללא גיוס״ tells every applicant (the owner, 29/11: ״זה צריך להיות שקוף - צריך
-- להיות כמו משרה שגויסה״). One stamp per application keeps the mail idempotent: a second
-- run (״להשלים שליחה״) reaches only whoever is still missing.
alter table public.applications
  add column if not exists closed_email_sent_at timestamptz;
