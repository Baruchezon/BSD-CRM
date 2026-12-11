-- Connect360 International - version 1 (11.12.2026)
-- Additive only: new tables + new nullable/defaulted columns. No existing column is changed or removed.
-- Existing Israeli users keep Hebrew + ILS. Country on businesses/leads stays NULL until verified.

-- 1. Reference tables -------------------------------------------------------
create table if not exists public.i18n_languages (
  code text primary key check (code ~ '^[a-z]{2}$'),
  name_native text not null,
  name_he text not null,
  dir text not null check (dir in ('rtl','ltr')),
  is_active boolean not null default false,
  is_default boolean not null default false,
  tested_at timestamptz,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.i18n_languages(code,name_native,name_he,dir,is_active,is_default,sort_order) values
 ('he','עברית','עברית','rtl',true,true,1),
 ('en','English','אנגלית','ltr',true,false,2),
 ('el','Ελληνικά','יוונית','ltr',true,false,3),
 ('ar','العربية','ערבית','rtl',false,false,10),
 ('es','Español','ספרדית','ltr',false,false,11),
 ('fr','Français','צרפתית','ltr',false,false,12),
 ('de','Deutsch','גרמנית','ltr',false,false,13),
 ('it','Italiano','איטלקית','ltr',false,false,14)
on conflict (code) do nothing;

create table if not exists public.currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  name_he text not null,
  name_en text not null,
  symbol text not null,
  decimals int not null default 2,
  is_active boolean not null default false,
  sort_order int not null default 100
);
insert into public.currencies(code,name_he,name_en,symbol,is_active,sort_order) values
 ('ILS','שקל ישראלי','Israeli Shekel','₪',true,1),
 ('EUR','אירו','Euro','€',true,2),
 ('USD','דולר אמריקאי','US Dollar','$',true,3),
 ('GBP','לירה שטרלינג','British Pound','£',false,10)
on conflict (code) do nothing;

create table if not exists public.countries (
  code text primary key check (code ~ '^[A-Z]{2}$'),
  name_he text not null,
  name_en text not null,
  name_native text not null,
  flag_emoji text not null,
  default_language text references public.i18n_languages(code),
  default_currency text references public.currencies(code),
  is_active boolean not null default false,
  sort_order int not null default 100
);
insert into public.countries(code,name_he,name_en,name_native,flag_emoji,default_language,default_currency,is_active,sort_order) values
 ('IL','ישראל','Israel','ישראל','🇮🇱','he','ILS',true,1),
 ('GR','יוון','Greece','Ελλάδα','🇬🇷','el','EUR',true,2),
 ('CY','קפריסין','Cyprus','Κύπρος','🇨🇾','el','EUR',true,3),
 ('US','ארצות הברית','United States','United States','🇺🇸','en','USD',false,10),
 ('GB','בריטניה','United Kingdom','United Kingdom','🇬🇧','en','GBP',false,11)
on conflict (code) do nothing;

-- 2. Exchange rates ---------------------------------------------------------
create table if not exists public.fx_rates (
  currency_code text not null references public.currencies(code),
  rate_date date not null,
  rate_to_ils numeric(18,6) not null check (rate_to_ils > 0),   -- value of 1 unit in ILS
  source text not null,
  source_updated_at timestamptz,
  fetched_at timestamptz not null default now(),
  primary key (currency_code, rate_date)
);
create table if not exists public.fx_sync_log (
  id bigserial primary key,
  ran_at timestamptz not null default now(),
  ok boolean not null,
  rates_saved int not null default 0,
  message text,
  triggered_by text
);
create table if not exists public.fx_sync_auth (
  id boolean primary key default true check (id),
  token text not null default encode(extensions.gen_random_bytes(24),'hex')
);
insert into public.fx_sync_auth(id) values (true) on conflict do nothing;

