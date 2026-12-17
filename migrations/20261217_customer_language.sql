alter table public.leads add column owner_language text not null default 'he' check (owner_language in ('he','en'));
alter table public.brokers add column owner_language text not null default 'he' check (owner_language in ('he','en'));

-- Resolve an unlinked conversation or a subscription by its actual destination.
-- Never expose the CRM directory through an anonymous lookup.
create or replace function public.bsd_english_contact(p_email text default null, p_phone text default null)
returns boolean language sql stable security invoker set search_path = '' as $$
with contacts as (
 select owner_email email,contact2_email email2,owner_phone phone,contact2_phone phone2,null::text extra from public.businesses where owner_language='en' and is_archived is not true
 union all select email,contact2_email,phone,phone2,contact2_phone from public.leads where owner_language='en' and is_archived is not true
 union all select email,null,phone,null,null from public.brokers where owner_language='en' and is_archived is not true
)
select exists(select 1 from contacts c where
 nullif(lower(trim(p_email)),'') in (lower(trim(c.email)),lower(trim(c.email2)))
 or (p_phone is not null and exists(select from unnest(array[c.phone,c.phone2,c.extra]) n
 where length(regexp_replace(n,'[^0-9]','','g'))>=8 and regexp_replace(regexp_replace(n,'[^0-9]','','g'),'^00|^0','' )=regexp_replace(regexp_replace(p_phone,'[^0-9]','','g'),'^00|^0','')
 or (regexp_replace(n,'[^0-9]','','g') ~ '^0[1-9][0-9]{7,8}$' and '972'||substr(regexp_replace(n,'[^0-9]','','g'),2)=regexp_replace(p_phone,'[^0-9]','','g'))))
);
$$;
revoke all on function public.bsd_english_contact(text,text) from public,anon;
grant execute on function public.bsd_english_contact(text,text) to authenticated, service_role;
