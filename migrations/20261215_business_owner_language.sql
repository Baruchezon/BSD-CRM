-- 15.12.2026: per-owner language (Mariana / All About Sea -> English). Applied to production 15.12.2026.
alter table public.businesses add column if not exists owner_language text not null default 'he';
do $$ begin
 if not exists (select 1 from pg_constraint where conname='businesses_owner_language_check') then
  alter table public.businesses add constraint businesses_owner_language_check check (owner_language in ('he','en','el'));
 end if;
end $$;
comment on column public.businesses.owner_language is 'Language for everything the owner sees or receives (portal, portal/agreement/ad-report emails, WhatsApp text). he = Hebrew (default, unchanged), en = English, el = Greek. 15.12.2026.';
update public.businesses set owner_language='en' where id='f2ca6039-13a2-4810-a12e-375f6f557b30';
