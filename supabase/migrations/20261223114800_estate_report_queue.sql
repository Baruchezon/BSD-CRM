-- Drive is the sole document store. Keep only request, status and Drive identifiers.
create table public.estate_report_jobs (
 id uuid primary key default gen_random_uuid(),
 asset_id uuid not null references public.estate_records(id) on delete cascade,
 requested_by uuid not null references public.profiles(id),
 batch uuid not null, seq smallint not null check (seq between 1 and 10),
 report text not null check (report in ('summary','rights','plans','market','valuation','finance','risk','gaps','investors','decision')),
 state text not null default 'queued' check(state in ('queued','running','waiting','done','draft','missing','failed')),
 reason text, drive_id text, checksum text, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), due timestamptz not null default now(),
 lease uuid, attempts integer not null default 0,
 unique(batch,report), unique(batch,seq),
 check (state not in ('done','draft') or (drive_id is not null and checksum is not null))
);
create unique index estate_report_pending on public.estate_report_jobs(asset_id,report) where state in ('queued','running','waiting');
create index estate_report_history on public.estate_report_jobs(asset_id,created_at desc,seq);
create index estate_report_due on public.estate_report_jobs(due) where state in ('queued','running','waiting');
create table public.estate_report_health (
 singleton boolean primary key default true check(singleton), status text not null, checked_at timestamptz not null default now()
);
alter table public.estate_report_health enable row level security;
alter table public.estate_report_jobs enable row level security;
revoke all on public.estate_report_jobs,public.estate_report_health from public,anon,authenticated;
grant all on public.estate_report_jobs,public.estate_report_health to service_role;
grant select on public.estate_report_health to authenticated;
grant select(id,asset_id,batch,seq,report,state,reason,drive_id,created_at,updated_at) on public.estate_report_jobs to authenticated;
create policy estate_report_health_read on public.estate_report_health for select to authenticated using ((select public.estate_access()) in ('admin','edit','read'));
create policy estate_report_read on public.estate_report_jobs for select to authenticated using (
 (select public.estate_access()) in ('admin','edit','read') and (report <> 'investors' or (select public.estate_access())='admin')
 and exists(select 1 from public.estate_records a where a.id=estate_report_jobs.asset_id and a.kind='asset' and not a.archived)
);
create function public.queue_estate_reports(deal uuid, picked text[], request_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
begin
 if public.estate_access() is distinct from 'admin' or request_id is null or coalesce(cardinality(picked),0) not between 1 and 10 then raise exception 'Denied'; end if;
 perform 1 from public.estate_records a where a.id=deal and a.kind='asset' and not a.archived for update;
 if not found then raise exception 'Unavailable'; end if;
 if exists(select from public.estate_report_jobs where batch=request_id and asset_id=deal and requested_by=auth.uid()) then return request_id; end if;
 if exists(select from public.estate_report_jobs where asset_id=deal and state in ('queued','running','waiting')) then raise exception 'Busy'; end if;
 insert into public.estate_report_jobs(asset_id,requested_by,batch,seq,report)
 select deal,auth.uid(),request_id,n,k from unnest(picked) with ordinality as r(k,n);
 return request_id;
end $$;
revoke all on function public.queue_estate_reports(uuid,text[],uuid) from public,anon;
grant execute on function public.queue_estate_reports(uuid,text[],uuid) to authenticated;

create function public.claim_estate_report() returns setof public.estate_report_jobs
language sql security definer set search_path='' as $$
 update public.estate_report_jobs j set lease=gen_random_uuid(), due=now()+interval '6 minutes', updated_at=now(),
 state='running', attempts=attempts+1,reason=null
 where j.id=(select x.id from public.estate_report_jobs x where x.state in ('queued','waiting','running') and x.due<=now()
 and not exists(select from public.estate_report_jobs y where y.batch=x.batch and y.seq<x.seq and y.state in ('queued','waiting','running'))
 order by x.created_at,x.seq limit 1 for update of x skip locked) returning j.*;
$$;
revoke all on function public.claim_estate_report() from public,anon,authenticated;
grant execute on function public.claim_estate_report() to service_role;
notify pgrst,'reload schema';