-- 3. Organisation units (representation / branch / franchise) -------------
create table if not exists public.org_units (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  unit_type text not null check (unit_type in ('hq','representation','branch','franchise')),
  country_code text not null references public.countries(code),
  parent_id uuid references public.org_units(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);
insert into public.org_units(name,unit_type,country_code)
select 'BSD ישראל','hq','IL' where not exists (select 1 from public.org_units where unit_type='hq');

-- 4. Profile settings -------------------------------------------------------
alter table public.profiles
  add column if not exists country_code text references public.countries(code) default 'IL',
  add column if not exists ui_language text not null references public.i18n_languages(code) default 'he',
  add column if not exists display_currency text not null references public.currencies(code) default 'ILS',
  add column if not exists org_unit_id uuid references public.org_units(id),
  add column if not exists allowed_country_codes text[] not null default '{IL}',
  add column if not exists i18n_beta boolean not null default false;

-- existing staff -> BSD Israel (runs before the field lock below is extended)
update public.profiles set org_unit_id = (select id from public.org_units where unit_type='hq' limit 1)
 where org_unit_id is null;

-- 5. Records: country + original currency ---------------------------------
alter table public.businesses
  add column if not exists country_code text references public.countries(code),
  add column if not exists country_verified_at timestamptz,
  add column if not exists money_currency text not null references public.currencies(code) default 'ILS';
alter table public.leads
  add column if not exists country_code text references public.countries(code),
  add column if not exists target_country_codes text[],
  add column if not exists money_currency text not null references public.currencies(code) default 'ILS';
alter table public.business_alert_subscribers
  add column if not exists money_currency text not null references public.currencies(code) default 'ILS';
create index if not exists businesses_country_idx on public.businesses(country_code);
create index if not exists leads_country_idx on public.leads(country_code);

-- 6. Translation store (engine arrives in version 2) ----------------------
create table if not exists public.content_translations (
  id uuid primary key default gen_random_uuid(),
  source_table text not null,
  source_id uuid not null,
  source_field text not null,
  source_lang text references public.i18n_languages(code),
  target_lang text not null references public.i18n_languages(code),
  source_hash text not null,
  source_version int,
  translated_text text,
  status text not null default 'fresh' check (status in ('fresh','stale','failed','pending')),
  manual_text text,
  manual_by uuid,
  manual_at timestamptz,
  engine text,
  tokens_in int,
  tokens_out int,
  translated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_table, source_id, source_field, target_lang)
);

