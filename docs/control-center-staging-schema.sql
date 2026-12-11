-- STAGING REVIEW ONLY. Not a production migration. No automatic schedule or sending enabled.
begin;
create table public.bsd_business_operation_policy (
  business_id uuid primary key references public.businesses(id) on delete restrict,
  automation_enabled boolean not null default false,
  portal_update boolean not null default false,
  report_generate boolean not null default false,
  report_publish boolean not null default false,
  report_email boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.bsd_business_operation_policy enable row level security;
revoke all on public.bsd_business_operation_policy from public,anon,authenticated;
grant select on public.bsd_business_operation_policy to authenticated;
grant insert (business_id,automation_enabled,portal_update,report_generate,report_publish,report_email)
  on public.bsd_business_operation_policy to authenticated;
grant update (automation_enabled,portal_update,report_generate,report_publish,report_email)
  on public.bsd_business_operation_policy to authenticated;
grant all on public.bsd_business_operation_policy to service_role;

create policy control_policy_read on public.bsd_business_operation_policy for select to authenticated
using (
  exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.role in ('admin','manager'))
  and public.has_full_business_access(business_id,(select auth.uid()))
);
create policy control_policy_insert on public.bsd_business_operation_policy for insert to authenticated
with check (
  exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.role in ('admin','manager'))
  and public.has_full_business_access(business_id,(select auth.uid()))
  and exists(select 1 from public.businesses b where b.id=business_id and b.is_archived=false and b.is_test=false)
);
create policy control_policy_update on public.bsd_business_operation_policy for update to authenticated
using (
  exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.role in ('admin','manager'))
  and public.has_full_business_access(business_id,(select auth.uid()))
)
with check (
  exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.role in ('admin','manager'))
  and public.has_full_business_access(business_id,(select auth.uid()))
  and exists(select 1 from public.businesses b where b.id=business_id and b.is_archived=false and b.is_test=false)
);
create function public.bsd_control_policy_stamp() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  new.updated_at=now();
  new.updated_by=auth.uid();
  return new;
end; $$;
revoke all on function public.bsd_control_policy_stamp() from public,anon,authenticated;
create trigger bsd_control_policy_stamp before insert or update on public.bsd_business_operation_policy
for each row execute function public.bsd_control_policy_stamp();

-- Single-column changes; never overwrite another setting with a stale copy.
create function public.bsd_set_business_operation_policy(p_business_id uuid,p_action text,p_enabled boolean)
returns public.bsd_business_operation_policy language plpgsql security invoker set search_path='' as $$
declare saved public.bsd_business_operation_policy;
begin
  if p_enabled is null or p_action is null or p_action not in ('automation_enabled','portal_update','report_generate','report_publish','report_email') then
    raise exception 'Invalid action';
  end if;
  insert into public.bsd_business_operation_policy
    (business_id,automation_enabled,portal_update,report_generate,report_publish,report_email)
    values(p_business_id,
      case when p_action='automation_enabled' then p_enabled else false end,
      case when p_action='portal_update' then p_enabled else false end,
      case when p_action='report_generate' then p_enabled else false end,
      case when p_action='report_publish' then p_enabled else false end,
      case when p_action='report_email' then p_enabled else false end)
  on conflict (business_id) do update set
    automation_enabled=case when p_action='automation_enabled' then p_enabled else bsd_business_operation_policy.automation_enabled end,
    portal_update=case when p_action='portal_update' then p_enabled else bsd_business_operation_policy.portal_update end,
    report_generate=case when p_action='report_generate' then p_enabled else bsd_business_operation_policy.report_generate end,
    report_publish=case when p_action='report_publish' then p_enabled else bsd_business_operation_policy.report_publish end,
    report_email=case when p_action='report_email' then p_enabled else bsd_business_operation_policy.report_email end
  returning * into saved;
  return saved;
end; $$;
revoke all on function public.bsd_set_business_operation_policy(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.bsd_set_business_operation_policy(uuid,text,boolean) to authenticated;

-- Metadata and verified provider receipts only. No document content.
create table public.bsd_business_operation_runs (
  business_id uuid not null references public.businesses(id) on delete restrict,
  period date not null,
  action text not null check (action in ('portal_update','report_generate','report_publish','report_email')),
  state text not null check (state in ('ready','blocked','running','accepted','verified','cancelled','unknown')),
  claim_token uuid,
  claimed_at timestamptz,
  effect_started_at timestamptz,
  drive_file_id text check (drive_file_id is null or drive_file_id ~ '^[a-zA-Z0-9_-]{10,128}$'),
  recipient text,
  receipt_id text,
  completed_at timestamptz,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (business_id,period,action),
  check (state not in ('accepted','verified') or (receipt_id is not null and completed_at is not null)),
  check (action <> 'report_email' or state not in ('accepted','verified') or (drive_file_id is not null and recipient is not null))
);
alter table public.bsd_business_operation_runs enable row level security;
revoke all on public.bsd_business_operation_runs from public,anon,authenticated;
grant select on public.bsd_business_operation_runs to authenticated;
grant all on public.bsd_business_operation_runs to service_role;
create policy control_runs_read on public.bsd_business_operation_runs for select to authenticated
using (
  exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.status='active' and p.role in ('admin','manager'))
  and public.has_full_business_access(business_id,(select auth.uid()))
);
-- Exclusive claims. Unknown/accepted/verified never get claimed again automatically.
create function public.bsd_claim_business_operation(p_business_id uuid,p_period date,p_action text,p_claim uuid)
returns setof public.bsd_business_operation_runs language sql security invoker set search_path='' as $$
  update public.bsd_business_operation_runs r set
    state='running',claim_token=p_claim,claimed_at=now(),updated_at=now()
  where r.business_id=p_business_id and r.period=p_period and r.action=p_action and r.state='ready'
    and p_claim is not null
    and exists(select 1 from public.bsd_business_operation_policy p join public.businesses b on b.id=p.business_id
      where p.business_id=r.business_id and p.automation_enabled=true and b.is_archived=false and b.is_test=false
      and case p_action when 'portal_update' then p.portal_update when 'report_generate' then p.report_generate
        when 'report_publish' then p.report_publish when 'report_email' then p.report_email else false end)
  returning r.*;
$$;
revoke all on function public.bsd_claim_business_operation(uuid,date,text,uuid) from public,anon,authenticated;
grant execute on function public.bsd_claim_business_operation(uuid,date,text,uuid) to service_role;
commit;
