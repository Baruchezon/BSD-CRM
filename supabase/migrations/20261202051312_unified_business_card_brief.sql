begin;
alter table public.businesses add column if not exists brief_financial_years jsonb;
alter table public.businesses add column if not exists intake_details jsonb;
alter table public.businesses add column if not exists anon_summary_guidance text;
alter table public.businesses add constraint businesses_brief_years_array check (brief_financial_years is null or jsonb_typeof(brief_financial_years)='array');
alter table public.businesses add constraint businesses_intake_details_object check (intake_details is null or jsonb_typeof(intake_details)='object');
alter table public.businesses add constraint businesses_anon_guidance_length check (length(anon_summary_guidance)<=5000);

create table if not exists public.business_card_briefs (
 business_id uuid primary key references public.businesses(id) on delete cascade,
 source_hash text not null,
 data jsonb not null default '{}'::jsonb,
 stale boolean not null default false,
 generated_at timestamptz not null default now(),
 generated_by uuid references public.profiles(id)
);
alter table public.business_card_briefs enable row level security;
revoke all on public.business_card_briefs from anon,authenticated;
grant select on public.business_card_briefs to authenticated;
grant all on public.business_card_briefs to service_role;
create policy business_card_brief_scope on public.business_card_briefs for select to authenticated using (public.has_full_business_access(business_id,(select auth.uid())));

create table if not exists public.business_content_changes (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 changed_fields text[] not null,
 old_price numeric,
 new_price numeric,
 requires_files_refresh boolean not null default true,
 channels text[] not null default '{}',
 status text not null default 'pending' check (status in ('pending','completed','failed')),
 created_at timestamptz not null default now(),
 created_by uuid,
 completed_at timestamptz,
 last_error text
);
alter table public.business_content_changes enable row level security;
revoke all on public.business_content_changes from anon,authenticated;
grant select on public.business_content_changes to authenticated;
grant all on public.business_content_changes to service_role;
create policy business_content_change_scope on public.business_content_changes for select to authenticated using (public.has_full_business_access(business_id,(select auth.uid())));
create index business_content_changes_pending on public.business_content_changes(business_id,created_at desc) where status='pending';

create schema if not exists business_card_private;
revoke all on schema business_card_private from public,anon,authenticated;

-- Only update explicitly labelled asking-price text. Source notes, agreements,
-- financial reports and historical conversations are never rewritten.
create or replace function business_card_private.price_text(input text,old_price numeric,new_price numeric)
returns text language plpgsql immutable set search_path='' as $$
declare old_form text; new_form text; result text:=input; escaped text;
begin
 if input is null or old_price is null or new_price is null or old_price=new_price then return input; end if;
 foreach old_form in array array[old_price::text,trim(to_char(old_price,'FM999,999,999,999,990')),trim(to_char(old_price,'FM999999999999990'))] loop
  escaped:=replace(replace(old_form,'.','\.'),',','[,]');
  new_form:=trim(to_char(new_price,'FM999,999,999,999,990'));
  result:=regexp_replace(result,'((?:מחיר(?:[[:space:]]+מבוקש)?|דרישת[[:space:]]+מחיר|asking[[:space:]]+price)[[:space:]:=]*[₪]?[[:space:]]*)'||escaped||'([^0-9]|$)','\1'||new_form||'\2','gi');
 end loop;
 return result;
end $$;

create or replace function business_card_private.before_business_change()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.asking_price is distinct from new.asking_price then
  new.anon_summary:=business_card_private.price_text(new.anon_summary,old.asking_price,new.asking_price);
  new.internal_business_summary:=business_card_private.price_text(new.internal_business_summary,old.asking_price,new.asking_price);
  new.public_listing_marketing_text:=business_card_private.price_text(new.public_listing_marketing_text,old.asking_price,new.asking_price);
 end if;
 return new;
end $$;

create or replace function business_card_private.after_business_change()
returns trigger language plpgsql security definer set search_path='' as $$
declare changed text[]:='{}'; key text; destinations text[]:='{}';
begin
 foreach key in array array['asking_price','annual_revenue','operating_profit','net_profit','brief_financial_years','short_description','notes','intake_details','anon_summary_guidance','anon_summary','public_listing_marketing_text'] loop
  if (to_jsonb(old)->key) is distinct from (to_jsonb(new)->key) then changed:=array_append(changed,key); end if;
 end loop;
 if cardinality(changed)=0 then return new; end if;
 update public.business_card_briefs set stale=true where business_id=new.id;
 select coalesce(array_agg(channel),'{}'::text[]) into destinations from public.business_distribution_channels where business_id=new.id and enabled=true;
 if new.public_listing_active then destinations:=array_append(destinations,'website'); end if;
 if new.distribution_status<>'not_distributed' then destinations:=array_append(destinations,'agents'); end if;
 insert into public.business_content_changes(business_id,changed_fields,old_price,new_price,channels,created_by)
 values(new.id,changed,old.asking_price,new.asking_price,destinations,auth.uid());
 return new;
end $$;
revoke all on function business_card_private.after_business_change() from public,anon,authenticated;
revoke all on function business_card_private.before_business_change() from public,anon,authenticated;
revoke all on function business_card_private.price_text(text,numeric,numeric) from public,anon,authenticated;
-- Trigger functions run with the existing update permission and cannot be called
-- through the public Data API. No existing policy, view or API signature changes.
create trigger smart_business_price_text before update of asking_price on public.businesses for each row execute function business_card_private.before_business_change();
create trigger smart_business_content_change after update on public.businesses for each row execute function business_card_private.after_business_change();
commit;
