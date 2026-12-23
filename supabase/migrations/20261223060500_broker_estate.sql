-- Single broker directory. Unclassified does not claim a mandate for an existing broker.
alter table public.brokers
 add column broker_scope text not null default 'unclassified' check(broker_scope in ('unclassified','business','estate','both')),
 add column mandate_categories text[] not null default '{}' check(cardinality(mandate_categories)<=50 and length(mandate_categories::text)<1800);
create table public.broker_property_log(
 id uuid primary key default gen_random_uuid(),
 broker_id uuid not null references public.brokers(id),
 asset_id uuid not null references public.estate_records(id),
 event text not null check (event in ('assigned','transferred','document','returned','closed')),
 material text not null check(length(btrim(material)) between 1 and 900),
 channel text not null check(channel in ('email','077','wa','phone','meeting','drive','other')),
 event_date date not null check(event_date<=(now() at time zone 'Asia/Jerusalem')::date),
 recorded_at timestamptz not null default now(),
 recorded_by uuid not null default auth.uid() references public.profiles(id)
);
create index broker_property_log_broker on public.broker_property_log(broker_id,event_date desc);
create index broker_property_log_asset on public.broker_property_log(asset_id,event_date desc);
alter table public.broker_property_log enable row level security;
revoke all on public.broker_property_log from public,anon,authenticated;
grant select,insert(broker_id,asset_id,event,material,channel,event_date) on public.broker_property_log to authenticated;
create policy property_log_read on public.broker_property_log for select to authenticated using(
 (select public.estate_access()) in ('admin','edit','read') and exists(select 1 from public.brokers b where b.id=broker_id));
create policy property_log_insert on public.broker_property_log for insert to authenticated with check(
 recorded_by=(select auth.uid()) and (select public.estate_access()) in ('admin','edit') and
 exists(select 1 from public.brokers b where b.id=broker_id and b.broker_scope in ('estate','both') and not b.is_archived and b.status='פעיל' and (public.is_manager_or_admin() or b.handled_by=auth.uid() or b.created_by=auth.uid())) and
 exists(select 1 from public.estate_records a where a.id=broker_property_log.asset_id and a.kind='asset' and not a.archived));
-- Only confirmed handoffs may be referenced in a proactive 077 reminder.
create function public.broker_estate_followup_allowed(p_broker uuid,p_entries uuid[]) returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(public.estate_access() in ('admin','edit') and cardinality(p_entries) between 1 and 30 and
 exists(select 1 from public.brokers b where b.id=p_broker and b.broker_scope in ('estate','both') and b.status='פעיל' and not b.is_archived and (public.is_manager_or_admin() or b.created_by=auth.uid() or b.handled_by=auth.uid())) and
 (select count(distinct x.asset_id) from public.broker_property_log x join public.estate_records a on a.id=x.asset_id
 where x.id=any(p_entries) and x.broker_id=p_broker and x.event in ('transferred','document') and not a.archived
 and not exists(select 1 from public.broker_property_log y where y.broker_id=p_broker and y.asset_id=x.asset_id and y.event in ('closed','returned') and (y.event_date,y.recorded_at)>(x.event_date,x.recorded_at)))=cardinality(p_entries),false);
$$;
revoke all on function public.broker_estate_followup_allowed(uuid,uuid[]) from public,anon;
grant execute on function public.broker_estate_followup_allowed(uuid,uuid[]) to authenticated;
-- Retain previous attributed records if a broker is later archived or reclassified.
do $migration$
declare def text:=pg_get_functiondef('public.estate_catalog_check()'::regprocedure);
begin
 if md5(def)<>'dad22ea0ffff9def1c63c75f38aa6f73' or exists(select 1 from public.estate_records where kind='agent') then raise exception 'Recheck directory mapping';end if;
 def:=replace(def,$src$if p->>'origin'='agent' and not exists(select 1 from public.estate_records where id=(p->>'agentId')::uuid and kind='agent' and not archived)$src$,
 $dst$if p->>'origin'='agent' and (tg_op='INSERT' or old.payload->>'agentId' is distinct from p->>'agentId' or old.payload->>'origin' is distinct from 'agent') and not exists(select 1 from public.brokers where id=(p->>'agentId')::uuid and broker_scope in ('estate','both') and status='פעיל' and not is_archived)$dst$);
 if position('public.brokers' in def)=0 then raise exception 'Catalog check not updated';end if;
 execute def;
end $migration$;
alter table public.estate_records add constraint estate_central_brokers check(kind<>'agent');