create table if not exists public.i18n_settings (
  id boolean primary key default true check (id),
  translation_enabled boolean not null default false,
  monthly_budget_usd numeric(10,2) not null default 20,
  budget_alert_pct int not null default 80 check (budget_alert_pct between 1 and 100),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into public.i18n_settings(id) values (true) on conflict do nothing;

create table if not exists public.i18n_change_log (
  id bigserial primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  entity text not null,
  entity_key text not null,
  action text not null,
  old_values jsonb,
  new_values jsonb
);

-- 7. RLS --------------------------------------------------------------------
alter table public.i18n_languages enable row level security;
alter table public.currencies enable row level security;
alter table public.countries enable row level security;
alter table public.fx_rates enable row level security;
alter table public.fx_sync_log enable row level security;
alter table public.fx_sync_auth enable row level security;
alter table public.org_units enable row level security;
alter table public.content_translations enable row level security;
alter table public.i18n_settings enable row level security;
alter table public.i18n_change_log enable row level security;

do $$ declare t text; begin
  foreach t in array array['i18n_languages','currencies','countries','fx_rates','org_units'] loop
    execute format('create policy %I on public.%I for select to authenticated using (true)', t||'_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t||'_admin_write', t);
  end loop;
  foreach t in array array['fx_sync_log','content_translations','i18n_settings','i18n_change_log'] loop
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t||'_admin_only', t);
  end loop;
end $$;
-- fx_sync_auth: no policies at all (service role / security definer only)

-- 8. Permission guards on profiles ----------------------------------------
-- (a) non-admins can never change their own org / country scope / beta flag
create or replace function public.protect_profile_privileged_fields()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  locked jsonb;
begin
  -- service_role (edge functions such as create-user) may change everything; access to them is checked in their code.
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if public.is_admin() then
    return new;
  end if;
  -- everyone else: keep permission fields at their old values (prevents self-escalation).
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into locked
    from jsonb_each(to_jsonb(old)) e
   where e.key in ('role','status','internal_code','document_access_level','must_change_password',
                   'country_code','org_unit_id','allowed_country_codes','i18n_beta')
      or e.key like 'can\_%';
  new := jsonb_populate_record(new, locked);
  return new;
end;
$function$;

-- (b) a regular user may change their own interface language and display currency (preference only, no permission)
create or replace function bsd_private.protect_profile_permissions()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
 if auth.uid() is not null and not exists(select 1 from public.profiles where id=auth.uid() and role in ('admin','manager') and status='active') then
   if (to_jsonb(new)-array['first_name','last_name','full_name','phone','city','address','company','job_title','specialization','license_number','photo_url','last_login_at','login_count','ui_language','display_currency']) is distinct from
      (to_jsonb(old)-array['first_name','last_name','full_name','phone','city','address','company','job_title','specialization','license_number','photo_url','last_login_at','login_count','ui_language','display_currency']) then
     raise exception 'profile_permissions_require_admin' using errcode='42501';
   end if;
 end if;
 return new;
end; $function$;

-- 9. Helpers ----------------------------------------------------------------
-- latest valid rate on or before a date (ILS = 1). NULL when no rate is known.
create or replace function public.fx_rate_to_ils(p_currency text, p_on date default current_date)
 returns numeric language sql stable security invoker set search_path to 'public'
as $$
  select case when p_currency = 'ILS' then 1::numeric else
    (select rate_to_ils from public.fx_rates where currency_code = p_currency and rate_date <= p_on
      order by rate_date desc limit 1) end;
$$;

create or replace function public.fx_convert(p_amount numeric, p_from text, p_to text, p_on date default current_date)
 returns numeric language sql stable security invoker set search_path to 'public'
as $$
  select case when p_amount is null then null
              when p_from = p_to then p_amount
              else round(p_amount * public.fx_rate_to_ils(p_from, p_on) / nullif(public.fx_rate_to_ils(p_to, p_on),0), 2) end;
$$;

create or replace view public.fx_latest with (security_invoker = true) as
select c.code as currency_code, c.name_he, c.symbol,
       r.rate_to_ils, r.rate_date, r.fetched_at, r.source,
       case when c.code='ILS' then false
            when r.rate_date is null then true
            when r.rate_date < current_date - 4 then true else false end as is_stale
  from public.currencies c
  left join lateral (select * from public.fx_rates x where x.currency_code=c.code order by rate_date desc limit 1) r on true
 where c.is_active;

-- user sets own language / currency (only active ones)
create or replace function public.set_my_locale(p_language text default null, p_currency text default null)
 returns json language plpgsql security definer set search_path to 'public'
as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not_authenticated' using errcode='42501'; end if;
  if p_language is not null and not exists (select 1 from public.i18n_languages where code=p_language and is_active) then
    raise exception 'language_not_active' using errcode='22023'; end if;
  if p_currency is not null and not exists (select 1 from public.currencies where code=p_currency and is_active) then
    raise exception 'currency_not_active' using errcode='22023'; end if;
  update public.profiles set ui_language = coalesce(p_language, ui_language),
                             display_currency = coalesce(p_currency, display_currency)
   where id = uid;
  return (select json_build_object('ui_language',ui_language,'display_currency',display_currency) from public.profiles where id=uid);
end; $$;
revoke all on function public.set_my_locale(text,text) from public, anon;
grant execute on function public.set_my_locale(text,text) to authenticated;

-- 10. Change history --------------------------------------------------------
create or replace function bsd_private.i18n_log_change()
 returns trigger language plpgsql security definer set search_path to ''
as $$
declare k text; o jsonb; n jsonb;
begin
  o := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  if tg_table_name = 'profiles' then
    o := jsonb_build_object('country_code',o->'country_code','ui_language',o->'ui_language','display_currency',o->'display_currency',
                            'org_unit_id',o->'org_unit_id','allowed_country_codes',o->'allowed_country_codes','i18n_beta',o->'i18n_beta');
    n := jsonb_build_object('country_code',n->'country_code','ui_language',n->'ui_language','display_currency',n->'display_currency',
                            'org_unit_id',n->'org_unit_id','allowed_country_codes',n->'allowed_country_codes','i18n_beta',n->'i18n_beta');
    if o = n then return new; end if;
    k := new.id::text;
  else
    k := coalesce(n->>'code', n->>'id', o->>'code', o->>'id', '');
  end if;
  insert into public.i18n_change_log(actor_id, entity, entity_key, action, old_values, new_values)
  values (auth.uid(), tg_table_name, k, lower(tg_op), o, n);
  return coalesce(new, old);
end; $$;

create trigger trg_i18n_log_profiles after update on public.profiles for each row execute function bsd_private.i18n_log_change();
create trigger trg_i18n_log_languages after insert or update or delete on public.i18n_languages for each row execute function bsd_private.i18n_log_change();
create trigger trg_i18n_log_countries after insert or update or delete on public.countries for each row execute function bsd_private.i18n_log_change();
create trigger trg_i18n_log_currencies after insert or update or delete on public.currencies for each row execute function bsd_private.i18n_log_change();
create trigger trg_i18n_log_org_units after insert or update or delete on public.org_units for each row execute function bsd_private.i18n_log_change();
create trigger trg_i18n_log_settings after update on public.i18n_settings for each row execute function bsd_private.i18n_log_change();

comment on table public.content_translations is 'Connect360 International: one row per translated field. The source text in the original table is always the source of truth and is never overwritten.';
comment on table public.org_units is 'Connect360 International: BSD representations / branches / franchises. Existing staff assigned to the hq unit (BSD ישראל).';
