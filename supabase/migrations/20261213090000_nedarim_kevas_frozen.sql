-- The standing orders the app itself froze or deleted at Nedarim (the owner,
-- 13/12: ״כל התהליך של ביטול המנוי לא אוטומטי ומייצר לנו הרבה עבודה״; Nedarim's
-- answer the same day: DeleteKeva / DisableKeva / EnableKevaNew, with
-- MosadId + ApiPassword + KevaId). frozen_at marks a DisableKeva or DeleteKeva
-- that Nedarim accepted, frozen_source says which path did it; EnableKevaNew
-- clears both. The nightly retry and a repeated cancel skip a keva that is
-- already frozen, and the member's admin page can say ״מוקפאת מ-…״.
alter table public.nedarim_kevas
  add column if not exists frozen_at timestamptz,
  add column if not exists frozen_source text;

comment on column public.nedarim_kevas.frozen_at is 'DisableKeva/DeleteKeva accepted by Nedarim; null = live as far as the app knows';
comment on column public.nedarim_kevas.frozen_source is 'member_cancel | admin_cancel | card_replaced | charged_after_cancel | retry | admin_button | sweep | deleted';
