-- The owner, 3/12: ״קורס מאסטרית בהייטק נסגר לרישום - גם בדף הרישום וגם בתוך הקהילה. לכתוב: לצערינו, נגמר
-- המקום בקורס זה / הקורס סגור לרישום. אל תיתן לעבור לתשלום״.
-- The switch is app_settings.course_settings.registration_closed (read by course-settings.ts, toggled from
-- /admin/course-registrations). Seeded CLOSED here so the deploy that carries the code lands closed; the
-- test-amount key already in the row is kept.
insert into public.app_settings (key, value)
values ('course_settings', '{"registration_closed": true}'::jsonb)
on conflict (key) do update
  set value = coalesce(public.app_settings.value, '{}'::jsonb) || '{"registration_closed": true}'::jsonb;
